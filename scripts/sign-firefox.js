// @ts-check

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const manifestPath = path.join(rootDir, "manifest.json");
const packageJsonPath = path.join(rootDir, "package.json");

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

const apiKey = process.env.AMO_JWT_ISSUER || "";
const apiSecret = process.env.AMO_JWT_SECRET || "";
const skipVersionBump = process.env.SLOPCODE_SKIP_SIGN_VERSION_BUMP === "1";

let bumped = false;
let originalManifest = "";
let originalPackageJson = "";
let builtVersion = "";
let tempArtifactsDir = "";

if (!apiKey || !apiSecret) {
  runNodeScript("build-package.js", ["firefox"]);
  console.warn(
    "Skipping Firefox signing (missing AMO_JWT_ISSUER and/or AMO_JWT_SECRET). Keeping unsigned artifact."
  );
  process.exit(0);
}

if (!skipVersionBump) {
  originalManifest = fs.readFileSync(manifestPath, "utf8");
  originalPackageJson = fs.readFileSync(packageJsonPath, "utf8");
  runNodeScript("bump-version.js");
  bumped = true;
}

try {
  runNodeScript("build-package.js", ["firefox"]);
  builtVersion = readManifestVersion();

  const unsignedXpiPath = path.join(distDir, `slopcode-firefox-v${builtVersion}-unsigned.xpi`);
  const signedXpiPath = path.join(distDir, `slopcode-firefox-v${builtVersion}.xpi`);

  if (!fs.existsSync(unsignedXpiPath)) {
    throw createError(`Unsigned Firefox package not found: ${unsignedXpiPath}`);
  }

  tempArtifactsDir = fs.mkdtempSync(path.join(os.tmpdir(), "slopcode-webext-sign-"));

  const signArgs = [
    "--no-install",
    "web-ext",
    "sign",
    "--source-dir",
    ".",
    "--artifacts-dir",
    tempArtifactsDir,
    "--ignore-files",
    "dist/**",
    "node_modules/**",
    "scripts/**",
    "tests/**",
    ".github/**",
    "--channel",
    "unlisted"
  ];

  const signRun = spawnSync("npx", signArgs, {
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
    .readdirSync(tempArtifactsDir)
    .filter((name) => name.toLowerCase().endsWith(".xpi"))
    .sort((a, b) => a.localeCompare(b));

  if (signedFiles.length === 0) {
    throw createError("web-ext sign succeeded but did not produce an .xpi artifact.");
  }

  const sourceSignedPath = path.join(tempArtifactsDir, signedFiles[0]);
  removeIfExists(signedXpiPath);
  fs.copyFileSync(sourceSignedPath, signedXpiPath);
  fs.rmSync(unsignedXpiPath);
  console.log(`Signed Firefox package: ${signedXpiPath}`);
} catch (error) {
  if (bumped) {
    fs.writeFileSync(manifestPath, originalManifest, "utf8");
    fs.writeFileSync(packageJsonPath, originalPackageJson, "utf8");
    if (builtVersion) {
      removeIfExists(path.join(distDir, `slopcode-firefox-v${builtVersion}-unsigned.xpi`));
      removeIfExists(path.join(distDir, `slopcode-firefox-v${builtVersion}.xpi`));
    }
    console.error("Signing failed after version bump; restored manifest.json and package.json.");
  }

  const message = error && error.message ? error.message : String(error);
  const exitCode = error && error.exitCode ? error.exitCode : 1;
  console.error(message);
  process.exit(exitCode);
} finally {
  if (tempArtifactsDir) {
    fs.rmSync(tempArtifactsDir, { recursive: true, force: true });
  }
}
