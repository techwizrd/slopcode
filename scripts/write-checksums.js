// @ts-check

const fs = require("node:fs");
const path = require("node:path");
const nodeCrypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const distDir = path.join(root, "dist");

if (!fs.existsSync(distDir)) {
  console.error("dist directory not found");
  process.exit(1);
}

const files = fs
  .readdirSync(distDir)
  .filter((name) => /\.(zip|xpi)$/i.test(name))
  .sort((a, b) => a.localeCompare(b));

if (files.length === 0) {
  console.error("No package files found in dist/");
  process.exit(1);
}

const lines = files.map((fileName) => {
  const filePath = path.join(distDir, fileName);
  const hash = nodeCrypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  return `${hash}  ${fileName}`;
});

const output = lines.join("\n") + "\n";
const outputPath = path.join(distDir, "checksums.txt");
fs.writeFileSync(outputPath, output, "utf8");
console.log(`Wrote ${outputPath}`);
