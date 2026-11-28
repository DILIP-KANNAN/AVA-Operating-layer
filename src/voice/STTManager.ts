/**
 * AVA — STT Manager
 *
 * Supports Dual-Engine STT:
 *   1. Local Whisper STT (Default): 100% offline neural STT via whisper.rn & ggml-tiny.bin.
 *      Zero cloud dependency, zero FuntouchOS Error 11.
 *   2. Android Native STT (Fallback): Fast system recognizer with automatic transient
 *      error recovery (Error 11 backoff).
 */
import {AndroidSTTProvider} from './AndroidSTTProvider';
import {WhisperSTTProvider} from './WhisperSTTProvider';
import type {STTProvider} from './STTProvider';
import type {STTResult, STTError} from '../types';
import {logger} from '../utils/logger';

const TAG = 'STTManager';

// Error codes that are transient — safe to retry Android STT
const TRANSIENT_ERRORS = new Set([
  5,   // ERROR_CLIENT — recognizer destroyed mid-session
  8,   // ERROR_RECOGNIZER_BUSY
  11,  // FuntouchOS vendor error (recognizer not fully released yet)
]);

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 150;

export type STTEngineType = 'whisper' | 'android';

export class STTManager {
  private static _instance: STTManager | null = null;
  private _androidProvider: AndroidSTTProvider;
  private _whisperProvider: WhisperSTTProvider;
  private _engine: STTEngineType = 'whisper';
  private _retryCount = 0;

  private constructor() {
    this._androidProvider = new AndroidSTTProvider();
    this._whisperProvider = new WhisperSTTProvider();
    logger.info(TAG, 'STTManager initialized with Local Whisper STT as primary');
    // Pre-warm Whisper model asynchronously in the background
    WhisperSTTProvider.warmUp().catch(() => {});
  }

  static getInstance(): STTManager {
    if (!STTManager._instance) {
      STTManager._instance = new STTManager();
    }
    return STTManager._instance;
  }

  setEngine(engine: STTEngineType): void {
    this._engine = engine;
    logger.info(TAG, `STT engine switched to: ${engine}`);
  }

  getEngine(): STTEngineType {
    return this._engine;
  }

  async startListening(callbacks: {
    onResult: (r: STTResult) => void;
    onError?: (e: STTError) => void;
    onStart?: () => void;
    onEnd?: () => void;
    onPartialResult?: (p: string) => void;
  }): Promise<void> {
    this._retryCount = 0;

    if (this._engine === 'whisper') {
      try {
        await this._startWhisper(callbacks);
        return;
      } catch (err) {
        logger.warn(TAG, `Whisper start failed, falling back to Android STT: ${err}`);
        // Fall back to Android STT
      }
    }

    await this._startAndroidWithRetry(callbacks);
  }

  private async _startWhisper(callbacks: {
    onResult: (r: STTResult) => void;
    onError?: (e: STTError) => void;
    onStart?: () => void;
    onEnd?: () => void;
    onPartialResult?: (p: string) => void;
  }): Promise<void> {
    const provider = this._whisperProvider;

    provider.onResult = (r) => callbacks.onResult(r);
    provider.onStart = callbacks.onStart ?? null;
    provider.onEnd = callbacks.onEnd ?? null;
    provider.onPartialResult = callbacks.onPartialResult ?? null;

    provider.onError = async (err: STTError) => {
      logger.warn(TAG, `Whisper error (${err.code}): ${err.message}. Falling back to Android STT.`);
      // If Whisper failed to transcribe, fallback to Android STT
      await this._startAndroidWithRetry(callbacks);
    };

    await provider.startListening();
  }

  private async _startAndroidWithRetry(callbacks: {
    onResult: (r: STTResult) => void;
    onError?: (e: STTError) => void;
    onStart?: () => void;
    onEnd?: () => void;
    onPartialResult?: (p: string) => void;
  }): Promise<void> {
    const provider = this._androidProvider;

    provider.onResult = (r) => {
      this._retryCount = 0;
      callbacks.onResult(r);
    };
    provider.onStart = callbacks.onStart ?? null;
    provider.onEnd = callbacks.onEnd ?? null;
    provider.onPartialResult = callbacks.onPartialResult ?? null;

    provider.onError = async (err: STTError) => {
      logger.warn(TAG, `Android STT error ${err.code}: ${err.message}`);

      if (TRANSIENT_ERRORS.has(err.code) && this._retryCount < MAX_RETRIES) {
        this._retryCount++;
        logger.info(TAG, `Transient error — retry ${this._retryCount}/${MAX_RETRIES} in ${RETRY_DELAY_MS}ms`);
        await _delay(RETRY_DELAY_MS);
        await this._startAndroidWithRetry(callbacks);
        return;
      }

      const attempts = this._retryCount;
      this._retryCount = 0;
      logger.error(TAG, `STT failed after ${attempts} retries (code ${err.code}), surfacing error`);
      callbacks.onError?.(err);
    };

    logger.info(TAG, `startListening Android STT (attempt ${this._retryCount + 1})`);
    await provider.startListening();
  }

  async stopListening(): Promise<void> {
    this._retryCount = 0;
    if (this._engine === 'whisper') {
      try {
        await this._whisperProvider.stopListening();
        return;
      } catch (_) {}
    }
    await this._androidProvider.stopListening();
  }

  async isOfflineAvailable(): Promise<boolean> {
    if (this._engine === 'whisper') return true;
    return await this._androidProvider.isOfflineAvailable();
  }

  get currentProviderName(): string {
    return this._engine === 'whisper'
      ? this._whisperProvider.providerName
      : this._androidProvider.providerName;
  }
}

function _delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}