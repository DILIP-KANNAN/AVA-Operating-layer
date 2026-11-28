/**
 * AVA — NLP.js / Compromise-based Layer 2 Classifier
 * Handles ambiguous phrasing that rule-based regex misses.
 * Uses compromise.js for POS tagging + lightweight entity extraction.
 *
 * This runs fully on-device, zero network.
 */
import nlp from 'compromise';
import type {ParsedIntent, ParsedEntity, IntentName} from '../types';
import {logger} from '../utils/logger';

const TAG = 'NLPClassifier';

// ── Intent keyword maps ───────────────────────────────────────────────────────

const INTENT_KEYWORDS: Array<{intent: IntentName; keywords: string[]}> = [
  {
    intent: 'SETTINGS_CONTROL',
    keywords: ['wifi', 'bluetooth', 'flashlight', 'torch', 'airplane', 'hotspot', 'rotate', 'location', 'gps', 'dnd', 'silent'],
  },
  {
    intent: 'ADJUST_LEVEL',
    keywords: ['volume', 'brightness', 'louder', 'quieter', 'brighter', 'dimmer', 'sound'],
  },
  {
    intent: 'LAUNCH_APP',
    keywords: ['open', 'launch', 'start', 'run', 'go', 'load'],
  },
  {
    intent: 'MAKE_CALL',
    keywords: ['call', 'ring', 'phone', 'dial', 'contact'],
  },
  {
    intent: 'SEND_SMS',
    keywords: ['message', 'text', 'sms', 'send', 'whatsapp', 'msg'],
  },
  {
    intent: 'MEDIA_CONTROL',
    keywords: ['play', 'pause', 'music', 'song', 'track', 'next', 'previous', 'skip'],
  },
];

// ── Main classifier ───────────────────────────────────────────────────────────

export function classifyWithNLP(text: string): ParsedIntent | null {
  const doc = nlp(text.toLowerCase());
  const words = text.toLowerCase().split(/\s+/);

  let bestIntent: IntentName | null = null;
  let bestScore = 0;

  for (const {intent, keywords} of INTENT_KEYWORDS) {
    let score = 0;
    for (const kw of keywords) {
      if (words.some(w => w.includes(kw))) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIntent = intent;
    }
  }

  if (!bestIntent || bestScore === 0) {
    logger.debug(TAG, `No intent detected for: "${text}"`);
    return null;
  }

  const entities = extractEntities(bestIntent, text, doc);
  const confidence = Math.min(0.5 + bestScore * 0.1, 0.85); // NLP is less certain than rules

  logger.debug(TAG, `Classified as ${bestIntent} (score=${bestScore}, conf=${confidence})`);

  return {
    intent: bestIntent,
    entities,
    confidence,
    rawText: text,
    source: 'nlp',
  };
}

// ── Entity extraction per intent ─────────────────────────────────────────────

function extractEntities(intent: IntentName, text: string, doc: ReturnType<typeof nlp>): ParsedEntity {
  switch (intent) {
    case 'LAUNCH_APP': {
      // Try to extract the noun phrase after action verb
      const nouns = doc.nouns().out('array') as string[];
      const verbIdx = text.search(/\b(open|launch|start|run)\b/i);
      if (verbIdx !== -1) {
        const afterVerb = text.slice(verbIdx).replace(/^(open|launch|start|run)\s+/i, '').trim();
        return {appName: afterVerb || nouns[0]};
      }
      return {appName: nouns[0]};
    }

    case 'MAKE_CALL': {
      const afterCall = text.replace(/^.*(call|ring|phone|dial)\s+/i, '').trim();
      return {contactName: afterCall};
    }

    case 'SEND_SMS': {
      const people = doc.people().out('array') as string[];
      return {contactName: people[0] ?? extractNameAfterVerb(text)};
    }

    case 'ADJUST_LEVEL': {
      const isVolume = /volume|sound|louder|quieter/i.test(text);
      const pct = text.match(/(\d+)\s*(%|percent)/);
      return {
        levelTarget: isVolume ? 'volume' : 'brightness',
        levelValue: pct ? parseInt(pct[1], 10) : undefined,
        levelDirection: /up|raise|increase|louder|brighter/i.test(text) ? 'up' : 'down',
      };
    }

    default:
      return {};
  }
}

function extractNameAfterVerb(text: string): string {
  const match = text.match(/\b(?:text|message|sms|send)\s+(\w+)/i);
  return match?.[1] ?? '';
}
