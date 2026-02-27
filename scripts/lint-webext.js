// @ts-check

const { spawnSync } = require("node:child_process");

const args = [
  "--no-install",
  "web-ext",
  "lint",
  "--source-dir",
  ".",
  "--ignore-files",
  "dist/**",
  "node_modules/**",
  "scripts/**",
  "tests/**",
  ".github/**",
  "--output",
  "json"
];

const run = spawnSync("npx", args, {
  cwd: process.cwd(),
  encoding: "utf8"
});

if (run.error) {
  console.error(run.error.message);
  process.exit(1);
}

const stdout = run.stdout || "";
if (!stdout.trim()) {
  console.error("web-ext lint did not return output.");
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(stdout);
} catch (_error) {
  console.error(stdout);
  console.error(run.stderr || "");
  console.error("Unable to parse web-ext lint JSON output.");
  process.exit(1);
}

const blockingErrors = (parsed.errors || []).filter((item) => {
  if (item.code !== "MANIFEST_FIELD_UNSUPPORTED") {
    return true;
  }

  const text = `${item.message || ""} ${item.description || ""}`;
  return !text.includes("/background/service_worker");
});

if (blockingErrors.length > 0) {
  console.error("web-ext lint found blocking errors:");
  for (const error of blockingErrors) {
    console.error(`- ${error.code} ${error.message}`);
  }
  process.exit(1);
}

const warningCount = parsed.summary?.warnings || 0;
const noticeCount = parsed.summary?.notices || 0;
const suppressedCount = (parsed.errors || []).length - blockingErrors.length;

/** @type {string[]} */
const summaryParts = [];
if (suppressedCount > 0) {
  const label = suppressedCount === 1 ? "warning" : "warnings";
  summaryParts.push(`suppressed ${suppressedCount} known Firefox MV3 compatibility ${label}`);
}
summaryParts.push(`${warningCount} warnings`);
summaryParts.push(`${noticeCount} notices`);

console.log(`web-ext lint passed (${summaryParts.join(", ")}).`);
