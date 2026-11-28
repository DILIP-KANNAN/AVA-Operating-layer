/**
 * AVA — Settings Control Bridge
 * Calls the native AVASettingsModule (Kotlin) to control device settings.
 */
import {NativeModules} from 'react-native';
import type {ActionResult, SettingTarget, LevelTarget} from '../types';
import {logger} from '../utils/logger';

const {AVASettingsModule} = NativeModules;
const TAG = 'SettingsBridge';

function nativeAvailable(): boolean {
  if (!AVASettingsModule) {
    logger.warn(TAG, 'AVASettingsModule not available (mock mode)');
    return false;
  }
  return true;
}

// ── Setting state getters (Hardware Observation) ──────────────────────────────

export async function getSettingState(target: SettingTarget): Promise<boolean> {
  if (!nativeAvailable()) {
    return false;
  }
  try {
    const state = await AVASettingsModule.getSettingState(target);
    return Boolean(state);
  } catch (e: unknown) {
    logger.warn(TAG, `getSettingState failed for ${target}: ${String(e)}`);
    return false;
  }
}

export async function getLevel(target: LevelTarget): Promise<number> {
  if (!nativeAvailable()) {
    return 50;
  }
  try {
    const level = await AVASettingsModule.getLevel(target);
    return typeof level === 'number' ? level : 50;
  } catch (e: unknown) {
    logger.warn(TAG, `getLevel failed for ${target}: ${String(e)}`);
    return 50;
  }
}

// ── Setting toggles ───────────────────────────────────────────────────────────

export async function controlSetting(
  target: SettingTarget,
  action: 'on' | 'off' | 'toggle',
): Promise<ActionResult> {
  logger.info(TAG, `controlSetting: ${target} → ${action}`);

  if (!nativeAvailable()) {
    return {
      success: true,
      message: `${formatSettingName(target)} turned ${action}`,
      observedState: action === 'on' ? true : action === 'off' ? false : true,
    };
  }

  try {
    const raw = await AVASettingsModule.controlSetting(target, action);
    const isObj = typeof raw === 'object' && raw !== null;
    const success: boolean = isObj ? Boolean(raw.success) : Boolean(raw);
    const observedState = isObj ? raw.observedState : undefined;
    const previousState = isObj ? raw.previousState : undefined;

    return {
      success,
      message: success
        ? `${formatSettingName(target)} turned ${action}`
        : `Could not ${action} ${formatSettingName(target)}`,
      observedState,
      previousState,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    logger.error(TAG, `controlSetting error: ${msg}`);
    return {success: false, message: `Failed to control ${target}: ${msg}`};
  }
}

// ── Level adjustments ─────────────────────────────────────────────────────────

export async function setLevel(
  target: LevelTarget,
  value?: number,
  direction?: 'up' | 'down',
): Promise<ActionResult> {
  logger.info(TAG, `setLevel: ${target} value=${value} dir=${direction}`);

  if (!nativeAvailable()) {
    const desc = value != null ? `${value}%` : direction ?? 'adjusted';
    return {
      success: true,
      message: `${formatLevelName(target)} ${desc}`,
      observedState: value ?? (direction === 'down' ? 40 : 60),
    };
  }

  try {
    let raw: any;
    if (value != null) {
      raw = await AVASettingsModule.setLevelValue(target, value);
    } else {
      raw = await AVASettingsModule.adjustLevel(target, direction ?? 'up');
    }

    const isObj = typeof raw === 'object' && raw !== null;
    const success: boolean = isObj ? Boolean(raw.success) : Boolean(raw);
    const observedState = isObj ? raw.observedLevel : undefined;
    const previousState = isObj ? raw.previousLevel : undefined;

    const desc = value != null ? `${value}%` : direction === 'down' ? 'decreased' : 'increased';
    return {
      success,
      message: success
        ? `${formatLevelName(target)} ${desc}`
        : `Could not adjust ${formatLevelName(target)}`,
      observedState,
      previousState,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    logger.error(TAG, `setLevel error: ${msg}`);
    return {success: false, message: `Failed to adjust ${target}: ${msg}`};
  }
}

// ── Media control ─────────────────────────────────────────────────────────────

export async function controlMedia(action: string): Promise<ActionResult> {
  logger.info(TAG, `controlMedia: ${action}`);
  if (!nativeAvailable()) {
    return {success: true, message: `Media ${action}`};
  }
  try {
    await AVASettingsModule.controlMedia(action);
    const labels: Record<string, string> = {
      play: 'Playing', pause: 'Paused', next: 'Next track',
      previous: 'Previous track', stop: 'Stopped',
    };
    return {success: true, message: labels[action] ?? `Media ${action}`};
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return {success: false, message: `Media control failed: ${msg}`};
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatSettingName(target: SettingTarget): string {
  const names: Record<SettingTarget, string> = {
    wifi: 'WiFi',
    bluetooth: 'Bluetooth',
    flashlight: 'Flashlight',
    airplane_mode: 'Airplane mode',
    hotspot: 'Hotspot',
    do_not_disturb: 'Do Not Disturb',
    auto_rotate: 'Auto-rotate',
    location: 'Location',
  };
  return names[target] ?? target;
}

function formatLevelName(target: LevelTarget): string {
  const names: Record<LevelTarget, string> = {
    volume: 'Volume',
    brightness: 'Brightness',
    media_volume: 'Media volume',
    ring_volume: 'Ring volume',
    alarm_volume: 'Alarm volume',
  };
  return names[target] ?? target;
}
