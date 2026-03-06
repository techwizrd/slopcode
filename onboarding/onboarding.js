// @ts-check

(function initOnboarding() {
  const extApi = globalThis.SlopcodeExtApi;
  const uiCommon = globalThis.SlopcodeUiCommon;
  const ext = uiCommon ? uiCommon.getExt(extApi) : extApi.getExt();
  const usePromiseApi = typeof browser !== "undefined" && ext === browser;
  const ORIGINS = ["http://*/*", "https://*/*"];

  function i18n(key) {
    return uiCommon ? uiCommon.i18n(ext, key) : key;
  }

  function localize() {
    if (uiCommon) {
      uiCommon.localizeDocument(ext, document);
      return;
    }

    const nodes = document.querySelectorAll("[data-i18n]");
    for (let i = 0; i < nodes.length; i += 1) {
      const key = nodes[i].getAttribute("data-i18n");
      nodes[i].textContent = i18n(key);
    }
  }

  function mustGetElement(id) {
    const element = document.getElementById(id);
    if (!element) {
      throw new Error("Missing required onboarding element: " + id);
    }

    return element;
  }

  /** @type {HTMLButtonElement} */
  const grantButton = /** @type {HTMLButtonElement} */ (mustGetElement("grant-access"));
  /** @type {HTMLParagraphElement} */
  const statusEl = /** @type {HTMLParagraphElement} */ (mustGetElement("permission-status"));

  function setStatus(messageKey, kind) {
    if (!messageKey) {
      statusEl.textContent = "";
      statusEl.removeAttribute("data-kind");
      return;
    }

    statusEl.textContent = i18n(messageKey);
    statusEl.setAttribute("data-kind", kind || "success");
  }

  function hasWebAccess() {
    if (!ext.permissions || typeof ext.permissions.contains !== "function") {
      return Promise.resolve(true);
    }

    const containsCall = usePromiseApi
      ? Promise.resolve(ext.permissions.contains({ origins: ORIGINS }))
      : extApi.withOptionalCallback(function onContains(done) {
          return ext.permissions.contains({ origins: ORIGINS }, done);
        });

    return containsCall.then(function onResult(result) {
      return result === true;
    });
  }

  function requestWebAccess() {
    if (!ext.permissions || typeof ext.permissions.request !== "function") {
      return Promise.resolve(false);
    }

    const requestCall = usePromiseApi
      ? Promise.resolve(ext.permissions.request({ origins: ORIGINS }))
      : extApi.withOptionalCallback(function onRequest(done) {
          return ext.permissions.request({ origins: ORIGINS }, done);
        });

    return requestCall.then(function onResult(result) {
      return result === true;
    });
  }

  function updateUi() {
    return hasWebAccess()
      .then(function onHasAccess(hasAccess) {
        if (hasAccess) {
          grantButton.disabled = true;
          setStatus("onboardingGranted", "success");
          return;
        }

        grantButton.disabled = false;
        setStatus("onboardingPending", "error");
      })
      .catch(function onError() {
        grantButton.disabled = true;
        setStatus("actionFailed", "error");
      });
  }

  function onGrantClick() {
    setStatus(null);
    requestWebAccess()
      .then(function onRequested(granted) {
        if (granted) {
          setStatus("onboardingGranted", "success");
        } else {
          setStatus("onboardingDenied", "error");
        }
        return updateUi();
      })
      .catch(function onError() {
        setStatus("actionFailed", "error");
      });
  }

  localize();
  grantButton.addEventListener("click", onGrantClick);
  updateUi();
})();
