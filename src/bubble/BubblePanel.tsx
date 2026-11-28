/**
 * AVA — Bubble Panel (Fixed)
 * Fix 8: Prominent live status card shows what AVA is doing at all times.
 *        Mic button inside panel for retapping without closing.
 *        Time formatted inline — no date-fns needed.
 *        Confirmation card wired properly.
 */
import React, {useState} from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, TextInput, Animated,
} from "react-native";
import {useBubbleStore, useVoiceStore} from "../utils/store";
import {ConfirmationCard} from "../components/ConfirmationCard";
import {MetricsPanel} from "../components/MetricsPanel";
import {SettingsPanel} from "../components/SettingsPanel";
import type {BubbleMode, CommandHistoryEntry} from "../types";

interface BubblePanelProps {
  mode: BubbleMode;
  onClose: () => void;
  onTextCommand: (text: string) => void;
  onMicTap: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

type PanelTab = "commands" | "metrics" | "settings";

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function BubblePanel({
  mode, onClose, onTextCommand, onMicTap, onConfirm, onCancel,
}: BubblePanelProps) {
  const {lastTranscript, lastResponse, commandHistory} = useBubbleStore();
  const {pendingConfirmation} = useVoiceStore();
  const [textInput, setTextInput] = useState("");
  const [activeTab, setActiveTab] = useState<PanelTab>("commands");

  function handleSubmit() {
    const t = textInput.trim();
    if (t) { onTextCommand(t); setTextInput(""); }
  }

  const isBusy = mode === "listening" || mode === "processing" || mode === "responding";

  return (
    <View style={styles.container}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <TouchableOpacity
          onLongPress={() => setActiveTab(t => t === "metrics" ? "commands" : "metrics")}
          accessibilityRole="button"
          accessibilityLabel="AVA — long-press for metrics"
        >
          <Text style={styles.headerTitle}>AVA</Text>
        </TouchableOpacity>
        <View style={styles.headerRight}>
          {/* Mic button inside panel */}
          <TouchableOpacity
            style={[styles.micBtn, mode === "listening" && styles.micBtnActive]}
            onPress={onMicTap}
            accessibilityLabel={mode === "listening" ? "Stop listening" : "Start listening"}
            accessibilityRole="button"
          >
            <Text style={styles.micBtnText}>{mode === "listening" ? "⏹" : "🎙"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityLabel="Close"
            accessibilityRole="button"
          >
            <Text style={styles.closeBtnText}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Segmented Tab Bar — always visible ── */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, activeTab === "commands" && styles.tabActive]}
          onPress={() => setActiveTab("commands")}
          accessibilityRole="tab"
        >
          <Text style={[styles.tabText, activeTab === "commands" && styles.tabTextActive]}>Commands</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === "metrics" && styles.tabActive]}
          onPress={() => setActiveTab("metrics")}
          accessibilityRole="tab"
        >
          <Text style={[styles.tabText, activeTab === "metrics" && styles.tabTextActive]}>Metrics ⚡</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === "settings" && styles.tabActive]}
          onPress={() => setActiveTab("settings")}
          accessibilityRole="tab"
        >
          <Text style={[styles.tabText, activeTab === "settings" && styles.tabTextActive]}>Settings ⚙</Text>
        </TouchableOpacity>
      </View>

      {activeTab === "metrics" ? (
        <MetricsPanel />
      ) : activeTab === "settings" ? (
        <SettingsPanel />
      ) : (
        <>
          {/* ── Live status card — always visible ── */}
          <View style={[styles.statusCard, isBusy && styles.statusCardBusy]}>
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, {backgroundColor: modeDotColor(mode)}]} />
              <Text style={styles.statusLabel}>{modeLabel(mode)}</Text>
            </View>
            {!!lastTranscript && (
              <Text style={styles.transcriptText} numberOfLines={2}>
                {mode === "listening" ? "▶ " : ""}&ldquo;{lastTranscript}&rdquo;
              </Text>
            )}
            {!!lastResponse && (
              <Text style={styles.responseText}>{lastResponse}</Text>
            )}
          </View>

          {/* ── Confirmation card ── */}
          {pendingConfirmation && (
            <ConfirmationCard onConfirm={onConfirm} onCancel={onCancel} />
          )}

          {/* ── Text input ── */}
          <View style={styles.inputRow}>
            <TextInput
              style={styles.textInput}
              value={textInput}
              onChangeText={setTextInput}
              placeholder="Type a command…"
              placeholderTextColor="#555"
              onSubmitEditing={handleSubmit}
              returnKeyType="send"
              accessibilityLabel="Type a command for AVA"
            />
            <TouchableOpacity
              style={[styles.sendBtn, !textInput.trim() && styles.sendBtnDisabled]}
              onPress={handleSubmit}
              disabled={!textInput.trim()}
              accessibilityLabel="Send"
              accessibilityRole="button"
            >
              <Text style={styles.sendBtnText}>→</Text>
            </TouchableOpacity>
          </View>

          {/* ── History ── */}
          <Text style={styles.historyHeader}>Recent Commands</Text>
          <ScrollView style={styles.historyList} showsVerticalScrollIndicator={false}>
            {commandHistory.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyTitle}>No commands yet</Text>
                <Text style={styles.emptyHint}>
                  Tap 🎙 or type below.{"\n\n"}
                  Try: "Turn on WiFi"{"\n"}
                  "Open WhatsApp"{"\n"}
                  "Set volume to 60%"{"\n"}
                  "Call Mom"
                </Text>
              </View>
            ) : (
              commandHistory.map(e => <HistoryItem key={e.id} entry={e} />)
            )}
          </ScrollView>
        </>
      )}
    </View>
  );
}

