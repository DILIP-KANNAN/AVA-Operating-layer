/**
 * AVA — Phase 3 Extension Tests
 *
 * Verifies the three new agentic intelligence capabilities:
 *   1. parseToolCalls handles conversational reply root {reply: "..."}
 *   2. toolExecutor handles __reply__, read_screen (dry-run), web_search (dry-run)
 *   3. complexityClassifier routes correctly with new tool signals
 */

import { parseToolCalls } from '../parseToolCall';
import { executeToolCall } from '../toolExecutor';
import { classifyDispatchRoute } from '../../nlp/complexityClassifier';
import type { ParsedIntent } from '../../types';

// ── Conversational Reply Parsing ─────────────────────────────────────────────

describe('parseToolCalls — conversational reply root', () => {
  it('parses {"reply":"..."} into __reply__ pseudo-tool', () => {
    const result = parseToolCalls('{"reply":"The capital of France is Paris."}');
    expect(result.success).toBe(true);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].tool).toBe('__reply__');
    expect(result.toolCalls[0].args.text).toBe('The capital of France is Paris.');
  });

  it('parses reply with optional thought field', () => {
    const result = parseToolCalls('{"reply":"It is 8:30 AM in Tokyo.","thought":"User asked about time zone"}');
    expect(result.success).toBe(true);
    expect(result.toolCalls[0].tool).toBe('__reply__');
    expect(result.toolCalls[0].thought).toBe('User asked about time zone');
  });

  it('does NOT confuse reply root with tool call containing reply key', () => {
    // A tool call should still be parsed as a tool call
    const result = parseToolCalls('{"tool":"set_volume","args":{"level":50}}');
    expect(result.success).toBe(true);
    expect(result.toolCalls[0].tool).toBe('set_volume');
  });

  it('handles empty reply string as parse failure', () => {
    // Empty reply should not produce a valid call
    const result = parseToolCalls('{"reply":""}');
    // Empty reply.trim() === '' → should fall through to extractToolCall which will fail
    // because "reply" is not a valid tool name field mapping
    expect(result.success).toBe(false);
  });
});

// ── Tool Executor — New Cases ────────────────────────────────────────────────

describe('executeToolCall — __reply__ fast-path', () => {
  it('returns success with reply text as message', async () => {
    const result = await executeToolCall(
      { tool: '__reply__', args: { text: 'India won by 5 wickets.' } },
      { dryRun: true },
    );
    expect(result.success).toBe(true);
    expect(result.verified).toBe(true);
    expect(result.message).toBe('India won by 5 wickets.');
    expect(result.observedState).toBe('India won by 5 wickets.');
  });

  it('handles missing text arg gracefully', async () => {
    const result = await executeToolCall(
      { tool: '__reply__', args: {} },
      { dryRun: true },
    );
    expect(result.success).toBe(true);
    expect(result.message).toBe('');
  });
});

describe('executeToolCall — read_screen (dry-run)', () => {
  it('returns mock screen context in dry-run mode', async () => {
    const result = await executeToolCall(
      { tool: 'read_screen', args: {} },
      { dryRun: true },
    );
    expect(result.success).toBe(true);
    expect(result.verified).toBe(true);
    expect(result.message).toBe('Screen captured (dry-run)');
    expect(String(result.observedState)).toContain('[Active App: MockApp]');
  });
});

describe('executeToolCall — web_search (dry-run)', () => {
  it('returns mock snippets in dry-run mode', async () => {
    const result = await executeToolCall(
      { tool: 'web_search', args: { query: 'IPL match result yesterday' } },
      { dryRun: true },
    );
    expect(result.success).toBe(true);
    expect(result.verified).toBe(true);
    expect(result.message).toContain('IPL match result yesterday');
    expect(String(result.observedState)).toContain('Mock Result');
  });

  it('fails gracefully when no query provided', async () => {
    const result = await executeToolCall(
      { tool: 'web_search', args: {} },
      { dryRun: true },
    );
    expect(result.success).toBe(false);
    expect(result.message).toBe('No search query provided');
  });
});

// ── Complexity Classifier — New Signals ──────────────────────────────────────

describe('classifyDispatchRoute — new intelligence signals', () => {
  const unknownIntent: ParsedIntent = {
    intent: 'UNKNOWN', entities: {}, confidence: 0.3,
    rawText: '', source: 'rule',
  };
  const highConfIntent: ParsedIntent = {
    intent: 'SETTINGS_CONTROL', entities: {}, confidence: 0.95,
    rawText: '', source: 'rule',
  };

  it('routes question to agent when LLM loaded', () => {
    const result = classifyDispatchRoute('Who won the cricket match?', unknownIntent, true);
    expect(result.route).toBe('agent_orchestrator');
  });

  it('routes "what is on my screen" to agent', () => {
    const result = classifyDispatchRoute('what is on my screen', unknownIntent, true);
    expect(result.route).toBe('agent_orchestrator');
  });

  it('marks search/communication as high-risk', () => {
    const result = classifyDispatchRoute('call mom', highConfIntent, true);
    expect(result.isHighRisk).toBe(true);
  });

  it('routes simple settings control to rule engine even with LLM loaded', () => {
    const result = classifyDispatchRoute('turn on bluetooth', highConfIntent, true);
    expect(result.route).toBe('rule_engine');
  });

  it('routes natural language mode to agent', () => {
    const result = classifyDispatchRoute('prepare my phone for sleep', unknownIntent, true);
    expect(result.route).toBe('agent_orchestrator');
  });
});
