/**
 * AVA — End-to-End Pipeline Integration Tests
 *
 * Tests the full NLP → dispatch → ActionResult chain without a device.
 * All native bridges return mock results when NativeModules is unavailable.
 *
 * Run: npx jest src/actions/__tests__/pipeline.test.ts --no-coverage
 */
import {parseIntent, clearLastIntent} from '../../nlp/intentEngine';
import {dispatch, clearPendingAction} from '../ActionDispatcher';
import {createStopwatch} from '../../utils/pipelineMetrics';

beforeEach(() => {
  clearLastIntent();
  clearPendingAction();
});

// ── Helper: full pipeline run ─────────────────────────────────────────────────

async function runPipeline(text: string) {
  const sw = createStopwatch();
  const intent = parseIntent(text);
  sw.mark('parsed');
  const result = await dispatch(intent);
  sw.mark('dispatched');
  return {intent, result, latencyMs: sw.totalMs()};
}

// ── Settings control ──────────────────────────────────────────────────────────

describe('Pipeline — Settings Control', () => {
  test('turn on wifi → succeeds (mock)', async () => {
    const {intent, result} = await runPipeline('turn on wifi');
    expect(intent.intent).toBe('SETTINGS_CONTROL');
    expect(intent.entities.setting).toBe('wifi');
    expect(result.success).toBe(true);
    expect(result.message).toContain('WiFi');
  });

  test('turn on flashlight → succeeds', async () => {
    const {intent, result} = await runPipeline('turn on flashlight');
    expect(intent.intent).toBe('SETTINGS_CONTROL');
    expect(result.success).toBe(true);
  });

  test('disable bluetooth → succeeds', async () => {
    const {intent, result} = await runPipeline('disable bluetooth');
    expect(intent.entities.settingAction).toBe('off');
    expect(result.success).toBe(true);
  });

  test('enable do not disturb → succeeds', async () => {
    const {intent, result} = await runPipeline('enable do not disturb');
    expect(intent.entities.setting).toBe('do_not_disturb');
    expect(result.success).toBe(true);
  });
});

// ── Adjust levels ─────────────────────────────────────────────────────────────

describe('Pipeline — Adjust Level', () => {
  test('set volume to 70% → parsed and dispatched', async () => {
    const {intent, result} = await runPipeline('set volume to 70%');
    expect(intent.intent).toBe('ADJUST_LEVEL');
    expect(intent.entities.levelValue).toBe(70);
    expect(result.success).toBe(true);
    expect(result.message).toMatch(/volume/i);
  });

  test('increase brightness → dispatched up', async () => {
    const {intent, result} = await runPipeline('increase brightness');
    expect(intent.entities.levelTarget).toBe('brightness');
    expect(intent.entities.levelDirection).toBe('up');
    expect(result.success).toBe(true);
  });

  test('turn down volume → dispatched down', async () => {
    const {intent, result} = await runPipeline('turn down the volume');
    expect(intent.entities.levelDirection).toBe('down');
    expect(result.success).toBe(true);
  });
});

// ── App launching ─────────────────────────────────────────────────────────────

describe('Pipeline — Launch App', () => {
  test('open WhatsApp → fuzzy matches and dispatches', async () => {
    const {intent, result} = await runPipeline('open WhatsApp');
    expect(intent.intent).toBe('LAUNCH_APP');
    expect(result.success).toBe(true);
    expect(result.message).toContain('WhatsApp');
  });

  test('open camera → matches camera', async () => {
    const {intent, result} = await runPipeline('open camera');
    expect(intent.entities.appName).toBeTruthy();
    expect(result.success).toBe(true);
  });

  test('open nonexistentxyz → graceful failure', async () => {
    const {result} = await runPipeline('open nonexistentxyzapp');
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/couldn't find/i);
  });
});

// ── Calls ─────────────────────────────────────────────────────────────────────

describe('Pipeline — Make Call', () => {
  test('call mom → triggers confirmation flow', async () => {
    const {intent, result} = await runPipeline('call mom');
    expect(intent.intent).toBe('MAKE_CALL');
    // Should ask for confirmation before placing call
    expect(result.requiresConfirmation).toBe(true);
    expect(result.confirmationPrompt).toBeTruthy();
  });

  test('call without name → asks who to call', async () => {
    // Edge case: parseIntent extracts empty string from "call"
    const intent = parseIntent('call');
    // Manually dispatch with empty contact
    const result = await dispatch({
      ...intent,
      intent: 'MAKE_CALL',
      entities: {contactName: ''},
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/who/i);
  });
});

// ── SMS ───────────────────────────────────────────────────────────────────────

describe('Pipeline — Send SMS', () => {
  test('text mom hello → triggers confirmation', async () => {
    const {intent, result} = await runPipeline('text mom hello');
    expect(intent.intent).toBe('SEND_SMS');
    expect(result.requiresConfirmation).toBe(true);
  });

  test('sms without message body → asks what to say', async () => {
    const result = await dispatch({
      intent: 'SEND_SMS',
      entities: {contactName: 'mom', messageBody: ''},
      confidence: 0.9,
      rawText: 'sms mom',
      source: 'rule',
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/what/i);
  });
});

// ── Unknown / error paths ─────────────────────────────────────────────────────

describe('Pipeline — Unknown intents', () => {
  test('garbage input → friendly error response', async () => {
    const {intent, result} = await runPipeline('flarble gloop snizzle');
    expect(intent.intent).toBe('UNKNOWN');
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/didn't understand|rephrase/i);
  });

  test('empty input → UNKNOWN intent', async () => {
    const {intent} = await runPipeline('');
    expect(intent.intent).toBe('UNKNOWN');
    expect(intent.confidence).toBe(0);
  });
});

// ── Conversation follow-ups ───────────────────────────────────────────────────

describe('Pipeline — Follow-up resolution', () => {
  test('wifi on then "turn it off" resolves correctly', async () => {
    await runPipeline('turn on wifi');          // sets _lastIntent = SETTINGS_CONTROL/wifi/on
    const {intent, result} = await runPipeline('turn it off');
    expect(intent.intent).toBe('SETTINGS_CONTROL');
    expect(intent.entities.setting).toBe('wifi');
    expect(intent.entities.settingAction).toBe('off');
    expect(result.success).toBe(true);
  });
});

// ── Latency check ─────────────────────────────────────────────────────────────

describe('Pipeline — Latency', () => {
  test('each pipeline run completes in < 100ms on mock', async () => {
    const commands = [
      'turn on wifi',
      'set volume to 50%',
      'open WhatsApp',
    ];
    for (const cmd of commands) {
      const sw = createStopwatch();
      const intent = parseIntent(cmd);
      await dispatch(intent);
      const ms = sw.totalMs();
      expect(ms).toBeLessThan(100);
    }
  });
});
