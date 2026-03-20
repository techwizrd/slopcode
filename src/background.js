// @ts-check

if (typeof importScripts === "function") {
  importScripts("ext-api.js", "site-rules.js", "settings.js");
}
const extApi = self.SlopcodeExtApi;
const siteRules = self.SlopcodeSiteRules;
const settingsApi = self.SlopcodeSettings;

const ext = extApi.getExt();
const usePromiseApi = typeof browser !== "undefined" && ext === browser;
const MENU_ID = "toggle-site";
const WEB_ORIGINS = ["http://*/*", "https://*/*"];
const ONBOARDING_SHOWN_KEY = "onboardingShown";
let onboardingCheckPromise = null;
const CONTENT_SCRIPT_FILES = [
  "src/ext-api.js",
  "src/site-rules.js",
  "src/settings.js",
  "src/contracts.js",
  "src/transform.js",
  "src/content-observer.js",
  "src/content.js"
];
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

/** @typedef {{ version: number, enabledGlobal: boolean, disabledSites: Record<string, true>, edgyModeEnabled: boolean, debugLocal: boolean }} NormalizedSettings */

function getNormalizedSettings() {
  return extApi.getStorage(SETTINGS_KEYS).then(function onSettings(items) {
    return settingsApi.normalizeSettings(items, siteRules);
  });
}

function removeAllMenus() {
  return extApi
    .withOptionalCallback(function onRemove(done) {
      return ext.contextMenus.removeAll(done);
    })
    .catch(function onError() {
      return undefined;
    });
}

function createMenu(details) {
  return extApi
    .withOptionalCallback(function onCreate(done) {
      return ext.contextMenus.create(details, done);
    })
    .catch(function onError() {
      return undefined;
    });
}

function parseHostname(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.hostname;
  } catch (_error) {
    return "";
  }
}

function ensureDefaults() {
  return getNormalizedSettings().then(function onSettings(normalized) {
    return extApi.setStorage(normalized);
  });
}

function queryTabs(queryInfo) {
  if (usePromiseApi) {
    return Promise.resolve(ext.tabs.query(queryInfo));
  }

  return extApi.withOptionalCallback(function onQuery(done) {
    return ext.tabs.query(queryInfo, done);
  });
}

function createTab(details) {
  if (usePromiseApi) {
    return Promise.resolve(ext.tabs.create(details));
  }

  return extApi.withOptionalCallback(function onCreate(done) {
    return ext.tabs.create(details, done);
  });
}

function containsPermissions(details) {
  if (!ext.permissions || typeof ext.permissions.contains !== "function") {
    return Promise.resolve(true);
  }

  if (usePromiseApi) {
    return Promise.resolve(ext.permissions.contains(details));
  }

  return extApi.withOptionalCallback(function onContains(done) {
    return ext.permissions.contains(details, done);
  });
}

