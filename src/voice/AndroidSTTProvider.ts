/**
 * AVA — Android RecognitionService STT Provider
 * Uses the native AVAVoiceModule bridge (Kotlin) which wraps
 * android.speech.SpeechRecognizer with offline preference.
 */
import {NativeModules, NativeEventEmitter, EmitterSubscription} from 'react-native';
import type {STTProvider} from './STTProvider';
import type {STTResult, STTError} from '../types';
import {logger} from '../utils/logger';

const {AVAVoiceModule} = NativeModules;
const TAG = 'AndroidSTT';

export class AndroidSTTProvider implements STTProvider {
  readonly providerName = 'AndroidRecognitionService';

  onResult: ((r: STTResult) => void) | null = null;
  onError: ((e: STTError) => void) | null = null;
  onStart: (() => void) | null = null;
  onEnd: (() => void) | null = null;
  onPartialResult: ((partial: string) => void) | null = null;

  private emitter: NativeEventEmitter | null = null;
  private subscriptions: EmitterSubscription[] = [];

  constructor() {
    if (AVAVoiceModule) {
      this.emitter = new NativeEventEmitter(AVAVoiceModule);
      this._attachListeners();
    } else {
      logger.warn(TAG, 'AVAVoiceModule not found — running in mock mode');
    }
  }

  private _attachListeners(): void {
    if (!this.emitter) return;

    this.subscriptions.push(
      this.emitter.addListener('AVA_STT_RESULT', (data: STTResult) => {
        logger.debug(TAG, `Result: "${data.transcript}" conf=${data.confidence}`);
        this.onResult?.(data);
      }),
    );

    this.subscriptions.push(
      this.emitter.addListener('AVA_STT_PARTIAL', (partial: string) => {
        this.onPartialResult?.(partial);
      }),
    );

    this.subscriptions.push(
      this.emitter.addListener('AVA_STT_ERROR', (err: STTError) => {
        logger.error(TAG, `STT Error ${err.code}: ${err.message}`);
        this.onError?.(err);
      }),
    );

    this.subscriptions.push(
      this.emitter.addListener('AVA_STT_START', () => {
        logger.info(TAG, 'Listening started');
        this.onStart?.();
      }),
    );

    this.subscriptions.push(
      this.emitter.addListener('AVA_STT_END', () => {
        logger.info(TAG, 'Listening ended');
        this.onEnd?.();
      }),
    );
  }

  async startListening(): Promise<void> {
    logger.info(TAG, 'startListening()');
    if (!AVAVoiceModule) {
      // Mock mode for development without device
      logger.warn(TAG, 'Mock STT: simulating result in 2s');
      setTimeout(() => {
        this.onResult?.({
          transcript: 'turn on wifi',
          confidence: 0.95,
          isFinal: true,
        });
      }, 2000);
      return;
    }
    await AVAVoiceModule.startListening();
  }

  async stopListening(): Promise<void> {
    logger.info(TAG, 'stopListening()');
    if (!AVAVoiceModule) return;
    await AVAVoiceModule.stopListening();
  }

  async isOfflineAvailable(): Promise<boolean> {
    if (!AVAVoiceModule) return false;
    return await AVAVoiceModule.isOfflineAvailable();
  }

  destroy(): void {
    this.subscriptions.forEach(s => s.remove());
    this.subscriptions = [];
  }
}
