/**
 * AVA — Main Dashboard Screen
 *
 * Full-screen primary application interface featuring 3 main tabs:
 *   1. Assistant (Voice/text commands, live transcript, activity card, and history)
 *   2. Metrics (System latency measurements & success rate)
 *   3. Settings & Local LLM (Wake word, STT engine, Qwen3-4B management & playground)
 */

import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  SafeAreaView,
  StatusBar,
} from "react-native";
import { useBubbleStore, useVoiceStore } from "../utils/store";
import { useBubbleController } from "../bubble/useBubbleController";
import { ConfirmationCard } from "../components/ConfirmationCard";
import { MetricsPanel } from "../components/MetricsPanel";
import { SettingsPanel } from "../components/SettingsPanel";
import { LLMPlaygroundCard } from "../components/LLMPlaygroundCard";
import { ModelManagementCard } from "../components/ModelManagementCard";
import { useModelStore } from "../llm/ModelManager";
import { LocalLLMService } from "../llm/LocalLLMService";
import { useWorkingMemoryStore, rollbackWorkflow } from "../llm/WorkingMemoryStore";
import type { BubbleMode, CommandHistoryEntry } from "../types";

type TabKey = "all" | "commands" | "metrics" | "settings";

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  return `${h}:${m}`;
}

function modeColor(mode: BubbleMode): string {
  switch (mode) {
    case "listening":
      return "#6C63FF";
    case "processing":
      return "#FFAA00";
    case "responding":
      return "#00D4AA";
    case "expanded":
      return "#A5A0FF";
    default:
      return "#4A4A60";
  }
}

function modeText(mode: BubbleMode): string {
  switch (mode) {
    case "listening":
      return "Listening...";
    case "processing":
      return "Processing...";
    case "responding":
      return "Speaking";
    case "expanded":
      return "Active";
    default:
      return "Ready";
  }
}

