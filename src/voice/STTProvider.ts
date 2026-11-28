/**
 * AVA — STT Provider Interface
 * All speech-to-text implementations must conform to this interface.
 * Swap providers without touching any consumer code.
 */
import type {STTResult, STTError} from '../types';

export interface STTProvider {
  /** Start listening for speech input */
  startListening(): Promise<void>;

  /** Stop listening */
  stopListening(): Promise<void>;

  /** True if offline speech recognition is available */
  isOfflineAvailable(): Promise<boolean>;

  /** Provider name for debugging */
  readonly providerName: string;

  // Event handlers — set these before calling startListening()
  onResult: ((result: STTResult) => void) | null;
  onError: ((error: STTError) => void) | null;
  onStart: (() => void) | null;
  onEnd: (() => void) | null;
  onPartialResult: ((partial: string) => void) | null;
}
