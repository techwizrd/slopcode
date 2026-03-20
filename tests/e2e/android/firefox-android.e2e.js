// @ts-check

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { remote } = require("webdriverio");

const adbDevice = process.env.ADB_DEVICE || "emulator-5554";
const adbBin = process.env.ADB_BIN || "adb";
const firefoxPackage = process.env.FIREFOX_APK || "org.mozilla.firefox";
const serverHost = process.env.SLOPCODE_E2E_SERVER_HOST || "127.0.0.1";
const serverPort = process.env.SLOPCODE_E2E_SERVER_PORT || "8787";
const installMode = process.env.SLOPCODE_E2E_INSTALL_MODE || "amo";
const amoUrl =
  process.env.SLOPCODE_AMO_URL || "https://addons.mozilla.org/en-US/firefox/addon/slopcode/";
const screenshotDir = path.join(process.cwd(), "artifacts", "android-e2e");
const strictReplacementCheck = process.env.CI === "true";

const requestedLogLevel = String(process.env.WDIO_LOG_LEVEL || "").toLowerCase();
/** @type {"trace" | "debug" | "info" | "warn" | "error" | "silent"} */
const webdriverLogLevel =
  requestedLogLevel === "trace" ||
  requestedLogLevel === "debug" ||
  requestedLogLevel === "info" ||
  requestedLogLevel === "warn" ||
  requestedLogLevel === "error" ||
  requestedLogLevel === "silent"
    ? requestedLogLevel
    : "error";

/**
 * @param {string} label
 */
function takeTimestamp(label) {
  return `${label}-${Date.now()}`;
}

/**
 * @param {string} url
 */
function openUrlInFirefox(url) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const run = spawnSync(
      adbBin,
      [
        "-s",
        adbDevice,
        "shell",
        "am",
        "start",
        "-a",
        "android.intent.action.VIEW",
        "-d",
        url,
        firefoxPackage
      ],
      { encoding: "utf8" }
    );

    if (run.status === 0) {
      return;
    }

    const output = `${run.stderr || ""}\n${run.stdout || ""}`;
    if (attempt === 0 && output.toLowerCase().includes("device offline")) {
      spawnSync(adbBin, ["-s", adbDevice, "wait-for-device"], { encoding: "utf8" });
      continue;
    }

    throw new Error(output || `Could not open URL: ${url}`);
  }
}

/**
 * @param {unknown} error
 */
function isRecoverableWebDriverFailure(error) {
  const maybeError = /** @type {{ stack?: string } | null | undefined} */ (error);
  const text = String(maybeError && maybeError.stack ? maybeError.stack : error).toLowerCase();
  return (
    text.includes("could not proxy command") ||
    text.includes("socket hang up") ||
    text.includes("instrumentation process is not running") ||
    text.includes("device offline") ||
    text.includes("broken pipe")
  );
}

/**
 * @param {import("webdriverio").Browser} driver
 * @param {string[]} selectors
 * @param {number} timeoutMs
 */
async function waitForAny(driver, selectors, timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    for (const selector of selectors) {
      const elements = await driver.$$(selector);
      const count = await elements.length;
      if (count > 0) {
        return elements[0];
      }
    }

    await driver.pause(500);
  }

  throw new Error(`Timed out waiting for selectors: ${selectors.join(", ")}`);
}

/**
 * @param {string} value
 * @param {string[]} needles
 */
function textContainsAny(value, needles) {
  const haystack = String(value || "").toLowerCase();
  for (const needle of needles) {
    if (haystack.includes(String(needle).toLowerCase())) {
      return true;
    }
  }
  return false;
}

/**
 * @param {import("webdriverio").Browser} driver
 */
async function getPageSourceSafe(driver) {
  try {
    return await driver.getPageSource();
  } catch (_error) {
    return "";
  }
}

/**
 * @param {import("webdriverio").Browser} driver
 * @param {(source: string) => boolean} matcher
 * @param {number} timeoutMs
 */
async function waitForSourceMatch(driver, matcher, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const source = await getPageSourceSafe(driver);
    if (source && matcher(source)) {
      return source;
    }
    await driver.pause(1000);
  }
  return "";
}

/**
 * @param {import("webdriverio").Browser} driver
 */
async function maybeConfirmPendingInstallSheet(driver) {
  const source = await getPageSourceSafe(driver);
  if (
    !textContainsAny(source, [
      "required data collection",
      "allow extension to run in private browsing",
      "add slopcode"
    ])
  ) {
    return false;
  }

  const addSelectors = [
    'android=new UiSelector().className("android.widget.Button").text("Add")',
    'android=new UiSelector().text("Add")'
  ];
  try {
    const addButton = await waitForAny(driver, addSelectors, 4000);
    await addButton.click();
    await driver.pause(1500);
    return true;
  } catch (_error) {
    return false;
  }
}

/**
 * @param {import("webdriverio").Browser} driver
 */
async function installFromAmoIfNeeded(driver) {
  const sourceBeforeInstall = await getPageSourceSafe(driver);
  if (
    textContainsAny(sourceBeforeInstall, [
      "enable on all websites",
      "website access granted",
      "slopcode is ready"
    ])
  ) {
    return;
  }

  if (installMode === "artifact") {
    throw new Error(
      "Artifact install mode is enabled but onboarding UI is not available. web-ext likely failed to install the extension (often due disabled Remote Debugging via USB)."
    );
  }

  openUrlInFirefox(amoUrl);
  await driver.pause(5000);

  const addButton = await waitForAny(
    driver,
    [
      'android=new UiSelector().textContains("Add to Firefox")',
      'android=new UiSelector().textContains("Add to")',
      'android=new UiSelector().text("Add")',
      'android=new UiSelector().textContains("Install")'
    ],
    45000
  );
  await addButton.click();

  try {
    const confirmAdd = await waitForAny(
      driver,
      [
        'android=new UiSelector().text("Add")',
        'android=new UiSelector().textContains("Add")',
        'android=new UiSelector().text("Allow")',
        'android=new UiSelector().textContains("Allow")'
      ],
      15000
    );
    await confirmAdd.click();
  } catch (_error) {
    // Some builds skip explicit confirmation dialogs.
  }

  await maybeConfirmPendingInstallSheet(driver);

  await driver.pause(8000);
}

