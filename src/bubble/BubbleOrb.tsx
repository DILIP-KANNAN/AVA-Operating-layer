/**
 * AVA — Bubble Orb Component
 * The floating bubble visual indicator. Shows different states:
 * idle (pulse), listening (waveform), processing (spin), responding (glow).
 */
import React, {useEffect, useRef} from 'react';
import {
  TouchableOpacity,
  Animated,
  StyleSheet,
  Text,
  View,
  Easing,
} from 'react-native';
import type {BubbleMode} from '../types';

interface BubbleOrbProps {
  mode: BubbleMode;
  onPress: () => void;
  onLongPress: () => void;
  size?: number;
}

const COLORS: Record<BubbleMode, string> = {
  idle: '#6C63FF',       // Purple
  listening: '#00D4AA',  // Teal
  processing: '#FFB347', // Amber
  responding: '#FF6B9D', // Pink
  expanded: '#6C63FF',   // Purple
};

const LABELS: Record<BubbleMode, string> = {
  idle: 'AVA',
  listening: '🎙',
  processing: '⚙',
  responding: '🔊',
  expanded: 'AVA',
};

export function BubbleOrb({mode, onPress, onLongPress, size = 64}: BubbleOrbProps) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;

  // Idle pulse
  useEffect(() => {
    if (mode === 'idle' || mode === 'expanded') {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {toValue: 1.08, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true}),
          Animated.timing(pulseAnim, {toValue: 1.0, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true}),
        ]),
      );
      pulse.start();
      return () => pulse.stop();
    }
  }, [mode, pulseAnim]);

  // Processing spin
  useEffect(() => {
    if (mode === 'processing') {
      const spin = Animated.loop(
        Animated.timing(rotateAnim, {toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: true}),
      );
      spin.start();
      return () => spin.stop();
    } else {
      rotateAnim.setValue(0);
    }
  }, [mode, rotateAnim]);

  // Listening glow
  useEffect(() => {
    if (mode === 'listening') {
      const glow = Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {toValue: 1, duration: 600, useNativeDriver: true}),
          Animated.timing(glowAnim, {toValue: 0, duration: 600, useNativeDriver: true}),
        ]),
      );
      glow.start();
      return () => glow.stop();
    } else {
      glowAnim.setValue(0);
    }
  }, [mode, glowAnim]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const glowOpacity = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 0.8],
  });

  const color = COLORS[mode];
  const label = LABELS[mode];

  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.85}
      accessibilityLabel={`AVA assistant button, ${mode}`}
      accessibilityRole="button"
      accessibilityHint="Tap to activate AVA voice assistant"
    >
      {/* Glow ring (visible when listening) */}
      {mode === 'listening' && (
        <Animated.View
          style={[
            styles.glowRing,
            {
              width: size + 20,
              height: size + 20,
              borderRadius: (size + 20) / 2,
              borderColor: color,
              opacity: glowOpacity,
            },
          ]}
        />
      )}

      {/* Main orb */}
      <Animated.View
        style={[
          styles.orb,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            transform: [
              {scale: pulseAnim},
              {rotate: spin},
            ],
            shadowColor: color,
          },
        ]}
      >
        <Text style={[styles.label, {fontSize: size * 0.3}]}>{label}</Text>
      </Animated.View>

      {/* Mode indicator dot */}
      {mode !== 'idle' && mode !== 'expanded' && (
        <View style={[styles.statusDot, {backgroundColor: color}]} />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  orb: {
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 12,
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  label: {
    color: '#FFFFFF',
    fontWeight: '700',
    textAlign: 'center',
  },
  glowRing: {
    position: 'absolute',
    top: -10,
    left: -10,
    borderWidth: 2,
  },
  statusDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
