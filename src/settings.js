// @ts-check

(function initSettings(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  /** @type {any} */ (root).SlopcodeSettings = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApi() {
  const SETTINGS_VERSION = 1;
  const ALT_MODE_ID = "cuck";

  const DEFAULT_SETTINGS = Object.freeze({
    version: SETTINGS_VERSION,
    enabledGlobal: true,
    disabledSites: {},
    edgyModeEnabled: false,
    debugLocal: false
  });

  const STORAGE_KEYS = Object.freeze([
    "version",
    "enabledGlobal",
    "disabledSites",
    "edgyModeEnabled",
    "dirtyModeEnabled",
    "debugLocal"
  ]);

  function toRecord(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function isEdgyModeEnabled(source) {
    return source.edgyModeEnabled === true || source.dirtyModeEnabled === true;
  }

  function normalizeSettings(raw, siteRules) {
    const source = toRecord(raw);
    const normalizedDisabledSites =
      siteRules && typeof siteRules.normalizeDisabledSites === "function"
        ? siteRules.normalizeDisabledSites(source.disabledSites)
        : toRecord(source.disabledSites);

    return {
      version: SETTINGS_VERSION,
      enabledGlobal: source.enabledGlobal !== false,
      disabledSites: normalizedDisabledSites,
      edgyModeEnabled: isEdgyModeEnabled(source),
      debugLocal: source.debugLocal === true
    };
  }

  function resolveReplacementMode(settings) {
    return settings && isEdgyModeEnabled(toRecord(settings)) ? ALT_MODE_ID : "slop";
  }

  return {
    SETTINGS_VERSION,
    ALT_MODE_ID,
    DEFAULT_SETTINGS,
    STORAGE_KEYS,
    isEdgyModeEnabled,
    normalizeSettings,
    resolveReplacementMode
  };
});
