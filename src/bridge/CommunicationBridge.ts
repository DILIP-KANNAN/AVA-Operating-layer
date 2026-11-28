/**
 * AVA — Communication Bridge (Fixed)
 *
 * Fix 4: Multi-contact disambiguation now stores the candidate list so
 * the user can say a name to narrow down. resolveFromCandidates() lets
 * the confirmation flow retry with a spoken name against only the matched set.
 *
 * Fix 3 (partial): Single-match confirmation now includes data.contact
 * so _pendingAction is always set correctly in ActionDispatcher.
 */
import {NativeModules, Platform, PermissionsAndroid} from 'react-native';
import Fuse from 'fuse.js';
import type {ActionResult} from '../types';
import {logger} from '../utils/logger';

const {AVACallModule, AVASMSModule, AVAContactsModule} = NativeModules;
const TAG = 'CommunicationBridge';

export interface Contact {
  name: string;
  phoneNumber: string;
  type: string;
}

let _contacts: Contact[] = [];
let _fuse: Fuse<Contact> | null = null;

// ── Load contacts ─────────────────────────────────────────────────────────────

export async function loadContacts(): Promise<void> {
  if (!AVAContactsModule) {
    logger.warn(TAG, 'AVAContactsModule not available — using mock contacts');
    _contacts = MOCK_CONTACTS;
    _initFuse();
    return;
  }
  try {
    _contacts = await AVAContactsModule.getContacts();
    _initFuse();
    logger.info(TAG, `Loaded ${_contacts.length} contacts`);
  } catch (e: unknown) {
    logger.error(TAG, 'Failed to load contacts', e);
  }
}

function _initFuse(): void {
  _fuse = new Fuse(_contacts, {
    keys: ['name'],
    threshold: 0.4,
    includeScore: true,
  });
}

export function resolveContact(name: string): Contact[] {
  if (!_fuse) return [];
  return _fuse.search(name).map(r => r.item).slice(0, 3);
}

/**
 * Fix 4: Resolve a name against a specific candidate list.
 * Used when disambiguation has already narrowed the set.
 */
export function resolveFromCandidates(name: string, candidates: Contact[]): Contact | null {
  const fuse = new Fuse(candidates, {keys: ['name'], threshold: 0.5});
  const results = fuse.search(name);
  return results.length > 0 ? results[0].item : null;
}

async function ensureContactsLoaded(): Promise<void> {
  if (_contacts.length > 0) return;
  if (Platform.OS === 'android') {
    try {
      const has = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
      if (!has) {
        const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
        if (res === PermissionsAndroid.RESULTS.GRANTED) {
          await loadContacts();
        }
        return;
      }
    } catch (_) {}
  }
  await loadContacts();
}

// ── Make a call ───────────────────────────────────────────────────────────────

export async function makeCall(contactNameOrNumber: string): Promise<ActionResult> {
  logger.info(TAG, `makeCall: "${contactNameOrNumber}"`);
  await ensureContactsLoaded();

  // Direct phone number
  if (/^\+?[\d\s\-()]{7,}$/.test(contactNameOrNumber)) {
    return _placeCall(contactNameOrNumber, contactNameOrNumber);
  }

  const matches = resolveContact(contactNameOrNumber);

  if (matches.length === 0) {
    return {success: false, message: `I couldn't find a contact named "${contactNameOrNumber}"`};
  }

  if (matches.length > 1) {
    // Fix 4: Store the candidate list in data so disambiguation can proceed
    const names = matches.map(c => c.name).join(', ');
    return {
      success: false,
      requiresConfirmation: true,
      confirmationPrompt: `I found ${matches.length} contacts: ${names}. Say the name you want to call.`,
      message: `Multiple contacts found`,
      data: {candidates: matches, action: 'call'}, // Fix 4: include candidates
    };
  }

  // Single match — confirm before calling
  return {
    success: false,
    requiresConfirmation: true,
    confirmationPrompt: `Calling ${matches[0].name}. Say yes to confirm or no to cancel.`,
    message: `Ready to call ${matches[0].name}`,
    data: {contact: matches[0]}, // Fix: always set data.contact
  };
}

export async function confirmAndCall(contact: Contact): Promise<ActionResult> {
  return _placeCall(contact.phoneNumber, contact.name);
}

async function _placeCall(number: string, label: string): Promise<ActionResult> {
  if (!AVACallModule) {
    return {success: true, message: `Calling ${label}`};
  }
  if (Platform.OS === 'android') {
    try {
      const has = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CALL_PHONE);
      if (!has) {
        const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CALL_PHONE);
        if (res !== PermissionsAndroid.RESULTS.GRANTED) {
          return {success: false, message: 'Permission to make phone calls was denied'};
        }
      }
    } catch (_) {}
  }
  try {
    await AVACallModule.makeCall(number);
    return {success: true, message: `Calling ${label}`};
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return {success: false, message: `Could not call ${label}: ${msg}`};
  }
}

// ── Send SMS ──────────────────────────────────────────────────────────────────

export async function sendSMS(contactName: string, message: string): Promise<ActionResult> {
  logger.info(TAG, `sendSMS to "${contactName}": "${message}"`);
  await ensureContactsLoaded();

  const matches = resolveContact(contactName);

  if (matches.length === 0) {
    return {success: false, message: `I couldn't find a contact named "${contactName}"`};
  }

  const top = matches[0];
  return {
    success: false,
    requiresConfirmation: true,
    confirmationPrompt: `Sending "${message}" to ${top.name}. Say yes to confirm.`,
    message: `Ready to message ${top.name}`,
    data: {contact: top, message},
  };
}

export async function confirmAndSendSMS(contact: Contact, message: string): Promise<ActionResult> {
  if (!AVASMSModule) {
    return {success: true, message: `Message sent to ${contact.name}`};
  }
  if (Platform.OS === 'android') {
    try {
      const has = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.SEND_SMS);
      if (!has) {
        const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS);
        if (res !== PermissionsAndroid.RESULTS.GRANTED) {
          return {success: false, message: 'Permission to send SMS was denied'};
        }
      }
    } catch (_) {}
  }
  try {
    await AVASMSModule.sendSMS(contact.phoneNumber, message);
    return {success: true, message: `Message sent to ${contact.name}`};
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return {success: false, message: `Could not send message: ${msg}`};
  }
}

// ── Mock contacts ─────────────────────────────────────────────────────────────

const MOCK_CONTACTS: Contact[] = [
  {name: 'Mom', phoneNumber: '+911234567890', type: 'mobile'},
  {name: 'Dad', phoneNumber: '+911234567891', type: 'mobile'},
  {name: 'Home', phoneNumber: '+911234567892', type: 'home'},
];
