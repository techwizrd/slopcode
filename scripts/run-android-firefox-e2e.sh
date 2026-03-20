#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ARTIFACT_DIR="$ROOT_DIR/artifacts/android-e2e"
TMP_DIR="$ROOT_DIR/.tmp/android-e2e"
AVD_DIR="$TMP_DIR/avd"

ADB_BIN="${ADB_BIN:-adb}"
ADB_DEVICE="${ADB_DEVICE:-emulator-5554}"
ANDROID_API_LEVEL="${ANDROID_API_LEVEL:-35}"
ANDROID_ARCH="${ANDROID_ARCH:-x86_64}"
ANDROID_SYSTEM_IMAGE="${ANDROID_SYSTEM_IMAGE:-google_apis}"
ANDROID_AVD_NAME="${ANDROID_AVD_NAME:-slopcode-ci-api${ANDROID_API_LEVEL}-${ANDROID_ARCH}}"
AUTO_START_EMULATOR="${AUTO_START_EMULATOR:-1}"
EMULATOR_PARTITION_MB="${EMULATOR_PARTITION_MB:-4096}"
EMULATOR_WIPE_DATA="${EMULATOR_WIPE_DATA:-1}"
FIREFOX_APK="${FIREFOX_APK:-org.mozilla.firefox}"
FIREFOX_VERSION="${FIREFOX_VERSION:-}"
APPIUM_PORT="${APPIUM_PORT:-4723}"
SLOPCODE_E2E_SERVER_PORT="${SLOPCODE_E2E_SERVER_PORT:-8787}"
SLOPCODE_E2E_SERVER_HOST="${SLOPCODE_E2E_SERVER_HOST:-127.0.0.1}"
SLOPCODE_E2E_INSTALL_MODE="${SLOPCODE_E2E_INSTALL_MODE:-amo}"
SLOPCODE_AMO_URL="${SLOPCODE_AMO_URL:-https://addons.mozilla.org/en-US/firefox/addon/slopcode/}"
APPIUM_HOME="${APPIUM_HOME:-$ROOT_DIR/.appium-home}"
SDK_ROOT=""

mkdir -p "$ARTIFACT_DIR" "$TMP_DIR"

APP_LOG="$ARTIFACT_DIR/appium.log"
WEB_EXT_LOG="$ARTIFACT_DIR/web-ext.log"
SERVER_LOG="$ARTIFACT_DIR/fixture-server.log"

: >"$APP_LOG"
: >"$WEB_EXT_LOG"
: >"$SERVER_LOG"

SERVER_PID=""
APPIUM_PID=""
WEB_EXT_PID=""
EMULATOR_PID=""

cleanup() {
  set +e
  if [ -n "$WEB_EXT_PID" ]; then
    kill "$WEB_EXT_PID" >/dev/null 2>&1
  fi
  if [ -n "$APPIUM_PID" ]; then
    kill "$APPIUM_PID" >/dev/null 2>&1
  fi
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" >/dev/null 2>&1
  fi
  if [ -n "$EMULATOR_PID" ]; then
    "$ADB_BIN" -s "$ADB_DEVICE" emu kill >/dev/null 2>&1
    kill "$EMULATOR_PID" >/dev/null 2>&1
  fi
  "$ADB_BIN" -s "$ADB_DEVICE" reverse --remove "tcp:$SLOPCODE_E2E_SERVER_PORT" >/dev/null 2>&1
}
trap cleanup EXIT

find_connected_emulator() {
  "$ADB_BIN" devices | tr -d '\r' | awk '/^emulator-[0-9]+[[:space:]]+device$/ { print $1; exit }'
}

resolve_sdk_root() {
  if [ -n "${ANDROID_SDK_ROOT:-}" ]; then
    SDK_ROOT="$ANDROID_SDK_ROOT"
  elif [ -n "${ANDROID_HOME:-}" ]; then
    SDK_ROOT="$ANDROID_HOME"
  elif command -v emulator >/dev/null 2>&1; then
    SDK_ROOT="$(dirname "$(dirname "$(command -v emulator)")")"
  else
    SDK_ROOT=""
  fi
}

