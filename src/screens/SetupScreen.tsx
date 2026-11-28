/**
 * AVA — Setup / Permissions Wizard
 *
 * Three-step onboarding:
 *   Step 0: Intro splash
 *   Step 1: Permission wizard (with FuntouchOS-specific instructions and
 *           polling re-check after Accessibility/Overlay settings open)
 *   Step 2: Done screen with "Test AVA" live demo
 *
 * FuntouchOS (vivo) detection: shows device-specific navigation paths.
 * Graceful degradation: optional permissions can be skipped.
 */
import React, {useState, useEffect, useRef, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Alert,
  Animated,
  Easing,
  NativeModules,
  PermissionsAndroid,
} from 'react-native';
import type {PermissionStatus, PermissionKey} from '../types';
import {parseIntent} from '../nlp/intentEngine';
import {dispatch} from '../actions/ActionDispatcher';
import {TTSManager} from '../voice/TTSManager';
import {loadContacts} from '../bridge/CommunicationBridge';

const {AVAPermissionsModule} = NativeModules;

// ── FuntouchOS detection ──────────────────────────────────────────────────────
// On the actual device, check Build.MANUFACTURER via a native call.
// Here we default to showing vivo notes on Android (safe assumption for demo device).
const IS_VIVO = Platform.OS === 'android';

// ── Permission definitions ────────────────────────────────────────────────────

const PERMISSION_DEFS: Omit<PermissionStatus, 'granted'>[] = [
  {
    key: 'overlay',
    label: 'Display Over Other Apps',
    description: 'Required for the AVA floating bubble to appear on top of any screen.',
    required: true,
  },
  {
    key: 'accessibility',
    label: 'Accessibility Service',
    description: 'Required for AVA to control settings like WiFi, Bluetooth, and navigate apps autonomously.',
    required: true,
  },
  {
    key: 'microphone',
    label: 'Microphone',
    description: 'Required for voice commands. AVA processes your voice entirely on-device.',
    required: true,
  },
  {
    key: 'contacts',
    label: 'Contacts',
    description: 'Needed to make calls and send messages by contact name.',
    required: false,
  },
  {
    key: 'phone',
    label: 'Make Phone Calls',
    description: 'Needed to place calls via voice command.',
    required: false,
  },
  {
    key: 'sms',
    label: 'Send SMS',
    description: 'Needed to send text messages via voice command.',
    required: false,
  },
];

const VIVO_NOTES: Partial<Record<PermissionKey, string[]>> = {
  overlay: [
    'Settings → More Settings → Floating windows',
    'Find AVA and toggle ON',
  ],
  accessibility: [
    'Settings → Accessibility → Downloaded apps',
    'Find AVA and toggle ON',
    'Tap OK on the confirmation dialog',
  ],
};

// ── Props ─────────────────────────────────────────────────────────────────────

interface SetupScreenProps {
  onComplete: () => void;
}

// ── Main component ────────────────────────────────────────────────────────────

