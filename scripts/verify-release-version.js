// @ts-check

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const manifestVersion = String(manifest.version || "");
const packageVersion = String(packageJson.version || "");
const refName = String(process.env.GITHUB_REF_NAME || "");

if (!refName.startsWith("v")) {
  console.error("Release tags must start with 'v'.");
  process.exit(1);
}

const tagVersion = refName.slice(1);
if (tagVersion !== manifestVersion) {
  console.error(
    `Tag version (${tagVersion}) does not match manifest version (${manifestVersion}).`
  );
  process.exit(1);
}

if (!packageVersion) {
  console.error("package.json must include a version.");
  process.exit(1);
}

if (packageVersion !== manifestVersion) {
  console.error(
    `package.json version (${packageVersion}) does not match manifest version (${manifestVersion}).`
  );
  process.exit(1);
}

console.log(`Release version check passed: v${manifestVersion}`);
