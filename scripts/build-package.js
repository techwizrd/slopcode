// @ts-check

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const target = process.argv[2];
const validTargets = new Set(["chrome", "firefox"]);

if (!validTargets.has(target || "")) {
  console.error("Usage: node scripts/build-package.js <chrome|firefox>");
  process.exit(1);
}

const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const manifestPath = path.join(rootDir, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const version = manifest.version;

const extension = target === "firefox" ? "xpi" : "zip";
const outputFile =
  target === "firefox"
    ? path.join(distDir, `slopcode-firefox-v${version}-unsigned.${extension}`)
    : path.join(distDir, `slopcode-${target}-v${version}.${extension}`);
const includeRoots = [
  "manifest.json",
  "_locales",
  "src",
  "popup",
  "options",
  "onboarding",
  "icons"
];

/**
 * @param {string} relativePath
 * @returns {string[]}
 */
function collectFiles(relativePath) {
  const absolutePath = path.join(rootDir, relativePath);
  const stat = fs.statSync(absolutePath);

  if (!stat.isDirectory()) {
    return [relativePath];
  }

  /** @type {string[]} */
  const files = [];
  const entries = fs.readdirSync(absolutePath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const childRelative = path.join(relativePath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(childRelative));
      continue;
    }

    files.push(childRelative);
  }

  return files;
}

const files = includeRoots.flatMap((item) => collectFiles(item)).sort((a, b) => a.localeCompare(b));

fs.mkdirSync(distDir, { recursive: true });

if (target === "firefox") {
  const staleSignedPath = path.join(distDir, `slopcode-firefox-v${version}.xpi`);
  if (fs.existsSync(staleSignedPath)) {
    fs.rmSync(staleSignedPath);
  }
}

if (fs.existsSync(outputFile)) {
  fs.rmSync(outputFile);
}

const zipRun = spawnSync("zip", ["-X", "-q", outputFile, ...files], {
  cwd: rootDir,
  encoding: "utf8"
});

if (zipRun.status !== 0) {
  console.error(zipRun.stderr || zipRun.stdout || "zip command failed");
  process.exit(zipRun.status || 1);
}

console.log(`Created ${outputFile}`);
