/**
 * AVA — Wake Word Manager
 *
 * Coordinates optional background wake word detection ("Hey AVA").
 * When enabled, listens in background and automatically opens speech mode.
 */
import {NativeModules, NativeEventEmitter} from 'react-native';
import {logger} from '../utils/logger';

const TAG = 'WakeWordManager';
const {AVAWakeWordModule} = NativeModules;
const emitter = AVAWakeWordModule ? new NativeEventEmitter(AVAWakeWordModule) : null;

export class WakeWordManager {
  private static _instance: WakeWordManager | null = null;
  private _onDetectedCallback: (() => void) | null = null;
  private _isEnabled = false;

  private constructor() {
    if (emitter) {
      emitter.addListener('AVA_WAKE_WORD_DETECTED', () => {
        logger.info(TAG, 'Wake word "Hey AVA" detected!');
        this._onDetectedCallback?.();
      });
    }
  }

  static getInstance(): WakeWordManager {
    if (!WakeWordManager._instance) {
      WakeWordManager._instance = new WakeWordManager();
    }
    return WakeWordManager._instance;
  }

  setOnDetected(callback: () => void): void {
    this._onDetectedCallback = callback;
  }

  async isAvailable(): Promise<boolean> {
    return !!AVAWakeWordModule;
  }

  async getEnabled(): Promise<boolean> {
    try {
      if (AVAWakeWordModule?.getWakeWordEnabled) {
        this._isEnabled = await AVAWakeWordModule.getWakeWordEnabled();
      }
      return this._isEnabled;
    } catch (e) {
      logger.warn(TAG, `getWakeWordEnabled failed: ${e}`);
      return false;
    }
  }

  async setEnabled(enabled: boolean): Promise<boolean> {
    try {
      if (AVAWakeWordModule?.setWakeWordEnabled) {
        await AVAWakeWordModule.setWakeWordEnabled(enabled);
        this._isEnabled = enabled;
        logger.info(TAG, `Wake word set to: ${enabled}`);
        return true;
      }
      return false;
    } catch (e) {
      logger.warn(TAG, `setWakeWordEnabled failed: ${e}`);
      return false;
    }
  }

  async isRunning(): Promise<boolean> {
    try {
      if (AVAWakeWordModule?.isWakeWordRunning) {
        return await AVAWakeWordModule.isWakeWordRunning();
      }
      return false;
    } catch {
      return false;
    }
  }

  async pause(): Promise<void> {
    try {
      if (AVAWakeWordModule?.pauseWakeWord) {
        await AVAWakeWordModule.pauseWakeWord();
        logger.debug(TAG, 'Wake word paused (microphone freed)');
      }
    } catch (e) {
      logger.warn(TAG, `pause failed: ${e}`);
    }
  }

  async resume(): Promise<void> {
    try {
      if (AVAWakeWordModule?.resumeWakeWord) {
        await AVAWakeWordModule.resumeWakeWord();
        logger.debug(TAG, 'Wake word resumed');
      }
    } catch (e) {
      logger.warn(TAG, `resume failed: ${e}`);
    }
  }
}
