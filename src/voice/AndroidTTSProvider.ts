/**
 * AVA — Android TextToSpeech Provider
 * Wraps the native AVATTSModule bridge (Kotlin) which uses
 * android.speech.tts.TextToSpeech internally.
 */
import {NativeModules, NativeEventEmitter, EmitterSubscription} from 'react-native';
import type {TTSProvider, TTSSpeakOptions} from './TTSProvider';
import {logger} from '../utils/logger';

const {AVATTSModule} = NativeModules;
const TAG = 'AndroidTTS';

export class AndroidTTSProvider implements TTSProvider {
  readonly providerName = 'AndroidTextToSpeech';

  onDone: (() => void) | null = null;
  onError: ((error: string) => void) | null = null;

  private emitter: NativeEventEmitter | null = null;
  private subscriptions: EmitterSubscription[] = [];

  constructor() {
    if (AVATTSModule) {
      this.emitter = new NativeEventEmitter(AVATTSModule);
      this._attachListeners();
    } else {
      logger.warn(TAG, 'AVATTSModule not found — TTS will use console mock');
    }
  }

  private _attachListeners(): void {
    if (!this.emitter) return;

    this.subscriptions.push(
      this.emitter.addListener('AVA_TTS_DONE', () => {
        logger.debug(TAG, 'Speech done');
        this.onDone?.();
      }),
    );

    this.subscriptions.push(
      this.emitter.addListener('AVA_TTS_ERROR', (msg: string) => {
        logger.error(TAG, `TTS Error: ${msg}`);
        this.onError?.(msg);
      }),
    );
  }

  async speak(text: string, options?: TTSSpeakOptions): Promise<void> {
    logger.info(TAG, `speak: "${text}"`);

    if (!AVATTSModule) {
      // Mock: log the TTS output during development
      console.info(`[TTS MOCK] "${text}"`);
      setTimeout(() => this.onDone?.(), 500);
      return;
    }

    await AVATTSModule.speak(text, {
      pitch: options?.pitch ?? 1.0,
      rate: options?.rate ?? 1.0,
      language: options?.language ?? 'en-US',
    });
  }

  async stop(): Promise<void> {
    if (!AVATTSModule) return;
    await AVATTSModule.stop();
  }

  async setLanguage(locale: string): Promise<boolean> {
    if (!AVATTSModule) return false;
    return await AVATTSModule.setLanguage(locale);
  }

  setPitch(pitch: number): void {
    if (!AVATTSModule) return;
    AVATTSModule.setPitch(pitch);
  }

  setSpeechRate(rate: number): void {
    if (!AVATTSModule) return;
    AVATTSModule.setSpeechRate(rate);
  }

  destroy(): void {
    this.subscriptions.forEach(s => s.remove());
    this.subscriptions = [];
  }
}
