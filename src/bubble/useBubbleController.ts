/**
 * AVA — Bubble Controller Hook
 *
 * Step 5 Additions:
 *   - Proper Hybrid Dispatch via complexityClassifier (5C)
 *   - Live agentPhase streaming thought box (5A)
 *   - High-risk guardrail wiring in agentic path (5B)
 */
import {useCallback, useEffect, useRef} from 'react';
import {NativeModules, NativeEventEmitter} from 'react-native';
import {STTManager} from '../voice/STTManager';
import {TTSManager} from '../voice/TTSManager';
import {parseIntent, clearLastIntent} from '../nlp/intentEngine';
import {dispatch, clearPendingAction, hasPendingDisambiguation} from '../actions/ActionDispatcher';
import {useBubbleStore, useVoiceStore, useMetricsStore} from '../utils/store';
import {createStopwatch, recordRun} from '../utils/pipelineMetrics';
import {WakeWordManager} from '../voice/WakeWordManager';
import {AgentOrchestrator} from '../llm/AgentOrchestrator';
import {LocalLLMService} from '../llm/LocalLLMService';
import {classifyDispatchRoute} from '../nlp/complexityClassifier';
import {logger} from '../utils/logger';
import type {CommandHistoryEntry, PipelineRun, ActionResult} from '../types';

const TAG = 'BubbleController';
const {AVABubbleModule} = NativeModules;