ensure_emulator_running() {
  resolve_sdk_root
  mkdir -p "$AVD_DIR"
  export ANDROID_AVD_HOME="$AVD_DIR"

  if "$ADB_BIN" devices | tr -d '\r' | grep -q "^$ADB_DEVICE[[:space:]]\+device$"; then
    return
  fi

  if [ "$AUTO_START_EMULATOR" != "1" ]; then
    echo "ADB device '$ADB_DEVICE' is not available."
    echo "Set AUTO_START_EMULATOR=1 to auto-start a local emulator."
    exit 1
  fi

  if [ -z "$SDK_ROOT" ] || [ ! -d "$SDK_ROOT" ]; then
    echo "Could not locate Android SDK. Set ANDROID_SDK_ROOT and retry."
    exit 1
  fi

  SDKMANAGER_BIN="$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager"
  AVDMANAGER_BIN="$SDK_ROOT/cmdline-tools/latest/bin/avdmanager"
  EMULATOR_BIN="$SDK_ROOT/emulator/emulator"

  if [ ! -x "$SDKMANAGER_BIN" ] || [ ! -x "$AVDMANAGER_BIN" ] || [ ! -x "$EMULATOR_BIN" ]; then
    echo "Android commandline tools are required at: $SDK_ROOT/cmdline-tools/latest/bin"
    echo "Install Android SDK cmdline-tools and emulator, then retry."
    exit 1
  fi

  SYSTEM_IMAGE_PACKAGE="system-images;android-$ANDROID_API_LEVEL;$ANDROID_SYSTEM_IMAGE;$ANDROID_ARCH"
  AVD_CREATE_LOG="$ARTIFACT_DIR/avdmanager.log"

  echo "No running emulator found. Creating/starting local emulator to match CI defaults..."
  echo "Installing SDK packages (if missing)..."
  set +o pipefail
  yes | "$SDKMANAGER_BIN" --install "platform-tools" "emulator" "$SYSTEM_IMAGE_PACKAGE" >/dev/null
  sdk_install_status=$?
  set -o pipefail
  if [ "$sdk_install_status" -ne 0 ]; then
    echo "Failed to install Android SDK packages."
    exit "$sdk_install_status"
  fi

  if ! "$EMULATOR_BIN" -list-avds | tr -d '\r' | grep -q "^$ANDROID_AVD_NAME$"; then
    echo "Creating AVD '$ANDROID_AVD_NAME'..."
    if ! printf "no\n" | "$AVDMANAGER_BIN" create avd -n "$ANDROID_AVD_NAME" -k "$SYSTEM_IMAGE_PACKAGE" --device "pixel_6" --force >"$AVD_CREATE_LOG" 2>&1; then
      echo "Failed to create AVD '$ANDROID_AVD_NAME'."
      echo "See: $AVD_CREATE_LOG"
      exit 1
    fi
  fi

  if ! "$EMULATOR_BIN" -list-avds | tr -d '\r' | grep -q "^$ANDROID_AVD_NAME$"; then
    echo "AVD '$ANDROID_AVD_NAME' was not found after creation attempt."
    echo "See: $AVD_CREATE_LOG"
    exit 1
  fi

  EMULATOR_LOG="$ARTIFACT_DIR/emulator.log"
  echo "Starting emulator '$ANDROID_AVD_NAME'..."
  emulator_args=(
    -avd "$ANDROID_AVD_NAME"
    -no-window
    -gpu swiftshader_indirect
    -noaudio
    -no-boot-anim
    -camera-back none
    -no-snapshot
    -no-snapshot-save
    -partition-size "$EMULATOR_PARTITION_MB"
  )

  if [ "$EMULATOR_WIPE_DATA" = "1" ]; then
    emulator_args+=( -wipe-data )
  fi

  "$EMULATOR_BIN" "${emulator_args[@]}" >"$EMULATOR_LOG" 2>&1 &
  EMULATOR_PID=$!

  for _ in $(seq 1 180); do
    if ! kill -0 "$EMULATOR_PID" >/dev/null 2>&1; then
      echo "Emulator process exited before ADB detected a device."
      echo "See emulator log: $ARTIFACT_DIR/emulator.log"
      exit 1
    fi
    started_emulator="$(find_connected_emulator || true)"
    if [ -n "$started_emulator" ]; then
      ADB_DEVICE="$started_emulator"
      if "$ADB_BIN" -s "$ADB_DEVICE" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' | grep -q '^1$'; then
        break
      fi
    fi
    sleep 2
  done

  if ! "$ADB_BIN" devices | tr -d '\r' | grep -q "^$ADB_DEVICE[[:space:]]\+device$"; then
    echo "Failed to start Android emulator automatically."
    echo "See emulator log: $ARTIFACT_DIR/emulator.log"
    exit 1
  fi

  if ! "$ADB_BIN" -s "$ADB_DEVICE" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' | grep -q '^1$'; then
    echo "Emulator connected but did not complete boot in time."
    echo "See emulator log: $ARTIFACT_DIR/emulator.log"
    exit 1
  fi

  echo "Emulator is ready on $ADB_DEVICE"

  echo "Applying emulator stability settings..."
  "$ADB_BIN" -s "$ADB_DEVICE" shell settings put global window_animation_scale 0 >/dev/null 2>&1 || true
  "$ADB_BIN" -s "$ADB_DEVICE" shell settings put global transition_animation_scale 0 >/dev/null 2>&1 || true
  "$ADB_BIN" -s "$ADB_DEVICE" shell settings put global animator_duration_scale 0 >/dev/null 2>&1 || true
}

