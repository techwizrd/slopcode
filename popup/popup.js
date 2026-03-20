// @ts-check

(function initPopup() {
  /**
   * @typedef {{ version: number, enabledGlobal: boolean, disabledSites: Record<string, true>, edgyModeEnabled: boolean, debugLocal: boolean }} NormalizedSettings
   */

  /**
   * @typedef {{ hostname?: string, pagePaused?: boolean, enabled?: boolean, replacementCount?: number }} PageState
   */

  /**
   * @typedef {{ tabId: number | null, hostname: string, enabledGlobal: boolean, disabledSites: Record<string, true>, siteEnabled: boolean, pagePaused: boolean, replacementCount: number, pageEnabled: boolean }} PopupState
   */

  const extApi = globalThis.SlopcodeExtApi;
  const uiCommon = globalThis.SlopcodeUiCommon;
  const ext = uiCommon ? uiCommon.getExt(extApi) : extApi.getExt();
  const siteRules = globalThis.SlopcodeSiteRules;
  const settingsApi = globalThis.SlopcodeSettings;
  const contracts = globalThis.SlopcodeContracts;
  const SETTINGS_KEYS = uiCommon ? uiCommon.getSettingsKeys(settingsApi) : settingsApi.STORAGE_KEYS;
  const EXPORT_KEYS = ["enabledGlobal", "disabledSites", "edgyModeEnabled", "dirtyModeEnabled"];
  const MESSAGE_TYPES = contracts
    ? contracts.MESSAGE_TYPES
    : { GET_PAGE_STATE: "GET_PAGE_STATE", SET_PAGE_PAUSED: "SET_PAGE_PAUSED" };

  function mustGetElement(id) {
    const element = document.getElementById(id);
    if (!element) {
      throw new Error("Missing required popup element: " + id);
    }

    return element;
  }

  /** @type {HTMLInputElement} */
  const globalToggleEl = /** @type {HTMLInputElement} */ (mustGetElement("global-toggle"));
  /** @type {HTMLInputElement} */
  const siteToggleEl = /** @type {HTMLInputElement} */ (mustGetElement("site-toggle"));
  /** @type {HTMLSpanElement} */
  const siteToggleLabelEl = /** @type {HTMLSpanElement} */ (mustGetElement("site-toggle-label"));
  /** @type {HTMLButtonElement} */
  const pauseButtonEl = /** @type {HTMLButtonElement} */ (mustGetElement("pause-button"));
  /** @type {HTMLSpanElement} */
  const statusValueEl = /** @type {HTMLSpanElement} */ (mustGetElement("status-value"));
  /** @type {HTMLSpanElement} */
  const replacementsValueEl = /** @type {HTMLSpanElement} */ (mustGetElement("replacements-value"));
  /** @type {HTMLButtonElement} */
  const openSettingsEl = /** @type {HTMLButtonElement} */ (mustGetElement("open-settings"));
  /** @type {HTMLButtonElement} */
  const exportSettingsEl = /** @type {HTMLButtonElement} */ (mustGetElement("export-settings"));
  /** @type {HTMLButtonElement} */
  const importSettingsEl = /** @type {HTMLButtonElement} */ (mustGetElement("import-settings"));
  /** @type {HTMLInputElement} */
  const importFileEl = /** @type {HTMLInputElement} */ (mustGetElement("import-file"));
  /** @type {HTMLParagraphElement} */
  const settingsFeedbackEl = /** @type {HTMLParagraphElement} */ (
    mustGetElement("settings-feedback")
  );

  const els = {
    globalToggle: globalToggleEl,
    siteToggle: siteToggleEl,
    siteToggleLabel: siteToggleLabelEl,
    pauseButton: pauseButtonEl,
    statusValue: statusValueEl,
    replacementsValue: replacementsValueEl,
    openSettings: openSettingsEl,
    exportSettings: exportSettingsEl,
    importSettings: importSettingsEl,
    importFile: importFileEl,
    settingsFeedback: settingsFeedbackEl
  };

  let stateRequestId = 0;

  /** @type {PopupState} */
  const popupState = {
    tabId: null,
    hostname: "",
    enabledGlobal: true,
    disabledSites: {},
    siteEnabled: true,
    pagePaused: false,
    replacementCount: 0,
    pageEnabled: true
  };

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

  function getStorage(keys) {
    return uiCommon
      ? uiCommon.getStorage(extApi, ext, keys)
      : Promise.resolve(ext.storage.local.get(keys));
  }

  function setStorage(values) {
    return uiCommon
      ? uiCommon.setStorage(extApi, ext, values)
      : Promise.resolve(ext.storage.local.set(values));
  }

  function queryActiveTab() {
    if (extApi && typeof extApi.queryActiveTab === "function") {
      return extApi.queryActiveTab();
    }

    return Promise.resolve(ext.tabs.query({ active: true, currentWindow: true })).then(
      function onTabs(tabs) {
        return tabs && tabs[0] ? tabs[0] : null;
      }
    );
  }

  function sendToTab(tabId, message) {
    if (extApi && typeof extApi.sendToTab === "function") {
      return extApi.sendToTab(tabId, message);
    }

    return Promise.resolve(ext.tabs.sendMessage(tabId, message));
  }

  function parseHostname(url) {
    try {
      return new URL(url).hostname;
    } catch (_error) {
      return "";
    }
  }

  function normalizeSettings(raw) {
    return uiCommon
      ? uiCommon.normalizeSettings(settingsApi, siteRules, raw)
      : settingsApi.normalizeSettings(raw, siteRules);
  }

  function persistAndRefresh(operation, successMessageKey) {
    setFeedback(null);
    return operation()
      .then(function onSaved() {
        setFeedback(successMessageKey || "settingsSaved", "success");
        return initializeState();
      })
      .catch(function onError() {
        setFeedback("actionFailed", "error");
        return initializeState();
      });
  }

  function setFeedback(messageKey, kind) {
    if (uiCommon) {
      uiCommon.setFeedback(els.settingsFeedback, ext, messageKey, kind);
      return;
    }

    if (!messageKey) {
      els.settingsFeedback.textContent = "";
      els.settingsFeedback.removeAttribute("data-kind");
      return;
    }

    els.settingsFeedback.textContent = i18n(messageKey);
    els.settingsFeedback.setAttribute("data-kind", kind || "success");
  }

  function siteEnabledForHost(disabledSites, hostname) {
    if (siteRules && typeof siteRules.isSiteEnabled === "function") {
      return siteRules.isSiteEnabled(hostname, disabledSites);
    }

    if (!hostname) {
      return true;
    }

    return !(disabledSites && disabledSites[hostname]);
  }

  function renderState() {
    els.globalToggle.checked = popupState.enabledGlobal;
    els.siteToggle.checked = popupState.siteEnabled;
    els.siteToggle.disabled = !popupState.hostname;

    const siteName = popupState.hostname || i18n("siteUnknown");
    els.siteToggleLabel.textContent = i18n("siteToggle") + " (" + siteName + ")";

    els.replacementsValue.textContent = String(popupState.replacementCount);

    if (popupState.pagePaused) {
      els.statusValue.textContent = i18n("statusPaused");
      els.pauseButton.textContent = i18n("resumePage");
    } else if (popupState.pageEnabled) {
      els.statusValue.textContent = i18n("statusEnabled");
      els.pauseButton.textContent = i18n("pausePage");
    } else {
      els.statusValue.textContent = i18n("statusDisabled");
      els.pauseButton.textContent = i18n("pausePage");
    }

    els.pauseButton.disabled = popupState.tabId === null;
  }

  function refreshFromPageState(requestId) {
    if (popupState.tabId === null) {
      return Promise.resolve();
    }

    return sendToTab(popupState.tabId, { type: MESSAGE_TYPES.GET_PAGE_STATE })
      .then(function onPageState(result) {
        /** @type {PageState} */
        const pageState = result || {};

        if (requestId !== stateRequestId || !result) {
          return;
        }

        if (!popupState.hostname && typeof pageState.hostname === "string") {
          popupState.hostname = pageState.hostname;
          popupState.siteEnabled = siteEnabledForHost(
            popupState.disabledSites,
            popupState.hostname
          );
        }

        popupState.pagePaused = Boolean(pageState.pagePaused);
        popupState.pageEnabled = Boolean(pageState.enabled);
        popupState.replacementCount = Number(pageState.replacementCount || 0);
      })
      .catch(function onError() {
        if (requestId !== stateRequestId) {
          return;
        }

        popupState.pagePaused = false;
        popupState.pageEnabled = false;
        setFeedback("restrictedTab", "error");
      });
  }

  function initializeState() {
    const requestId = stateRequestId + 1;
    stateRequestId = requestId;

    return Promise.all([queryActiveTab(), getStorage(SETTINGS_KEYS)])
      .then(function onData(data) {
        if (requestId !== stateRequestId) {
          return Promise.resolve();
        }

        const tab = data[0];
        /** @type {NormalizedSettings} */
        const settings = normalizeSettings(data[1] || {});

        popupState.tabId = tab ? tab.id : null;
        popupState.hostname = parseHostname(tab && tab.url ? tab.url : "");
        popupState.enabledGlobal = settings.enabledGlobal !== false;
        popupState.disabledSites = settings.disabledSites || {};
        popupState.siteEnabled = siteEnabledForHost(popupState.disabledSites, popupState.hostname);

        return refreshFromPageState(requestId);
      })
      .catch(function onError() {
        if (requestId !== stateRequestId) {
          return;
        }

        popupState.tabId = null;
        popupState.hostname = "";
        popupState.disabledSites = {};
        popupState.siteEnabled = true;
        popupState.pageEnabled = false;
      })
      .finally(function finish() {
        if (requestId === stateRequestId) {
          renderState();
        }
      });
  }

  function onGlobalToggleChange() {
    popupState.enabledGlobal = Boolean(els.globalToggle.checked);
    persistAndRefresh(function saveGlobalToggle() {
      return setStorage({ enabledGlobal: popupState.enabledGlobal });
    });
  }

  function onSiteToggleChange() {
    if (!popupState.hostname) {
      return;
    }

    persistAndRefresh(function saveSiteToggle() {
      return getStorage(["disabledSites"]).then(function onSettings(settings) {
        const normalized = normalizeSettings(settings || {});
        const disabledSites = Object.assign({}, normalized.disabledSites || {});
        if (els.siteToggle.checked) {
          delete disabledSites[popupState.hostname];
        } else {
          disabledSites[popupState.hostname] = true;
        }

        popupState.siteEnabled = Boolean(els.siteToggle.checked);
        return setStorage({ disabledSites: disabledSites });
      });
    });
  }

  function onOpenSettingsClick() {
    if (els.openSettings.hidden) {
      return;
    }

    if (ext.runtime && typeof ext.runtime.openOptionsPage === "function") {
      ext.runtime.openOptionsPage();
    }
  }

  function isAndroidFirefoxFromUserAgent() {
    const ua =
      typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
        ? navigator.userAgent.toLowerCase()
        : "";

    if (!ua.includes("android")) {
      return false;
    }

    return ua.includes("firefox") || ua.includes("fenix");
  }

  function hideOpenSettingsIfAndroid() {
    if (isAndroidFirefoxFromUserAgent()) {
      els.openSettings.hidden = true;
      return Promise.resolve();
    }

    if (!ext.runtime || typeof ext.runtime.getPlatformInfo !== "function") {
      return Promise.resolve();
    }

    if (!extApi || typeof extApi.withOptionalCallback !== "function") {
      return Promise.resolve();
    }

    return extApi
      .withOptionalCallback(function onPlatform(done) {
        return ext.runtime.getPlatformInfo(done);
      })
      .then(function onInfo(info) {
        const os = info && typeof info.os === "string" ? info.os.toLowerCase() : "";
        if (os === "android") {
          els.openSettings.hidden = true;
        }
      })
      .catch(function onError() {
        // Keep button visible when platform detection is unavailable.
      });
  }

  function onPauseClick() {
    if (popupState.tabId === null) {
      return;
    }

    const nextPaused = !popupState.pagePaused;
    sendToTab(popupState.tabId, { type: MESSAGE_TYPES.SET_PAGE_PAUSED, paused: nextPaused })
      .then(function onResult(result) {
        popupState.pagePaused = Boolean(result && result.pagePaused);
        popupState.pageEnabled = Boolean(result && result.enabled);
      })
      .catch(function onError() {
        popupState.pagePaused = false;
        setFeedback("actionFailed", "error");
      })
      .finally(renderState);
  }

  function downloadSettings(settings) {
    const normalized = normalizeSettings(settings);
    const payload = {
      version: normalized.version,
      exportedAt: new Date().toISOString(),
      enabledGlobal: normalized.enabledGlobal,
      disabledSites: normalized.disabledSites,
      edgyModeEnabled: normalized.edgyModeEnabled,
      debugLocal: normalized.debugLocal
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "slopcode-settings.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function onExportClick() {
    getStorage(EXPORT_KEYS)
      .then(downloadSettings)
      .then(function onDone() {
        setFeedback("settingsSaved", "success");
      })
      .catch(function onError() {
        setFeedback("actionFailed", "error");
      });
  }

  /**
   * @param {Record<string, any>} raw
   * @returns {NormalizedSettings}
   */
  function normalizeImportedSettings(raw) {
    if (!raw || typeof raw !== "object") {
      throw new Error("Invalid settings file");
    }

    return normalizeSettings(raw);
  }

  function onImportFileChange() {
    const file = els.importFile.files && els.importFile.files[0];
    if (!file) {
      return;
    }

    file
      .text()
      .then(function parse(text) {
        /** @type {Record<string, any>} */
        const parsed = JSON.parse(text);
        return normalizeImportedSettings(parsed);
      })
      .then(function apply(settings) {
        return setStorage(settings);
      })
      .then(function onImported() {
        setFeedback("importSuccess", "success");
        return initializeState();
      })
      .catch(function onError() {
        setFeedback("importFailed", "error");
      })
      .finally(function reset() {
        els.importFile.value = "";
      });
  }

  function bindEvents() {
    els.globalToggle.addEventListener("change", onGlobalToggleChange);
    els.siteToggle.addEventListener("change", onSiteToggleChange);
    els.pauseButton.addEventListener("click", onPauseClick);
    if (!els.openSettings.hidden) {
      els.openSettings.addEventListener("click", onOpenSettingsClick);
    }
    els.exportSettings.addEventListener("click", onExportClick);
    els.importSettings.addEventListener("click", function openPicker() {
      els.importFile.click();
    });
    els.importFile.addEventListener("change", onImportFileChange);
  }

  localize();
  hideOpenSettingsIfAndroid().finally(function afterSettingsVisibility() {
    bindEvents();
    initializeState();
  });
})();
