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

    function includesWebOrigins(origins) {
      if (!Array.isArray(origins)) {
        return false;
      }

      for (let i = 0; i < origins.length; i += 1) {
        const origin = String(origins[i] || "").toLowerCase();
        if (!origin) {
          continue;
        }

        if (
          origin === "<all_urls>" ||
          origin === "*://*/*" ||
          origin.startsWith("http://") ||
          origin.startsWith("https://")
        ) {
          return true;
        }
      }

      return false;
    }

    function getAllPermissions() {
      if (typeof ext.permissions.getAll !== "function") {
        return Promise.resolve(null);
      }

      if (usePromiseApi) {
        return Promise.resolve(ext.permissions.getAll()).catch(function onError() {
          return null;
        });
      }

      return extApi
        .withOptionalCallback(function onGetAll(done) {
          return ext.permissions.getAll(done);
        })
        .catch(function onError() {
          return null;
        });
    }

    function containsOrigins(origins) {
      const details = { origins: origins };
      if (usePromiseApi) {
        return Promise.resolve(ext.permissions.contains(details)).catch(function onError() {
          return false;
        });
      }

      return extApi
        .withOptionalCallback(function onContains(done) {
          return ext.permissions.contains(details, done);
        })
        .then(function onResult(result) {
          return result === true;
        })
        .catch(function onError() {
          return false;
        });
    }

    return getAllPermissions().then(function onAllPermissions(allPermissions) {
      if (allPermissions && includesWebOrigins(allPermissions.origins)) {
        return true;
      }

      return Promise.all([
        containsOrigins(ORIGINS),
        containsOrigins(["<all_urls>"]),
        containsOrigins(["http://*/*"]),
        containsOrigins(["https://*/*"]),
        containsOrigins(["*://*/*"])
      ]).then(function onResults(results) {
        for (let i = 0; i < results.length; i += 1) {
          if (results[i] === true) {
            return true;
          }
        }

        return false;
      });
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
