// @ts-check

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const manifestPath = path.join(rootDir, "manifest.json");
const packageJsonPath = path.join(rootDir, "package.json");
const WEB_EXT_SIGN_ARGS = [
  "--no-install",
  "web-ext",
  "sign",
  "--source-dir",
  ".",
  "--ignore-files",
  "dist/**",
  "node_modules/**",
  "scripts/**",
  "tests/**",
  ".github/**",
  "--channel",
  "unlisted"
];

function createError(message, code) {
  /** @type {Error & { exitCode?: number }} */
  const error = new Error(String(message));
  error.exitCode = code || 1;
  return error;
}

function runNodeScript(scriptName, args) {
  const scriptArgs = Array.isArray(args) ? args : [];
  const run = spawnSync("node", [path.join(rootDir, "scripts", scriptName), ...scriptArgs], {
    cwd: rootDir,
    encoding: "utf8"
  });

  if (run.status !== 0) {
    throw createError(run.stderr || run.stdout || `Failed running ${scriptName}`, run.status || 1);
  }

  if (run.stdout) {
    process.stdout.write(run.stdout);
  }
}

function readManifestVersion() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const version = String(manifest.version || "");
  if (!version) {
    throw createError("manifest.json is missing a version.");
  }

  return version;
}

function removeIfExists(filePath) {
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath);
  }
}

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function writeText(filePath, value) {
  fs.writeFileSync(filePath, value, "utf8");
}

function withRollbackOnError(rollback, fn) {
  try {
    return fn();
  } catch (error) {
    rollback();
    throw error;
  }
}

function buildUnsignedFirefoxPackage() {
  runNodeScript("build-package.js", ["firefox"]);
  const version = readManifestVersion();

  return {
    version,
    unsignedXpiPath: path.join(distDir, `slopcode-firefox-v${version}-unsigned.xpi`),
    signedXpiPath: path.join(distDir, `slopcode-firefox-v${version}.xpi`)
  };
}

function signFirefoxPackage(apiKey, apiSecret, artifactsDir) {
  const signRun = spawnSync("npx", [...WEB_EXT_SIGN_ARGS, "--artifacts-dir", artifactsDir], {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      WEB_EXT_API_KEY: apiKey,
      WEB_EXT_API_SECRET: apiSecret
    }
  });

  if (signRun.status !== 0) {
    throw createError(
      signRun.stderr || signRun.stdout || "web-ext sign failed",
      signRun.status || 1
    );
  }

  const signedFiles = fs
    .readdirSync(artifactsDir)
    .filter((name) => name.toLowerCase().endsWith(".xpi"))
    .sort((a, b) => a.localeCompare(b));

  if (signedFiles.length === 0) {
    throw createError("web-ext sign succeeded but did not produce an .xpi artifact.");
  }

  return path.join(artifactsDir, signedFiles[0]);
}

const apiKey = process.env.AMO_JWT_ISSUER || "";
const apiSecret = process.env.AMO_JWT_SECRET || "";
const skipVersionBump = process.env.SLOPCODE_SKIP_SIGN_VERSION_BUMP === "1";

let bumped = false;
let originalManifest = "";
let originalPackageJson = "";
let builtVersion = "";
let tempArtifactsDir = "";

if (!apiKey || !apiSecret) {
  buildUnsignedFirefoxPackage();
  console.warn(
    "Skipping Firefox signing (missing AMO_JWT_ISSUER and/or AMO_JWT_SECRET). Keeping unsigned artifact."
  );
  process.exit(0);
}

if (!skipVersionBump) {
  originalManifest = readText(manifestPath);
  originalPackageJson = readText(packageJsonPath);
  runNodeScript("bump-version.js");
  bumped = true;
}

try {
  withRollbackOnError(
    function rollback() {
      if (!bumped) {
        return;
      }

      writeText(manifestPath, originalManifest);
      writeText(packageJsonPath, originalPackageJson);
      if (builtVersion) {
        removeIfExists(path.join(distDir, `slopcode-firefox-v${builtVersion}-unsigned.xpi`));
        removeIfExists(path.join(distDir, `slopcode-firefox-v${builtVersion}.xpi`));
      }
      console.error("Signing failed after version bump; restored manifest.json and package.json.");
    },
    function runSigning() {
      const buildOutput = buildUnsignedFirefoxPackage();
      builtVersion = buildOutput.version;

      if (!fs.existsSync(buildOutput.unsignedXpiPath)) {
        throw createError(`Unsigned Firefox package not found: ${buildOutput.unsignedXpiPath}`);
      }

      tempArtifactsDir = fs.mkdtempSync(path.join(os.tmpdir(), "slopcode-webext-sign-"));
      const sourceSignedPath = signFirefoxPackage(apiKey, apiSecret, tempArtifactsDir);

      removeIfExists(buildOutput.signedXpiPath);
      fs.copyFileSync(sourceSignedPath, buildOutput.signedXpiPath);
      fs.rmSync(buildOutput.unsignedXpiPath);
      console.log(`Signed Firefox package: ${buildOutput.signedXpiPath}`);
    }
  );
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  const exitCode = error && error.exitCode ? error.exitCode : 1;
  console.error(message);
  process.exit(exitCode);
} finally {
  if (tempArtifactsDir) {
    fs.rmSync(tempArtifactsDir, { recursive: true, force: true });
  }
}