function HistoryItem({entry}: {entry: CommandHistoryEntry}) {
  return (
    <View style={[styles.historyItem, !entry.success && styles.historyItemFail]}>
      <View style={styles.historyRow}>
        <Text style={styles.historyTime}>{fmtTime(entry.timestamp)}</Text>
        <Text style={[styles.historyIntent, {color: entry.success ? "#00D4AA" : "#FF6B6B"}]}>
          {entry.intent.replace(/_/g, " ")}
        </Text>
        <Text style={styles.historyIcon}>{entry.success ? "✓" : "✗"}</Text>
      </View>
      <Text style={styles.historyRaw}>"{entry.rawText}"</Text>
      <Text style={styles.historyResp}>{entry.response}</Text>
    </View>
  );
}

function modeLabel(mode: BubbleMode): string {
  return {
    idle: "Ready — tap 🎙 to speak",
    listening: "Listening…",
    processing: "Processing…",
    responding: "Responding…",
    expanded: "Ready — tap 🎙 to speak",
  }[mode];
}

function modeDotColor(mode: BubbleMode): string {
  return {
    idle: "#444", listening: "#00D4AA",
    processing: "#FFB347", responding: "#FF6B9D", expanded: "#444",
  }[mode];
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: "#1A1A2E", borderRadius: 20, padding: 16},
  header: {flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12},
  headerTitle: {color: "#6C63FF", fontSize: 22, fontWeight: "800", letterSpacing: 4},
  headerRight: {flexDirection: "row", alignItems: "center", gap: 8},
  micBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: "#16213E", alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "#333",
  },
  micBtnActive: {backgroundColor: "#00D4AA22", borderColor: "#00D4AA"},
  micBtnText: {fontSize: 16},
  closeBtn: {width: 32, height: 32, borderRadius: 16, backgroundColor: "#333", alignItems: "center", justifyContent: "center"},
  closeBtnText: {color: "#FFF", fontSize: 14},

  tabBar: {flexDirection: "row", backgroundColor: "#16213E", borderRadius: 10, padding: 3, marginBottom: 12},
  tab: {flex: 1, paddingVertical: 7, alignItems: "center", borderRadius: 8},
  tabActive: {backgroundColor: "#6C63FF"},
  tabText: {color: "#666", fontSize: 12, fontWeight: "600"},
  tabTextActive: {color: "#FFF"},

  // Big status card
  statusCard: {
    backgroundColor: "#16213E", borderRadius: 14, padding: 14,
    marginBottom: 10, borderLeftWidth: 4, borderLeftColor: "#333",
  },
  statusCardBusy: {borderLeftColor: "#6C63FF"},
  statusRow: {flexDirection: "row", alignItems: "center", marginBottom: 6, gap: 8},
  statusDot: {width: 10, height: 10, borderRadius: 5},
  statusLabel: {color: "#888", fontSize: 12, fontWeight: "600"},
  transcriptText: {color: "#CCC", fontSize: 14, fontStyle: "italic", marginBottom: 4, lineHeight: 20},
  responseText: {color: "#FFFFFF", fontSize: 15, fontWeight: "500", lineHeight: 22},

  inputRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#16213E", borderRadius: 12, marginBottom: 10, paddingHorizontal: 4,
  },
  textInput: {flex: 1, color: "#FFF", fontSize: 14, paddingHorizontal: 12, paddingVertical: 10},
  sendBtn: {
    width: 40, height: 40, borderRadius: 10,
    backgroundColor: "#6C63FF", alignItems: "center", justifyContent: "center", margin: 4,
  },
  sendBtnDisabled: {backgroundColor: "#2A2A3A"},
  sendBtnText: {color: "#FFF", fontSize: 18, fontWeight: "700"},

  historyHeader: {color: "#444", fontSize: 10, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", marginBottom: 8},
  historyList: {flex: 1},

  emptyWrap: {alignItems: "center", paddingTop: 20},
  emptyTitle: {color: "#555", fontSize: 14, marginBottom: 12},
  emptyHint: {color: "#333", fontSize: 13, textAlign: "center", fontStyle: "italic", lineHeight: 22},

  historyItem: {
    backgroundColor: "#16213E", borderRadius: 10, padding: 10, marginBottom: 8,
    borderLeftWidth: 3, borderLeftColor: "#00D4AA",
  },
  historyItemFail: {borderLeftColor: "#FF6B6B"},
  historyRow: {flexDirection: "row", justifyContent: "space-between", marginBottom: 3, alignItems: "center"},
  historyTime: {color: "#555", fontSize: 11},
  historyIntent: {fontSize: 10, fontWeight: "700", textTransform: "uppercase", flex: 1, marginHorizontal: 6},
  historyIcon: {fontSize: 11},
  historyRaw: {color: "#AAA", fontSize: 13, fontStyle: "italic", marginBottom: 2},
  historyResp: {color: "#666", fontSize: 12},
});