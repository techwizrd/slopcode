// @ts-check

const test = require("node:test");
const assert = require("node:assert/strict");
const settings = require("../src/settings.js");

test("normalizes defaults for empty input", () => {
  const normalized = settings.normalizeSettings({}, null);

  assert.equal(normalized.enabledGlobal, true);
  assert.equal(normalized.edgyModeEnabled, false);
  assert.equal(normalized.debugLocal, false);
  assert.deepEqual(normalized.disabledSites, {});
});

test("normalizes with siteRules when available", () => {
  const normalized = settings.normalizeSettings(
    {
      enabledGlobal: false,
      edgyModeEnabled: true,
      debugLocal: true,
      disabledSites: { "EXAMPLE.com": true, "off.test": false }
    },
    {
      normalizeDisabledSites: (input) => {
        const output = {};
        for (const key of Object.keys(input || {})) {
          if (input[key]) {
            output[key.toLowerCase()] = true;
          }
        }
        return output;
      }
    }
  );

  assert.equal(normalized.enabledGlobal, false);
  assert.equal(normalized.edgyModeEnabled, true);
  assert.equal(normalized.debugLocal, true);
  assert.deepEqual(normalized.disabledSites, { "example.com": true });
});

test("accepts legacy dirtyModeEnabled key for compatibility", () => {
  const normalized = settings.normalizeSettings({ dirtyModeEnabled: true }, null);

  assert.equal(normalized.edgyModeEnabled, true);
});

test("resolves replacement mode from edgy-mode flag", () => {
  const defaultMode = settings.resolveReplacementMode({ edgyModeEnabled: false });
  const altMode = settings.resolveReplacementMode({ edgyModeEnabled: true });

  assert.equal(defaultMode, "slop");
  assert.notEqual(altMode, "slop");
});
