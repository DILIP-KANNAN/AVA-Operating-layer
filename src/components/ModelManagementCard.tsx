/**
 * AVA — Model Management Card
 *
 * Displays local LLM metadata, benchmark scores, storage status,
 * and controls for downloading, cancelling, and deleting models on-device.
 */

import React, { useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useModelStore } from "../llm/ModelManager";

export function ModelManagementCard() {
  const {
    activeModel,
    isDownloaded,
    isDownloading,
    progress,
    storageInfo,
    error,
    fileSizeBytes,
    checkStatus,
    checkStorage,
    startDownload,
    cancelDownload,
    deleteModel,
  } = useModelStore();

  useEffect(() => {
    checkStatus();
    checkStorage();
  }, []);

  function handleConfirmDelete() {
    Alert.alert(
      "Delete Local LLM Model?",
      `This will remove ${activeModel.name} (${activeModel.fileSizeDisplay}) from your device. You can download it again anytime.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => deleteModel() },
      ]
    );
  }

  const freeGb = storageInfo
    ? (storageInfo.availableBytes / (1024 * 1024 * 1024)).toFixed(1)
    : null;

  return (
    <View style={styles.card}>
      {/* Header with Badges */}
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <Text style={styles.modelName}>{activeModel.name}</Text>
          <Text style={styles.modelFamily}>
            {activeModel.family} • {activeModel.parameterSize}
          </Text>
        </View>
        <View style={styles.badgeWrap}>
          <Text style={styles.quantBadge}>{activeModel.quantization}</Text>
        </View>
      </View>

      <Text style={styles.desc}>{activeModel.description}</Text>

      {/* Benchmark Badges */}
      <View style={styles.benchmarkGrid}>
        <View style={styles.benchmarkItem}>
          <Text style={styles.benchmarkValue}>
            {activeModel.benchmarks.toolCallingScore}%
          </Text>
          <Text style={styles.benchmarkLabel}>Tool Calling</Text>
        </View>
        <View style={styles.benchmarkItem}>
          <Text style={styles.benchmarkValue}>
            {activeModel.benchmarks.reasoningScore}%
          </Text>
          <Text style={styles.benchmarkLabel}>Reasoning</Text>
        </View>
        <View style={styles.benchmarkItem}>
          <Text style={styles.benchmarkValue}>
            ~{activeModel.benchmarks.tokensPerSecEst} t/s
          </Text>
          <Text style={styles.benchmarkLabel}>Speed</Text>
        </View>
        <View style={styles.benchmarkItem}>
          <Text style={styles.benchmarkValue}>{activeModel.fileSizeDisplay}</Text>
          <Text style={styles.benchmarkLabel}>Size</Text>
        </View>
      </View>

      {/* Storage Pre-flight Info */}
      {freeGb !== null && (
        <View style={styles.storageRow}>
          <Text style={styles.storageText}>
            Device Free Storage:{" "}
            <Text
              style={{
                color: storageInfo?.isSufficient ? "#00D4AA" : "#FF6B6B",
                fontWeight: "600",
              }}
            >
              {freeGb} GB
            </Text>
            {!storageInfo?.isSufficient && " (Minimum 3.0 GB required)"}
          </Text>
        </View>
      )}

      {/* Error Banner */}
      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>⚠ {error}</Text>
        </View>
      )}

      {/* Status & Action Button */}
      {isDownloaded ? (
        <View style={styles.readyContainer}>
          <View style={styles.readyBadgeRow}>
            <Text style={styles.readyDot}>●</Text>
            <View>
              <Text style={styles.readyText}>Ready for On-Device Inference</Text>
              <Text style={styles.readySubText}>
                Verified local model ({(fileSizeBytes / (1024 * 1024 * 1024)).toFixed(2)} GB)
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={handleConfirmDelete}
            accessibilityRole="button"
          >
            <Text style={styles.deleteBtnText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ) : isDownloading ? (
        <View style={styles.downloadingContainer}>
          <View style={styles.downloadMetaRow}>
            <Text style={styles.downloadPercentText}>
              Downloading {progress.percent}%
            </Text>
            <Text style={styles.downloadBytesText}>
              {(progress.bytesDownloaded / (1024 * 1024)).toFixed(0)} MB /{" "}
              {(activeModel.fileSizeBytes / (1024 * 1024)).toFixed(0)} MB
            </Text>
          </View>

          {/* Progress Bar */}
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.max(3, progress.percent)}%` },
              ]}
            />
          </View>

          <View style={styles.downloadFooterRow}>
            <Text style={styles.bgDownloadNote}>
              {progress.speedMBs > 0
                ? `⚡ ${progress.speedMBs.toFixed(1)} MB/s • Resumable stream`
                : "⚡ Connecting to high-speed stream..."}
            </Text>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={cancelDownload}
              accessibilityRole="button"
            >
              <Text style={styles.cancelBtnText}>Pause</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <TouchableOpacity
            style={[
              styles.downloadBtn,
              storageInfo && !storageInfo.isSufficient && styles.btnDisabled,
            ]}
            onPress={startDownload}
            disabled={storageInfo ? !storageInfo.isSufficient : false}
            accessibilityRole="button"
          >
            <Text style={styles.downloadBtnText}>
              {progress.bytesDownloaded > 0
                ? `Resume Download (${((progress.bytesDownloaded / activeModel.fileSizeBytes) * 100).toFixed(0)}% Saved)`
                : `Download ${activeModel.name} (${activeModel.fileSizeDisplay})`}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={() => {
              checkStatus();
              checkStorage();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.refreshBtnText}>🔄 Verify / Refresh Local File</Text>
          </TouchableOpacity>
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
    alignItems: "flex-start",
    marginBottom: 8,
  },
  titleGroup: {
    flex: 1,
  },
  modelName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  modelFamily: {
    fontSize: 12,
    color: "#8E8E9F",
    marginTop: 2,
  },
  badgeWrap: {
    backgroundColor: "#2E2A55",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#6C63FF",
  },
  quantBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: "#A5A0FF",
  },
  desc: {
    fontSize: 12,
    color: "#B4B4C5",
    lineHeight: 18,
    marginBottom: 12,
  },
  benchmarkGrid: {
    flexDirection: "row",
    backgroundColor: "#13131A",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    marginBottom: 12,
    justifyContent: "space-around",
  },
  benchmarkItem: {
    alignItems: "center",
  },
  benchmarkValue: {
    fontSize: 14,
    fontWeight: "700",
    color: "#00D4AA",
  },
  benchmarkLabel: {
    fontSize: 10,
    color: "#7E7E92",
    marginTop: 2,
  },
  storageRow: {
    marginBottom: 12,
  },
  storageText: {
    fontSize: 11,
    color: "#8E8E9F",
  },
  errorBox: {
    backgroundColor: "rgba(255, 107, 107, 0.15)",
    borderRadius: 8,
    padding: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#FF6B6B",
  },
  errorText: {
    fontSize: 11,
    color: "#FF8E8E",
  },
  readyContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(0, 212, 170, 0.1)",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(0, 212, 170, 0.3)",
  },
  readyBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  readyDot: {
    color: "#00D4AA",
    fontSize: 14,
    marginRight: 6,
  },
  readyText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#00D4AA",
  },
  deleteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#2A1A1A",
  },
  deleteBtnText: {
    fontSize: 11,
    color: "#FF6B6B",
    fontWeight: "600",
  },
  downloadingContainer: {
    backgroundColor: "#13131A",
    borderRadius: 10,
    padding: 12,
  },
  downloadMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  downloadPercentText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#A5A0FF",
  },
  downloadBytesText: {
    fontSize: 11,
    color: "#8E8E9F",
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: "#2E2E3E",
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 8,
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: "#6C63FF",
    borderRadius: 3,
  },
  downloadFooterRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  bgDownloadNote: {
    fontSize: 10,
    color: "#6B6B7F",
  },
  cancelBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  cancelBtnText: {
    fontSize: 11,
    color: "#FF8E8E",
  },
  downloadBtn: {
    backgroundColor: "#6C63FF",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnDisabled: {
    backgroundColor: "#3A3A4A",
  },
  downloadBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  readySubText: {
    fontSize: 10,
    color: "#8E8E9F",
    marginTop: 2,
  },
  refreshBtn: {
    backgroundColor: "#252532",
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#343448",
  },
  refreshBtnText: {
    fontSize: 11,
    color: "#A5A0FF",
    fontWeight: "600",
  },
});