function getAllPermissions() {
  if (!ext.permissions || typeof ext.permissions.getAll !== "function") {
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

function isSupportedPageUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (_error) {
    return false;
  }
}

function hasWebAccess() {
  return getAllPermissions()
    .then(function onPermissions(allPermissions) {
      if (allPermissions && includesWebOrigins(allPermissions.origins)) {
        return true;
      }

      return Promise.all([
        containsPermissions({ origins: WEB_ORIGINS }),
        containsPermissions({ origins: ["<all_urls>"] }),
        containsPermissions({ origins: ["http://*/*"] }),
        containsPermissions({ origins: ["https://*/*"] }),
        containsPermissions({ origins: ["*://*/*"] })
      ]).then(function onResults(results) {
        for (let i = 0; i < results.length; i += 1) {
          if (results[i] === true) {
            return true;
          }
        }

        return false;
      });
    })
    .catch(function onError() {
      return false;
    });
}

function executeContentScripts(tabId) {
  if (ext.scripting && typeof ext.scripting.executeScript === "function") {
    return Promise.resolve(
      ext.scripting.executeScript({
        target: { tabId: tabId, allFrames: true },
        files: CONTENT_SCRIPT_FILES
      })
    );
  }

  if (ext.tabs && typeof ext.tabs.executeScript === "function") {
    let chain = Promise.resolve();
    for (let i = 0; i < CONTENT_SCRIPT_FILES.length; i += 1) {
      const file = CONTENT_SCRIPT_FILES[i];
      chain = chain.then(function onNext() {
        return Promise.resolve(
          ext.tabs.executeScript(tabId, {
            file: file,
            runAt: "document_idle",
            allFrames: true
          })
        );
      });
    }
    return chain;
  }

  return Promise.resolve();
}

function injectScriptsIntoTab(tabId) {
  return executeContentScripts(tabId).catch(function onError() {
    return undefined;
  });
}

function maybeInjectForTab(tab) {
  const tabId = tab && typeof tab.id === "number" ? tab.id : null;
  if (tabId === null || !isSupportedPageUrl(tab && tab.url)) {
    return Promise.resolve();
  }

  return hasWebAccess().then(function onHasAccess(granted) {
    if (!granted) {
      return undefined;
    }

    return injectScriptsIntoTab(tabId);
  });
}

function injectIntoOpenTabs() {
  return queryTabs({})
    .then(function onTabs(tabs) {
      const list = Array.isArray(tabs) ? tabs : [];
      return Promise.all(
        list.map(function onTab(tab) {
          return maybeInjectForTab(tab);
        })
      );
    })
    .catch(function onError() {
      return undefined;
    });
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
      WEB_ORIGINS.indexOf(origin) >= 0 ||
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

function createContextMenu() {
  const title = ext.i18n.getMessage("contextToggleSite") || "Toggle Slopcode on this site";
  return removeAllMenus().then(function onRemoved() {
    return createMenu({
      id: MENU_ID,
      title,
      contexts: ["page"]
    });
  });
}

function openOnboardingPage() {
  const url = ext.runtime.getURL("onboarding/onboarding.html");
  return createTab({ url: url }).catch(function onError() {
    return undefined;
  });
}

function maybeOpenOnboarding() {
  if (onboardingCheckPromise) {
    return onboardingCheckPromise;
  }

  onboardingCheckPromise = extApi
    .getStorage([ONBOARDING_SHOWN_KEY])
    .then(function onItems(items) {
      if (items && items[ONBOARDING_SHOWN_KEY] === true) {
        return undefined;
      }

      return hasWebAccess().then(function onHasAccess(granted) {
        if (granted) {
          return extApi.setStorage({ onboardingShown: true });
        }

        return openOnboardingPage().then(function onOpened() {
          return extApi.setStorage({ onboardingShown: true });
        });
      });
    })
    .catch(function onError() {
      return undefined;
    })
    .finally(function onFinally() {
      onboardingCheckPromise = null;
    });

  return onboardingCheckPromise;
}

function toggleSiteForTab(tab) {
  const hostname = parseHostname(tab && tab.url).toLowerCase();
  if (!hostname) {
    return Promise.resolve();
  }

  return extApi.getStorage(["disabledSites"]).then(function onResult(items) {
    /** @type {NormalizedSettings} */
    const settings = settingsApi.normalizeSettings(items, siteRules);
    const disabledSites = Object.assign({}, settings.disabledSites || {});
    if (disabledSites[hostname]) {
      delete disabledSites[hostname];
    } else {
      disabledSites[hostname] = true;
    }

    return extApi.setStorage({ disabledSites: disabledSites });
  });
}

function initializeExtension() {
  ensureDefaults().then(createContextMenu);
  injectIntoOpenTabs();
  maybeOpenOnboarding();
}

function onInstalled(_details) {
  initializeExtension();
}

function onContextMenuClick(info, tab) {
  if (!info || info.menuItemId !== MENU_ID) {
    return;
  }

  toggleSiteForTab(tab);
}

function onTabUpdated(_tabId, changeInfo, tab) {
  if (!changeInfo || changeInfo.status !== "complete") {
    return;
  }

  maybeInjectForTab(tab);
}

function onPermissionsAdded(permissions) {
  if (!permissions || !includesWebOrigins(permissions.origins)) {
    return;
  }

  injectIntoOpenTabs();
}

ext.runtime.onInstalled.addListener(onInstalled);
ext.runtime.onStartup.addListener(initializeExtension);
ext.contextMenus.onClicked.addListener(onContextMenuClick);
ext.tabs.onUpdated.addListener(onTabUpdated);
if (ext.permissions && ext.permissions.onAdded) {
  ext.permissions.onAdded.addListener(onPermissionsAdded);
}
