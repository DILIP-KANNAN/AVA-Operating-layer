/**
 * AVA — Action Dispatcher (Fixed)
 *
 * Fix 3+4: Confirmation flow now properly stores pending call/SMS data
 * in ALL cases (including multi-contact). The spoken yes/no/name response
 * from the user goes through handleDisambiguate() when candidates are present.
 */
import {controlSetting, setLevel, controlMedia} from '../bridge/SettingsBridge';
import {launchApp} from '../bridge/AppLauncherBridge';
import {
  makeCall,
  confirmAndCall,
  sendSMS,
  confirmAndSendSMS,
  resolveFromCandidates,
  type Contact,
} from '../bridge/CommunicationBridge';
import {rollbackWorkflow} from '../llm/WorkingMemoryStore';
import type {ParsedIntent, ActionResult} from '../types';
import {logger} from '../utils/logger';

const TAG = 'ActionDispatcher';

// ── Pending state ─────────────────────────────────────────────────────────────

interface PendingAction {
  type: 'call' | 'sms';
  data: Record<string, unknown>;
  // Fix 4: store candidates for disambiguation
  candidates?: Contact[];
}

let _pendingAction: PendingAction | null = null;

// ── Main dispatch ─────────────────────────────────────────────────────────────

export async function dispatch(intent: ParsedIntent): Promise<ActionResult> {
  logger.info(TAG, `dispatch: ${intent.intent}`, intent.entities);
  const start = Date.now();
  let result: ActionResult;

  switch (intent.intent) {
    case 'SETTINGS_CONTROL':    result = await handleSettings(intent); break;
    case 'ADJUST_LEVEL':        result = await handleAdjustLevel(intent); break;
    case 'LAUNCH_APP':          result = await handleLaunchApp(intent); break;
    case 'MAKE_CALL':           result = await handleMakeCall(intent); break;
    case 'SEND_SMS':            result = await handleSendSMS(intent); break;
    case 'MEDIA_CONTROL':       result = await handleMediaControl(intent); break;
    case 'FOLLOW_UP':           result = await handleFollowUp(intent); break;

    case ('CONFIRM_MAKE_CALL' as ParsedIntent['intent']):
      result = await handleConfirmCall();
      break;

    case ('CONFIRM_SEND_SMS' as ParsedIntent['intent']):
      result = await handleConfirmSMS();
      break;

    // Fix 4: spoken name during disambiguation
    case ('DISAMBIGUATE' as ParsedIntent['intent']):
      result = await handleDisambiguate(intent);
      break;

    case 'CONVERSATIONAL':
      result = {
        success: true,
        message: intent.entities.reply || "I'm here to help.",
      };
      break;

    case 'ROLLBACK': {
      const rollbackRes = await rollbackWorkflow();
      result = {
        success: rollbackRes.success,
        message: rollbackRes.message,
      };
      break;
    }

    case 'UNKNOWN':
    default:
      // If there's a pending disambiguation, treat unknown as a disambiguation attempt
      if (_pendingAction?.candidates) {
        result = await handleDisambiguate(intent);
      } else {
        result = {success: false, message: "I didn't understand that. Try again."};
      }
      break;
  }

  logger.info(TAG, `dispatch done in ${Date.now() - start}ms → ${result.success ? 'OK' : 'FAIL'}: ${result.message}`);
  return result;
}

// ── Handlers ──────────────────────────────────────────────────────────────────

async function handleSettings(intent: ParsedIntent): Promise<ActionResult> {
  const {setting, settingAction} = intent.entities;
  if (!setting) return {success: false, message: 'Which setting did you want to control?'};
  return controlSetting(setting, settingAction ?? 'toggle');
}

async function handleAdjustLevel(intent: ParsedIntent): Promise<ActionResult> {
  const {levelTarget, levelValue, levelDirection} = intent.entities;
  if (!levelTarget) return {success: false, message: 'What did you want to adjust — volume or brightness?'};
  return setLevel(levelTarget, levelValue, levelDirection);
}

async function handleLaunchApp(intent: ParsedIntent): Promise<ActionResult> {
  const {appName} = intent.entities;
  if (!appName) return {success: false, message: 'Which app did you want to open?'};
  return launchApp(appName);
}