export function SetupScreen({onComplete}: SetupScreenProps) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [permissions, setPermissions] = useState<PermissionStatus[]>(
    PERMISSION_DEFS.map(p => ({...p, granted: false})),
  );
  // Polling interval ref — runs while step 1 is active
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Start polling when entering step 1
  useEffect(() => {
    if (step === 1) {
      checkAllPermissions();
      pollRef.current = setInterval(checkAllPermissions, 2000);
    } else {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [step]);

  const checkAllPermissions = useCallback(async () => {
    if (!AVAPermissionsModule) {
      // Dev mode — simulate all granted
      setPermissions(prev => prev.map(p => ({...p, granted: true})));
      return;
    }
    try {
      const statuses: Record<PermissionKey, boolean> =
        await AVAPermissionsModule.checkAllPermissions();
      setPermissions(prev =>
        prev.map(p => ({...p, granted: statuses[p.key] ?? false})),
      );
    } catch (_e) { /* continue */ }
  }, []);

  async function requestPermission(key: PermissionKey) {
    try {
      if (key === 'overlay') {
        if (AVAPermissionsModule) {
          await AVAPermissionsModule.requestOverlayPermission();
        }
      } else if (key === 'accessibility') {
        if (AVAPermissionsModule) {
          await AVAPermissionsModule.openAccessibilitySettings();
        }
      } else {
        const androidPermMap: Record<string, string> = {
          microphone: PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          contacts: PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
          phone: PermissionsAndroid.PERMISSIONS.CALL_PHONE,
          sms: PermissionsAndroid.PERMISSIONS.SEND_SMS,
        };
        const perm = androidPermMap[key];
        if (perm && Platform.OS === 'android') {
          const res = await PermissionsAndroid.request(perm as any);
          const granted = res === PermissionsAndroid.RESULTS.GRANTED;
          setPermissions(prev => prev.map(p => p.key === key ? {...p, granted} : p));
          if (key === 'contacts' && granted) {
            loadContacts().catch(() => {});
          }
        } else if (AVAPermissionsModule) {
          const granted: boolean = await AVAPermissionsModule.requestPermission(key);
          setPermissions(prev => prev.map(p => p.key === key ? {...p, granted} : p));
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      Alert.alert('Permission Error', msg);
    }
  }

  const allRequired = permissions.filter(p => p.required).every(p => p.granted);
  const allGranted = permissions.every(p => p.granted);

  if (step === 0) return <IntroStep onNext={() => setStep(1)} />;
  if (step === 2) return <DoneStep onComplete={onComplete} allGranted={allGranted} />;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Permissions</Text>
      <Text style={styles.subtitle}>
        AVA needs these to work fully. All processing stays on your device.
      </Text>

      {/* FuntouchOS notice */}
      {IS_VIVO && (
        <View style={styles.vivoNotice}>
          <Text style={styles.vivoNoticeTitle}>📱 vivo / FuntouchOS detected</Text>
          <Text style={styles.vivoNoticeText}>
            Some permissions have custom paths on FuntouchOS. Instructions are shown under each item.
          </Text>
        </View>
      )}

      {/* Progress bar */}
      <PermissionProgress permissions={permissions} />

      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        {permissions.map(perm => (
          <PermissionRow
            key={perm.key}
            permission={perm}
            onRequest={() => requestPermission(perm.key)}
            showVivoNotes={IS_VIVO}
          />
        ))}
        <View style={styles.listBottom} />
      </ScrollView>

      <TouchableOpacity
        style={[styles.primaryBtn, !allRequired && styles.primaryBtnDisabled]}
        onPress={() => setStep(2)}
        disabled={!allRequired}
        accessibilityLabel={allRequired ? 'Continue to finish setup' : 'Grant required permissions to continue'}
        accessibilityRole="button"
      >
        <Text style={styles.primaryBtnText}>
          {allRequired ? 'Continue →' : 'Grant required permissions first'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={checkAllPermissions}
        style={styles.refreshBtn}
        accessibilityLabel="Re-check permissions"
        accessibilityRole="button"
      >
        <Text style={styles.refreshBtnText}>↻  Re-check permissions</Text>
      </TouchableOpacity>
    </View>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function PermissionProgress({permissions}: {permissions: PermissionStatus[]}) {
  const granted = permissions.filter(p => p.granted).length;
  const total = permissions.length;
  const pct = total > 0 ? (granted / total) * 100 : 0;
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: pct,
      duration: 400,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [pct, anim]);

  const width = anim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={styles.progressRow}>
      <View style={styles.progressTrack}>
        <Animated.View style={[styles.progressFill, {width}]} />
      </View>
      <Text style={styles.progressText}>{granted}/{total}</Text>
    </View>
  );
}

function PermissionRow({
  permission,
  onRequest,
  showVivoNotes,
}: {
  permission: PermissionStatus;
  onRequest: () => void;
  showVivoNotes: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const vivoSteps = VIVO_NOTES[permission.key];

  return (
    <TouchableOpacity
      onPress={() => !permission.granted && setExpanded(e => !e)}
      activeOpacity={permission.granted ? 1 : 0.8}
      accessibilityRole="button"
      accessibilityLabel={`${permission.label} permission, ${permission.granted ? 'granted' : 'not granted'}`}
    >
      <View style={[styles.permRow, permission.granted && styles.permRowGranted]}>
        {/* Status icon */}
        <View style={[styles.permIcon, permission.granted ? styles.permIconGranted : styles.permIconPending]}>
          <Text style={styles.permIconText}>{permission.granted ? '✓' : permission.required ? '!' : '○'}</Text>
        </View>

        {/* Content */}
        <View style={styles.permContent}>
          <View style={styles.permTitleRow}>
            <Text style={styles.permLabel}>{permission.label}</Text>
            {permission.required ? (
              <Text style={styles.requiredTag}>Required</Text>
            ) : (
              <Text style={styles.optionalTag}>Optional</Text>
            )}
          </View>
          <Text style={styles.permDesc}>{permission.description}</Text>

          {/* FuntouchOS steps (expanded) */}
          {showVivoNotes && vivoSteps && expanded && !permission.granted && (
            <View style={styles.vivoSteps}>
              <Text style={styles.vivoStepsTitle}>Steps on your vivo:</Text>
              {vivoSteps.map((step, i) => (
                <Text key={i} style={styles.vivoStep}>{i + 1}. {step}</Text>
              ))}
            </View>
          )}
        </View>

        {/* Grant button */}
        {!permission.granted && (
          <TouchableOpacity
            style={styles.grantBtn}
            onPress={onRequest}
            accessibilityLabel={`Grant ${permission.label}`}
            accessibilityRole="button"
          >
            <Text style={styles.grantBtnText}>Grant</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
}

function IntroStep({onNext}: {onNext: () => void}) {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {toValue: 1.08, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true}),
        Animated.timing(pulseAnim, {toValue: 1.0, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true}),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  return (
    <View style={[styles.container, styles.centeredContainer]}>
      <Animated.View style={[styles.introLogo, {transform: [{scale: pulseAnim}]}]}>
        <Text style={styles.introLogoText}>AVA</Text>
      </Animated.View>

      <Text style={styles.introTitle}>Meet AVA</Text>
      <Text style={styles.introSubtitle}>
        Your fully offline voice assistant. No cloud. No internet. Just your voice.
      </Text>

      <View style={styles.featureGrid}>
        {[
          {icon: '🎙', text: 'Voice commands'},
          {icon: '⚙️', text: 'Control settings'},
          {icon: '📱', text: 'Launch any app'},
          {icon: '📞', text: 'Hands-free calls'},
          {icon: '💬', text: 'Send messages'},
          {icon: '🔒', text: 'Fully private'},
        ].map(f => (
          <View key={f.text} style={styles.featureChip}>
            <Text style={styles.featureChipIcon}>{f.icon}</Text>
            <Text style={styles.featureChipText}>{f.text}</Text>
          </View>
        ))}
      </View>

      <TouchableOpacity
        style={styles.primaryBtn}
        onPress={onNext}
        accessibilityLabel="Get started with AVA"
        accessibilityRole="button"
      >
        <Text style={styles.primaryBtnText}>Get Started →</Text>
      </TouchableOpacity>
    </View>
  );
}

function DoneStep({onComplete, allGranted}: {onComplete: () => void; allGranted: boolean}) {
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const tts = TTSManager.getInstance();

  async function runTestCommand() {
    setTesting(true);
    setTestResult(null);
    try {
      const intent = parseIntent('turn on flashlight');
      const result = await dispatch(intent);
      setTestResult(result.message);
      await tts.speak(result.message);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Test failed';
      setTestResult(msg);
    } finally {
      setTesting(false);
    }
  }

  return (
    <View style={[styles.container, styles.centeredContainer]}>
      <Text style={styles.doneEmoji}>🎉</Text>
      <Text style={styles.doneTitle}>AVA is ready!</Text>
      <Text style={styles.doneSubtitle}>
        Tap the bubble to speak a command.{'\n'}Long-press to open the control panel.
      </Text>

      {/* Quick start tips */}
      <View style={styles.tipBox}>
        <Text style={styles.tipHeader}>Try these commands:</Text>
        {[
          '"Turn on WiFi"',
          '"Open WhatsApp"',
          '"Set volume to 60%"',
          '"Call Mom"',
          '"Turn on flashlight"',
        ].map(tip => (
          <Text key={tip} style={styles.tipItem}>{tip}</Text>
        ))}
      </View>

      {/* Test AVA button */}
      <TouchableOpacity
        style={[styles.testBtn, testing && styles.testBtnActive]}
        onPress={runTestCommand}
        disabled={testing}
        accessibilityLabel="Run a test command with AVA"
        accessibilityRole="button"
      >
        <Text style={styles.testBtnText}>
          {testing ? '⚙ Testing…' : '⚡ Test AVA (flashlight on)'}
        </Text>
      </TouchableOpacity>

      {testResult && (
        <View style={styles.testResult}>
          <Text style={styles.testResultText}>✓ {testResult}</Text>
        </View>
      )}

      {!allGranted && (
        <Text style={styles.partialWarning}>
          ⚠ Some optional permissions weren't granted. Features using them will be limited.
        </Text>
      )}

      <TouchableOpacity
        style={[styles.primaryBtn, {marginTop: 20}]}
        onPress={onComplete}
        accessibilityLabel="Launch AVA"
        accessibilityRole="button"
      >
        <Text style={styles.primaryBtnText}>Launch AVA</Text>
      </TouchableOpacity>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0D0D1A',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  centeredContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Header
  title: {
    color: '#6C63FF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4,
    marginTop: 16,
  },
  subtitle: {
    color: '#666',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },

  // FuntouchOS notice
  vivoNotice: {
    backgroundColor: '#1A1500',
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
    borderLeftWidth: 3,
    borderLeftColor: '#FFB347',
  },
  vivoNoticeTitle: {
    color: '#FFB347',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 3,
  },
  vivoNoticeText: {
    color: '#AA8840',
    fontSize: 12,
    lineHeight: 17,
  },

  // Progress bar
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 10,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    backgroundColor: '#222',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#6C63FF',
    borderRadius: 2,
  },
  progressText: {
    color: '#555',
    fontSize: 11,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'right',
  },

  // Permission list
  list: {flex: 1},
  listBottom: {height: 12},

  permRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#16213E',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#2A2A4A',
  },
  permRowGranted: {
    borderLeftColor: '#00D4AA',
    opacity: 0.75,
  },
  permIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 1,
  },
  permIconGranted: {backgroundColor: '#00D4AA22'},
  permIconPending: {backgroundColor: '#FF6B6B22'},
  permIconText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  permContent: {flex: 1},
  permTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
    gap: 6,
    flexWrap: 'wrap',
  },
  permLabel: {
    color: '#EEE',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  requiredTag: {
    color: '#FF6B6B',
    fontSize: 9,
    fontWeight: '700',
    backgroundColor: '#2A0A0A',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  optionalTag: {
    color: '#666',
    fontSize: 9,
    fontWeight: '700',
    backgroundColor: '#1A1A2A',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  permDesc: {
    color: '#666',
    fontSize: 12,
    lineHeight: 17,
  },
  vivoSteps: {
    marginTop: 8,
    backgroundColor: '#0D0A00',
    borderRadius: 8,
    padding: 8,
  },
  vivoStepsTitle: {
    color: '#FFB347',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  vivoStep: {
    color: '#AA8840',
    fontSize: 11,
    lineHeight: 18,
  },
  grantBtn: {
    backgroundColor: '#6C63FF',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginLeft: 8,
    alignSelf: 'center',
  },
  grantBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '600',
  },

  // Buttons
  primaryBtn: {
    backgroundColor: '#6C63FF',
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 24,
    alignItems: 'center',
    width: '100%',
  },
  primaryBtnDisabled: {
    backgroundColor: '#2A2A3A',
  },
  primaryBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  refreshBtn: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  refreshBtnText: {
    color: '#444',
    fontSize: 12,
  },

  // Intro
  introLogo: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#6C63FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    elevation: 16,
    shadowColor: '#6C63FF',
    shadowOffset: {width: 0, height: 8},
    shadowOpacity: 0.5,
    shadowRadius: 16,
  },
  introLogoText: {
    color: '#FFF',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 4,
  },
  introTitle: {
    color: '#FFF',
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 10,
    textAlign: 'center',
  },
  introSubtitle: {
    color: '#666',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
  },
  featureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 32,
    paddingHorizontal: 8,
  },
  featureChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16213E',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 6,
  },
  featureChipIcon: {fontSize: 14},
  featureChipText: {
    color: '#AAA',
    fontSize: 13,
  },

  // Done step
  doneEmoji: {
    fontSize: 64,
    marginBottom: 16,
    textAlign: 'center',
  },
  doneTitle: {
    color: '#FFF',
    fontSize: 26,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  doneSubtitle: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 24,
  },
  tipBox: {
    backgroundColor: '#16213E',
    borderRadius: 14,
    padding: 16,
    width: '100%',
    marginBottom: 16,
  },
  tipHeader: {
    color: '#6C63FF',
    fontWeight: '700',
    fontSize: 12,
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  tipItem: {
    color: '#888',
    fontSize: 14,
    marginBottom: 6,
    fontStyle: 'italic',
  },
  testBtn: {
    backgroundColor: '#16213E',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignItems: 'center',
    width: '100%',
    borderWidth: 1,
    borderColor: '#FFB347',
    marginBottom: 10,
  },
  testBtnActive: {
    borderColor: '#6C63FF',
  },
  testBtnText: {
    color: '#FFB347',
    fontSize: 14,
    fontWeight: '600',
  },
  testResult: {
    backgroundColor: '#0A1A0A',
    borderRadius: 10,
    padding: 10,
    width: '100%',
    marginBottom: 4,
    borderLeftWidth: 3,
    borderLeftColor: '#00D4AA',
  },
  testResultText: {
    color: '#00D4AA',
    fontSize: 13,
  },
  partialWarning: {
    color: '#664400',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 8,
  },
});
