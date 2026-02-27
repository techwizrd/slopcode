// @ts-check

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

const manifestVersion = String(manifest.version || "");
const packageVersion = String(packageJson.version || "");

if (!manifestVersion || !packageVersion) {
  console.error("manifest.json and package.json must both include version values.");
  process.exit(1);
}

if (manifestVersion !== packageVersion) {
  console.error(
    `Version mismatch detected: manifest.json=${manifestVersion}, package.json=${packageVersion}`
  );
  process.exit(1);
}

console.log(`Version sync check passed: ${manifestVersion}`);
