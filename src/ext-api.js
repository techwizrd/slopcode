// @ts-check

(function initExtApi(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  /** @type {any} */ (root).SlopcodeExtApi = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApi() {
  /**
   * @typedef {Record<string, true>} DisabledSites
   */

  /**
   * @typedef {{ enabledGlobal?: boolean, disabledSites?: DisabledSites }} ExtensionSettings
   */

  function getExt() {
    return typeof browser !== "undefined" ? browser : chrome;
  }

  /**
   * @param {(done: (value: any) => void) => Promise<any> | any} fn
   * @returns {Promise<any>}
   */
  function withOptionalCallback(fn) {
    return new Promise(function onResolve(resolve, reject) {
      let settled = false;

      function done(value) {
        if (settled) {
          return;
        }

        settled = true;
        resolve(value);
      }

      try {
        /** @type {any} */
        const maybePromise = fn(done);
        if (maybePromise && typeof maybePromise.then === "function") {
          maybePromise.then(done).catch(reject);
        }
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * @param {string[]} keys
   * @returns {Promise<Record<string, any>>}
   */
  function getStorage(keys) {
    const ext = getExt();
    return Promise.resolve(ext.storage.local.get(keys));
  }

  /**
   * @param {ExtensionSettings} values
   * @returns {Promise<void>}
   */
  function setStorage(values) {
    const ext = getExt();
    return Promise.resolve(ext.storage.local.set(values));
  }

  /**
   * @returns {Promise<any | null>}
   */
  function queryActiveTab() {
    const ext = getExt();
    return Promise.resolve(ext.tabs.query({ active: true, currentWindow: true })).then(
      function onTabs(tabs) {
        return tabs && tabs[0] ? tabs[0] : null;
      }
    );
  }

  /**
   * @param {number} tabId
   * @param {Record<string, any>} message
   * @returns {Promise<any>}
   */
  function sendToTab(tabId, message) {
    const ext = getExt();
    return Promise.resolve(ext.tabs.sendMessage(tabId, message));
  }

  return {
    getExt: getExt,
    withOptionalCallback: withOptionalCallback,
    getStorage: getStorage,
    setStorage: setStorage,
    queryActiveTab: queryActiveTab,
    sendToTab: sendToTab
  };
});
