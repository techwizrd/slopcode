// @ts-nocheck

const fs = require("node:fs");
const path = require("node:path");
const Ajv = require("ajv");
const addFormats = require("ajv-formats");

const projectRoot = path.resolve(__dirname, "..");
const manifestPath = path.join(projectRoot, "manifest.json");

/**
 * @typedef {{ manifest_version: number, name: string, version: string, permissions?: string[], host_permissions?: string[], icons?: Record<string,string>, action?: { default_popup?: string, default_icon?: Record<string,string> }, background?: { service_worker?: string }, content_scripts?: Array<{js?: string[]}> }} Manifest
 */

/** @type {import("ajv").JSONSchemaType<Manifest>} */
const schema = {
  type: "object",
  properties: {
    manifest_version: { type: "integer", const: 3 },
    name: { type: "string", minLength: 1 },
    version: { type: "string", minLength: 1 },
    permissions: {
      type: "array",
      nullable: true,
      items: { type: "string" }
    },
    host_permissions: {
      type: "array",
      nullable: true,
      items: { type: "string" }
    },
    icons: {
      type: "object",
      nullable: true,
      required: [],
      additionalProperties: { type: "string" }
    },
    action: {
      type: "object",
      nullable: true,
      required: [],
      properties: {
        default_popup: { type: "string", nullable: true },
        default_icon: {
          type: "object",
          nullable: true,
          required: [],
          additionalProperties: { type: "string" }
        }
      },
      additionalProperties: true
    },
    background: {
      type: "object",
      nullable: true,
      required: [],
      properties: {
        service_worker: { type: "string", nullable: true }
      },
      additionalProperties: true
    },
    content_scripts: {
      type: "array",
      nullable: true,
      items: {
        type: "object",
        required: [],
        properties: {
          js: {
            type: "array",
            nullable: true,
            items: { type: "string" }
          }
        },
        additionalProperties: true
      }
    }
  },
  required: ["manifest_version", "name", "version"],
  additionalProperties: true
};

function fileExists(relPath) {
  return fs.existsSync(path.join(projectRoot, relPath));
}

/** @param {Manifest} manifest */
function collectMissingFiles(manifest) {
  const missing = [];

  if (manifest.background?.service_worker && !fileExists(manifest.background.service_worker)) {
    missing.push(manifest.background.service_worker);
  }

  if (manifest.action?.default_popup && !fileExists(manifest.action.default_popup)) {
    missing.push(manifest.action.default_popup);
  }

  const iconGroups = [manifest.icons, manifest.action?.default_icon].filter(Boolean);
  for (const group of iconGroups) {
    for (const iconPath of Object.values(group)) {
      if (!fileExists(iconPath)) {
        missing.push(iconPath);
      }
    }
  }

  for (const scriptDef of manifest.content_scripts || []) {
    for (const scriptPath of scriptDef.js || []) {
      if (!fileExists(scriptPath)) {
        missing.push(scriptPath);
      }
    }
  }

  return missing;
}

function main() {
  const manifestText = fs.readFileSync(manifestPath, "utf8");
  /** @type {Manifest} */
  const manifest = JSON.parse(manifestText);

  const ajv = new Ajv({ allErrors: true, strict: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);

  if (!validate(manifest)) {
    console.error("Manifest validation failed:");
    for (const error of validate.errors || []) {
      console.error(`- ${error.instancePath || "/"} ${error.message || "invalid"}`);
    }
    process.exit(1);
  }

  const missing = collectMissingFiles(manifest);
  if (missing.length > 0) {
    console.error("Manifest references missing files:");
    for (const file of missing) {
      console.error(`- ${file}`);
    }
    process.exit(1);
  }

  console.log("Manifest validation passed.");
}

main();
