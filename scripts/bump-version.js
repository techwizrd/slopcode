// @ts-check

const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const manifestPath = path.join(rootDir, "manifest.json");
const packageJsonPath = path.join(rootDir, "package.json");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(value, null, 2) + "\n", "utf8");
  fs.renameSync(tempPath, filePath);
}

function bumpPatch(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?$/.exec(version);
  if (!match) {
    throw new Error(`Unsupported version format: ${version}`);
  }

  const parts = match.slice(1).filter(Boolean).map(Number);
  const indexToBump = parts.length === 4 ? 3 : 2;
  parts[indexToBump] += 1;
  return parts.join(".");
}

const manifest = readJson(manifestPath);
const packageJson = readJson(packageJsonPath);

const manifestVersion = String(manifest.version || "");
const packageVersion = String(packageJson.version || "");

if (!manifestVersion || !packageVersion) {
  console.error("manifest.json and package.json must both include a version.");
  process.exit(1);
}

if (manifestVersion !== packageVersion) {
  console.error(
    `Version mismatch: manifest.json=${manifestVersion} package.json=${packageVersion}`
  );
  process.exit(1);
}

const nextVersion = bumpPatch(manifestVersion);
manifest.version = nextVersion;
packageJson.version = nextVersion;

writeJson(manifestPath, manifest);
writeJson(packageJsonPath, packageJson);

console.log(`Bumped extension version: ${manifestVersion} -> ${nextVersion}`);