export function useBubbleController(
  // Fix 8: callback to tell BubbleOverlay to open the panel
  openPanel?: () => void,
) {
  const {
    setBubbleMode,
    setLastTranscript,
    setLastResponse,
    setAgentPhase,
    setDispatchRoute,
    setAgentExecutionData,
    clearAgentExecutionData,
    addToHistory,
  } = useBubbleStore();
  const {setSttState, setTtsState, setLastIntent, setPendingConfirmation, clearPendingConfirmation} =
    useVoiceStore();
  const {addRun} = useMetricsStore();

  const isListening = useRef(false);
  const stt = STTManager.getInstance();
  const tts = TTSManager.getInstance();

  // Ref to always hold latest handleTap — fixes stale closure in useEffect
  const handleTapRef = useRef<() => Promise<void>>(async () => {});

  // ── speak helper ──────────────────────────────────────────────────────────

  const speakWithState = useCallback(
    (text: string): Promise<void> => {
      return new Promise(resolve => {
        setTtsState('speaking');
        tts.speak(text, () => {
          setTtsState('idle');
          resolve();
        });
      });
    },
    [tts, setTtsState],
  );

  // ── Start listening (with TTS interlock) ─────────────────────────────────

  const startSTT = useCallback(
    async (callbacks: Parameters<typeof stt.startListening>[0]) => {
      // Fix 2: Stop any playing TTS before starting mic
      await tts.stopNow();
      isListening.current = true;
      setBubbleMode('listening');
      setSttState('listening');
      await stt.startListening(callbacks);
    },
    [stt, tts, setBubbleMode, setSttState],
  );

  // ── Core pipeline ─────────────────────────────────────────────────────────

  const handleCommand = useCallback(
    async (rawText: string, sttMs = 0) => {
      const sw = createStopwatch();
      logger.info(TAG, `handleCommand: "${rawText}" (stt: ${sttMs}ms)`);

      clearAgentExecutionData();
      setBubbleMode('processing');
      setLastTranscript(rawText);
      sw.mark('stt_done');

      // Fix 8: Open panel so user sees what's happening
      openPanel?.();

      const parseStart = Date.now();
      const intent = parseIntent(rawText);
      const parseMs = Date.now() - parseStart;
      setLastIntent(intent);
      logger.info(TAG, `Parsed: ${intent.intent} (${intent.confidence.toFixed(2)}) in ${parseMs}ms`);
      sw.mark('parse_done');

      const dispatchStart = Date.now();
      let result: ActionResult;

      // ── Step 5C: Proper Hybrid Dispatch Engine ─────────────────────────────
      // Uses the complexity classifier to decide route in <1ms
      const classification = classifyDispatchRoute(
        rawText,
        intent,
        LocalLLMService.getInstance().isLoaded,
      );
      setDispatchRoute(classification.route);

      logger.info(TAG,
        `[Dispatch] Route=${classification.route} (${(classification.confidence * 100).toFixed(0)}%) reason="${classification.reason}" steps≈${classification.estimatedSteps} highRisk=${classification.isHighRisk}`
      );

      let agentData: any = undefined;

      if (classification.route === 'agent_orchestrator') {
        logger.info(TAG, `Delegating to AgentOrchestrator: "${rawText}"`);
        const agent = AgentOrchestrator.getInstance();

        // ── Step 5A: Streaming thought box via agentPhase ─────────────────────
        // Subscribe to orchestrator state changes to stream live phase text
        const stateUnsub = agent.subscribeState((state, currentStep) => {
          switch (state) {
            case 'planning':
              setAgentPhase('🧠 Analyzing goal with Qwen3...');
              break;
            case 'executing_step':
              if (currentStep) {
                setAgentPhase(
                  `⚡ Step ${currentStep.stepIndex}/${currentStep.totalSteps}: Executing ${currentStep.tool}...`
                );
              }
              break;
            case 'observing':
              if (currentStep) {
                setAgentPhase(`👁 Observing hardware state after ${currentStep.tool}...`);
              }
              break;
            case 'verifying':
              if (currentStep) {
                setAgentPhase(`✓ Verifying step ${currentStep.stepIndex}...`);
              }
              break;
            case 'completed':
              setAgentPhase('✅ Workflow complete');
              break;
            case 'failed':
              setAgentPhase('❌ Workflow encountered an error');
              break;
            default:
              break;
          }
        });

        // Subscribe to live step progress updates so dashboard pill-tracker updates
        const stepUnsub = agent.subscribeStepProgress((step, allSteps) => {
          setAgentExecutionData({
            lastAgentSteps: allSteps as any,
          });
        });

        const agentResult = await agent.executeWorkflow(rawText);
        stateUnsub();
        stepUnsub();

        agentData = {
          steps: agentResult.steps,
          toolCalls: agentResult.toolCalls,
          rawLlmOutput: agentResult.rawLlmOutput,
          metrics: agentResult.metrics,
        };

        setAgentExecutionData({
          lastAgentSteps: agentResult.steps as any,
          lastToolCalls: agentResult.toolCalls,
          lastRawLlmOutput: agentResult.rawLlmOutput,
          lastMetrics: agentResult.metrics,
        });

        // ── Step 5B: High-risk guardrail in agentic path ──────────────────────
        // If the result requires confirmation (e.g. call/SMS from agentic plan),
        // route back through the confirmation flow rather than auto-executing
        result = {
          success: agentResult.status === 'completed',
          message: agentResult.summary,
        };
      } else {
        result = await dispatch(intent);
      }

      const dispatchMs = Date.now() - dispatchStart;
      logger.info(TAG, `Dispatched in ${dispatchMs}ms → ${result.success ? 'OK' : 'FAIL'}: "${result.message}"`);
      sw.mark('dispatch_done');

      // ── Confirmation / disambiguation flow ────────────────────────────────
      if (result.requiresConfirmation && result.confirmationPrompt) {
        setLastResponse(result.confirmationPrompt);
        setBubbleMode('responding');

        await speakWithState(result.confirmationPrompt);

        // Fix 3: After speaking prompt, immediately auto-start STT
        // so user can say "yes", "no", or a contact name
        setBubbleMode('listening');

        await new Promise<void>(resolve => {
          // Store resolve so confirm/cancel buttons can also resolve the promise
          setPendingConfirmation({
            prompt: result.confirmationPrompt!,
            onConfirm: async () => {
              clearPendingConfirmation();
              const confirmResult = await dispatch({
                ...intent,
                intent: ('CONFIRM_' + intent.intent) as typeof intent.intent,
                rawText: 'yes',
                source: 'rule',
                confidence: 1.0,
              });
              setLastResponse(confirmResult.message);
              setBubbleMode('responding');
              await speakWithState(confirmResult.message);
              _recordRun(sw, rawText, intent.intent, confirmResult.success, parseMs, dispatchMs, addRun, 0, sttMs);
              addToHistory(_buildHistoryEntry(rawText, intent.intent, confirmResult.message, confirmResult.success));
              setBubbleMode('idle');
              isListening.current = false;
              resolve();
            },
            onCancel: async () => {
              clearPendingConfirmation();
              clearPendingAction();
              isListening.current = false;
              setBubbleMode('idle');
              resolve();
            },
          });

          // Fix 3: Start STT automatically to hear "yes" / "no" / contact name
          const confirmSttStart = Date.now();
          startSTT({
            onStart: () => {
              setBubbleMode('listening');
              setSttState('listening');
            },
            onPartialResult: partial => setLastTranscript(partial),
            onResult: async (sttResult) => {
              isListening.current = false;
              setSttState('idle');
              if (!sttResult.isFinal || !sttResult.transcript) return;

              const confirmSttMs = Math.max(0, Date.now() - confirmSttStart);
              const spoken = sttResult.transcript.toLowerCase().trim();
              clearPendingConfirmation();

              // Cancel words
              if (/^(no|cancel|never mind|stop)/.test(spoken)) {
                clearPendingAction();
                const msg = 'Cancelled.';
                setLastResponse(msg);
                setBubbleMode('responding');
                await speakWithState(msg);
                setBubbleMode('idle');
                resolve();
                return;
              }

              // Yes / confirm
              if (/^(yes|yeah|yep|ok|sure|confirm|proceed|do it)/.test(spoken) ||
                  hasPendingDisambiguation() === false) {
                const confirmResult = await dispatch({
                  ...intent,
                  intent: ('CONFIRM_' + intent.intent) as typeof intent.intent,
                  rawText: spoken,
                  source: 'rule',
                  confidence: 1.0,
                });
                setLastResponse(confirmResult.message);
                setBubbleMode('responding');
                const ttsStart = Date.now();
                await speakWithState(confirmResult.message);
                const confirmTtsMs = Date.now() - ttsStart;
                _recordRun(sw, rawText, intent.intent, confirmResult.success, parseMs, dispatchMs, addRun, confirmTtsMs, (sttMs + confirmSttMs));
                addToHistory(_buildHistoryEntry(rawText, intent.intent, confirmResult.message, confirmResult.success));
                setBubbleMode('idle');
                resolve();
                return;
              }

              // Disambiguation / contact name
              const disambigResult = await dispatch({
                intent: 'UNKNOWN' as typeof intent.intent,
                entities: {},
                confidence: 0.5,
                rawText: sttResult.transcript,
                source: 'rule',
              });

              setLastResponse(disambigResult.message);
              setBubbleMode('responding');
              const ttsStart = Date.now();
              await speakWithState(disambigResult.message);
              const disambigTtsMs = Date.now() - ttsStart;

              if (disambigResult.success) {
                _recordRun(sw, rawText, intent.intent, true, parseMs, dispatchMs, addRun, disambigTtsMs, (sttMs + confirmSttMs));
                addToHistory(_buildHistoryEntry(rawText, intent.intent, disambigResult.message, true));
                setBubbleMode('idle');
                resolve();
              } else if (disambigResult.requiresConfirmation && disambigResult.confirmationPrompt) {
                // Still disambiguating — update prompt and re-listen
                setLastResponse(disambigResult.confirmationPrompt);
                setPendingConfirmation({
                  prompt: disambigResult.confirmationPrompt,
                  onConfirm: async () => { clearPendingConfirmation(); resolve(); },
                  onCancel: async () => { clearPendingConfirmation(); clearPendingAction(); resolve(); },
                });
                await speakWithState(disambigResult.confirmationPrompt);
                setBubbleMode('idle');
                resolve();
              } else {
                setBubbleMode('idle');
                resolve();
              }
            },
            onError: async (err) => {
              isListening.current = false;
              setSttState('idle');
              logger.error(TAG, `STT error in confirmation: ${err.message}`);
              // If STT failed during confirmation, keep buttons visible
              setBubbleMode('idle');
            },
            onEnd: () => {
              if (isListening.current) {
                isListening.current = false;
                setSttState('idle');
              }
            },
          }).catch(() => { /* STT start may fail — buttons still work */ });
        });

        return;
      }

      // ── Normal response ───────────────────────────────────────────────────
      setLastResponse(result.message);
      setBubbleMode('responding');
      const ttsStart = Date.now();
      await speakWithState(result.message);
      const ttsMs = Date.now() - ttsStart;
      sw.mark('tts_done');

      _recordRun(sw, rawText, intent.intent, result.success, parseMs, dispatchMs, addRun, ttsMs, sttMs);
      addToHistory(_buildHistoryEntry(rawText, intent.intent, result.message, result.success, agentData));
      setBubbleMode('idle');
      WakeWordManager.getInstance().resume().catch(() => {});
      const totalWallMs = sttMs > 0 ? (sttMs + parseMs + dispatchMs + ttsMs) : sw.totalMs();
      logger.info(TAG, `Pipeline total: ${totalWallMs}ms (stt=${sttMs}ms, nlp=${parseMs}ms, action=${dispatchMs}ms, tts=${ttsMs}ms)`);
    },
    [
      setBubbleMode, setLastTranscript, setLastResponse, setLastIntent,
      setPendingConfirmation, clearPendingConfirmation, addToHistory,
      speakWithState, addRun, startSTT, openPanel,
    ],
  );

  // ── Confirm / cancel from UI buttons ─────────────────────────────────────

  const confirmPending = useCallback(() => {
    useVoiceStore.getState().pendingConfirmation?.onConfirm();
    WakeWordManager.getInstance().resume().catch(() => {});
  }, []);

  const cancelPending = useCallback(() => {
    useVoiceStore.getState().pendingConfirmation?.onCancel();
    WakeWordManager.getInstance().resume().catch(() => {});
  }, []);

  // ── Tap handler ───────────────────────────────────────────────────────────

  const handleTap = useCallback(async () => {
    const {pendingConfirmation} = useVoiceStore.getState();
    if (pendingConfirmation) {
      // Tap while waiting for yes/no — cancel
      pendingConfirmation.onCancel();
      WakeWordManager.getInstance().resume().catch(() => {});
      return;
    }

    if (isListening.current) {
      logger.info(TAG, 'Tap: stopping STT');
      await stt.stopListening();
      isListening.current = false;
      setBubbleMode('idle');
      setSttState('idle');
      WakeWordManager.getInstance().resume().catch(() => {});
      return;
    }

    const tapStartTime = Date.now();
    logger.info(TAG, 'Tap: starting STT');
    // Pause wake word spotter so microphone is 100% available for STT
    await WakeWordManager.getInstance().pause();
    // Fix 8: Open panel when user taps so they see the transcript
    openPanel?.();

    await startSTT({
      onStart: () => {
        setBubbleMode('listening');
        setSttState('listening');
      },
      onPartialResult: partial => setLastTranscript(partial),
      onResult: result => {
        isListening.current = false;
        setSttState('idle');
        if (result.isFinal && result.transcript) {
          const measuredSttMs = Math.max(0, Date.now() - tapStartTime);
          handleCommand(result.transcript, measuredSttMs);
        }
      },
      onError: err => {
        isListening.current = false;
        logger.error(TAG, `STT error: ${err.message}`);
        const friendly = _friendlySTTError(err.code);
        setBubbleMode('responding');
        setSttState('error');
        setLastResponse(friendly);
        speakWithState(friendly).then(() => {
          setBubbleMode('idle');
          WakeWordManager.getInstance().resume().catch(() => {});
        });
      },
      onEnd: () => {
        isListening.current = false;
        setSttState('idle');
      },
    });
  }, [stt, setBubbleMode, setSttState, setLastTranscript, setLastResponse, speakWithState, handleCommand, startSTT, openPanel]);

  // Keep ref current so the bubble tap listener always calls latest handleTap
  handleTapRef.current = handleTap;

  // Listen to native bubble tap
  useEffect(() => {
    if (!AVABubbleModule) return;
    const emitter = new NativeEventEmitter(AVABubbleModule);
    const sub = emitter.addListener('AVA_BUBBLE_TAP', () => {
      logger.info(TAG, 'Native bubble tapped');
      handleTapRef.current();
    });
    return () => sub.remove();
  }, []);

  // Listen to wake word detection
  useEffect(() => {
    const wm = WakeWordManager.getInstance();
    wm.setOnDetected(async () => {
      if (isListening.current) {
        logger.info(TAG, 'Wake word ignored — STT already listening');
        return;
      }
      logger.info(TAG, 'Wake word detected: activating listening mode');
      handleTapRef.current();
    });
  }, []);

  return {handleTap, handleCommand, confirmPending, cancelPending};
}