export function MainDashboardScreen() {
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [textInput, setTextInput] = useState("");
  const [showRawLlm, setShowRawLlm] = useState(false);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  const {
    mode,
    lastTranscript,
    lastResponse,
    commandHistory,
    lastAgentSteps,
    lastToolCalls,
    lastRawLlmOutput,
    lastThought,
    lastMetrics,
    agentPhase,
    dispatchRoute,
  } = useBubbleStore();
  const { pendingConfirmation } = useVoiceStore();

  useEffect(() => {
    // Check if model is downloaded, then eagerly preload context
    // so the first user request hits a warm context instead of waiting for init
    useModelStore.getState().checkStatus().then((ready) => {
      if (ready) {
        LocalLLMService.getInstance().preload();
      }
    });
  }, []);

  const { sessions } = useWorkingMemoryStore();
  const lastRevertibleSession = sessions.find((s) => s.canRollback && s.status === "completed");
  const [rollingBack, setRollingBack] = useState(false);
  const [rollbackMsg, setRollbackMsg] = useState<string | null>(null);

  async function handleRollback() {
    if (rollingBack || !lastRevertibleSession) return;
    setRollingBack(true);
    setRollbackMsg(null);
    try {
      const res = await rollbackWorkflow(lastRevertibleSession.sessionId);
      setRollbackMsg(res.message);
    } catch (e: any) {
      setRollbackMsg(`Rollback error: ${e.message}`);
    } finally {
      setRollingBack(false);
    }
  }

  const { handleTap, handleCommand, confirmPending, cancelPending } =
    useBubbleController();

  function handleSubmit() {
    const trimmed = textInput.trim();
    if (trimmed) {
      handleCommand(trimmed);
      setTextInput("");
    }
  }

  const isBusy = mode === "listening" || mode === "processing" || mode === "responding";

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0A0A12" />

      {/* ── App Header ── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.appTitle}>AVA</Text>
          <View style={styles.statusPill}>
            <View
              style={[styles.statusDot, { backgroundColor: modeColor(mode) }]}
            />
            <Text style={styles.statusLabel}>{modeText(mode)}</Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.micBtn, mode === "listening" && styles.micBtnActive]}
          onPress={handleTap}
          accessibilityRole="button"
          accessibilityLabel={mode === "listening" ? "Stop listening" : "Start listening"}
        >
          <Text style={styles.micBtnIcon}>{mode === "listening" ? "⏹" : "🎙"}</Text>
        </TouchableOpacity>
      </View>

      {/* ── Top Navigation Tabs ── */}
      <View style={styles.navBar}>
        <TouchableOpacity
          style={[styles.navTab, activeTab === "all" && styles.navTabActive]}
          onPress={() => setActiveTab("all")}
          accessibilityRole="tab"
        >
          <Text
            style={[
              styles.navTabText,
              activeTab === "all" && styles.navTabTextActive,
            ]}
          >
            🌟 All
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navTab, activeTab === "commands" && styles.navTabActive]}
          onPress={() => setActiveTab("commands")}
          accessibilityRole="tab"
        >
          <Text
            style={[
              styles.navTabText,
              activeTab === "commands" && styles.navTabTextActive,
            ]}
          >
            💬 Voice
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navTab, activeTab === "settings" && styles.navTabActive]}
          onPress={() => setActiveTab("settings")}
          accessibilityRole="tab"
        >
          <Text
            style={[
              styles.navTabText,
              activeTab === "settings" && styles.navTabTextActive,
            ]}
          >
            🧠 Local LLM
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navTab, activeTab === "metrics" && styles.navTabActive]}
          onPress={() => setActiveTab("metrics")}
          accessibilityRole="tab"
        >
          <Text
            style={[
              styles.navTabText,
              activeTab === "metrics" && styles.navTabTextActive,
            ]}
          >
            ⚡ Metrics
          </Text>
        </TouchableOpacity>
      </View>

      {/* ── Unified Page Content ── */}
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Section 1: Live Voice Assistant & Text Commands */}
        {(activeTab === "all" || activeTab === "commands") && (
          <View style={styles.sectionWrap}>
            {/* Live Activity Card */}
            <View style={[styles.activityCard, isBusy && styles.activityCardBusy]}>
              <View style={styles.activityHeader}>
                <Text style={styles.activityTitle}>Voice Assistant Live</Text>
                {mode === "listening" && (
                  <Text style={styles.listeningBadge}>Recording Speech...</Text>
                )}
              </View>

              {lastTranscript ? (
                <Text style={styles.transcriptText}>
                  {mode === "listening" ? "▶ " : ""}&ldquo;{lastTranscript}&rdquo;
                </Text>
              ) : (
                <Text style={styles.placeholderText}>
                  Say "Hey AVA", tap the mic, or type a command below...
                </Text>
              )}

              {lastResponse ? (
                <View style={styles.responseBox}>
                  <Text style={styles.responseTag}>AVA:</Text>
                  <Text style={styles.responseText}>{lastResponse}</Text>
                </View>
              ) : null}

              {/* ── Step 5A: Agentic Workflow Execution Card ── */}
              {(agentPhase || (lastAgentSteps && lastAgentSteps.length > 0)) && (
                <View style={styles.agentCardWrap}>

                  {/* Header row: title + dispatch route badge + metrics */}
                  <View style={styles.agentHeaderRow}>
                    <View style={styles.agentTitleRow}>
                      <Text style={styles.agentIcon}>🧠</Text>
                      <Text style={styles.agentTitle}>Agentic Workflow</Text>
                      {dispatchRoute && (
                        <View style={[
                          styles.routeBadge,
                          dispatchRoute === 'rule_engine' ? styles.routeBadgeRule : styles.routeBadgeAgent,
                        ]}>
                          <Text style={styles.routeBadgeText}>
                            {dispatchRoute === 'rule_engine' ? '⚡ Rule Engine' : '🧠 LLM'}
                          </Text>
                        </View>
                      )}
                    </View>
                    {lastMetrics && (
                      <Text style={styles.agentMetricsText}>
                        {lastMetrics.totalDurationMs}ms
                      </Text>
                    )}
                  </View>

                  {/* Live Streaming Thought Box */}
                  {agentPhase && (
                    <View style={styles.thoughtBox}>
                      <Text style={styles.thoughtBoxText}>{agentPhase}</Text>
                    </View>
                  )}

                  {/* Pill-style Step Progress Tracker */}
                  {lastAgentSteps && lastAgentSteps.length > 0 && (
                    <View style={styles.stepPillsContainer}>
                      {lastAgentSteps.map((step, idx) => {
                        const isPending = step.status === 'pending' || step.status === 'skipped';
                        const isRunning = step.status === 'executing';
                        const isDone = step.status === 'verified';
                        const isFailed = step.status === 'failed';
                        return (
                          <View key={idx} style={styles.stepPillWrapper}>
                            {idx > 0 && (
                              <View style={[
                                styles.stepConnector,
                                isDone ? styles.stepConnectorDone : styles.stepConnectorPending,
                              ]} />
                            )}
                            <View style={[
                              styles.stepPill,
                              isDone && styles.stepPillDone,
                              isRunning && styles.stepPillRunning,
                              isFailed && styles.stepPillFailed,
                              isPending && styles.stepPillPending,
                            ]}>
                              <Text style={styles.stepPillIcon}>
                                {isDone ? '✓' : isFailed ? '✗' : isRunning ? '⚡' : `${idx + 1}`}
                              </Text>
                              <Text style={styles.stepPillTool} numberOfLines={1}>
                                {step.tool.replace('_', ' ')}
                              </Text>
                            </View>
                            {step.message && isDone && (
                              <Text style={styles.stepPillMsg} numberOfLines={1}>{step.message}</Text>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {/* Live Performance Pill Row */}
                  {lastMetrics && (
                    <View style={styles.perfPillRow}>
                      <View style={styles.perfPill}>
                        <Text style={styles.perfPillLabel}>TTFT</Text>
                        <Text style={styles.perfPillValue}>{lastMetrics.ttftMs}ms</Text>
                      </View>
                      <View style={styles.perfPill}>
                        <Text style={styles.perfPillLabel}>Total</Text>
                        <Text style={styles.perfPillValue}>{lastMetrics.totalDurationMs}ms</Text>
                      </View>
                      <View style={styles.perfPill}>
                        <Text style={styles.perfPillLabel}>Speed</Text>
                        <Text style={styles.perfPillValue}>{lastMetrics.tokensPerSecond} t/s</Text>
                      </View>
                      <View style={styles.perfPill}>
                        <Text style={styles.perfPillLabel}>Tokens</Text>
                        <Text style={styles.perfPillValue}>{lastMetrics.totalTokens}</Text>
                      </View>
                    </View>
                  )}

                  {/* Raw Output Toggle */}
                  {lastRawLlmOutput ? (
                    <View style={styles.rawOutputContainer}>
                      <TouchableOpacity
                        style={styles.rawToggleBtn}
                        onPress={() => setShowRawLlm(!showRawLlm)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.rawToggleText}>
                          {showRawLlm ? "Hide Raw Model JSON ▲" : "Show Raw Model JSON ▼"}
                        </Text>
                      </TouchableOpacity>
                      {showRawLlm && (
                        <View style={styles.rawCodeBlock}>
                          <Text style={styles.rawCodeText}>{lastRawLlmOutput}</Text>
                        </View>
                      )}
                    </View>
                  ) : null}

                  {/* One-Tap Rollback / Undo Action */}
                  {lastRevertibleSession && (
                    <View style={styles.rollbackRow}>
                      <TouchableOpacity
                        style={[styles.rollbackBtn, rollingBack && styles.rollbackBtnDisabled]}
                        onPress={handleRollback}
                        disabled={rollingBack}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.rollbackBtnText}>
                          {rollingBack ? "⏳ Reverting Hardware..." : "↩ Undo Workflow Settings"}
                        </Text>
                      </TouchableOpacity>
                      {rollbackMsg && (
                        <Text style={styles.rollbackFeedbackText}>{rollbackMsg}</Text>
                      )}
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* Confirmation Banner */}
            {pendingConfirmation && (
              <ConfirmationCard
                onConfirm={confirmPending}
                onCancel={cancelPending}
              />
            )}

            {/* Command Text Input */}
            <View style={styles.inputRow}>
              <TextInput
                style={styles.textInput}
                value={textInput}
                onChangeText={setTextInput}
                placeholder="Type a command (e.g., Turn on bluetooth)..."
                placeholderTextColor="#6B6B7F"
                onSubmitEditing={handleSubmit}
                returnKeyType="send"
              />
              <TouchableOpacity
                style={[
                  styles.sendBtn,
                  !textInput.trim() && styles.sendBtnDisabled,
                ]}
                onPress={handleSubmit}
                disabled={!textInput.trim()}
                accessibilityRole="button"
              >
                <Text style={styles.sendBtnText}>→</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Section 2: Local LLM Tool Calling Playground & Model Controls */}
        {(activeTab === "all" || activeTab === "settings") && (
          <View style={styles.sectionWrap}>
            <LLMPlaygroundCard />
            <ModelManagementCard />
          </View>
        )}

        {/* Section 3: Performance & Latency Metrics */}
        {(activeTab === "all" || activeTab === "metrics") && (
          <View style={styles.sectionWrap}>
            <MetricsPanel />
          </View>
        )}

        {/* Command History (shown on commands tab) */}
        {activeTab === "commands" && (
          <View style={styles.sectionWrap}>
            <Text style={styles.historyTitle}>Recent Commands</Text>
            {commandHistory.length === 0 ? (
              <View style={styles.emptyHistoryCard}>
                <Text style={styles.emptyHistoryText}>
                  No recent commands yet. Try:
                </Text>
                <Text style={styles.sampleCmd}>• "Turn on flashlight"</Text>
                <Text style={styles.sampleCmd}>• "Set volume to 50%"</Text>
                <Text style={styles.sampleCmd}>• "Open WhatsApp"</Text>
              </View>
            ) : (
              commandHistory.map((item) => {
                const isExpanded = expandedHistoryId === item.id;
                const hasSteps = item.steps && item.steps.length > 0;

                return (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.historyCard}
                    activeOpacity={hasSteps ? 0.7 : 1}
                    onPress={() => {
                      if (hasSteps) {
                        setExpandedHistoryId(isExpanded ? null : item.id);
                      }
                    }}
                  >
                    <View style={styles.historyRow}>
                      <Text style={styles.historyCmdText}>"{item.rawText}"</Text>
                      <Text style={styles.historyTimestamp}>
                        {fmtTime(item.timestamp)}
                      </Text>
                    </View>

                    {/* Tool Badges if Agentic */}
                    {hasSteps && (
                      <View style={styles.historyToolBadges}>
                        {item.steps!.map((s, sIdx) => (
                          <View key={sIdx} style={styles.miniToolBadge}>
                            <Text style={styles.miniToolBadgeText}>{s.tool}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    <View style={styles.historyMetaRow}>
                      <Text style={styles.historyIntentTag}>{item.intent}</Text>
                      <Text
                        style={[
                          styles.historyStatusText,
                          item.success ? styles.statusOk : styles.statusErr,
                        ]}
                      >
                        {item.success ? "✓ Executed" : "✗ Failed"}
                      </Text>
                    </View>

                    {/* Expandable Step Details */}
                    {isExpanded && hasSteps && (
                      <View style={styles.historyDetailBox}>
                        <Text style={styles.historyDetailTitle}>Execution Steps:</Text>
                        {item.steps!.map((step, sIdx) => (
                          <View key={sIdx} style={styles.historyStepRow}>
                            <Text style={styles.historyStepIcon}>
                              {step.status === "verified" ? "✓" : "•"}
                            </Text>
                            <Text style={styles.historyStepTool}>{step.tool}:</Text>
                            <Text style={styles.historyStepArgs}>
                              {JSON.stringify(step.args)}
                            </Text>
                          </View>
                        ))}
                        {item.rawLlmOutput && (
                          <View style={styles.historyRawBlock}>
                            <Text style={styles.historyRawTitle}>Raw Output:</Text>
                            <Text style={styles.historyRawText}>{item.rawLlmOutput}</Text>
                          </View>
                        )}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0A0A12",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: "#0A0A12",
    borderBottomWidth: 1,
    borderBottomColor: "#1C1C2A",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 1.5,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#161624",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusLabel: {
    fontSize: 11,
    color: "#A0A0B8",
    fontWeight: "600",
  },
  micBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#6C63FF",
    justifyContent: "center",
    alignItems: "center",
  },
  micBtnActive: {
    backgroundColor: "#FF6B6B",
  },
  micBtnIcon: {
    fontSize: 18,
    color: "#FFFFFF",
  },
  navBar: {
    flexDirection: "row",
    backgroundColor: "#12121C",
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#1C1C2A",
  },
  navTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  navTabActive: {
    backgroundColor: "#201F38",
  },
  navTabText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#7E7E94",
  },
  navTabTextActive: {
    color: "#A5A0FF",
    fontWeight: "700",
  },
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  sectionWrap: {
    marginBottom: 4,
  },
  commandsTab: {
    flex: 1,
  },
  activityCard: {
    backgroundColor: "#161624",
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#262638",
  },
  activityCardBusy: {
    borderColor: "#6C63FF",
  },
  activityHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  activityTitle: {
    fontSize: 11,
    color: "#7E7E94",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    fontWeight: "700",
  },
  listeningBadge: {
    fontSize: 11,
    color: "#6C63FF",
    fontWeight: "700",
  },
  transcriptText: {
    fontSize: 15,
    color: "#FFFFFF",
    fontWeight: "600",
    lineHeight: 22,
  },
  placeholderText: {
    fontSize: 13,
    color: "#5C5C70",
    fontStyle: "italic",
    lineHeight: 18,
  },
  responseBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#262638",
  },
  responseTag: {
    fontSize: 11,
    color: "#00D4AA",
    fontWeight: "700",
    marginBottom: 2,
  },
  responseText: {
    fontSize: 14,
    color: "#D0D0E2",
    lineHeight: 20,
  },
  inputRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  textInput: {
    flex: 1,
    backgroundColor: "#161624",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: "#FFFFFF",
    fontSize: 13,
    borderWidth: 1,
    borderColor: "#262638",
  },
  sendBtn: {
    backgroundColor: "#6C63FF",
    width: 44,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  sendBtnDisabled: {
    backgroundColor: "#262638",
  },
  sendBtnText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  historyTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#A0A0B8",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  emptyHistoryCard: {
    backgroundColor: "#12121C",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  emptyHistoryText: {
    fontSize: 12,
    color: "#7E7E94",
    marginBottom: 8,
  },
  sampleCmd: {
    fontSize: 12,
    color: "#A5A0FF",
    marginBottom: 4,
  },
  historyScroll: {
    flex: 1,
  },
  historyCard: {
    backgroundColor: "#161624",
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#202030",
  },
  historyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  historyCmdText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#FFFFFF",
    flex: 1,
    marginRight: 8,
  },
  historyTimestamp: {
    fontSize: 11,
    color: "#7E7E94",
  },
  historyMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  historyIntentTag: {
    fontSize: 10,
    fontWeight: "700",
    color: "#6C63FF",
    backgroundColor: "#22213A",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  historyStatusText: {
    fontSize: 11,
    fontWeight: "600",
  },
  statusOk: {
    color: "#00D4AA",
  },
  statusErr: {
    color: "#FF6B6B",
  },
  /* Agentic Execution Card Styles */
  agentCardWrap: {
    marginTop: 14,
    backgroundColor: "#161622",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#2B2848",
  },
  agentHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#222135",
    paddingBottom: 6,
  },
  agentTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  agentIcon: {
    fontSize: 14,
  },
  agentTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#A5A0FF",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  agentMetricsText: {
    fontSize: 11,
    color: "#00D4AA",
    fontWeight: "600",
  },
  agentStepsList: {
    gap: 8,
  },
  stepItemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#1B1B2A",
    padding: 8,
    borderRadius: 8,
  },
  stepStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
  },
  dotVerified: {
    backgroundColor: "#00D4AA",
  },
  dotExecuting: {
    backgroundColor: "#6C63FF",
  },
  dotFailed: {
    backgroundColor: "#FF6B6B",
  },
  dotPending: {
    backgroundColor: "#55556E",
  },
  stepDetails: {
    flex: 1,
  },
  stepNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    marginBottom: 2,
  },
  stepNumber: {
    fontSize: 11,
    fontWeight: "600",
    color: "#8E8EA8",
  },
  stepToolName: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  stepStatusBadge: {
    fontSize: 10,
    fontWeight: "700",
    marginLeft: "auto",
  },
  textVerified: {
    color: "#00D4AA",
  },
  textFailed: {
    color: "#FF6B6B",
  },
  textPending: {
    color: "#8E8EA8",
  },
  stepArgsText: {
    fontSize: 11,
    fontFamily: "monospace",
    color: "#A0A0C0",
  },
  stepMessageText: {
    fontSize: 11,
    color: "#D0D0E0",
    marginTop: 2,
  },
  rawOutputContainer: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#222135",
    paddingTop: 8,
  },
  rawToggleBtn: {
    alignSelf: "flex-start",
    paddingVertical: 3,
  },
  rawToggleText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#A5A0FF",
  },
  rawCodeBlock: {
    backgroundColor: "#0D0D15",
    borderRadius: 6,
    padding: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#202030",
  },
  rawCodeText: {
    fontSize: 11,
    fontFamily: "monospace",
    color: "#00D4AA",
  },
  historyToolBadges: {
    flexDirection: "row",
    gap: 6,
    marginVertical: 4,
    flexWrap: "wrap",
  },
  miniToolBadge: {
    backgroundColor: "#202038",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#303050",
  },
  miniToolBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#A5A0FF",
  },
  historyDetailBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#222135",
    backgroundColor: "#12121C",
    padding: 8,
    borderRadius: 6,
  },
  historyDetailTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8E8EA8",
    marginBottom: 4,
  },
  historyStepRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 2,
  },
  historyStepIcon: {
    fontSize: 10,
    color: "#00D4AA",
  },
  historyStepTool: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  historyStepArgs: {
    fontSize: 10,
    fontFamily: "monospace",
    color: "#8E8EA8",
    flex: 1,
  },
  historyRawBlock: {
    marginTop: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: "#1C1C28",
  },
  historyRawTitle: {
    fontSize: 10,
    fontWeight: "600",
    color: "#7E7E94",
  },
  historyRawText: {
    fontSize: 10,
    fontFamily: "monospace",
    color: "#A5A0FF",
    marginTop: 2,
  },
  rollbackRow: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#222135",
  },
  rollbackBtn: {
    backgroundColor: "#2B1D3A",
    borderWidth: 1,
    borderColor: "#6C3A6E",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  rollbackBtnDisabled: {
    backgroundColor: "#1F1A28",
    borderColor: "#3E2840",
  },
  rollbackBtnText: {
    color: "#FFAAEE",
    fontSize: 12,
    fontWeight: "700",
  },
  rollbackFeedbackText: {
    color: "#00D4AA",
    fontSize: 11,
    marginTop: 4,
    textAlign: "center",
    fontWeight: "600",
  },

  // ── Step 5A: Dispatch Route Badge ──────────────────────────────────────────
  routeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 6,
    borderWidth: 1,
  },
  routeBadgeRule: {
    backgroundColor: "#1A1A2E",
    borderColor: "#FFAA00",
  },
  routeBadgeAgent: {
    backgroundColor: "#1A1030",
    borderColor: "#A5A0FF",
  },
  routeBadgeText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#D0D0F0",
  },

  // ── Step 5A: Live Streaming Thought Box ────────────────────────────────────
  thoughtBox: {
    backgroundColor: "#0E0E1C",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 10,
    borderLeftWidth: 3,
    borderLeftColor: "#6C63FF",
    borderWidth: 1,
    borderColor: "#1E1E30",
  },
  thoughtBoxText: {
    fontSize: 12,
    color: "#C0C0E0",
    fontStyle: "italic",
    lineHeight: 18,
  },

  // ── Step 5A: Pill-Style Step Progress Tracker ──────────────────────────────
  stepPillsContainer: {
    marginTop: 12,
    flexDirection: "column",
    gap: 8,
  },
  stepPillWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepConnector: {
    width: 16,
    height: 2,
    borderRadius: 1,
  },
  stepConnectorDone: {
    backgroundColor: "#00D4AA",
  },
  stepConnectorPending: {
    backgroundColor: "#2A2A40",
  },
  stepPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 20,
    borderWidth: 1,
    gap: 5,
    minWidth: 90,
  },
  stepPillDone: {
    backgroundColor: "#0D2018",
    borderColor: "#00D4AA",
  },
  stepPillRunning: {
    backgroundColor: "#1C1A06",
    borderColor: "#FFAA00",
  },
  stepPillFailed: {
    backgroundColor: "#200D0D",
    borderColor: "#FF4444",
  },
  stepPillPending: {
    backgroundColor: "#15152A",
    borderColor: "#303050",
  },
  stepPillIcon: {
    fontSize: 11,
    fontWeight: "800",
    color: "#FFFFFF",
    width: 14,
    textAlign: "center",
  },
  stepPillTool: {
    fontSize: 11,
    fontWeight: "600",
    color: "#D0D0F0",
    flexShrink: 1,
    textTransform: "capitalize",
  },
  stepPillMsg: {
    fontSize: 10,
    color: "#8E8EA8",
    flexShrink: 1,
    marginLeft: 4,
    maxWidth: 120,
  },

  // ── Step 5A: Live Performance Pill Row ─────────────────────────────────────
  perfPillRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    flexWrap: "wrap",
  },
  perfPill: {
    backgroundColor: "#0D0D1C",
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#1E1E30",
    alignItems: "center",
    minWidth: 60,
  },
  perfPillLabel: {
    fontSize: 9,
    fontWeight: "700",
    color: "#6B6B8F",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  perfPillValue: {
    fontSize: 13,
    fontWeight: "700",
    color: "#A5A0FF",
    marginTop: 2,
  },
});
