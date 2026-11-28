/**
 * AVA — Confirmation Card
 * Shown inside the BubblePanel when an action requires user confirmation
 * (e.g., "Calling Mom at +91XXXXXXX — confirm?").
 *
 * The user can tap Confirm / Cancel OR speak "yes" / "no".
 */
import React, {useEffect, useRef} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
} from 'react-native';
import {useVoiceStore} from '../utils/store';

interface ConfirmationCardProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmationCard({onConfirm, onCancel}: ConfirmationCardProps) {
  const {pendingConfirmation} = useVoiceStore();
  const slideAnim = useRef(new Animated.Value(-20)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 250,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start();
  }, [slideAnim, opacityAnim]);

  if (!pendingConfirmation) return null;

  return (
    <Animated.View
      style={[
        styles.card,
        {
          opacity: opacityAnim,
          transform: [{translateY: slideAnim}],
        },
      ]}
      accessibilityRole="alert"
      accessibilityLabel={`Confirmation needed: ${pendingConfirmation.prompt}`}
    >
      {/* Accent bar */}
      <View style={styles.accentBar} />

      <View style={styles.content}>
        <Text style={styles.label}>Confirm Action</Text>
        <Text style={styles.prompt}>{pendingConfirmation.prompt}</Text>
        <Text style={styles.hint}>Say "yes" or "no", or tap below</Text>

        <View style={styles.buttons}>
          <TouchableOpacity
            style={[styles.btn, styles.cancelBtn]}
            onPress={onCancel}
            accessibilityLabel="Cancel action"
            accessibilityRole="button"
          >
            <Text style={styles.cancelBtnText}>✕  Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, styles.confirmBtn]}
            onPress={onConfirm}
            accessibilityLabel="Confirm action"
            accessibilityRole="button"
          >
            <Text style={styles.confirmBtnText}>✓  Confirm</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#1A1A3E',
    borderRadius: 14,
    marginBottom: 12,
    overflow: 'hidden',
    flexDirection: 'row',
    elevation: 6,
    shadowColor: '#6C63FF',
    shadowOffset: {width: 0, height: 3},
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  accentBar: {
    width: 4,
    backgroundColor: '#FFB347',
  },
  content: {
    flex: 1,
    padding: 14,
  },
  label: {
    color: '#FFB347',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  prompt: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 21,
    marginBottom: 6,
  },
  hint: {
    color: '#666',
    fontSize: 11,
    marginBottom: 14,
    fontStyle: 'italic',
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  cancelBtn: {
    backgroundColor: '#2A1A1A',
    borderWidth: 1,
    borderColor: '#FF6B6B33',
  },
  cancelBtnText: {
    color: '#FF6B6B',
    fontSize: 13,
    fontWeight: '600',
  },
  confirmBtn: {
    backgroundColor: '#1A2A1A',
    borderWidth: 1,
    borderColor: '#00D4AA44',
  },
  confirmBtnText: {
    color: '#00D4AA',
    fontSize: 13,
    fontWeight: '600',
  },
});
