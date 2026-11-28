/**
 * AVA — Intent Engine Unit Tests
 * Run with: npx jest src/nlp/__tests__/intentEngine.test.ts
 */
import {parseIntent, clearLastIntent} from '../intentEngine';

// Clear conversation state between every test to prevent follow-up pollution
beforeEach(() => clearLastIntent());

describe('IntentEngine — Settings Control', () => {
  test('turn on wifi', () => {
    const r = parseIntent('turn on wifi');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('wifi');
    expect(r.entities.settingAction).toBe('on');
  });

  test('disable bluetooth', () => {
    const r = parseIntent('disable bluetooth');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('bluetooth');
    expect(r.entities.settingAction).toBe('off');
  });

  test('turn on flashlight', () => {
    const r = parseIntent('turn on flashlight');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('flashlight');
    expect(r.entities.settingAction).toBe('on');
  });

  test('switch off torch', () => {
    const r = parseIntent('switch off torch');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('flashlight');
    expect(r.entities.settingAction).toBe('off');
  });

  test('enable airplane mode', () => {
    const r = parseIntent('enable airplane mode');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('airplane_mode');
    expect(r.entities.settingAction).toBe('on');
  });

  test('turn on hotspot', () => {
    const r = parseIntent('turn on hotspot');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('hotspot');
  });

  test('enable do not disturb', () => {
    const r = parseIntent('enable do not disturb');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('do_not_disturb');
  });
});

describe('IntentEngine — Adjust Level', () => {
  test('set volume to 50%', () => {
    const r = parseIntent('set volume to 50%');
    expect(r.intent).toBe('ADJUST_LEVEL');
    expect(r.entities.levelTarget).toBe('volume');
    expect(r.entities.levelValue).toBe(50);
  });

  test('set volume to 50 (no percent sign)', () => {
    const r = parseIntent('set volume to 50');
    expect(r.intent).toBe('ADJUST_LEVEL');
    expect(r.entities.levelTarget).toBe('volume');
    expect(r.entities.levelValue).toBe(50);
  });

  test('reduce volume', () => {
    const r = parseIntent('reduce volume');
    expect(r.intent).toBe('ADJUST_LEVEL');
    expect(r.entities.levelTarget).toBe('volume');
    expect(r.entities.levelDirection).toBe('down');
  });

  test('increase volume', () => {
    const r = parseIntent('increase volume');
    expect(r.intent).toBe('ADJUST_LEVEL');
    expect(r.entities.levelTarget).toBe('volume');
    expect(r.entities.levelDirection).toBe('up');
  });

  test('turn down the volume', () => {
    const r = parseIntent('turn down the volume');
    expect(r.intent).toBe('ADJUST_LEVEL');
    expect(r.entities.levelDirection).toBe('down');
  });

  test('brightness to 80 percent', () => {
    const r = parseIntent('set brightness to 80 percent');
    expect(r.intent).toBe('ADJUST_LEVEL');
    expect(r.entities.levelTarget).toBe('brightness');
    expect(r.entities.levelValue).toBe(80);
  });

  test('increase brightness', () => {
    const r = parseIntent('increase brightness');
    expect(r.intent).toBe('ADJUST_LEVEL');
    expect(r.entities.levelTarget).toBe('brightness');
    expect(r.entities.levelDirection).toBe('up');
  });
});

describe('IntentEngine — Launch App', () => {
  test('open WhatsApp', () => {
    const r = parseIntent('open WhatsApp');
    expect(r.intent).toBe('LAUNCH_APP');
    expect(r.entities.appName?.toLowerCase()).toContain('whatsapp');
  });

  test('launch Spotify', () => {
    const r = parseIntent('launch Spotify');
    expect(r.intent).toBe('LAUNCH_APP');
    expect(r.entities.appName?.toLowerCase()).toContain('spotify');
  });

  test('open camera', () => {
    const r = parseIntent('open camera');
    expect(r.intent).toBe('LAUNCH_APP');
    expect(r.entities.appName?.toLowerCase()).toContain('camera');
  });
});

describe('IntentEngine — Calls', () => {
  test('call mom', () => {
    const r = parseIntent('call mom');
    expect(r.intent).toBe('MAKE_CALL');
    expect(r.entities.contactName?.toLowerCase()).toBe('mom');
  });

  test('call John', () => {
    const r = parseIntent('call John');
    expect(r.intent).toBe('MAKE_CALL');
    expect(r.entities.contactName?.toLowerCase()).toBe('john');
  });

  test('dial dad', () => {
    const r = parseIntent('dial dad');
    expect(r.intent).toBe('MAKE_CALL');
  });
});

describe('IntentEngine — SMS', () => {
  test('send message to mom saying hello', () => {
    const r = parseIntent('send message to mom saying hello');
    expect(r.intent).toBe('SEND_SMS');
    expect(r.entities.contactName?.toLowerCase()).toContain('mom');
    expect(r.entities.messageBody?.toLowerCase()).toContain('hello');
  });

  test('text mom hi there', () => {
    const r = parseIntent('text mom hi there');
    expect(r.intent).toBe('SEND_SMS');
    expect(r.entities.contactName?.toLowerCase()).toBe('mom');
    expect(r.entities.messageBody?.toLowerCase()).toContain('hi there');
  });
});

describe('IntentEngine — Unknown', () => {
  test('gibberish returns UNKNOWN', () => {
    const r = parseIntent('xyzzy frobulate the whatsit');
    expect(r.intent).toBe('UNKNOWN');
  });

  test('empty string', () => {
    const r = parseIntent('');
    expect(r.intent).toBe('UNKNOWN');
    expect(r.confidence).toBe(0);
  });
});

describe('IntentEngine — Tier 2 SLM Reasoning & Conversational', () => {
  test('who are you', () => {
    const r = parseIntent('who are you');
    expect(r.intent).toBe('CONVERSATIONAL');
    expect(r.source).toBe('llm');
    expect(r.entities.reply).toContain('AVA');
  });

  test('what can you do', () => {
    const r = parseIntent('what can you do');
    expect(r.intent).toBe('CONVERSATIONAL');
    expect(r.source).toBe('llm');
    expect(r.entities.reply).toContain('Wi-Fi');
  });

  test('night bedtime mode compound command', () => {
    const r = parseIntent('going to sleep');
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('flashlight');
    expect(r.entities.settingAction).toBe('off');
    expect(r.source).toBe('llm');
  });

  test('fuzzy contextual darkness illumination request', () => {
    const r = parseIntent("it's too dark");
    expect(r.intent).toBe('SETTINGS_CONTROL');
    expect(r.entities.setting).toBe('flashlight');
    expect(r.entities.settingAction).toBe('on');
    expect(r.source).toBe('llm');
  });
});

