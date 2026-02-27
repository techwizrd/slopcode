// @ts-check

(function initContentScript() {
  /** @typedef {{ version: number, enabledGlobal: boolean, disabledSites: Record<string, true>, edgyModeEnabled: boolean, debugLocal: boolean }} NormalizedSettings */

  /**
   * @typedef {{ enabledGlobal: boolean, siteEnabled: boolean, pagePaused: boolean, replacementCount: number, edgyModeEnabled: boolean, replacementMode: string, debugLocal: boolean }} ContentState
   */

  /**
   * @typedef {{ type: "GET_PAGE_STATE" } | { type: "SET_PAGE_PAUSED", paused: boolean }} ContentMessage
   */

  const extApi = globalThis.SlopcodeExtApi;
  const settingsApi = globalThis.SlopcodeSettings;
  const contracts = globalThis.SlopcodeContracts;
  const ext = extApi ? extApi.getExt() : typeof browser !== "undefined" ? browser : chrome;
  const transform = globalThis.SlopcodeTransform;
  const contentObserver = globalThis.SlopcodeContentObserver;
  const siteRules = globalThis.SlopcodeSiteRules;
  const ALT_MODE_ID = settingsApi && settingsApi.ALT_MODE_ID ? settingsApi.ALT_MODE_ID : "cuck";
  const SETTINGS_KEYS =
    settingsApi && Array.isArray(settingsApi.STORAGE_KEYS)
      ? settingsApi.STORAGE_KEYS
      : [
          "version",
          "enabledGlobal",
          "disabledSites",
          "edgyModeEnabled",
          "dirtyModeEnabled",
          "debugLocal"
        ];
  const MESSAGE_TYPES = contracts
    ? contracts.MESSAGE_TYPES
    : { GET_PAGE_STATE: "GET_PAGE_STATE", SET_PAGE_PAUSED: "SET_PAGE_PAUSED" };

  if (!transform) {
    return;
  }

  const excludedTags = {
    SCRIPT: true,
    STYLE: true,
    NOSCRIPT: true,
    TEXTAREA: true,
    INPUT: true
  };

  /** @type {ContentState} */
  const state = {
    enabledGlobal: true,
    siteEnabled: true,
    pagePaused: false,
    replacementCount: 0,
    edgyModeEnabled: false,
    replacementMode: "slop",
    debugLocal: false
  };

  const hostname = location.hostname;
  let observer = null;
  /** @type {Set<Node>} */
  const pendingNodes = new Set();
  /** @type {WeakSet<Node>} */
  const selfUpdatedTextNodes = new WeakSet();
  /** @type {Set<Node>} */
  const mutationNodesBuffer = new Set();
  let flushScheduled = false;
  const MAX_NODES_PER_FLUSH = 250;

  function getRootNode() {
    return document.body || document.documentElement;
  }

  function enqueueNode(node) {
    if (node) {
      pendingNodes.add(node);
    }
  }

  function getStorage(keys) {
    return extApi && typeof extApi.getStorage === "function"
      ? extApi.getStorage(keys)
      : Promise.resolve(ext.storage.local.get(keys));
  }

  function debugLog(message, details) {
    if (!state.debugLocal) {
      return;
    }

    if (typeof details === "undefined") {
      console.debug("[slopcode]", message);
      return;
    }

    console.debug("[slopcode]", message, details);
  }

  function getNormalizedSettings(raw) {
    if (settingsApi && typeof settingsApi.normalizeSettings === "function") {
      return settingsApi.normalizeSettings(raw, siteRules);
    }

    const source = raw && typeof raw === "object" ? raw : {};
    const edgyModeEnabled =
      settingsApi && typeof settingsApi.isEdgyModeEnabled === "function"
        ? settingsApi.isEdgyModeEnabled(source)
        : source.edgyModeEnabled === true || source.dirtyModeEnabled === true;

    return {
      version: 1,
      enabledGlobal: source.enabledGlobal !== false,
      disabledSites:
        source.disabledSites && typeof source.disabledSites === "object"
          ? source.disabledSites
          : {},
      edgyModeEnabled,
      debugLocal: source.debugLocal === true
    };
  }

  function resolveMode(settings) {
    if (settingsApi && typeof settingsApi.resolveReplacementMode === "function") {
      return settingsApi.resolveReplacementMode(settings);
    }

    const edgyModeEnabled =
      settingsApi && typeof settingsApi.isEdgyModeEnabled === "function"
        ? settingsApi.isEdgyModeEnabled(settings || {})
        : settings && (settings.edgyModeEnabled === true || settings.dirtyModeEnabled === true);
    return edgyModeEnabled ? ALT_MODE_ID : "slop";
  }

  function isEditableElement(element) {
    return Boolean(element && element.isContentEditable);
  }

  function isNodeEditable(node) {
    return isEditableElement(node && node.parentElement);
  }

  function shouldSkipElement(element) {
    if (!element) {
      return false;
    }

    return excludedTags[element.tagName] || isEditableElement(element);
  }

  function isEligibleTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE) {
      return false;
    }

    const value = node.nodeValue;
    if (!value || !transform.shouldCheckText(value)) {
      return false;
    }

    const parent = node.parentElement;
    if (!parent) {
      return false;
    }

    if (excludedTags[parent.tagName]) {
      return false;
    }

    if (isNodeEditable(node)) {
      return false;
    }

    return true;
  }

  function processTextNode(node) {
    if (!isEligibleTextNode(node)) {
      return;
    }

    const original = node.nodeValue;
    const mode = state.replacementMode;
    const result = transform.replaceText(original, mode);

    if (result.count > 0 && result.text !== original) {
      selfUpdatedTextNodes.add(node);
      node.nodeValue = result.text;
      state.replacementCount += result.count;
    }
  }

  function walkAndProcess(rootNode) {
    if (!rootNode) {
      return;
    }

    if (rootNode.nodeType === Node.TEXT_NODE) {
      processTextNode(rootNode);
      return;
    }

    const stack = [rootNode];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) {
        continue;
      }

      if (node.nodeType === Node.TEXT_NODE) {
        processTextNode(node);
        continue;
      }

      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
        continue;
      }

      if (node.nodeType === Node.ELEMENT_NODE && shouldSkipElement(node)) {
        continue;
      }

      for (let i = node.childNodes.length - 1; i >= 0; i -= 1) {
        stack.push(node.childNodes[i]);
      }
    }
  }

  function flushPendingNodes(deadline) {
    flushScheduled = false;
    let processed = 0;

    while (pendingNodes.size > 0 && processed < MAX_NODES_PER_FLUSH) {
      if (
        deadline &&
        typeof deadline.timeRemaining === "function" &&
        deadline.timeRemaining() <= 1
      ) {
        break;
      }

      const next = pendingNodes.values().next();
      if (next.done) {
        break;
      }

      pendingNodes.delete(next.value);
      walkAndProcess(next.value);
      processed += 1;
    }

    if (pendingNodes.size > 0) {
      scheduleFlush();
    }
  }

  function scheduleFlush() {
    if (flushScheduled) {
      return;
    }

    flushScheduled = true;
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(flushPendingNodes, { timeout: 250 });
      return;
    }

    setTimeout(function onTimeout() {
      flushPendingNodes();
    }, 0);
  }

  function effectiveEnabled() {
    return state.enabledGlobal && state.siteEnabled && !state.pagePaused;
  }

  function collectMutationNodes(mutations) {
    if (contentObserver && typeof contentObserver.collectMutationNodes === "function") {
      return contentObserver.collectMutationNodes(
        mutations,
        {
          selfUpdatedTextNodes,
          shouldCheckText: transform.shouldCheckText
        },
        mutationNodesBuffer
      );
    }

    mutationNodesBuffer.clear();
    for (let i = 0; i < mutations.length; i += 1) {
      const mutation = mutations[i];

      if (mutation.type === "characterData") {
        if (!mutation.target || mutation.target.nodeType !== Node.TEXT_NODE) {
          continue;
        }

        if (selfUpdatedTextNodes.has(mutation.target)) {
          selfUpdatedTextNodes.delete(mutation.target);
          continue;
        }

        if (transform.shouldCheckText(String(mutation.target.nodeValue || ""))) {
          mutationNodesBuffer.add(mutation.target);
        }
        continue;
      }

      for (let j = 0; j < mutation.addedNodes.length; j += 1) {
        const node = mutation.addedNodes[j];
        if (
          node &&
          (node.nodeType === Node.TEXT_NODE ||
            node.nodeType === Node.ELEMENT_NODE ||
            node.nodeType === Node.DOCUMENT_FRAGMENT_NODE)
        ) {
          mutationNodesBuffer.add(node);
        }
      }
    }

    return mutationNodesBuffer;
  }

  function connectObserver() {
    if (observer) {
      return;
    }

    observer = new MutationObserver(function onMutations(mutations) {
      if (!effectiveEnabled()) {
        return;
      }

      const nodes = collectMutationNodes(mutations);

      nodes.forEach(function onNode(node) {
        enqueueNode(node);
      });

      if (pendingNodes.size > 0) {
        scheduleFlush();
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function disconnectObserver() {
    if (!observer) {
      return;
    }

    observer.disconnect();
    observer = null;
    pendingNodes.clear();
  }

  function applyRunState() {
    const rootNode = getRootNode();
    if (effectiveEnabled()) {
      walkAndProcess(rootNode);
      connectObserver();
      return;
    }

    disconnectObserver();
  }

  function computeSiteEnabled(disabledSites) {
    if (siteRules && typeof siteRules.isSiteEnabled === "function") {
      return siteRules.isSiteEnabled(hostname, disabledSites);
    }

    if (!hostname) {
      return true;
    }

    return !(disabledSites && disabledSites[hostname]);
  }

  function applySettings(normalized) {
    const previousMode = state.replacementMode;

    state.enabledGlobal = normalized.enabledGlobal;
    state.siteEnabled = computeSiteEnabled(normalized.disabledSites);
    state.edgyModeEnabled = normalized.edgyModeEnabled;
    state.replacementMode = resolveMode(normalized);
    state.debugLocal = normalized.debugLocal;

    if (previousMode !== state.replacementMode) {
      debugLog("replacement mode changed", { from: previousMode, to: state.replacementMode });
      enqueueNode(getRootNode());
      scheduleFlush();
    }

    applyRunState();
  }

  function loadSettings() {
    return getStorage(SETTINGS_KEYS)
      .then(function onSettings(items) {
        applySettings(getNormalizedSettings(items));
      })
      .catch(function onError(error) {
        debugLog("failed loading settings, using defaults", error && error.message);
        applySettings(getNormalizedSettings({}));
      });
  }

  function onStorageChanged(changes, areaName) {
    if (areaName !== "local") {
      return;
    }

    if (
      !changes.enabledGlobal &&
      !changes.disabledSites &&
      !changes.edgyModeEnabled &&
      !changes.dirtyModeEnabled &&
      !changes.debugLocal
    ) {
      return;
    }

    loadSettings();
  }

  function onMessage(message, _sender, sendResponse) {
    /** @type {ContentMessage} */
    const typedMessage = message;

    if (!typedMessage || !typedMessage.type) {
      return false;
    }

    if (typedMessage.type === MESSAGE_TYPES.GET_PAGE_STATE) {
      sendResponse({
        hostname: hostname,
        replacementCount: state.replacementCount,
        pagePaused: state.pagePaused,
        enabled: effectiveEnabled()
      });
      return true;
    }

    if (typedMessage.type === MESSAGE_TYPES.SET_PAGE_PAUSED) {
      const paused = "paused" in typedMessage ? typedMessage.paused : false;
      state.pagePaused = Boolean(paused);
      applyRunState();
      sendResponse({ ok: true, pagePaused: state.pagePaused, enabled: effectiveEnabled() });
      return true;
    }

    return false;
  }

  ext.runtime.onMessage.addListener(onMessage);
  ext.storage.onChanged.addListener(onStorageChanged);
  loadSettings();
})();
