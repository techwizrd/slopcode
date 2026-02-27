// @ts-check

(function initContracts(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  /** @type {any} */ (root).SlopcodeContracts = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApi() {
  const MESSAGE_TYPES = Object.freeze({
    GET_PAGE_STATE: "GET_PAGE_STATE",
    SET_PAGE_PAUSED: "SET_PAGE_PAUSED"
  });

  return {
    MESSAGE_TYPES
  };
});
