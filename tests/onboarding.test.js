// @ts-check

const test = require("node:test");
const assert = require("node:assert/strict");

const ONBOARDING_PATH = "../onboarding/onboarding.js";
const root = /** @type {any} */ (globalThis);

function tick() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function createElement() {
  const listeners = {};
  const attrs = {};

  return {
    textContent: "",
    disabled: false,
    setAttribute(name, value) {
      attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete attrs[name];
    },
    getAttribute(name) {
      return attrs[name] || null;
    },
    addEventListener(type, handler) {
      listeners[type] = handler;
    },
    click() {
      if (listeners.click) {
        listeners.click();
      }
    }
  };
}

function installOnboardingWithGlobals(config) {
  const grantButton = createElement();
  const statusEl = createElement();
  const elements = {
    "grant-access": grantButton,
    "permission-status": statusEl
  };

  root.document = {
    getElementById(id) {
      return elements[id] || null;
    },
    querySelectorAll() {
      return /** @type {any} */ ([]);
    }
  };

  const ext = {
    permissions: config.permissions,
    i18n: {
      getMessage(key) {
        return key;
      }
    }
  };

  if (config.browserApi) {
    root.browser = ext;
  } else {
    root.chrome = ext;
  }

  root.SlopcodeExtApi = {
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
    }
  };

  delete require.cache[require.resolve(ONBOARDING_PATH)];
  require(ONBOARDING_PATH);

  return { grantButton, statusEl };
}

function cleanupGlobals() {
  delete root.document;
  delete root.browser;
  delete root.chrome;
  delete root.SlopcodeExtApi;
  delete root.SlopcodeUiCommon;
}

test("onboarding requests web access via Firefox promise APIs", async () => {
  let hasAccess = false;
  let requestCalls = 0;

  const { grantButton, statusEl } = installOnboardingWithGlobals({
    browserApi: true,
    permissions: {
      contains() {
        return Promise.resolve(hasAccess);
      },
      request() {
        requestCalls += 1;
        hasAccess = true;
        return Promise.resolve(true);
      }
    }
  });

  await tick();
  assert.equal(grantButton.disabled, false);
  assert.equal(statusEl.textContent, "onboardingPending");

  grantButton.click();
  await tick();
  await tick();

  assert.equal(requestCalls, 1);
  assert.equal(grantButton.disabled, true);
  assert.equal(statusEl.textContent, "onboardingGranted");
  cleanupGlobals();
});

test("onboarding requests web access via Chrome callback APIs", async () => {
  let requestCalls = 0;

  const { grantButton, statusEl } = installOnboardingWithGlobals({
    browserApi: false,
    permissions: {
      contains(_details, done) {
        done(false);
      },
      request(_details, done) {
        requestCalls += 1;
        done(false);
      }
    }
  });

  await tick();
  grantButton.click();
  await tick();
  await tick();

  assert.equal(requestCalls, 1);
  assert.equal(grantButton.disabled, false);
  assert.equal(statusEl.textContent, "onboardingPending");
  cleanupGlobals();
});

test("onboarding treats getAll broad origins as granted access", async () => {
  let requestCalls = 0;

  const { grantButton, statusEl } = installOnboardingWithGlobals({
    browserApi: true,
    permissions: {
      contains() {
        return Promise.resolve(false);
      },
      getAll() {
        return Promise.resolve({ origins: ["<all_urls>"] });
      },
      request() {
        requestCalls += 1;
        return Promise.resolve(false);
      }
    }
  });

  await tick();
  assert.equal(grantButton.disabled, true);
  assert.equal(statusEl.textContent, "onboardingGranted");
  assert.equal(requestCalls, 0);
  cleanupGlobals();
});
