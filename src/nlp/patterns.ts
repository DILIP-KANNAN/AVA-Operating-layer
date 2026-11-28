/**
 * AVA — Rule-based Pattern Definitions (Layer 1 NLP)
 * Each pattern maps a regex to an intent + entity extractor.
 * Ordered from most specific to most general.
 */
import type {ParsedIntent, ParsedEntity, IntentName} from '../types';

interface Pattern {
  intent: IntentName;
  regex: RegExp;
  extract: (match: RegExpMatchArray, raw: string) => ParsedEntity;
}

// ── Helper maps ───────────────────────────────────────────────────────────────

const ON_WORDS = /\b(on|enable|activate|start|turn on|switch on|open)\b/i;
const OFF_WORDS = /\b(off|disable|deactivate|stop|turn off|switch off|close)\b/i;
const TOGGLE_WORDS = /\b(toggle|switch|flip)\b/i;

function detectSettingAction(text: string): 'on' | 'off' | 'toggle' {
  if (OFF_WORDS.test(text)) return 'off';
  if (ON_WORDS.test(text)) return 'on';
  return 'toggle';
}

// ── Patterns ──────────────────────────────────────────────────────────────────

export const PATTERNS: Pattern[] = [
  // ── ROLLBACK: Undo last action / workflow ──────────────────────────────────
  {
    intent: 'ROLLBACK',
    regex: /\b(undo|rollback|revert|restore)\s*(that|last\s*action|workflow|settings|changes)?\b/i,
    extract: () => ({}),
  },

  // ── SETTINGS: WiFi ────────────────────────────────────────────────────────
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(wifi|wi-fi|wireless|internet)\b/i,
    extract: (_, raw) => ({
      setting: 'wifi',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── SETTINGS: Bluetooth ───────────────────────────────────────────────────
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(bluetooth|bt)\b/i,
    extract: (_, raw) => ({
      setting: 'bluetooth',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── SETTINGS: Flashlight / Torch ─────────────────────────────────────────
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(flashlight|torch|flash light)\b/i,
    extract: (_, raw) => ({
      setting: 'flashlight',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── SETTINGS: Airplane mode ───────────────────────────────────────────────
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(airplane|aeroplane|flight mode|plane mode)\b/i,
    extract: (_, raw) => ({
      setting: 'airplane_mode',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── SETTINGS: Do Not Disturb (must come before hotspot — longer phrase match) ─
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(do not disturb|dnd|silent mode|silence)\b/i,
    extract: (_, raw) => ({
      setting: 'do_not_disturb',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── SETTINGS: Hotspot ────────────────────────────────────────────────────
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(hotspot|mobile hotspot|personal hotspot|tethering)\b/i,
    extract: (_, raw) => ({
      setting: 'hotspot',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── SETTINGS: Auto-rotate ─────────────────────────────────────────────────
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(auto.?rotate|screen rotation|rotate)\b/i,
    extract: (_, raw) => ({
      setting: 'auto_rotate',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── SETTINGS: Location / GPS ──────────────────────────────────────────────
  {
    intent: 'SETTINGS_CONTROL',
    regex: /\b(location|gps|location service)\b/i,
    extract: (_, raw) => ({
      setting: 'location',
      settingAction: detectSettingAction(raw),
    }),
  },

  // ── ADJUST: Volume with percentage or value ──────────────────────────────
  {
    intent: 'ADJUST_LEVEL',
    regex: /\b(?:set|change)?\s*(?:the\s+)?(volume|sound)\s*(?:to\s+)?(\d{1,3})\s*(%|percent)?\b/i,
    extract: (match) => ({
      levelTarget: 'volume',
      levelValue: Math.min(100, Math.max(0, parseInt(match[2], 10))),
    }),
  },

  // ── ADJUST: Volume direction ─────────────────────────────────────────────
  {
    intent: 'ADJUST_LEVEL',
    regex: /\b(increase|raise|turn up|louder|boost|decrease|lower|turn down|reduce|drop|quieter|mute)\s*(?:the\s+)?(volume|sound)\b|\b(volume|sound)\s*(?:level\s*)?(up|down)\b/i,
    extract: (_, raw) => {
      const isDown = /decrease|lower|turn down|reduce|drop|quieter|mute|down/i.test(raw);
      return {
        levelTarget: 'volume',
        levelDirection: isDown ? 'down' : 'up',
      };
    },
  },

  // ── ADJUST: Brightness with percentage or value ───────────────────────────
  {
    intent: 'ADJUST_LEVEL',
    regex: /\b(?:set|change)?\s*(?:the\s+)?(brightness|screen brightness)\s*(?:to\s+)?(\d{1,3})\s*(%|percent)?\b/i,
    extract: (match) => ({
      levelTarget: 'brightness',
      levelValue: Math.min(100, Math.max(0, parseInt(match[2], 10))),
    }),
  },

  // ── ADJUST: Brightness direction ─────────────────────────────────────────
  {
    intent: 'ADJUST_LEVEL',
    regex: /\b(increase|raise|turn up|brighter|boost|decrease|lower|turn down|reduce|dim|dimmer)\s*(?:the\s+)?(brightness|screen)\b|\b(brightness)\s*(up|down)\b/i,
    extract: (_, raw) => {
      const isDown = /decrease|lower|turn down|reduce|dim|dimmer|down/i.test(raw);
      return {
        levelTarget: 'brightness',
        levelDirection: isDown ? 'down' : 'up',
      };
    },
  },

  // ── MAKE CALL ─────────────────────────────────────────────────────────────
  {
    intent: 'MAKE_CALL',
    regex: /\b(call|ring|phone|dial)\s+(.+?)(\s+for me)?\s*$/i,
    extract: (match) => ({
      contactName: match[2].trim(),
    }),
  },

  // ── SEND SMS ──────────────────────────────────────────────────────────────
  {
    intent: 'SEND_SMS',
    regex: /\b(send|text|message|sms|whatsapp)\s+(.+?)\s+(saying|that|message|:)\s+(.+)$/i,
    extract: (match) => ({
      contactName: match[2].trim(),
      messageBody: match[4].trim(),
    }),
  },

  // ── SEND SMS (short form: "text mom hi") ─────────────────────────────────
  {
    intent: 'SEND_SMS',
    regex: /^(text|sms)\s+(\w+)\s+(.+)$/i,
    extract: (match) => ({
      contactName: match[2].trim(),
      messageBody: match[3].trim(),
    }),
  },

  // ── LAUNCH APP ────────────────────────────────────────────────────────────
  {
    intent: 'LAUNCH_APP',
    regex: /\b(open|launch|start|go to|run)\s+(.+?)(\s+app)?\s*$/i,
    extract: (match) => ({
      appName: match[2].trim(),
    }),
  },

  // ── MEDIA CONTROL ────────────────────────────────────────────────────────
  {
    intent: 'MEDIA_CONTROL',
    regex: /\b(play|pause|next|previous|skip|stop)\b.{0,30}(music|song|track|audio|video|media)?\b/i,
    extract: (match) => {
      const verb = match[1].toLowerCase();
      const actionMap: Record<string, 'play' | 'pause' | 'next' | 'previous' | 'stop'> = {
        play: 'play',
        pause: 'pause',
        next: 'next',
        skip: 'next',
        previous: 'previous',
        stop: 'stop',
      };
      return {
        mediaAction: actionMap[verb] ?? 'play',
      };
    },
  },
];

// ── Matcher ───────────────────────────────────────────────────────────────────

/**
 * Try all rule-based patterns against input text.
 * Returns the first match as a ParsedIntent, or null if nothing matches.
 */
export function matchRules(text: string): ParsedIntent | null {
  const normalized = text.trim().toLowerCase();

  for (const pattern of PATTERNS) {
    const match = normalized.match(pattern.regex);
    if (match) {
      const entities = pattern.extract(match, normalized);
      return {
        intent: pattern.intent,
        entities,
        confidence: 0.92,  // rule-based confidence is high
        rawText: text,
        source: 'rule',
      };
    }
  }

  return null;
}