ensure_emulator_running

export ANDROID_SDK_ROOT="$SDK_ROOT"
export ANDROID_HOME="$SDK_ROOT"
export PATH="$SDK_ROOT/platform-tools:$SDK_ROOT/emulator:$SDK_ROOT/cmdline-tools/latest/bin:$PATH"

if [ ! -d "$ROOT_DIR/dist" ]; then
  echo "Building unsigned Firefox package for E2E..."
  npm run build:firefox:unsigned
fi

XPI_PATH="$(node -e 'const fs=require("node:fs");const path=require("node:path");const root=process.cwd();const manifest=JSON.parse(fs.readFileSync(path.join(root,"manifest.json"),"utf8"));const file=path.join(root,"dist",`slopcode-firefox-v${manifest.version}-unsigned.xpi`);process.stdout.write(file);')"

if [ ! -f "$XPI_PATH" ]; then
  echo "Unsigned Firefox XPI not found at $XPI_PATH"
  npm run build:firefox:unsigned
fi

XPI_PATH="$(node -e 'const fs=require("node:fs");const path=require("node:path");const root=process.cwd();const manifest=JSON.parse(fs.readFileSync(path.join(root,"manifest.json"),"utf8"));const file=path.join(root,"dist",`slopcode-firefox-v${manifest.version}-unsigned.xpi`);process.stdout.write(file);')"

if [ -z "$FIREFOX_VERSION" ]; then
  FIREFOX_VERSION="$(node -e 'fetch("https://product-details.mozilla.org/1.0/mobile_versions.json").then((r)=>r.json()).then((j)=>process.stdout.write(j.version||"")).catch(()=>process.exit(1));')"
fi

FIREFOX_APK_FILE="$TMP_DIR/fenix-$FIREFOX_VERSION-android-x86_64.apk"
FIREFOX_APK_URL="https://archive.mozilla.org/pub/fenix/releases/$FIREFOX_VERSION/android/fenix-$FIREFOX_VERSION-android-x86_64/fenix-$FIREFOX_VERSION.multi.android-x86_64.apk"

if [ ! -f "$FIREFOX_APK_FILE" ]; then
  echo "Downloading Firefox Android $FIREFOX_VERSION..."
  curl -fL "$FIREFOX_APK_URL" -o "$FIREFOX_APK_FILE"
fi

echo "Installing Firefox Android APK..."
"$ADB_BIN" -s "$ADB_DEVICE" install -r "$FIREFOX_APK_FILE" >/dev/null
"$ADB_BIN" -s "$ADB_DEVICE" shell pm clear "$FIREFOX_APK" >/dev/null

