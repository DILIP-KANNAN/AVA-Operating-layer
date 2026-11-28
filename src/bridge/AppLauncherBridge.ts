/**
 * AVA — App Launcher Bridge
 * Resolves app names (fuzzy) → package names → launches via Intent.
 */
import {NativeModules} from 'react-native';
import Fuse from 'fuse.js';
import type {ActionResult} from '../types';
import {logger} from '../utils/logger';

const {AVALauncherModule} = NativeModules;
const TAG = 'AppLauncherBridge';

interface InstalledApp {
  name: string;
  packageName: string;
}

let _appCache: InstalledApp[] = [];
let _fuse: Fuse<InstalledApp> | null = null;

// ── Load installed apps ───────────────────────────────────────────────────────

export async function loadInstalledApps(): Promise<void> {
  if (!AVALauncherModule) {
    logger.warn(TAG, 'AVALauncherModule not available — using mock app list');
    _appCache = MOCK_APPS;
    _initFuse();
    return;
  }

  try {
    _appCache = await AVALauncherModule.getInstalledApps();
    _initFuse();
    logger.info(TAG, `Loaded ${_appCache.length} installed apps`);
  } catch (e: unknown) {
    logger.error(TAG, 'Failed to load installed apps', e);
  }
}

function _initFuse(): void {
  _fuse = new Fuse(_appCache, {
    keys: ['name'],
    threshold: 0.4,    // 0=exact, 1=anything — 0.4 is reasonable fuzzy
    includeScore: true,
  });
}

// ── Launch an app by name ─────────────────────────────────────────────────────

export async function launchApp(appName: string): Promise<ActionResult> {
  logger.info(TAG, `launchApp: "${appName}"`);

  if (_appCache.length === 0) {
    await loadInstalledApps();
  }

  if (!_fuse) {
    return {success: false, message: 'App list not loaded yet'};
  }

  const results = _fuse.search(appName);

  if (results.length === 0) {
    return {
      success: false,
      message: `I couldn't find an app called "${appName}" on your device`,
    };
  }

  const best = results[0].item;
  logger.info(TAG, `Best match: "${best.name}" (${best.packageName})`);

  if (!AVALauncherModule) {
    return {success: true, message: `[MOCK] Opening ${best.name}`};
  }

  try {
    await AVALauncherModule.launchApp(best.packageName);
    return {success: true, message: `Opening ${best.name}`};
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return {success: false, message: `Could not open ${best.name}: ${msg}`};
  }
}

// ── Get all installed apps (for UI listing) ───────────────────────────────────

export function getInstalledApps(): InstalledApp[] {
  return _appCache;
}

// ── Mock data for dev without device ─────────────────────────────────────────

const MOCK_APPS: InstalledApp[] = [
  {name: 'WhatsApp', packageName: 'com.whatsapp'},
  {name: 'Spotify', packageName: 'com.spotify.music'},
  {name: 'YouTube', packageName: 'com.google.android.youtube'},
  {name: 'Camera', packageName: 'com.android.camera2'},
  {name: 'Settings', packageName: 'com.android.settings'},
  {name: 'Maps', packageName: 'com.google.android.apps.maps'},
  {name: 'Chrome', packageName: 'com.android.chrome'},
  {name: 'Calculator', packageName: 'com.android.calculator2'},
  {name: 'Gallery', packageName: 'com.android.gallery3d'},
  {name: 'Clock', packageName: 'com.android.deskclock'},
  {name: 'Contacts', packageName: 'com.android.contacts'},
  {name: 'Messages', packageName: 'com.android.mms'},
  {name: 'Phone', packageName: 'com.android.dialer'},
  {name: 'Instagram', packageName: 'com.instagram.android'},
];
