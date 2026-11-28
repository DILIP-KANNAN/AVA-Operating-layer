import React, {useEffect, useState} from 'react';
import {
  StatusBar, StyleSheet, View, ActivityIndicator,
  NativeModules, Platform, PermissionsAndroid,
} from 'react-native';
import {SetupScreen} from './src/screens/SetupScreen';
import {MainDashboardScreen} from './src/screens/MainDashboardScreen';
import {BubbleOverlay} from './src/bubble/BubbleOverlay';
import {loadInstalledApps} from './src/bridge/AppLauncherBridge';
import {loadContacts} from './src/bridge/CommunicationBridge';
import {useModelStore} from './src/llm/ModelManager';
import {logger} from './src/utils/logger';

const {AVABubbleModule, AVAPermissionsModule} = NativeModules;

export default function App() {
  // Skip setup on Android after first run — go straight to main
  // (Permissions are requested by individual features on first use)
  const [appState, setAppState] = useState<'loading' | 'setup' | 'main'>( 'loading');

  useEffect(() => {
    initApp();
  }, []);

  async function initApp() {
    logger.info('App', 'Initializing AVA');

    // Request all essential runtime permissions upfront on Android
    if (Platform.OS === 'android') {
      try {
        const perms = [
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
          PermissionsAndroid.PERMISSIONS.CALL_PHONE,
          PermissionsAndroid.PERMISSIONS.SEND_SMS,
        ];
        const res = await PermissionsAndroid.requestMultiple(perms);
        logger.info('App', 'Runtime permission results: ' + JSON.stringify(res));
      } catch (e) {
        logger.warn('App', 'Permission request error: ' + String(e));
      }
    }

    // Pre-load app list, contacts, and check local LLM model status
    Promise.allSettled([
      loadInstalledApps(),
      loadContacts(),
      useModelStore.getState().checkStatus(),
    ]).catch(() => {});

    // Check if critical system permissions (overlay & accessibility) are granted
    let needsSetup = false;
    if (AVAPermissionsModule) {
      try {
        const statuses = await AVAPermissionsModule.checkAllPermissions();
        if (!statuses.overlay || !statuses.accessibility) {
          needsSetup = true;
        }
      } catch (_) {}
    }

    setAppState(needsSetup ? 'setup' : 'main');
  }

  useEffect(() => {
    if (appState !== 'main') return;

    // Fix 3a: Start the FloatingBubbleService so the overlay bubble appears
    if (AVABubbleModule) {
      AVABubbleModule.hasOverlayPermission().then((hasPermission: boolean) => {
        if (hasPermission) {
          AVABubbleModule.startBubble()
            .then(() => logger.info('App', 'Floating bubble started'))
            .catch((e: Error) => logger.warn('App', 'Bubble start failed: ' + e.message));
        } else {
          logger.warn('App', 'No overlay permission — floating bubble disabled');
        }
      }).catch(() => {});
    }
  }, [appState]);

  if (appState === 'loading') {
    return (
      <View style={styles.loading}>
        <StatusBar barStyle="light-content" backgroundColor="#0D0D1A" />
        <ActivityIndicator size="large" color="#6C63FF" />
      </View>
    );
  }

  if (appState === 'setup') {
    return (
      <>
        <StatusBar barStyle="light-content" backgroundColor="#0D0D1A" />
        <SetupScreen
          onComplete={() => {
            Promise.allSettled([loadInstalledApps(), loadContacts()]).catch(() => {});
            setAppState('main');
          }}
        />
      </>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0A0A12" />
      <MainDashboardScreen />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0A0A12',
  },
  loading: {
    flex: 1,
    backgroundColor: '#0D0D1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
});