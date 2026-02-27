// @ts-check

(function initSiteRules(root, factory) {
  var api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  /** @type {any} */ (root).SlopcodeSiteRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApi() {
  function normalizeDisabledSites(input) {
    var output = {};

    if (!input || typeof input !== "object") {
      return output;
    }

    var keys = Object.keys(input);
    for (var i = 0; i < keys.length; i += 1) {
      var key = String(keys[i]).toLowerCase();
      if (input[keys[i]]) {
        output[key] = true;
      }
    }

    return output;
  }

  function isSiteEnabled(hostname, disabledSites) {
    if (!hostname) {
      return true;
    }

    if (!disabledSites) {
      return true;
    }

    var normalizedHost = String(hostname).toLowerCase();
    if (disabledSites[normalizedHost]) {
      return false;
    }

    var parts = normalizedHost.split(".");
    for (var i = 1; i < parts.length - 1; i += 1) {
      var parent = parts.slice(i).join(".");
      if (disabledSites[parent]) {
        return false;
      }
    }

    return true;
  }

  return {
    normalizeDisabledSites: normalizeDisabledSites,
    isSiteEnabled: isSiteEnabled
  };
});
