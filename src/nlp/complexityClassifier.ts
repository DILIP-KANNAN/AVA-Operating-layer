/**
 * AVA — Hybrid Dispatch Complexity Classifier (Phase 2 Step 5)
 *
 * Determines whether a user's goal should be:
 *   A) Fast-path: Phase 1 Rule Engine   (<10ms, no LLM invocation)
 *   B) Agentic:   Local LLM Orchestrator (Qwen3-4B, multi-step reasoning)
 *
 * Decision is made in <1ms before any inference begins.
 */

import type { ParsedIntent } from '../types';

export type DispatchRoute = 'rule_engine' | 'agent_orchestrator';

export interface ClassificationResult {
  route: DispatchRoute;
  confidence: number;
  reason: string;
  isHighRisk: boolean;   // Requires user confirmation before execution
  estimatedSteps: number; // 1 = simple, 2+ = multi-step
}

// ── Signals for multi-step / complexity detection ─────────────────────────────

/** Conjunctions that chain multiple distinct intents */
const MULTI_INTENT_CONJUNCTIONS = /\b(and (then|also)?|then|after that|also|additionally|plus|followed by)\b/i;

/** Conditional / reasoning language requiring LLM interpretation */
const CONDITIONAL_MARKERS = /\b(if|when|unless|depending|based on|first|before|after)\b/i;

/** Ambiguous / natural language goals without an explicit setting name */
const NATURAL_LANGUAGE_PATTERNS = /\b(prepare|setup|get ready|help me|make my phone|configure|optimize|go to sleep|night mode|movie mode|focus mode|study mode|driving mode)\b/i;

/** High-risk operations that need user confirmation regardless of route */
const HIGH_RISK_PATTERN = /\b(call|ring|phone|sms|text|send|whatsapp|message|email)\b/i;

/**
 * Intents that can ALWAYS be handled by Phase 1 rule engine alone —
 * even if the text contains connectors, these are single-action intents.
 */
const SINGLE_ACTION_INTENTS: Array<ParsedIntent['intent']> = [
  'SETTINGS_CONTROL',
  'ADJUST_LEVEL',
  'MEDIA_CONTROL',
  'ROLLBACK',
  'CONVERSATIONAL',
  'FOLLOW_UP',
];

// ── Classifier ────────────────────────────────────────────────────────────────

export function classifyDispatchRoute(
  rawText: string,
  parsedIntent: ParsedIntent,
  llmIsLoaded: boolean,
): ClassificationResult {
  const text = rawText.toLowerCase().trim();
  const isHighRisk = HIGH_RISK_PATTERN.test(text);

  // 1. If LLM is not available, always fall back to rule engine
  if (!llmIsLoaded) {
    return {
      route: 'rule_engine',
      confidence: 1.0,
      reason: 'LLM not loaded — rule engine fallback',
      isHighRisk,
      estimatedSteps: 1,
    };
  }

  // 2. Known single-action intent with high rule confidence → fast-path
  if (
    SINGLE_ACTION_INTENTS.includes(parsedIntent.intent) &&
    parsedIntent.confidence >= 0.85 &&
    parsedIntent.source === 'rule'
  ) {
    return {
      route: 'rule_engine',
      confidence: parsedIntent.confidence,
      reason: `High-confidence rule match: ${parsedIntent.intent}`,
      isHighRisk,
      estimatedSteps: 1,
    };
  }

  // 3. Multi-intent conjunction detected → agent
  if (MULTI_INTENT_CONJUNCTIONS.test(text)) {
    // Count approximate number of action clauses (rough step estimator)
    const conjunctionCount = (text.match(MULTI_INTENT_CONJUNCTIONS) || []).length;
    const estimatedSteps = conjunctionCount + 1;

    return {
      route: 'agent_orchestrator',
      confidence: 0.92,
      reason: `Multi-step conjunction detected (≈${estimatedSteps} steps)`,
      isHighRisk,
      estimatedSteps,
    };
  }

  // 4. Natural language / mode phrases → agent
  if (NATURAL_LANGUAGE_PATTERNS.test(text)) {
    return {
      route: 'agent_orchestrator',
      confidence: 0.88,
      reason: 'Natural language mode/goal phrase',
      isHighRisk,
      estimatedSteps: 2,
    };
  }

  // 5. Conditional reasoning → agent
  if (CONDITIONAL_MARKERS.test(text)) {
    return {
      route: 'agent_orchestrator',
      confidence: 0.85,
      reason: 'Conditional / sequential reasoning detected',
      isHighRisk,
      estimatedSteps: 2,
    };
  }

  // 6. Unknown / low-confidence intent → agent
  if (parsedIntent.intent === 'UNKNOWN' || parsedIntent.confidence < 0.7) {
    return {
      route: 'agent_orchestrator',
      confidence: 0.80,
      reason: `Low-confidence or unknown intent (${parsedIntent.intent} @ ${parsedIntent.confidence.toFixed(2)})`,
      isHighRisk,
      estimatedSteps: 1,
    };
  }

  // 7. Default: trust the rule engine
  return {
    route: 'rule_engine',
    confidence: parsedIntent.confidence,
    reason: `Rule engine match: ${parsedIntent.intent}`,
    isHighRisk,
    estimatedSteps: 1,
  };
}
