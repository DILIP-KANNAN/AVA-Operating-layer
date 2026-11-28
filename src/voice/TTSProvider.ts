/**
 * AVA — TTS Provider Interface
 * All text-to-speech implementations must conform to this interface.
 */
export interface TTSProvider {
  speak(text: string, options?: TTSSpeakOptions): Promise<void>;
  stop(): Promise<void>;
  setLanguage(locale: string): Promise<boolean>;
  setPitch(pitch: number): void;     // 0.5–2.0, default 1.0
  setSpeechRate(rate: number): void; // 0.5–2.0, default 1.0
  readonly providerName: string;
  onDone: (() => void) | null;
  onError: ((error: string) => void) | null;
}

export interface TTSSpeakOptions {
  pitch?: number;
  rate?: number;
  language?: string;
}
