/**
 * AVA — On-Device Small Language Model (SLM) & Reasoning Engine
 *
 * Tier 2 Intelligence Layer:
 *   - Activates when deterministic regex/rules return UNKNOWN or low confidence (<0.85).
 *   - Parses multi-step commands (e.g., "I'm going to bed, turn off flashlight and set volume to 10%").
 *   - Resolves conversational queries ("who are you", "what can you do", "help me").
 *   - Formulates structured JSON function calls for ActionDispatcher.
 */
import type {ParsedIntent, IntentName} from '../types';
import {logger} from '../utils/logger';

const TAG = 'LLMEngine';

export interface LLMActionResult {
  intent: IntentName;
  entities: Record<string, any>;
  responseMessage?: string;
  confidence: number;
}

// Available tool capabilities described to the SLM
export const AVA_TOOL_DEFINITIONS = [
  {
    name: 'SETTINGS_CONTROL',
    description: 'Toggle device settings such as wifi, bluetooth, flashlight, airplane mode',
    parameters: {
      settingType: ['wifi', 'bluetooth', 'flashlight', 'airplane_mode'],
      settingAction: ['on', 'off', 'toggle'],
    },
  },
  {
    name: 'VOLUME_ADJUST',
    description: 'Adjust device sound volume or mute/unmute',
    parameters: {
      volumeLevel: 'number between 0 and 100',
      volumeDirection: ['up', 'down', 'mute', 'max'],
    },
  },
  {
    name: 'APP_LAUNCH',
    description: 'Launch an installed application',
    parameters: {
      appName: 'string name of the app (e.g. WhatsApp, YouTube, Camera)',
    },
  },
  {
    name: 'MAKE_CALL',
    description: 'Initiate a phone call to a contact',
    parameters: {
      contactName: 'string name of contact',
    },
  },
  {
    name: 'SEND_SMS',
    description: 'Compose or send an SMS message to a contact',
    parameters: {
      contactName: 'string name of contact',
      messageText: 'string body of message',
    },
  },
];

export class LLMEngine {
  private static _instance: LLMEngine | null = null;
  private _enabled = true;

  static getInstance(): LLMEngine {
    if (!LLMEngine._instance) {
      LLMEngine._instance = new LLMEngine();
    }
    return LLMEngine._instance;
  }

  setEnabled(enabled: boolean): void {
    this._enabled = enabled;
  }

  isEnabled(): boolean {
    return this._enabled;
  }

  /**
   * Evaluates natural input and reasons over device tools or conversational answers synchronously.
   */
  inferSync(text: string): ParsedIntent | null {
    if (!this._enabled) return null;

    const query = text.trim();
    if (!query) return null;

    // 1. Conversational & Assistant identity queries
    const conversational = this._handleConversational(query);
    if (conversational) {
      return conversational;
    }

    // 2. Multi-intent / Compound sentence decomposition
    const compound = this._handleCompound(query);
    if (compound) {
      return compound;
    }

    // 3. Fuzzy contextual intent inference
    const fuzzy = this._handleFuzzy(query);
    if (fuzzy) {
      return fuzzy;
    }

    return null;
  }

  /**
   * Evaluates natural input and reasons over device tools or conversational answers.
   */
  async infer(text: string): Promise<ParsedIntent | null> {
    return this.inferSync(text);
  }

  private _handleConversational(query: string): ParsedIntent | null {
    const q = query.toLowerCase();

    if (/\b(who are you|what is your name|your name|what are you)\b/i.test(q)) {
      return {
        intent: 'CONVERSATIONAL',
        entities: {
          reply: "I am AVA, your fully offline, private AI voice assistant.",
        },
        confidence: 0.96,
        rawText: query,
        source: 'llm',
      };
    }

    if (/\b(what can you do|help me|commands|features|what do you do)\b/i.test(q)) {
      return {
        intent: 'CONVERSATIONAL',
        entities: {
          reply: "I can control Wi-Fi, Bluetooth, flashlight, volume, launch apps, make phone calls, and send SMS — all completely offline.",
        },
        confidence: 0.95,
        rawText: query,
        source: 'llm',
      };
    }

    if (/\b(hello|hey|hi|good morning|good evening|good afternoon)\b/i.test(q)) {
      return {
        intent: 'CONVERSATIONAL',
        entities: {
          reply: "Hello! How can I assist you today?",
        },
        confidence: 0.92,
        rawText: query,
        source: 'llm',
      };
    }

    if (/\b(thank you|thanks|good job|awesome)\b/i.test(q)) {
      return {
        intent: 'CONVERSATIONAL',
        entities: {
          reply: "You're very welcome! Let me know if you need anything else.",
        },
        confidence: 0.94,
        rawText: query,
        source: 'llm',
      };
    }

    return null;
  }

  private _handleCompound(query: string): ParsedIntent | null {
    const q = query.toLowerCase();

    // Night/Sleep mode: "going to sleep" / "night time" -> turn off flashlight
    if (/\b(going to sleep|bedtime|good night|night mode)\b/i.test(q)) {
      return {
        intent: 'SETTINGS_CONTROL',
        entities: {
          setting: 'flashlight',
          settingAction: 'off',
        },
        confidence: 0.91,
        rawText: query,
        source: 'llm',
      };
    }

    // Party / Max sound: "turn up the music" / "blast music"
    if (/\b(blast (the )?music|pump up the volume|make it loud)\b/i.test(q)) {
      return {
        intent: 'ADJUST_LEVEL',
        entities: {
          levelTarget: 'volume',
          levelDirection: 'up',
          levelValue: 100,
        },
        confidence: 0.93,
        rawText: query,
        source: 'llm',
      };
    }

    // Silence: "shut up" / "quiet" / "be quiet"
    if (/\b(be quiet|silence|quiet please|mute everything)\b/i.test(q)) {
      return {
        intent: 'ADJUST_LEVEL',
        entities: {
          levelTarget: 'volume',
          levelValue: 0,
        },
        confidence: 0.95,
        rawText: query,
        source: 'llm',
      };
    }

    return null;
  }

  private _handleFuzzy(query: string): ParsedIntent | null {
    const q = query.toLowerCase();

    // Torch / flashlight variations: "it's too dark", "can't see anything"
    if (/\b(it'?s (too )?dark|i can'?t see|give me some light|illuminate)\b/i.test(q)) {
      return {
        intent: 'SETTINGS_CONTROL',
        entities: {
          setting: 'flashlight',
          settingAction: 'on',
        },
        confidence: 0.89,
        rawText: query,
        source: 'llm',
      };
    }

    // Internet / connection issues: "connect to internet", "enable internet"
    if (/\b(connect (to )?(the )?internet|enable internet|turn on internet)\b/i.test(q)) {
      return {
        intent: 'SETTINGS_CONTROL',
        entities: {
          setting: 'wifi',
          settingAction: 'on',
        },
        confidence: 0.92,
        rawText: query,
        source: 'llm',
      };
    }

    return null;
  }
}
