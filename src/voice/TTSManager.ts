/**
 * AVA — TTS Manager (Fixed)
 *
 * Fix 2: Added stop() before speak() — if TTS is already playing when the
 * user taps to speak, the old speech is cancelled first before STT starts.
 * The isSpeaking flag lets callers check if speech is in progress.
 */
import {AndroidTTSProvider} from './AndroidTTSProvider';
import type {TTSProvider, TTSSpeakOptions} from './TTSProvider';
import {logger} from '../utils/logger';

const TAG = 'TTSManager';

export class TTSManager {
  private static _instance: TTSManager | null = null;
  private _provider: TTSProvider;
  private _isSpeaking = false;

  private constructor() {
    this._provider = new AndroidTTSProvider();
    logger.info(TAG, `Initialized with provider: ${this._provider.providerName}`);
  }

  static getInstance(): TTSManager {
    if (!TTSManager._instance) {
      TTSManager._instance = new TTSManager();
    }
    return TTSManager._instance;
  }

  get isSpeaking(): boolean {
    return this._isSpeaking;
  }

  /**
   * Stop any current speech immediately.
   * Called before startListening so TTS never overlaps STT.
   */
  async stopNow(): Promise<void> {
    if (this._isSpeaking) {
      this._isSpeaking = false;
      this._provider.onDone = null;
      await this._provider.stop();
      logger.info(TAG, 'Speech stopped (interrupted for STT)');
    }
  }

  /**
   * Speak a response aloud.
   * @param text   The text to speak
   * @param onDone Optional callback when speech finishes
   */
  async speak(text: string, onDone?: () => void, options?: TTSSpeakOptions): Promise<void> {
    this._isSpeaking = true;

    this._provider.onDone = () => {
      this._isSpeaking = false;
      onDone?.();
    };
    this._provider.onError = (err) => {
      this._isSpeaking = false;
      logger.error(TAG, `TTS failed: ${err}`);
      onDone?.(); // still call done so pipeline doesn't stall
    };
    await this._provider.speak(text, options);
  }

  async stop(): Promise<void> {
    this._isSpeaking = false;
    await this._provider.stop();
  }

  setProvider(provider: TTSProvider): void {
    logger.info(TAG, `Switching TTS provider to: ${provider.providerName}`);
    this._provider = provider;
  }

  get currentProviderName(): string {
    return this._provider.providerName;
  }
}
