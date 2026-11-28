/**
 * AVA — Pipeline Metrics Panel
 * Shows per-stage latency for the last few pipeline runs.
 * Useful for development and performance tuning.
 * Hidden in production by default; toggle via long-press on the AVA header.
 */
import React from 'react';
import {View, Text, StyleSheet, ScrollView} from 'react-native';
import {useMetricsStore} from '../utils/store';
import {getPipelineSummary} from '../utils/pipelineMetrics';

export function MetricsPanel() {
  const {runs} = useMetricsStore();
  const summary = getPipelineSummary();
  const recent = runs.slice(0, 10);

  if (runs.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No pipeline runs yet.</Text>
      </View>
    );
  }

  const successColor =
    !summary ? '#888' :
    summary.successRate >= 90 ? '#00D4AA' :
    summary.successRate >= 75 ? '#FFB347' : '#FF6B6B';

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Overview & Success Rate card */}
      {summary && (
        <View style={styles.avgCard}>
          <View style={styles.summaryTopRow}>
            <Text style={styles.sectionTitle}>System Performance ({summary.totalRuns} runs)</Text>
            <View style={[styles.successBadge, {borderColor: successColor + '66', backgroundColor: successColor + '18'}]}>
              <Text style={[styles.successBadgeText, {color: successColor}]}>
                {summary.successRate}% SUCCESS
              </Text>
            </View>
          </View>

          <View style={styles.statsRow}>
            <Text style={styles.statsDetail}>
              Passed: <Text style={{color: '#00D4AA', fontWeight: '700'}}>{summary.successRuns}</Text>  •  
              Failed: <Text style={{color: '#FF6B6B', fontWeight: '700'}}>{summary.failedRuns}</Text>
            </Text>
          </View>

          <View style={styles.row}>
            <LatencyChip label="STT" ms={summary.avgLatency.sttMs} color="#00D4AA" />
            <LatencyChip label="NLP" ms={summary.avgLatency.parseMs} color="#6C63FF" />
            <LatencyChip label="Action" ms={summary.avgLatency.dispatchMs} color="#FFB347" />
            <LatencyChip label="TTS" ms={summary.avgLatency.ttsMs} color="#FF6B9D" />
          </View>
          <Text style={styles.totalMs}>Average Total: {summary.avgLatency.totalMs}ms end-to-end</Text>
        </View>
      )}

      {/* Recent runs */}
      <Text style={styles.sectionTitle}>Recent Runs</Text>
      {recent.map(run => (
        <View key={run.id} style={[styles.runRow, !run.success && styles.runRowFail]}>
          <View style={styles.runHeader}>
            <Text style={styles.runIntent}>{run.intent.replace(/_/g, ' ')}</Text>
            <Text style={styles.runTotal}>{run.latency.totalMs}ms</Text>
          </View>
          <Text style={styles.runText} numberOfLines={1}>"{run.rawText}"</Text>
          <View style={styles.row}>
            <MiniChip label="STT" ms={run.latency.sttMs} />
            <MiniChip label="NLP" ms={run.latency.parseMs} />
            <MiniChip label="Act" ms={run.latency.dispatchMs} />
            <MiniChip label="TTS" ms={run.latency.ttsMs} />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

function LatencyChip({label, ms, color}: {label: string; ms: number; color: string}) {
  return (
    <View style={[styles.chip, {borderColor: color + '44'}]}>
      <Text style={[styles.chipLabel, {color}]}>{label}</Text>
      <Text style={styles.chipMs}>{ms}ms</Text>
    </View>
  );
}

function MiniChip({label, ms}: {label: string; ms: number}) {
  return (
    <View style={styles.miniChip}>
      <Text style={styles.miniChipLabel}>{label}</Text>
      <Text style={styles.miniChipMs}>{ms}ms</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1},
  empty: {
    paddingTop: 20,
    alignItems: 'center',
  },
  emptyText: {
    color: '#555',
    fontSize: 13,
  },
  avgCard: {
    backgroundColor: '#16213E',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  successBadge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  successBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statsRow: {
    marginBottom: 10,
  },
  statsDetail: {
    color: '#888',
    fontSize: 11,
  },
  sectionTitle: {
    color: '#888',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    marginBottom: 4,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignItems: 'center',
  },
  chipLabel: {
    fontSize: 10,
    fontWeight: '700',
  },
  chipMs: {
    color: '#CCC',
    fontSize: 12,
    fontWeight: '600',
  },
  totalMs: {
    color: '#888',
    fontSize: 11,
    marginTop: 4,
  },
  runRow: {
    backgroundColor: '#16213E',
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
    borderLeftWidth: 2,
    borderLeftColor: '#00D4AA',
  },
  runRowFail: {
    borderLeftColor: '#FF6B6B',
  },
  runHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  runIntent: {
    color: '#6C63FF',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  runTotal: {
    color: '#888',
    fontSize: 11,
  },
  runText: {
    color: '#999',
    fontSize: 12,
    fontStyle: 'italic',
    marginBottom: 6,
  },
  miniChip: {
    backgroundColor: '#1A1A3E',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
  },
  miniChipLabel: {
    color: '#666',
    fontSize: 9,
    fontWeight: '700',
  },
  miniChipMs: {
    color: '#AAA',
    fontSize: 10,
  },
});
