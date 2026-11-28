/**
 * AVA — Intent Engine
 * Two-layer NLP pipeline:
 *   Layer 1: Rule-based regex (fast, high confidence, covers ~80% of commands)
 *   Layer 2: NLP.js / compromise fallback (catches ambiguous/natural phrasing)
 *
 * Also handles follow-up resolution (e.g., "turn it off" after WiFi command).
 */
import {matchRules} from './patterns';
import {classifyWithNLP} from './nlpClassifier';
import {LLMEngine} from './LLMEngine';
import type {ParsedIntent, IntentName, ParsedEntity} from '../types';
import {logger} from '../utils/logger';

const TAG = 'IntentEngine';

// Stores the last successful intent for follow-up resolution
let _lastIntent: ParsedIntent | null = null;

// ── Follow-up patterns ────────────────────────────────────────────────────────

const FOLLOW_UP_PATTERNS = [
  /\b(turn it off|disable it|switch it off|stop it)\b/i,
  /\b(turn it on|enable it|switch it on|start it)\b/i,
  /\b(yes|yeah|yep|correct|confirm|do it|proceed|sure|ok)\b/i,
  /\b(no|nope|cancel|abort|don't|do not)\b/i,
];

function isFollowUp(text: string): boolean {
  return FOLLOW_UP_PATTERNS.some(p => p.test(text));
}

function resolveFollowUp(text: string): ParsedIntent | null {
  if (!_lastIntent) return null;

  const lower = text.toLowerCase();
  const isOff = /off|disable|stop|no|cancel/i.test(lower);
  const isOn = /on|enable|start|yes|confirm|proceed/i.test(lower);

  if (_lastIntent.intent === 'SETTINGS_CONTROL' && (isOff || isOn)) {
    return {
      ..._lastIntent,
      entities: {
        ..._lastIntent.entities,
        settingAction: isOff ? 'off' : 'on',
      },
      rawText: text,
      source: 'rule',
      confidence: 0.88,
    };
  }

  // Confirmation follow-up (for calls/SMS)
  if (_lastIntent.intent === 'MAKE_CALL' || _lastIntent.intent === 'SEND_SMS') {
    if (isOn) {
      return {
        ..._lastIntent,
        rawText: text,
        source: 'rule',
        confidence: 0.95,
        intent: ('CONFIRM_' + _lastIntent.intent) as IntentName,
      };
    }
    if (isOff) {
      return {
        intent: 'UNKNOWN',
        entities: {},
        confidence: 1.0,
        rawText: text,
        source: 'rule',
      };
    }
  }

  return null;
}

// ── Main parse function ───────────────────────────────────────────────────────

/**
 * Parse user input into a structured intent.
 *
 * @param text   Raw transcribed or typed text
 * @returns      ParsedIntent object
 */
export function parseIntent(text: string): ParsedIntent {
  const trimmed = text.trim();

  if (!trimmed) {
    return {intent: 'UNKNOWN', entities: {}, confidence: 0, rawText: text, source: 'rule'};
  }

  logger.info(TAG, `Parsing: "${trimmed}"`);

  // ── Check for follow-up first ──────────────────────────────────────────────
  if (isFollowUp(trimmed)) {
    const resolved = resolveFollowUp(trimmed);
    if (resolved) {
      logger.info(TAG, `Follow-up resolved: ${resolved.intent}`);
      return resolved;
    }
  }

  // ── Layer 1: Rule-based ───────────────────────────────────────────────────
  const ruleResult = matchRules(trimmed);
  if (ruleResult && ruleResult.confidence >= 0.85) {
    logger.info(TAG, `Rule match: ${ruleResult.intent} (${ruleResult.confidence})`);
    _lastIntent = ruleResult;
    return ruleResult;
  }

  // ── Layer 2 & 3: NLP Classifier & On-Device SLM Reasoning ───────────────
  const nlpResult = classifyWithNLP(trimmed);
  const llmResult = LLMEngine.getInstance().inferSync(trimmed);

  // If SLM has higher confidence or NLP didn't match, SLM takes precedence
  if (llmResult && (!nlpResult || llmResult.confidence >= nlpResult.confidence)) {
    logger.info(TAG, `SLM reasoning match: ${llmResult.intent} (${llmResult.confidence})`);
    _lastIntent = llmResult;
    return llmResult;
  }

  if (nlpResult) {
    // If both matched, pick highest confidence or merge
    if (ruleResult) {
      const merged = mergeResults(ruleResult, nlpResult);
      logger.info(TAG, `Hybrid match: ${merged.intent} (${merged.confidence})`);
      _lastIntent = merged;
      return merged;
    }
    logger.info(TAG, `NLP match: ${nlpResult.intent} (${nlpResult.confidence})`);
    _lastIntent = nlpResult;
    return nlpResult;
  }

  // ── No match ──────────────────────────────────────────────────────────────
  const unknown: ParsedIntent = {
    intent: 'UNKNOWN',
    entities: {},
    confidence: 0,
    rawText: text,
    source: 'rule',
  };

  logger.warn(TAG, `No intent matched for: "${trimmed}"`);
  return unknown;
}

// ── Merge two results when both fire ─────────────────────────────────────────

function mergeResults(rule: ParsedIntent, nlp: ParsedIntent): ParsedIntent {
  if (rule.intent === nlp.intent) {
    // Same intent — merge entities, take rule confidence
    return {
      ...rule,
      entities: {...nlp.entities, ...rule.entities}, // rule entities win
      source: 'hybrid',
      confidence: Math.max(rule.confidence, nlp.confidence),
    };
  }
  // Different intents — trust the higher confidence
  return rule.confidence >= nlp.confidence ? rule : nlp;
}

// ── Exposed utility ───────────────────────────────────────────────────────────

export function getLastIntent(): ParsedIntent | null {
  return _lastIntent;
}

export function clearLastIntent(): void {
  _lastIntent = null;
}
