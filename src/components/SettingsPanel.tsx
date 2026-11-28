/**
 * AVA — Settings Panel
 *
 * Provides user controls for:
 *   1. Optional Wake Word ("Hey AVA") background detection
 *   2. STT Engine Selection (Local Whisper vs Android Native)
 *   3. On-Device SLM / Natural Conversation Engine
 */
import React, {useEffect, useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Switch,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import {WakeWordManager} from '../voice/WakeWordManager';
import {STTManager, STTEngineType} from '../voice/STTManager';
import {ModelManagementCard} from './ModelManagementCard';
import {LLMPlaygroundCard} from './LLMPlaygroundCard';

export function SettingsPanel() {
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [sttEngine, setSttEngine] = useState<STTEngineType>('whisper');
  const [llmEnabled, setLlmEnabled] = useState(true);

  useEffect(() => {
    const wm = WakeWordManager.getInstance();
    wm.getEnabled().then(setWakeWordEnabled).catch(() => {});

    const sm = STTManager.getInstance();
    setSttEngine(sm.getEngine());
  }, []);

  async function handleToggleWakeWord(val: boolean) {
    setWakeWordEnabled(val);
    const wm = WakeWordManager.getInstance();
    await wm.setEnabled(val);
  }

  function handleSelectEngine(engine: STTEngineType) {
    setSttEngine(engine);
    const sm = STTManager.getInstance();
    sm.setEngine(engine);
  }

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* ── Wake Word Section ── */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.titleWrap}>
            <Text style={styles.cardTitle}>Wake Word ("Hey AVA")</Text>
            <Text style={styles.cardSubtitle}>
              {wakeWordEnabled
                ? 'Active — say "Hey AVA" anytime to trigger speech mode'
                : 'Disabled — tap the bubble to speak (0 battery impact)'}
            </Text>
          </View>
          <Switch
            value={wakeWordEnabled}
            onValueChange={handleToggleWakeWord}
            trackColor={{false: '#333', true: '#6C63FF'}}
            thumbColor={wakeWordEnabled ? '#00D4AA' : '#888'}
          />
        </View>
      </View>

      {/* ── STT Engine Section ── */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Speech Recognition Engine</Text>
        <Text style={styles.cardSubtitle}>
          Choose between local neural Whisper or system recognizer:
        </Text>

        <TouchableOpacity
          style={[styles.engineRow, sttEngine === 'whisper' && styles.engineRowActive]}
          onPress={() => handleSelectEngine('whisper')}
        >
          <View style={styles.radioDotWrap}>
            <View style={[styles.radioDot, sttEngine === 'whisper' && styles.radioDotSelected]} />
          </View>
          <View style={styles.engineTextWrap}>
            <Text style={styles.engineTitle}>Local Whisper STT (Recommended)</Text>
            <Text style={styles.engineDesc}>
              Bundled ggml-tiny model (~75MB). 100% offline, private, and eliminates FuntouchOS Error 11.
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.engineRow, sttEngine === 'android' && styles.engineRowActive]}
          onPress={() => handleSelectEngine('android')}
        >
          <View style={styles.radioDotWrap}>
            <View style={[styles.radioDot, sttEngine === 'android' && styles.radioDotSelected]} />
          </View>
          <View style={styles.engineTextWrap}>
            <Text style={styles.engineTitle}>Android System Recognizer</Text>
            <Text style={styles.engineDesc}>
              Uses Google Speech Services. Fast startup with automatic Error 11 retry recovery.
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* ── Phase 2: Local Agentic LLM (Qwen3-4B) ── */}
      <View style={styles.sectionHeaderWrap}>
        <Text style={styles.sectionHeaderTitle}>Phase 2: Local Agentic LLM</Text>
        <Text style={styles.sectionHeaderSub}>
          On-device intelligence & autonomous tool calling (Qwen3-4B-Instruct-2507)
        </Text>
      </View>

      <ModelManagementCard />

      <LLMPlaygroundCard />

      <View style={styles.infoCard}>
        <Text style={styles.infoText}>
          🔒 All voice processing, LLM reasoning, and tool executions run strictly offline on your device.
          No voice data or device telemetry is ever uploaded to external cloud servers.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, paddingVertical: 4},
  card: {
    backgroundColor: '#16213E',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2A2A4A',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleWrap: {flex: 1, marginRight: 12},
  cardTitle: {color: '#FFFFFF', fontSize: 14, fontWeight: '700', marginBottom: 3},
  cardSubtitle: {color: '#8E8EA0', fontSize: 12, lineHeight: 16},

  engineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#1A1A2E',
    padding: 10,
    borderRadius: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#333',
  },
  engineRowActive: {
    borderColor: '#6C63FF',
    backgroundColor: '#201F4E',
  },
  radioDotWrap: {marginTop: 3, marginRight: 10},
  radioDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#555',
  },
  radioDotSelected: {
    borderColor: '#00D4AA',
    backgroundColor: '#00D4AA',
  },
  engineTextWrap: {flex: 1},
  engineTitle: {color: '#FFFFFF', fontSize: 13, fontWeight: '600', marginBottom: 2},
  engineDesc: {color: '#8E8EA0', fontSize: 11, lineHeight: 15},

  infoCard: {
    padding: 12,
    backgroundColor: '#1A1A2E',
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#00D4AA',
    marginBottom: 20,
  },
  infoText: {color: '#A0A0B0', fontSize: 11, lineHeight: 16},
  sectionHeaderWrap: {
    marginTop: 8,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionHeaderTitle: {
    color: '#A5A0FF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  sectionHeaderSub: {
    color: '#8E8E9F',
    fontSize: 11,
    marginTop: 2,
  },
});