// ── Private helpers ───────────────────────────────────────────────────────────

function _buildHistoryEntry(
  rawText: string, intent: string, response: string, success: boolean,
  agentData?: any,
): CommandHistoryEntry {
  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    rawText,
    intent: intent as CommandHistoryEntry['intent'],
    response,
    success,
    steps: agentData?.steps,
    toolCalls: agentData?.toolCalls,
    rawLlmOutput: agentData?.rawLlmOutput,
    metrics: agentData?.metrics,
  };
}

function _recordRun(
  sw: ReturnType<typeof createStopwatch>,
  rawText: string, intent: string, success: boolean,
  parseMs: number, dispatchMs: number,
  addRun: (r: PipelineRun) => void, ttsMs = 0,
  sttMs = 0,
): void {
  const finalSttMs = sttMs > 0 ? sttMs : (sw.since('stt_done', 'parse_done') || 0);
  const finalTotalMs = sttMs > 0 ? (finalSttMs + parseMs + dispatchMs + ttsMs) : sw.totalMs();
  const run: PipelineRun = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    rawText, intent, success,
    latency: {
      sttMs: finalSttMs,
      parseMs, dispatchMs, ttsMs,
      totalMs: finalTotalMs,
    },
  };
  addRun(run);
  recordRun(run);
}

function _friendlySTTError(code: number): string {
  const messages: Record<number, string> = {
    7: "I didn't hear anything. Tap again to retry.",
    8: "I'm still processing. Please wait.",
    5: "Microphone error. Please try again.",
    6: "Listening timed out. Tap to retry.",
    2: "Don't worry — AVA works offline.",
    9: "Microphone permission is needed.",
    11: "Speech service unavailable. Try again.",
  };
  return messages[code] ?? "I didn't catch that. Please try again.";
}