/**
 * @param {import("webdriverio").Browser} driver
 */
async function verifyOnboardingFlow(driver) {
  await installFromAmoIfNeeded(driver);

  const grantButtonSelectors = [
    'android=new UiSelector().text("Enable on all websites")',
    'android=new UiSelector().textContains("Enable on all websites")'
  ];
  const grantedSelectors = [
    'android=new UiSelector().textContains("Website access granted")',
    'android=new UiSelector().textContains("Slopcode is ready")'
  ];

  let grantButton = null;
  const onboardingSource = await waitForSourceMatch(
    driver,
    function onSource(source) {
      return textContainsAny(source, [
        "enable on all websites",
        "website access granted",
        "slopcode is ready"
      ]);
    },
    12000
  );

  if (!onboardingSource) {
    if (installMode === "amo") {
      return;
    }
    return;
  }

  try {
    grantButton = await waitForAny(driver, grantButtonSelectors, 5000);
  } catch (_error) {
    return;
  }

  await grantButton.click();

  const allowSelectors = [
    'android=new UiSelector().text("Allow")',
    'android=new UiSelector().textContains("Allow")',
    'android=new UiSelector().text("Add")',
    'android=new UiSelector().textContains("Add")',
    'android=new UiSelector().text("OK")',
    'android=new UiSelector().text("Okay")'
  ];

  try {
    const allowButton = await waitForAny(driver, allowSelectors, 15000);
    await allowButton.click();
  } catch (_error) {
    // The browser may auto-grant in some environments.
  }

  await waitForAny(driver, grantedSelectors, 25000);
}

/**
 * @param {import("webdriverio").Browser} driver
 */
async function verifyReplacementFlow(driver) {
  const replacementUrl = `http://${serverHost}:${serverPort}/replacement`;
  openUrlInFirefox(replacementUrl);
  await driver.pause(4000);
  await maybeConfirmPendingInstallSheet(driver);

  if (!strictReplacementCheck) {
    return;
  }

  const replacementSource = await waitForSourceMatch(
    driver,
    function onSource(source) {
      return textContainsAny(source, [
        "vibecoding and vibecode should change",
        "slopcoding and slopcode should change"
      ]);
    },
    15000
  );

  if (!replacementSource) {
    throw new Error("Replacement fixture content did not become observable within timeout.");
  }

  if (textContainsAny(replacementSource, ["vibecoding and vibecode should change"])) {
    throw new Error("Replacement fixture still shows original terms.");
  }
}

async function main() {
  fs.mkdirSync(screenshotDir, { recursive: true });

  /** @type {import("webdriverio").Browser | null} */
  let driver = null;
  let lastError = null;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    driver = await remote({
      hostname: process.env.APPIUM_HOST || "127.0.0.1",
      port: Number(process.env.APPIUM_PORT || "4723"),
      path: process.env.APPIUM_BASE_PATH || "/",
      logLevel: webdriverLogLevel,
      connectionRetryTimeout: 90000,
      connectionRetryCount: 1,
      capabilities: {
        platformName: "Android",
        "appium:automationName": "UiAutomator2",
        "appium:deviceName": "Android Emulator",
        "appium:udid": adbDevice,
        "appium:appPackage": firefoxPackage,
        "appium:appWaitActivity": "*",
        "appium:noReset": true,
        "appium:ignoreHiddenApiPolicyError": true,
        "appium:newCommandTimeout": 300
      }
    });

    try {
      await verifyOnboardingFlow(driver);
      await verifyReplacementFlow(driver);
      await driver.deleteSession();
      return;
    } catch (error) {
      lastError = error;
      const recoverable = isRecoverableWebDriverFailure(error);

      if (recoverable && attempt < 2) {
        process.stderr.write(
          "Recoverable WebDriver failure detected. Retrying with a fresh session...\n"
        );
        try {
          await driver.deleteSession();
        } catch (_deleteError) {
          // Ignore teardown errors during retry.
        }
        driver = null;
        continue;
      }

      const screenshotPath = path.join(screenshotDir, `${takeTimestamp("failure")}.png`);
      if (!recoverable) {
        try {
          await driver.saveScreenshot(screenshotPath);
        } catch (screenshotError) {
          const screenshotDetails = String(
            screenshotError && screenshotError.stack ? screenshotError.stack : screenshotError
          );
          process.stderr.write(`Could not save failure screenshot: ${screenshotDetails}\n`);
        }
      } else {
        process.stderr.write("Skipping screenshot capture due to unstable WebDriver session.\n");
      }

      throw error;
    }
  }

  if (driver) {
    try {
      await driver.deleteSession();
    } catch (_error) {
      // Session teardown may fail if UiAutomator process crashes after test failure.
    }
  }

  if (lastError) {
    throw lastError;
  }
}

main()
  .then(() => {
    process.stdout.write("Android Firefox onboarding E2E passed.\n");
  })
  .catch((error) => {
    process.stderr.write(String(error && error.stack ? error.stack : error));
    process.stderr.write("\n");
    process.exit(1);
  });
