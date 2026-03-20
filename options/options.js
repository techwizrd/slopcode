// @ts-check

(function initOptionsPage() {
  const extApi = globalThis.SlopcodeExtApi;
  const settingsApi = globalThis.SlopcodeSettings;
  const siteRules = globalThis.SlopcodeSiteRules;
  const uiCommon = globalThis.SlopcodeUiCommon;
  const ext = uiCommon ? uiCommon.getExt(extApi) : extApi.getExt();
  const SETTINGS_KEYS = uiCommon ? uiCommon.getSettingsKeys(settingsApi) : settingsApi.STORAGE_KEYS;

  function mustGetElement(id) {
    const element = document.getElementById(id);
    if (!element) {
      throw new Error("Missing required options element: " + id);
    }

    return element;
  }

  /** @type {HTMLInputElement} */
  const globalToggleEl = /** @type {HTMLInputElement} */ (mustGetElement("global-toggle"));
  /** @type {HTMLInputElement} */
  const edgyModeToggleEl = /** @type {HTMLInputElement} */ (mustGetElement("edgy-mode-toggle"));
  /** @type {HTMLUListElement} */
  const disabledDomainsListEl = /** @type {HTMLUListElement} */ (
    mustGetElement("disabled-domains-list")
  );
  /** @type {HTMLButtonElement} */
  const removeAllDomainsEl = /** @type {HTMLButtonElement} */ (
    mustGetElement("remove-all-domains")
  );
  /** @type {HTMLParagraphElement} */
  const disabledDomainsEmptyEl = /** @type {HTMLParagraphElement} */ (
    mustGetElement("disabled-domains-empty")
  );
  /** @type {HTMLParagraphElement} */
  const settingsFeedbackEl = /** @type {HTMLParagraphElement} */ (
    mustGetElement("settings-feedback")
  );

  /** @type {Record<string, true>} */
  let disabledSitesState = {};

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

  function setFeedback(messageKey, kind) {
    if (uiCommon) {
      uiCommon.setFeedback(settingsFeedbackEl, ext, messageKey, kind);
      return;
    }

    if (!messageKey) {
      settingsFeedbackEl.textContent = "";
      settingsFeedbackEl.removeAttribute("data-kind");
      return;
    }

    settingsFeedbackEl.textContent = i18n(messageKey);
    settingsFeedbackEl.setAttribute("data-kind", kind || "success");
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

  function normalizeSettings(raw) {
    const normalized = uiCommon
      ? uiCommon.normalizeSettings(settingsApi, siteRules, raw)
      : settingsApi.normalizeSettings(raw, siteRules);

    return {
      enabledGlobal: normalized.enabledGlobal !== false,
      edgyModeEnabled: normalized.edgyModeEnabled === true,
      disabledSites: normalized.disabledSites || {}
    };
  }

  function createDomainRow(hostname) {
    const row = document.createElement("li");
    row.className = "domain-row";

    const value = document.createElement("span");
    value.className = "domain-value";
    value.textContent = hostname;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.hostname = hostname;
    button.textContent = i18n("removeDisabledDomain");

    row.appendChild(value);
    row.appendChild(button);
    return row;
  }

  function renderDisabledDomains() {
    const domains = Object.keys(disabledSitesState).sort(function sortByName(a, b) {
      return a.localeCompare(b);
    });

    disabledDomainsListEl.textContent = "";

    for (let i = 0; i < domains.length; i += 1) {
      disabledDomainsListEl.appendChild(createDomainRow(domains[i]));
    }

    const hasDomains = domains.length > 0;
    disabledDomainsEmptyEl.hidden = hasDomains;
    disabledDomainsListEl.hidden = !hasDomains;
    removeAllDomainsEl.disabled = !hasDomains;
  }

  function loadSettings() {
    return getStorage(SETTINGS_KEYS)
      .then(function onSettings(items) {
        const normalized = normalizeSettings(items || {});
        globalToggleEl.checked = normalized.enabledGlobal === true;
        edgyModeToggleEl.checked = normalized.edgyModeEnabled === true;
        disabledSitesState = normalized.disabledSites;
        renderDisabledDomains();
      })
      .catch(function onError() {
        globalToggleEl.checked = true;
        edgyModeToggleEl.checked = false;
        disabledSitesState = {};
        renderDisabledDomains();
        setFeedback("actionFailed", "error");
      });
  }

  function onGlobalToggleChange() {
    setFeedback(null);
    const enabledGlobal = Boolean(globalToggleEl.checked);
    setStorage({ enabledGlobal: enabledGlobal })
      .then(function onSaved() {
        setFeedback("settingsSaved", "success");
      })
      .catch(function onError() {
        setFeedback("actionFailed", "error");
        return loadSettings();
      });
  }

  function onEdgyModeToggleChange() {
    setFeedback(null);
    const edgyModeEnabled = Boolean(edgyModeToggleEl.checked);
    setStorage({ edgyModeEnabled: edgyModeEnabled })
      .then(function onSaved() {
        setFeedback("settingsSaved", "success");
      })
      .catch(function onError() {
        setFeedback("actionFailed", "error");
        return loadSettings();
      });
  }

  function onDisabledDomainsClick(event) {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target || target.tagName !== "BUTTON") {
      return;
    }

    const hostname = target.dataset.hostname;
    if (!hostname || !disabledSitesState[hostname]) {
      return;
    }

    setFeedback(null);

    const nextDisabledSites = Object.assign({}, disabledSitesState);
    delete nextDisabledSites[hostname];

    setStorage({ disabledSites: nextDisabledSites })
      .then(function onSaved() {
        disabledSitesState = nextDisabledSites;
        renderDisabledDomains();
        setFeedback("disabledDomainRemoved", "success");
      })
      .catch(function onError() {
        setFeedback("actionFailed", "error");
        return loadSettings();
      });
  }

  function onRemoveAllDomainsClick() {
    if (Object.keys(disabledSitesState).length === 0) {
      return;
    }

    setFeedback(null);
    setStorage({ disabledSites: {} })
      .then(function onSaved() {
        disabledSitesState = {};
        renderDisabledDomains();
        setFeedback("allDisabledDomainsRemoved", "success");
      })
      .catch(function onError() {
        setFeedback("actionFailed", "error");
        return loadSettings();
      });
  }

  localize();
  globalToggleEl.addEventListener("change", onGlobalToggleChange);
  edgyModeToggleEl.addEventListener("change", onEdgyModeToggleChange);
  disabledDomainsListEl.addEventListener("click", onDisabledDomainsClick);
  removeAllDomainsEl.addEventListener("click", onRemoveAllDomainsClick);
  loadSettings();
})();
