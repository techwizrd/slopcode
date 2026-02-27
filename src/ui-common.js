// @ts-check

(function initUiCommon(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  /** @type {any} */ (root).SlopcodeUiCommon = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApi() {
  function getExt(extApi) {
    return extApi ? extApi.getExt() : typeof browser !== "undefined" ? browser : chrome;
  }

  function getSettingsKeys(settingsApi) {
    return settingsApi && Array.isArray(settingsApi.STORAGE_KEYS)
      ? settingsApi.STORAGE_KEYS
      : [
          "version",
          "enabledGlobal",
          "disabledSites",
          "edgyModeEnabled",
          "dirtyModeEnabled",
          "debugLocal"
        ];
  }

  function i18n(ext, key) {
    const value = ext.i18n.getMessage(key);
    return value || key;
  }

  function localizeDocument(ext, doc) {
    const nodes = doc.querySelectorAll("[data-i18n]");
    for (let i = 0; i < nodes.length; i += 1) {
      const key = nodes[i].getAttribute("data-i18n");
      nodes[i].textContent = i18n(ext, key);
    }
  }

  function getStorage(extApi, ext, keys) {
    return extApi && typeof extApi.getStorage === "function"
      ? extApi.getStorage(keys)
      : Promise.resolve(ext.storage.local.get(keys));
  }

  function setStorage(extApi, ext, values) {
    return extApi && typeof extApi.setStorage === "function"
      ? extApi.setStorage(values)
      : Promise.resolve(ext.storage.local.set(values));
  }

  function normalizeSettings(settingsApi, siteRules, raw) {
    if (settingsApi && typeof settingsApi.normalizeSettings === "function") {
      return settingsApi.normalizeSettings(raw, siteRules);
    }

    const source = raw && typeof raw === "object" ? raw : {};
    const disabledSites =
      siteRules && typeof siteRules.normalizeDisabledSites === "function"
        ? siteRules.normalizeDisabledSites(source.disabledSites)
        : source.disabledSites && typeof source.disabledSites === "object"
          ? source.disabledSites
          : {};

    return {
      version: 1,
      enabledGlobal: source.enabledGlobal !== false,
      disabledSites: disabledSites,
      edgyModeEnabled: source.edgyModeEnabled === true || source.dirtyModeEnabled === true,
      debugLocal: source.debugLocal === true
    };
  }

  function setFeedback(element, ext, messageKey, kind) {
    if (!messageKey) {
      element.textContent = "";
      element.removeAttribute("data-kind");
      return;
    }

    element.textContent = i18n(ext, messageKey);
    element.setAttribute("data-kind", kind || "success");
  }

  return {
    getExt: getExt,
    getSettingsKeys: getSettingsKeys,
    i18n: i18n,
    localizeDocument: localizeDocument,
    getStorage: getStorage,
    setStorage: setStorage,
    normalizeSettings: normalizeSettings,
    setFeedback: setFeedback
  };
});
