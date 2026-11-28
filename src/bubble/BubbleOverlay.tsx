/**
 * AVA — Bubble Overlay (Fixed)
 *
 * Fix 5: openPanel passed to useBubbleController so native bubble tap opens it
 * Fix 8: Panel auto-opens whenever a command is in progress or has a result
 */
import React, {useState, useEffect, useCallback} from 'react';
import {
  View,
  Modal,
  StyleSheet,
  Dimensions,
  StatusBar,
  SafeAreaView,
} from 'react-native';
import {BubbleOrb} from './BubbleOrb';
import {BubblePanel} from './BubblePanel';
import {useBubbleController} from './useBubbleController';
import {useBubbleStore, useVoiceStore} from '../utils/store';

const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} = Dimensions.get('window');

export function BubbleOverlay() {
  const [panelVisible, setPanelVisible] = useState(false);
  const {mode, setBubbleMode, lastResponse} = useBubbleStore();
  const {pendingConfirmation} = useVoiceStore();

  // Fix 8: openPanel callback passed down to controller
  const openPanel = useCallback(() => {
    setPanelVisible(true);
  }, []);

  const {handleTap, handleCommand, confirmPending, cancelPending} =
    useBubbleController(openPanel);

  // Fix 8: Auto-open whenever there's a response or pending confirmation
  useEffect(() => {
    if (pendingConfirmation && !panelVisible) {
      setPanelVisible(true);
      setBubbleMode('expanded');
    }
  }, [pendingConfirmation, panelVisible, setBubbleMode]);

  // Fix 8: Also auto-open when a result arrives (mode transitions to 'responding')
  useEffect(() => {
    if ((mode === 'responding' || mode === 'processing') && !panelVisible) {
      setPanelVisible(true);
    }
  }, [mode, panelVisible]);

  function onOrbPress() {
    if (panelVisible) {
      if (pendingConfirmation) {
        cancelPending();
        return;
      }
      setPanelVisible(false);
      setBubbleMode('idle');
    } else {
      handleTap();
    }
  }

  function onOrbLongPress() {
    setBubbleMode('expanded');
    setPanelVisible(true);
  }

  function onPanelClose() {
    if (pendingConfirmation) {
      cancelPending();
    }
    setPanelVisible(false);
    setBubbleMode('idle');
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0D0D1A" />

      {/* Orb — always visible, tap = start/stop voice */}
      <View style={styles.orbContainer}>
        <BubbleOrb
          mode={panelVisible ? 'expanded' : mode}
          onPress={onOrbPress}
          onLongPress={onOrbLongPress}
          size={68}
        />
      </View>

      {/* Panel modal */}
      <Modal
        visible={panelVisible}
        animationType="slide"
        transparent
        onRequestClose={onPanelClose}
        statusBarTranslucent
      >
        <View style={styles.modalBackdrop}>
          <SafeAreaView style={styles.panelWrapper}>
            <BubblePanel
              mode={mode}
              onClose={onPanelClose}
              onTextCommand={handleCommand}
              onMicTap={handleTap}
              onConfirm={confirmPending}
              onCancel={cancelPending}
            />
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const PANEL_HEIGHT = SCREEN_HEIGHT * 0.72;

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#0D0D1A'},
  orbContainer: {
    position: 'absolute',
    bottom: 80,
    right: 24,
    zIndex: 999,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  panelWrapper: {
    height: PANEL_HEIGHT,
    width: SCREEN_WIDTH,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
});