echo "Publishing fixture server to device loopback..."
"$ADB_BIN" -s "$ADB_DEVICE" reverse "tcp:$SLOPCODE_E2E_SERVER_PORT" "tcp:$SLOPCODE_E2E_SERVER_PORT" >/dev/null

SLOPCODE_E2E_XPI_PATH="$XPI_PATH" \
SLOPCODE_E2E_SERVER_PORT="$SLOPCODE_E2E_SERVER_PORT" \
node "$ROOT_DIR/scripts/e2e-fixture-server.js" >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!

echo "Ensuring Appium UiAutomator2 driver is installed..."
if ! APPIUM_HOME="$APPIUM_HOME" npx appium driver list --installed --json | node -e 'let data="";process.stdin.on("data",(c)=>data+=c);process.stdin.on("end",()=>{const start=data.indexOf("{");if(start<0){process.exit(1);}const parsed=JSON.parse(data.slice(start));process.exit(parsed.uiautomator2?0:1);});'; then
  APPIUM_HOME="$APPIUM_HOME" npx appium driver install uiautomator2 >/dev/null
fi

if curl -fsS "http://127.0.0.1:$APPIUM_PORT/status" >/dev/null 2>&1; then
  echo "Appium port $APPIUM_PORT is already in use. Selecting a free port for this run..."
  APPIUM_PORT="$(node -e 'const net=require("node:net");const server=net.createServer();server.listen(0,"127.0.0.1",()=>{const address=server.address();process.stdout.write(String(address && typeof address === "object" ? address.port : 4723));server.close();});')"
fi

stale_appium_pids="$(pgrep -f "appium.*--address 127.0.0.1.*--port $APPIUM_PORT" || true)"
if [ -n "$stale_appium_pids" ]; then
  echo "Stopping stale Appium process(es) on port $APPIUM_PORT..."
  kill $stale_appium_pids >/dev/null 2>&1 || true
  sleep 1
fi

echo "Starting Appium server..."
ANDROID_HOME="$SDK_ROOT" ANDROID_SDK_ROOT="$SDK_ROOT" APPIUM_HOME="$APPIUM_HOME" npx appium --base-path / --address 127.0.0.1 --port "$APPIUM_PORT" >"$APP_LOG" 2>&1 &
APPIUM_PID=$!

for _ in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:$APPIUM_PORT/status" >/dev/null; then
    break
  fi
  sleep 1
done

if ! curl -fsS "http://127.0.0.1:$APPIUM_PORT/status" >/dev/null; then
  echo "Appium failed to start."
  exit 1
fi

if [ "$SLOPCODE_E2E_INSTALL_MODE" = "artifact" ]; then
  echo "Installing extension in Firefox Android via web-ext (artifact mode)..."
  npx --no-install web-ext run \
    --source-dir "$ROOT_DIR" \
    --target firefox-android \
    --adb-device "$ADB_DEVICE" \
    --adb-remove-old-artifacts \
    --firefox-apk "$FIREFOX_APK" \
    --no-input \
    --no-reload >"$WEB_EXT_LOG" 2>&1 &
  WEB_EXT_PID=$!
  sleep 20
else
  echo "Using AMO install mode for Android E2E."
  "$ADB_BIN" -s "$ADB_DEVICE" shell am start -a android.intent.action.VIEW -d "$SLOPCODE_AMO_URL" "$FIREFOX_APK" >/dev/null
  sleep 5
fi

echo "Running Android Firefox onboarding/functionality E2E..."
ADB_BIN="$ADB_BIN" \
ADB_DEVICE="$ADB_DEVICE" \
FIREFOX_APK="$FIREFOX_APK" \
APPIUM_PORT="$APPIUM_PORT" \
SLOPCODE_E2E_SERVER_HOST="$SLOPCODE_E2E_SERVER_HOST" \
SLOPCODE_E2E_SERVER_PORT="$SLOPCODE_E2E_SERVER_PORT" \
SLOPCODE_E2E_INSTALL_MODE="$SLOPCODE_E2E_INSTALL_MODE" \
SLOPCODE_AMO_URL="$SLOPCODE_AMO_URL" \
npm run test:e2e:android

echo "Android Firefox E2E completed successfully."
