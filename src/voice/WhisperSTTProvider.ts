/**
 * AVA — Local Whisper STT Provider
 *
 * 100% offline, on-device neural speech recognition using whisper.rn
 * and bundled ggml-tiny.bin (~75MB).
 *
 * Audio capture is handled via AVAVoiceModule (16kHz mono 16-bit PCM WAV with silence detection).
 */
import {NativeModules, NativeEventEmitter} from 'react-native';
import {initWhisper, WhisperContext} from 'whisper.rn';
import type {STTProvider} from './STTProvider';
import type {STTResult, STTError} from '../types';
import {logger} from '../utils/logger';

const TAG = 'WhisperSTTProvider';
const {AVAVoiceModule} = NativeModules;
const voiceEmitter = AVAVoiceModule ? new NativeEventEmitter(AVAVoiceModule) : null;

// Maximum recording duration before auto-stopping (fallback)
const AUTO_STOP_MS = 3800;

export class WhisperSTTProvider implements STTProvider {
  readonly providerName = 'WhisperLocal';

  onResult: ((r: STTResult) => void) | null = null;
  onError: ((e: STTError) => void) | null = null;
  onStart: (() => void) | null = null;
  onEnd: (() => void) | null = null;
  onPartialResult: ((partial: string) => void) | null = null;

  private static _whisperContext: WhisperContext | null = null;
  private static _initPromise: Promise<WhisperContext> | null = null;
  private _isRecording = false;
  private _isTranscribing = false;
  private _autoStopTimer: ReturnType<typeof setTimeout> | null = null;
  private _silenceSubscription: any = null;

  constructor() {
    if (voiceEmitter) {
      this._silenceSubscription = voiceEmitter.addListener('AVA_AUDIO_SILENCE_DETECTED', () => {
        if (this._isRecording && !this._isTranscribing) {
          logger.info(TAG, 'Native silence detected: stopping recording for transcription');
          this.stopListening().catch(err => {
            logger.warn(TAG, `Error on silence auto-stop: ${err}`);
          });
        }
      });
    }
  }

  static async warmUp(): Promise<void> {
    try {
      if (!WhisperSTTProvider._whisperContext) {
        if (!WhisperSTTProvider._initPromise) {
          WhisperSTTProvider._initPromise = initWhisper({
            filePath: 'whisper/ggml-tiny.bin',
            isBundleAsset: true,
          });
        }
        WhisperSTTProvider._whisperContext = await WhisperSTTProvider._initPromise;
        logger.info(TAG, 'Whisper model pre-warmed successfully');
      }
    } catch (e) {
      logger.warn(TAG, `Whisper warmUp failed: ${e}`);
    }
  }

  private async _ensureContext(): Promise<WhisperContext> {
    if (WhisperSTTProvider._whisperContext) {
      return WhisperSTTProvider._whisperContext;
    }
    if (!WhisperSTTProvider._initPromise) {
      logger.info(TAG, 'Initializing Whisper model from assets/whisper/ggml-tiny.bin...');
      WhisperSTTProvider._initPromise = initWhisper({
        filePath: 'whisper/ggml-tiny.bin',
        isBundleAsset: true,
      });
    }
    WhisperSTTProvider._whisperContext = await WhisperSTTProvider._initPromise;
    logger.info(TAG, 'Whisper model ready for inference');
    return WhisperSTTProvider._whisperContext;
  }

  async startListening(): Promise<void> {
    try {
      if (this._isTranscribing) {
        logger.warn(TAG, 'startListening called while previous transcription is in progress, ignoring');
        return;
      }

      if (this._isRecording) {
        await this.stopListening();
      }

      // Ensure model context is ready
      await this._ensureContext();

      // Start native 16kHz mono WAV recording
      await AVAVoiceModule.startAudioRecording();
      this._isRecording = true;
      this.onStart?.();

      // Set fallback auto-stop timer
      if (this._autoStopTimer) {
        clearTimeout(this._autoStopTimer);
      }
      this._autoStopTimer = setTimeout(() => {
        if (this._isRecording && !this._isTranscribing) {
          logger.info(TAG, 'Auto-stopping recording after max timeout');
          this.stopListening().catch(err => {
            logger.warn(TAG, `Auto-stop error: ${err}`);
          });
        }
      }, AUTO_STOP_MS);

    } catch (e: any) {
      this._isRecording = false;
      logger.error(TAG, `startListening failed: ${e?.message ?? e}`);
      this.onError?.({
        code: -1,
        message: e?.message ?? 'Failed to start Whisper recording',
      });
    }
  }

  async stopListening(): Promise<void> {
    if (this._autoStopTimer) {
      clearTimeout(this._autoStopTimer);
      this._autoStopTimer = null;
    }

    if (!this._isRecording || this._isTranscribing) {
      return;
    }

    this._isRecording = false;
    this._isTranscribing = true;
    this.onEnd?.();

    try {
      const wavPath = await AVAVoiceModule.stopAudioRecording();
      if (!wavPath) {
        this._isTranscribing = false;
        this.onError?.({code: 7, message: 'No audio captured'});
        return;
      }

      const context = await this._ensureContext();
      const t0 = Date.now();
      const {promise} = context.transcribe(wavPath, {
        language: 'en',
        maxThreads: 4,
      });

      const res = await promise;
      const latency = Date.now() - t0;
      logger.info(TAG, `Transcription completed in ${latency}ms: "${res.result}"`);

      // Clean common whisper hallucinations or silence markers
      const rawText = res.result || '';
      const cleaned = rawText
        .replace(/\[.*?\]/g, '')
        .replace(/\(.*?\)/g, '')
        .replace(/\*.*?\*/g, '')
        .trim();

      this._isTranscribing = false;

      if (cleaned.length > 0) {
        this.onResult?.({
          transcript: cleaned,
          confidence: 0.95,
          isFinal: true,
        });
      } else {
        this.onError?.({code: 7, message: 'No speech recognized'});
      }
    } catch (e: any) {
      this._isTranscribing = false;
      logger.error(TAG, `stopListening transcription failed: ${e?.message ?? e}`);
      this.onError?.({
        code: -2,
        message: e?.message ?? 'Transcription failed',
      });
    }
  }

  async isOfflineAvailable(): Promise<boolean> {
    return true; // 100% on-device
  }
}