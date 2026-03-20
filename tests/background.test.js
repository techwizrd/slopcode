// @ts-check

const test = require("node:test");
const assert = require("node:assert/strict");

const BACKGROUND_PATH = "../src/background.js";
const root = /** @type {any} */ (globalThis);

function tick() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function createHarness(options) {
  const listeners = {
    onInstalled: null,
    onStartup: null,
    onPermissionsAdded: null,
    onTabUpdated: null
  };

  const storage = Object.assign({}, options.storage || {});
  const createdTabs = [];
  const injectedTabs = [];

  const ext = {
    i18n: {
      getMessage() {
        return "";
      }
    },
    runtime: {
      getURL(path) {
        return `moz-extension://test/${path}`;
      },
      onInstalled: {
        addListener(fn) {
          listeners.onInstalled = fn;
        }
      },
      onStartup: {
        addListener(fn) {
          listeners.onStartup = fn;
        }
      }
    },
    contextMenus: {
      removeAll(done) {
        done();
      },
      create(_details, done) {
        done();
      },
      onClicked: {
        addListener() {}
      }
    },
    tabs: {
      query(_query, done) {
        done(options.tabs || []);
      },
      create(details, done) {
        createdTabs.push(details);
        done({ id: 999 });
      },
      onUpdated: {
        addListener(fn) {
          listeners.onTabUpdated = fn;
        }
      }
    },
    permissions: {
      contains(details, done) {
        if (typeof options.onContains === "function") {
          done(options.onContains(details));
          return;
        }

        done(options.hasAccess);
      },
      getAll(done) {
        if (typeof options.onGetAll === "function") {
          done(options.onGetAll());
          return;
        }

        done({});
      },
      onAdded: {
        addListener(fn) {
          listeners.onPermissionsAdded = fn;
        }
      }
    },
    scripting: {
      executeScript(details) {
        injectedTabs.push(details.target.tabId);
        return Promise.resolve();
      }
    }
  };

  const extApi = {
    getExt() {
      return ext;
    },
    withOptionalCallback(fn) {
      return new Promise((resolve, reject) => {
        try {
          const maybePromise = fn(resolve);
          if (maybePromise && typeof maybePromise.then === "function") {
            maybePromise.then(resolve).catch(reject);
          }
        } catch (error) {
          reject(error);
        }
      });
    },
    getStorage(keys) {
      const keyList = Array.isArray(keys) ? keys : [];
      const out = {};
      for (let i = 0; i < keyList.length; i += 1) {
        const key = keyList[i];
        if (Object.prototype.hasOwnProperty.call(storage, key)) {
          out[key] = storage[key];
        }
      }
      return Promise.resolve(out);
    },
    setStorage(values) {
      Object.assign(storage, values);
      return Promise.resolve();
    }
  };

  root.self = {
    SlopcodeExtApi: extApi,
    SlopcodeSiteRules: {
      isSiteEnabled() {
        return true;
      },
      normalizeDisabledSites(input) {
        return input && typeof input === "object" ? input : {};
      }
    },
    SlopcodeSettings: {
      STORAGE_KEYS: ["enabledGlobal", "disabledSites", "onboardingShown"],
      normalizeSettings(raw) {
        return {
          version: 1,
          enabledGlobal: raw && raw.enabledGlobal !== false,
          disabledSites: (raw && raw.disabledSites) || {},
          edgyModeEnabled: false,
          debugLocal: false
        };
      }
    }
  };
  root.chrome = ext;
  delete root.browser;

  delete require.cache[require.resolve(BACKGROUND_PATH)];
  require(BACKGROUND_PATH);

  return { listeners, storage, createdTabs, injectedTabs };
}

function cleanupGlobals() {
  delete root.self;
  delete root.chrome;
  delete root.browser;
}

test("opens onboarding on first run when web access is missing", async () => {
  const harness = createHarness({
    hasAccess: false,
    storage: {},
    tabs: []
  });

  assert.equal(typeof harness.listeners.onInstalled, "function");
  harness.listeners.onInstalled({ reason: "update" });
  await tick();
  await tick();

  assert.equal(harness.createdTabs.length, 1);
  assert.match(harness.createdTabs[0].url, /onboarding\/onboarding\.html$/);
  assert.equal(harness.storage.onboardingShown, true);
  cleanupGlobals();
});

test("skips onboarding tab when web access is already granted", async () => {
  const harness = createHarness({
    hasAccess: true,
    storage: {},
    tabs: []
  });

  harness.listeners.onInstalled({ reason: "update" });
  await tick();
  await tick();

  assert.equal(harness.createdTabs.length, 0);
  assert.equal(harness.storage.onboardingShown, true);
  cleanupGlobals();
});

test("injects scripts into open web tabs after permissions are added", async () => {
  const harness = createHarness({
    hasAccess: true,
    storage: { onboardingShown: true },
    tabs: [
      { id: 1, url: "https://example.com" },
      { id: 2, url: "about:blank" },
      { id: 3, url: "http://example.org" }
    ]
  });

  harness.listeners.onPermissionsAdded({ origins: ["https://*/*"] });
  await tick();
  await tick();

  assert.deepEqual(
    harness.injectedTabs.sort((a, b) => a - b),
    [1, 3]
  );
  cleanupGlobals();
});

test("does not open onboarding twice when install and startup fire together", async () => {
  const harness = createHarness({
    hasAccess: false,
    storage: {},
    tabs: []
  });

  harness.listeners.onInstalled({ reason: "install" });
  harness.listeners.onStartup();
  await tick();
  await tick();
  await tick();

  assert.equal(harness.createdTabs.length, 1);
  assert.equal(harness.storage.onboardingShown, true);
  cleanupGlobals();
});

test("does not reopen onboarding once onboardingShown is persisted", async () => {
  const harness = createHarness({
    hasAccess: false,
    storage: { onboardingShown: true },
    tabs: []
  });

  harness.listeners.onInstalled({ reason: "update" });
  harness.listeners.onStartup();
  await tick();
  await tick();

  assert.equal(harness.createdTabs.length, 0);
  assert.equal(harness.storage.onboardingShown, true);
  cleanupGlobals();
});

test("injects scripts when getAll reports broad web origin access", async () => {
  const harness = createHarness({
    hasAccess: false,
    onContains() {
      return false;
    },
    onGetAll() {
      return { origins: ["<all_urls>"] };
    },
    storage: { onboardingShown: true },
    tabs: [{ id: 7, url: "https://example.com" }]
  });

  harness.listeners.onStartup();
  await tick();
  await tick();

  assert.deepEqual(harness.injectedTabs, [7]);
  cleanupGlobals();
});
