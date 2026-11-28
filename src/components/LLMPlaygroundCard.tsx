/**
 * AVA — LLM Tool Call Playground
 *
 * Provides an interactive UI to test natural language commands against
 * the on-device Qwen3-4B-Instruct-2507 model and observe JSON tool calling & latency metrics.
 */

import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { LocalLLMService, ToolCallExecutionResult } from "../llm/LocalLLMService";
import { executeAllTools } from "../llm/toolExecutor";
import { useModelStore } from "../llm/ModelManager";

const SAMPLE_COMMANDS = [
  "Set volume to 50 percent",
  "Turn on bluetooth",
  "Open Spotify app",
  "Set brightness to 80%",
  "Call Alex on WhatsApp",
  "Pause music",
];

export function LLMPlaygroundCard() {
  const { isDownloaded, isDownloading, checkStatus } = useModelStore();
  const [goal, setGoal] = useState("");
  const [loading, setLoading] = useState(false);
  const [liveStream, setLiveStream] = useState("");
  const [result, setResult] = useState<ToolCallExecutionResult | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [execLogs, setExecLogs] = useState<string[]>([]);

  // Automatically check model status on mount
  useEffect(() => {
    checkStatus();
  }, []);

  async function handleRunPrompt(promptToRun?: string) {
    const text = promptToRun || goal.trim();
    if (!text || loading) return;

    setLoading(true);
    setLiveStream("");
    setResult(null);
    setExecLogs([]);

    try {
      const llm = LocalLLMService.getInstance();
      const res = await llm.generateToolCall(text, (token) => {
        setLiveStream(token);
      });
      setResult(res);
    } catch (err: any) {
      setResult({
        success: false,
        toolCalls: [],
        error: err.message || "Execution error",
        rawText: "",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleExecuteCalls() {
    if (!result || !result.toolCalls.length || executing) return;
    setExecuting(true);
    try {
      const res = await executeAllTools(result.toolCalls);
      setExecLogs(res.map((r) => `${r.success ? "✓" : "✗"} [${r.tool}] ${r.message}`));
    } catch (e: any) {
      setExecLogs([`✗ Execution error: ${e.message}`]);
    } finally {
      setExecuting(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <Text style={styles.title}>LLM Tool Calling Playground</Text>
          <Text style={styles.subtitle}>Stage 1: Goal → Qwen3-4B → JSON Plan</Text>
        </View>
        <View
          style={[
            styles.statusPill,
            isDownloaded ? styles.statusPillReady : styles.statusPillWait,
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isDownloaded ? "#00D4AA" : "#FFAA00" },
            ]}
          />
          <Text style={styles.statusPillText}>
            {isDownloaded ? "Model Ready" : isDownloading ? "Downloading..." : "Not Loaded"}
          </Text>
        </View>
      </View>

      {!isDownloaded && (
        <View style={styles.disabledOverlay}>
          <Text style={styles.disabledText}>
            {isDownloading
              ? "Downloading Qwen3 model... playground will activate once complete."
              : "Checking model status or model not yet downloaded."}
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => checkStatus()}
          >
            <Text style={styles.retryBtnText}>🔄 Refresh Model Status</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Quick sample chips */}
      <Text style={styles.sectionLabel}>Sample Commands:</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.samplesScroll}
      >
        {SAMPLE_COMMANDS.map((cmd) => (
          <TouchableOpacity
            key={cmd}
            style={styles.sampleChip}
            onPress={() => {
              setGoal(cmd);
              handleRunPrompt(cmd);
            }}
            disabled={loading}
          >
            <Text style={styles.sampleChipText}>{cmd}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Input row */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="e.g., Turn on Wi-Fi and set volume to 50%"
          placeholderTextColor="#6B6B7F"
          value={goal}
          onChangeText={setGoal}
          editable={!loading}
        />
        <TouchableOpacity
          style={[
            styles.runBtn,
            (!goal.trim() || loading) && styles.runBtnDisabled,
          ]}
          onPress={() => handleRunPrompt()}
          disabled={!goal.trim() || loading}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.runBtnText}>Run Plan</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Live Stream Indicator */}
      {loading && (
        <View style={styles.liveBox}>
          <View style={styles.liveHeader}>
            <ActivityIndicator size="small" color="#6C63FF" />
            <Text style={styles.liveTitle}>On-Device Qwen3 Reasoning...</Text>
          </View>
          <Text style={styles.liveText} numberOfLines={4}>
            {liveStream || "Processing prompt tokens..."}
          </Text>
        </View>
      )}

      {/* Result Display */}
      {result && (
        <View style={styles.resultContainer}>
          {/* Latency & Speed Metrics Bar */}
          {result.metrics && (
            <View style={styles.metricsBar}>
              <View style={styles.metricItem}>
                <Text style={styles.metricVal}>{result.metrics.ttftMs}ms</Text>
                <Text style={styles.metricKey}>TTFT</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={styles.metricVal}>
                  {result.metrics.totalDurationMs}ms
                </Text>
                <Text style={styles.metricKey}>Total Latency</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={styles.metricVal}>
                  {result.metrics.tokensPerSecond} tok/s
                </Text>
                <Text style={styles.metricKey}>Speed</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={styles.metricVal}>{result.metrics.totalTokens}</Text>
                <Text style={styles.metricKey}>Tokens</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={[styles.metricVal, {color: (result.metrics as any).contextReused ? "#00D4AA" : "#FFAA00"}]}>
                  {(result.metrics as any).contextReused ? "Reused" : "Cold"}
                </Text>
                <Text style={styles.metricKey}>Context</Text>
              </View>
            </View>
          )}

          {/* Parsed Tool Calls */}
          {result.success ? (
            <View style={styles.callsWrap}>
              <View style={styles.callHeaderActionRow}>
                <Text style={styles.callsHeader}>
                  Structured Tool Calls ({result.toolCalls.length}):
                </Text>
                <TouchableOpacity
                  style={styles.execBtn}
                  onPress={handleExecuteCalls}
                  disabled={executing}
                >
                  {executing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.execBtnText}>⚡ Execute on Android</Text>
                  )}
                </TouchableOpacity>
              </View>

              {execLogs.length > 0 && (
                <View style={styles.execLogBox}>
                  {execLogs.map((log, i) => (
                    <Text key={i} style={styles.execLogText}>{log}</Text>
                  ))}
                </View>
              )}

              {result.toolCalls.map((call, idx) => (
                <View key={idx} style={styles.callBox}>
                  <View style={styles.callHeaderRow}>
                    <Text style={styles.toolNameBadge}>{call.tool}</Text>
                    {call.thought && (
                      <Text style={styles.callThought}>"{call.thought}"</Text>
                    )}
                  </View>
                  <Text style={styles.argsTitle}>Arguments:</Text>
                  <Text style={styles.argsCode}>
                    {JSON.stringify(call.args, null, 2)}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.errorWrap}>
              <Text style={styles.errorTitle}>Tool Call Parse Failed</Text>
              <Text style={styles.errorDesc}>{result.error}</Text>
            </View>
          )}

          {/* Raw LLM Output Toggle */}
          <TouchableOpacity
            style={styles.toggleRawBtn}
            onPress={() => setShowRaw(!showRaw)}
          >
            <Text style={styles.toggleRawText}>
              {showRaw ? "Hide Raw Model Output ▲" : "Show Raw Model Output ▼"}
            </Text>
          </TouchableOpacity>

          {showRaw && (
            <View style={styles.rawBox}>
              <Text style={styles.rawText}>{result.rawText || "(No raw output)"}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#1C1C24",
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2E2E3E",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  titleGroup: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  subtitle: {
    fontSize: 11,
    color: "#8E8E9F",
    marginTop: 2,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusPillReady: {
    backgroundColor: "rgba(0, 212, 170, 0.12)",
    borderColor: "rgba(0, 212, 170, 0.3)",
  },
  statusPillWait: {
    backgroundColor: "rgba(255, 170, 0, 0.12)",
    borderColor: "rgba(255, 170, 0, 0.3)",
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#E2E2F0",
  },
  retryBtn: {
    marginTop: 6,
    alignSelf: "flex-start",
    backgroundColor: "#2E2E40",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  retryBtnText: {
    fontSize: 11,
    color: "#A5A0FF",
    fontWeight: "600",
  },
  liveBox: {
    backgroundColor: "#13131D",
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#3F3A70",
  },
  liveHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  liveTitle: {
    fontSize: 12,
    fontWeight: "600",
    color: "#A5A0FF",
  },
  liveText: {
    fontSize: 11,
    fontFamily: "monospace",
    color: "#C4C4D8",
    lineHeight: 16,
  },
  callHeaderActionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  execBtn: {
    backgroundColor: "#00D4AA",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  execBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0A0A12",
  },
  execLogBox: {
    backgroundColor: "#0F1916",
    borderRadius: 6,
    padding: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#18453B",
  },
  execLogText: {
    fontSize: 11,
    fontFamily: "monospace",
    color: "#00D4AA",
    marginBottom: 2,
  },
  disabledOverlay: {
    backgroundColor: "rgba(255, 170, 0, 0.12)",
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 170, 0, 0.3)",
  },
  disabledText: {
    fontSize: 11,
    color: "#FFAA00",
    lineHeight: 16,
  },
  sectionLabel: {
    fontSize: 11,
    color: "#8E8E9F",
    marginBottom: 6,
  },
  samplesScroll: {
    flexDirection: "row",
    marginBottom: 12,
  },
  sampleChip: {
    backgroundColor: "#252532",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#343448",
  },
  sampleChipText: {
    fontSize: 11,
    color: "#C4C4D6",
  },
  inputRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    backgroundColor: "#13131A",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#FFFFFF",
    fontSize: 13,
    borderWidth: 1,
    borderColor: "#2E2E3E",
  },
  runBtn: {
    backgroundColor: "#00D4AA",
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  runBtnDisabled: {
    backgroundColor: "#2E3A36",
  },
  runBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0D1117",
  },
  resultContainer: {
    marginTop: 6,
    backgroundColor: "#13131A",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#2E2E3E",
  },
  metricsBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#1C1C24",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  metricItem: {
    alignItems: "center",
  },
  metricVal: {
    fontSize: 12,
    fontWeight: "700",
    color: "#00D4AA",
  },
  metricKey: {
    fontSize: 9,
    color: "#7E7E92",
    marginTop: 2,
  },
  callsWrap: {
    marginBottom: 8,
  },
  callsHeader: {
    fontSize: 12,
    fontWeight: "600",
    color: "#A5A0FF",
    marginBottom: 6,
  },
  callBox: {
    backgroundColor: "#1C1C24",
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "#3A385E",
  },
  callHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  toolNameBadge: {
    backgroundColor: "#6C63FF",
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: 6,
  },
  callThought: {
    fontSize: 11,
    color: "#8E8E9F",
    fontStyle: "italic",
    flex: 1,
  },
  argsTitle: {
    fontSize: 10,
    color: "#7E7E92",
    marginBottom: 2,
  },
  argsCode: {
    fontSize: 11,
    fontFamily: "monospace",
    color: "#00D4AA",
    backgroundColor: "#0D0D12",
    padding: 6,
    borderRadius: 6,
  },
  errorWrap: {
    backgroundColor: "rgba(255, 107, 107, 0.15)",
    padding: 10,
    borderRadius: 8,
    marginBottom: 8,
  },
  errorTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FF8E8E",
  },
  errorDesc: {
    fontSize: 11,
    color: "#FF8E8E",
    marginTop: 2,
  },
  toggleRawBtn: {
    paddingVertical: 4,
    alignItems: "center",
  },
  toggleRawText: {
    fontSize: 10,
    color: "#8E8E9F",
  },
  rawBox: {
    backgroundColor: "#0D0D12",
    padding: 8,
    borderRadius: 6,
    marginTop: 6,
  },
  rawText: {
    fontSize: 10,
    fontFamily: "monospace",
    color: "#B4B4C5",
  },
});
