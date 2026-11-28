/**
 * Install AVA on a USB-connected Android device.
 * Locates the Android SDK, forwards Metro ports, then runs the app.
 */
const {execFileSync, spawn} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const androidDir = path.join(root, 'android');

function existingDir(candidate) {
  return candidate && fs.existsSync(candidate) ? candidate : null;
}

function resolveSdk() {
  const fromEnv =
    existingDir(process.env.ANDROID_HOME) ||
    existingDir(process.env.ANDROID_SDK_ROOT);
  if (fromEnv) {
    return fromEnv;
  }

  const localProps = path.join(androidDir, 'local.properties');
  if (fs.existsSync(localProps)) {
    const match = fs.readFileSync(localProps, 'utf8').match(/^sdk\.dir=(.+)$/m);
    if (match) {
      const dir = match[1].trim().replace(/\\\\/g, '\\').replace(/\\:/g, ':');
      if (existingDir(dir)) {
        return dir;
      }
    }
  }

  const fallback = existingDir(
    path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk'),
  );
  if (fallback) {
    return fallback;
  }

  throw new Error(
    'Android SDK not found. Install Android Studio and set ANDROID_HOME to <sdk path>.',
  );
}

function ensureLocalProperties(sdk) {
  const localProps = path.join(androidDir, 'local.properties');
  if (fs.existsSync(localProps)) {
    return;
  }
  const escaped = sdk.replace(/\\/g, '\\\\');
  fs.writeFileSync(localProps, `sdk.dir=${escaped}\n`);
  console.log(`[AVA] Wrote ${localProps}`);
}

function resolveAdb(sdk) {
  const adb = path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
  if (!fs.existsSync(adb)) {
    throw new Error(`adb not found at ${adb}`);
  }
  return adb;
}

function applyEnv(sdk) {
  process.env.ANDROID_HOME = sdk;
  process.env.ANDROID_SDK_ROOT = sdk;
  const platformTools = path.join(sdk, 'platform-tools');
  process.env.PATH = `${platformTools}${path.delimiter}${process.env.PATH || ''}`;
}

function adb(adbPath, args, inherit = false) {
  return execFileSync(adbPath, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
}

function reversePorts(adbPath) {
  let devicesOut = '';
  try {
    devicesOut = adb(adbPath, ['devices']);
  } catch (error) {
    throw new Error(`adb devices failed: ${error.stderr || error.message}`);
  }

  console.log(devicesOut.trim());
  if (!devicesOut.includes('\tdevice')) {
    console.warn(
      '[AVA] No Android device in "device" state. Enable USB debugging and accept the phone prompt.',
    );
    return;
  }

  for (const port of [8081, 8097]) {
    try {
      adb(adbPath, ['reverse', `tcp:${port}`, `tcp:${port}`], true);
      console.log(`[AVA] adb reverse tcp:${port} tcp:${port}`);
    } catch (error) {
      console.warn(`[AVA] Could not reverse port ${port}: ${error.stderr || error.message}`);
    }
  }
}

function main() {
  const sdk = resolveSdk();
  ensureLocalProperties(sdk);
  applyEnv(sdk);
  const adbPath = resolveAdb(sdk);
  reversePorts(adbPath);

  if (process.argv[2] === 'reverse') {
    return;
  }

  const child = spawn('npx', ['react-native', 'run-android'], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    env: process.env,
  });

  child.on('exit', code => {
    process.exit(code ?? 1);
  });
}

main();
