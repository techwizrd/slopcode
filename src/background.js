// @ts-check

if (typeof importScripts === "function") {
  importScripts("ext-api.js", "site-rules.js", "settings.js");
}
const extApi = self.SlopcodeExtApi;
const siteRules = self.SlopcodeSiteRules;
const settingsApi = self.SlopcodeSettings;

const ext = extApi.getExt();
const MENU_ID = "toggle-site";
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

function onInstalled() {
  ensureDefaults().then(createContextMenu);
}

function onContextMenuClick(info, tab) {
  if (!info || info.menuItemId !== MENU_ID) {
    return;
  }

  toggleSiteForTab(tab);
}

ext.runtime.onInstalled.addListener(onInstalled);
ext.runtime.onStartup.addListener(onInstalled);
ext.contextMenus.onClicked.addListener(onContextMenuClick);