async function handleMakeCall(intent: ParsedIntent): Promise<ActionResult> {
  const target = intent.entities.contactName ?? intent.entities.phoneNumber;
  if (!target) return {success: false, message: 'Who did you want to call?'};

  const result = await makeCall(target);

  // Fix 4: store candidates when multiple contacts found
  if (result.requiresConfirmation) {
    if (result.data?.candidates) {
      _pendingAction = {
        type: 'call',
        data: {},
        candidates: result.data.candidates as Contact[],
      };
    } else if (result.data?.contact) {
      _pendingAction = {type: 'call', data: result.data.contact as Record<string, unknown>};
    }
  }

  return result;
}

async function handleSendSMS(intent: ParsedIntent): Promise<ActionResult> {
  const {contactName, messageBody} = intent.entities;
  if (!contactName) return {success: false, message: 'Who did you want to message?'};
  if (!messageBody) return {success: false, message: 'What did you want to say?'};

  const result = await sendSMS(contactName, messageBody);
  if (result.requiresConfirmation && result.data?.contact) {
    _pendingAction = {type: 'sms', data: result.data as Record<string, unknown>};
  }
  return result;
}


async function handleMediaControl(intent: ParsedIntent): Promise<ActionResult> {
  const action = intent.entities.mediaAction ?? 'play';
  logger.info(TAG, `Media control: ${action}`);
  return controlMedia(action);
}
async function handleFollowUp(intent: ParsedIntent): Promise<ActionResult> {
  if (_pendingAction) {
    if (_pendingAction.type === 'call' && !_pendingAction.candidates) {
      const result = await confirmAndCall(_pendingAction.data as unknown as Contact);
      _pendingAction = null;
      return result;
    }
    if (_pendingAction.type === 'sms') {
      const d = _pendingAction.data as {contact: Contact; message: string};
      const result = await confirmAndSendSMS(d.contact, d.message);
      _pendingAction = null;
      return result;
    }
  }
  return {success: false, message: "Nothing to confirm."};
}

/**
 * Fix 4: Handle disambiguation — user said a name to pick from candidates.
 * Also handles yes/no for single-contact confirmation.
 */
async function handleDisambiguate(intent: ParsedIntent): Promise<ActionResult> {
  if (!_pendingAction) return {success: false, message: "Nothing to disambiguate."};

  const rawText = intent.rawText.toLowerCase().trim();

  // Cancel words
  if (/^(no|cancel|never mind|stop|abort)/.test(rawText)) {
    _pendingAction = null;
    return {success: true, message: "Cancelled."};
  }

  // Yes/confirm for single-contact pending
  if (/^(yes|yeah|yep|ok|sure|confirm|proceed|do it)/.test(rawText)) {
    if (_pendingAction.type === 'call' && !_pendingAction.candidates) {
      const result = await confirmAndCall(_pendingAction.data as unknown as Contact);
      _pendingAction = null;
      return result;
    }
    if (_pendingAction.type === 'sms') {
      const d = _pendingAction.data as {contact: Contact; message: string};
      const result = await confirmAndSendSMS(d.contact, d.message);
      _pendingAction = null;
      return result;
    }
  }

  // Disambiguation by name — find from candidates
  if (_pendingAction.candidates) {
    const match = resolveFromCandidates(intent.rawText, _pendingAction.candidates);
    if (match) {
      if (_pendingAction.type === 'call') {
        _pendingAction = {type: 'call', data: match as unknown as Record<string, unknown>};
        const result = await confirmAndCall(match);
        _pendingAction = null;
        return result;
      }
    }
    const names = _pendingAction.candidates.map(c => c.name).join(', ');
    return {
      success: false,
      requiresConfirmation: true,
      confirmationPrompt: `I didn't catch that. Please say one of: ${names}`,
      message: `Still disambiguating`,
      data: {candidates: _pendingAction.candidates, action: _pendingAction.type},
    };
  }

  return {success: false, message: "Say yes to confirm or no to cancel."};
}

async function handleConfirmCall(): Promise<ActionResult> {
  if (_pendingAction?.type === 'call' && !_pendingAction.candidates) {
    const result = await confirmAndCall(_pendingAction.data as unknown as Contact);
    _pendingAction = null;
    return result;
  }
  return {success: false, message: "No pending call to confirm."};
}

async function handleConfirmSMS(): Promise<ActionResult> {
  if (_pendingAction?.type === 'sms') {
    const d = _pendingAction.data as {contact: Contact; message: string};
    const result = await confirmAndSendSMS(d.contact, d.message);
    _pendingAction = null;
    return result;
  }
  return {success: false, message: "No pending message to confirm."};
}

export function clearPendingAction(): void { _pendingAction = null; }
export function hasPendingAction(): boolean { return _pendingAction !== null; }
export function hasPendingDisambiguation(): boolean { return !!_pendingAction?.candidates; }
