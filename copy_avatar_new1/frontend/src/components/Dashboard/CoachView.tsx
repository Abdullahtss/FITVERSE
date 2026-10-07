'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import { useAppStore }   from '@/store/appStore';
import { useSocket }     from '@/hooks/useSocket';
import { useVoiceCoach } from '@/hooks/useVoiceCoach';
import { AvatarCanvas }  from '@/components/Avatar/AvatarCanvas';
import { FeedbackPanel } from '@/components/Dashboard/FeedbackPanel';
import { ScoreRing }     from '@/components/UI/ScoreRing';
import { poseDetectorInstance } from '@/lib/pose/poseDetector';
import type { Landmark, JointAngles } from '@shared/types';
import axios from 'axios';
import toast from 'react-hot-toast';

const API = process.env.NODE_ENV === 'development' ? 'http://localhost:4000' : 'https://206f7aad-5914-4f94-952f-7ca67651ffda-00-cg7idyc9hp6e.sisko.replit.dev';

const DEMO_LOOP_MS = 35000;
const GOOD_REP_SCORE = 65;
const GOOD_REPS_NEEDED = 2;
const HOLD_GOOD_SCORE = 70;
const HOLD_GOOD_MS = 4000;

type Phase = 'idle' | 'demo' | 'practice' | 'complete';

interface DemoFrame { landmarks: Landmark[]; angles: Partial<JointAngles>; timestamp: number; }
interface DemoClip {
  index: number;
  label: string;
  sourceDurationMs: number;
  frames: DemoFrame[];
}

export function CoachView() {
  const store     = useAppStore();
  const socket    = useSocket();
  const voice     = useVoiceCoach(true);

  const videoRef  = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camReady, setCamReady] = useState(false);
  const [voiceOn,  setVoiceOn]  = useState(true);

  const [phase, setPhase] = useState<Phase>('idle');
  const [clips, setClips] = useState<DemoClip[]>([]);
  const [angleIndex, setAngleIndex] = useState(0);
  const [demoDurationMs, setDemoDurationMs] = useState(DEMO_LOOP_MS);
  const [demoFrames, setDemoFrames] = useState<DemoFrame[]>([]);
  const [demoIdx, setDemoIdx] = useState(0);
  const [demoElapsed, setDemoElapsed] = useState(0);
  const demoTimerRef = useRef<number | null>(null);

  const sessionReadyRef = useRef(false);
  const passingRef = useRef(false);
  const practiceRepBaseline = useRef(0);
  const holdGoodSince = useRef(0);
  const angleIndexRef = useRef(0);
  const clipsRef = useRef<DemoClip[]>([]);
  const afterDemoRef = useRef<'practice' | 'complete'>('practice');
  const [watchingIndex, setWatchingIndex] = useState(0);

  const currentFrame = useAppStore(s => s.currentFrame);
  const liveAngles   = currentFrame?.angles ?? {};
  const isHold = ['yoga', 'stretching'].includes((store.selectedExercise as any)?.category);
  const isSeq  = ['boxing'].includes((store.selectedExercise as any)?.category);

  useEffect(() => { angleIndexRef.current = angleIndex; }, [angleIndex]);
  useEffect(() => { clipsRef.current = clips; }, [clips]);

  useEffect(() => {
    navigator.mediaDevices
      .getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } })
      .then(stream => {
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; setCamReady(true); }
      })
      .catch(() => toast.error('Camera access denied'));
    return () => {
      poseDetectorInstance.stop();
      streamRef.current?.getTracks().forEach(t => t.stop());
      voice.cancel();
      clearDemoTimer();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!camReady || !videoRef.current) return;
    poseDetectorInstance
      .start(videoRef.current, frame => {
        useAppStore.getState().setCurrentFrame(frame);
        const { isCoaching, sessionId } = useAppStore.getState();
        if (isCoaching && sessionId) socket.sendPoseFrame(sessionId, frame);
      })
      .catch(err => toast.error(`Pose detection failed: ${err.message}`));
  }, [camReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!voiceOn || !store.feedbackLog.length || phase !== 'practice') return;
    const latest = store.feedbackLog[store.feedbackLog.length - 1];
    voice.speak(latest.message);
  }, [store.feedbackLog.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearDemoTimer = useCallback(() => {
    if (demoTimerRef.current != null) {
      cancelAnimationFrame(demoTimerRef.current);
      demoTimerRef.current = null;
    }
  }, []);

  const ensureSession = useCallback(async () => {
    if (sessionReadyRef.current && store.sessionId) {
      store.setIsCoaching(true);
      return;
    }
    if (!store.selectedExercise) return;
    const { data } = await axios.post(`${API}/api/sessions`, {
      exerciseId: store.selectedExercise.id,
      mode: 'coaching',
    });
    const sessionId = data.data.sessionId;
    store.setSessionId(sessionId);
    socket.joinSession(sessionId);
    socket.startCoaching(sessionId, store.selectedExercise.id);
    store.setIsCoaching(true);
    sessionReadyRef.current = true;
  }, [store, socket]);

  const finishSession = useCallback(() => {
    clearDemoTimer();
    store.setIsCoaching(false);
    if (store.sessionId) socket.stopCoaching(store.sessionId);
    setPhase('complete');
    voice.speak('All demonstration angles are complete. Well done.');
  }, [clearDemoTimer, store, socket, voice]);

  const startPractice = useCallback(async () => {
    clearDemoTimer();
    passingRef.current = false;
    holdGoodSince.current = 0;
    practiceRepBaseline.current = useAppStore.getState().repResults.length;
    try {
      await ensureSession();
      setPhase('practice');
      voice.speak('Now your turn. Match this form. I will check your angles.');
      toast.success('Your turn — match the demonstrated form');
    } catch {
      toast.error('Failed to start your practice turn');
    }
  }, [clearDemoTimer, ensureSession, voice]);

  const playClip = useCallback((clip: DemoClip, durationMs: number) => {
    const drawable = (clip.frames || []).filter(f =>
      Array.isArray(f.landmarks) && f.landmarks.some(l => (l?.visibility ?? 1) > 0.05)
    );
    if (drawable.length < 4) return false;

    clearDemoTimer();
    store.setIsCoaching(false);
    setDemoFrames(drawable);
    setDemoIdx(0);
    setDemoElapsed(0);
    setPhase('demo');

    const t0 = drawable[0].timestamp;
    const clipLen = Math.max(1, drawable[drawable.length - 1].timestamp - t0);
    const startWall = performance.now();
    let lastUi = 0;

    const tick = (now: number) => {
      const elapsed = now - startWall;
      if (elapsed >= durationMs) {
        clearDemoTimer();
        if (afterDemoRef.current === 'complete') {
          store.setIsCoaching(false);
          setPhase('complete');
          return;
        }
        startPractice();
        return;
      }
      const local = elapsed % clipLen;
      let idx = 0;
      for (let i = 0; i < drawable.length; i++) {
        if (drawable[i].timestamp - t0 <= local) idx = i;
        else break;
      }
      setDemoIdx(idx);
      if (now - lastUi > 200) {
        lastUi = now;
        setDemoElapsed(elapsed);
      }
      demoTimerRef.current = requestAnimationFrame(tick);
    };

    demoTimerRef.current = requestAnimationFrame(tick);
    return true;
  }, [clearDemoTimer, startPractice, store]);

  const startAngleDemo = useCallback((index: number, list: DemoClip[], durationMs: number) => {
    const clip = list[index];
    if (!clip) {
      finishSession();
      return;
    }
    passingRef.current = false;
    afterDemoRef.current = 'practice';
    setWatchingIndex(index);
    const started = playClip(clip, durationMs);
    if (!started) {
      toast.error('Could not play this angle. Skipping.');
      if (index + 1 < list.length) {
        setAngleIndex(index + 1);
        startAngleDemo(index + 1, list, durationMs);
      } else {
        finishSession();
      }
      return;
    }
    voice.speak(
      `Demonstration ${index + 1} of ${list.length}. Watch this camera angle for about ${Math.round(durationMs / 1000)} seconds.`
    );
  }, [playClip, finishSession, voice]);

  const passRound = useCallback(() => {
    if (passingRef.current || phase !== 'practice') return;
    passingRef.current = true;
    store.setIsCoaching(false);
    const next = angleIndexRef.current + 1;
    const list = clipsRef.current;
    if (next >= list.length) {
      finishSession();
      return;
    }
    voice.speak('Good. That form looks correct. Watch the next angle.');
    toast.success(`Angle ${next} passed — next demonstration`);
    setAngleIndex(next);
    startAngleDemo(next, list, demoDurationMs);
  }, [phase, store, finishSession, voice, startAngleDemo, demoDurationMs]);

  useEffect(() => {
    if (phase !== 'practice' || isHold) return;
    const fresh = store.repResults.slice(practiceRepBaseline.current);
    const good = fresh.filter(r => (r.score || 0) >= GOOD_REP_SCORE).length;
    if (good >= GOOD_REPS_NEEDED) passRound();
  }, [store.repResults.length, phase, isHold, passRound]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== 'practice' || !isHold) return;
    if (store.currentScore >= HOLD_GOOD_SCORE) {
      if (!holdGoodSince.current) holdGoodSince.current = Date.now();
      else if (Date.now() - holdGoodSince.current >= HOLD_GOOD_MS) passRound();
    } else {
      holdGoodSince.current = 0;
    }
  }, [store.currentScore, phase, isHold, passRound]);

  const handleStartCoaching = async () => {
    if (!store.selectedExercise) return;
    try {
      const { data: demoData } = await axios.get(
        `${API}/api/exercises/${store.selectedExercise.id}/demo`
      );
      const nextClips: DemoClip[] = demoData?.data?.clips?.length
        ? demoData.data.clips
        : [{ index: 1, label: 'Angle 1', sourceDurationMs: 0, frames: demoData?.data?.frames || [] }];
      const duration = demoData?.data?.demoDurationMs || DEMO_LOOP_MS;
      if (!nextClips[0]?.frames?.length) {
        toast.error('No demonstration clips found for this exercise');
        return;
      }
      sessionReadyRef.current = false;
      setClips(nextClips);
      setDemoDurationMs(duration);
      setAngleIndex(0);
      setWatchingIndex(0);
      voice.speak(
        `I will teach this like a trainer. There are ${nextClips.length} camera angles. Watch the first one, then it will be your turn.`
      );
      startAngleDemo(0, nextClips, duration);
    } catch (err) {
      console.warn('[Demo] Could not load clips:', err);
      toast.error('Could not load the demonstration clips');
    }
  };

  const handleStopCoaching = () => {
    if (store.sessionId) socket.stopCoaching(store.sessionId);
    store.setIsCoaching(false);
    setPhase('idle');
    setClips([]);
    setAngleIndex(0);
    setWatchingIndex(0);
    sessionReadyRef.current = false;
    clearDemoTimer();
    voice.cancel();
    voice.speak(
      isHold
        ? `Session complete. Your final pose score is ${store.currentScore}.`
        : `Session complete. You completed ${store.repCount} reps with an average score of ${store.currentScore}.`
    );
  };

  const handleSkipDemo = () => {
    if (afterDemoRef.current === 'complete') {
      clearDemoTimer();
      store.setIsCoaching(false);
      setPhase('complete');
      return;
    }
    startPractice();
  };

  const replayAngle = (index: number, returnTo: 'practice' | 'complete' = 'practice') => {
    const list = clipsRef.current;
    const clip = list[index];
    if (!clip) {
      toast.error('No demonstration is available to replay');
      return;
    }
    passingRef.current = false;
    afterDemoRef.current = returnTo;
    setWatchingIndex(index);
    const started = playClip(clip, demoDurationMs);
    if (!started) {
      toast.error('Could not replay this demonstration');
      return;
    }
    voice.speak(`Replaying demonstration ${index + 1} of ${list.length}. Watch carefully, then copy it.`);
    toast.success(`Replaying ${clip.label || `Angle ${index + 1}`}`);
  };

  const handleReplayCurrent = () => {
    const returnTo = phase === 'complete' ? 'complete' : 'practice';
    replayAngle(watchingIndex ?? angleIndex, returnTo);
  };

  const handleNextAngle = () => {
    passRound();
  };

  const handleBack = () => {
    poseDetectorInstance.stop();
    streamRef.current?.getTracks().forEach(t => t.stop());
    voice.cancel();
    clearDemoTimer();
    store.resetSession();
    store.setMode('home');
  };

  const avatarLandmarks =
    phase === 'demo'
      ? (demoFrames[demoIdx]?.landmarks ?? null)
      : (currentFrame?.landmarks ?? null);

  const avatarAngles =
    phase === 'demo'
      ? (demoFrames[demoIdx]?.angles ?? {})
      : liveAngles;

  const totalAngles = clips.length || 1;
  const shownAngle = phase === 'demo' ? watchingIndex : angleIndex;
  const demoRemainSec = Math.max(0, Math.ceil((demoDurationMs - demoElapsed) / 1000));
  const demoProgress = Math.min(100, (demoElapsed / demoDurationMs) * 100);
  const freshReps = store.repResults.slice(practiceRepBaseline.current);
  const goodReps = freshReps.filter(r => (r.score || 0) >= GOOD_REP_SCORE).length;
  const replayReturn = phase === 'complete' ? 'complete' : 'practice';

  return (
    <div className="min-h-screen flex flex-col p-5 max-w-6xl mx-auto">
      <div className="flex items-end justify-between mb-6 border-b border-dark-600 pb-4">
        <button onClick={handleBack} className="text-sm text-[#9a9086] hover:text-white">Back</button>
        <div className="text-center">
          <h2 className="text-white text-xl">Coach</h2>
          <p className="text-brand-300 text-sm" style={{ textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--font-sans)' }}>
            {store.selectedExercise?.name}
          </p>
          {phase !== 'idle' && clips.length > 0 && (
            <p className="text-[11px] text-[#9a9086] mt-1">
              Angle {Math.min(shownAngle + 1, totalAngles)} of {totalAngles}
            </p>
          )}
        </div>
        <button
          onClick={() => { setVoiceOn(v => !v); voice.cancel(); }}
          className={`text-[11px] uppercase tracking-wider px-3 py-1 border ${
            voiceOn ? 'border-brand-400 text-brand-300' : 'border-dark-500 text-[#6b645c]'
          }`}
        >
          {voiceOn ? 'Voice on' : 'Muted'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="panel relative overflow-hidden aspect-[4/3]">
          <video ref={videoRef} autoPlay playsInline muted
            className="w-full h-full object-cover webcam-mirror" />
          {!camReady && (
            <div className="absolute inset-0 flex items-center justify-center text-[#9a9086] text-sm">
              Starting camera…
            </div>
          )}
          {phase === 'demo' && (
            <div className="absolute inset-x-0 bottom-0 bg-[#141210]/90 py-2 px-3">
              <div className="flex items-center justify-between mb-1 gap-2">
                <span className="text-xs text-brand-300">
                  Demo {shownAngle + 1}/{totalAngles} — {demoRemainSec}s left
                </span>
                <div className="flex items-center gap-3">
                  <button onClick={handleReplayCurrent} className="text-xs text-brand-200 hover:text-white underline">
                    Replay
                  </button>
                  <button onClick={handleSkipDemo} className="text-xs text-[#9a9086] hover:text-white underline">
                    {afterDemoRef.current === 'complete' ? 'Back' : 'Skip to my turn'}
                  </button>
                </div>
              </div>
              <div className="h-1 bg-dark-600 overflow-hidden">
                <div className="h-full bg-brand-400 transition-all" style={{ width: `${demoProgress}%` }} />
              </div>
            </div>
          )}
          {phase === 'practice' && (
            <div className="absolute inset-x-0 bottom-0 bg-[#141210]/90 py-2 px-3 flex items-center justify-between gap-2">
              <span className="text-xs text-accent-green">
                Your turn — match this angle.
              </span>
              <button onClick={handleReplayCurrent} className="text-xs text-brand-200 hover:text-white underline whitespace-nowrap">
                Replay demo
              </button>
            </div>
          )}
        </div>

        <div className="panel overflow-hidden aspect-[4/3] relative">
          <AvatarCanvas
            landmarks={avatarLandmarks}
            angles={avatarAngles as Partial<JointAngles>}
            jointMap={phase === 'practice' ? store.jointMap : {}}
            label={phase === 'demo' ? `${clips[shownAngle]?.label || 'Demonstration'}` : 'Your Skeleton'}
            status={phase === 'demo' ? 'Watch this camera angle…' : poseDetectorInstance.statusText}
          />
          {phase === 'demo' && (
            <div className="absolute top-2 right-2 bg-brand-600 text-white text-[10px] uppercase tracking-widest px-2 py-1">
              Demo
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {store.totalSteps > 0 && phase === 'practice' && (
            <div className="panel px-4 py-2 flex items-center gap-3">
              <span className="text-xs text-[#9a9086]">Step</span>
              <div className="flex gap-1.5 flex-1">
                {Array.from({ length: store.totalSteps }).map((_, i) => (
                  <div
                    key={i}
                    className={`h-2 flex-1 rounded-full transition-colors ${
                      i === store.currentStep
                        ? 'bg-brand-400'
                        : i < store.currentStep
                          ? 'bg-brand-700'
                          : 'bg-dark-600'
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs text-brand-300 font-mono">
                {store.currentStep + 1}/{store.totalSteps}
              </span>
            </div>
          )}

          <div className="panel p-4 flex items-center gap-6">
            <ScoreRing score={store.currentScore} />
            <div>
              {isHold ? (
                <>
                  <div className="text-3xl font-bold text-white">{store.currentScore}</div>
                  <div className="text-xs text-[#9a9086]">Pose score</div>
                  <div className="text-sm text-brand-300 mt-1">
                    {phase === 'demo' ? 'Watch this angle first' : 'Hold until the coach says you are aligned'}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-3xl font-bold text-white">{store.repCount}</div>
                  <div className="text-xs text-[#9a9086]">{isSeq ? 'Combos' : 'Reps'}</div>
                  <div className="text-sm text-brand-300 mt-1">
                    {phase === 'demo'
                      ? 'Watch this angle first'
                      : phase === 'practice'
                        ? `Good reps this angle: ${goodReps}/${GOOD_REPS_NEEDED}`
                        : isSeq ? 'Throw the combo' : 'Begin exercise'}
                  </div>
                </>
              )}
            </div>
          </div>
          <FeedbackPanel feedbackLog={store.feedbackLog} />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {phase === 'idle' && (
          <button onClick={handleStartCoaching} disabled={!camReady} className="btn btn-primary">
            Start coaching
          </button>
        )}
        {phase === 'demo' && (
          <>
            <button onClick={handleReplayCurrent} className="btn btn-ghost">Replay this angle</button>
            <button onClick={handleSkipDemo} className="btn btn-primary">
              {afterDemoRef.current === 'complete' ? 'Back to summary' : 'My turn'}
            </button>
          </>
        )}
        {phase === 'practice' && (
          <>
            <button onClick={handleReplayCurrent} className="btn btn-ghost">Replay tutorial</button>
            <button onClick={handleNextAngle} className="btn btn-primary">
              {angleIndex + 1 < totalAngles ? 'Next angle' : 'Finish'}
            </button>
            <button onClick={handleStopCoaching} className="btn btn-danger">Stop</button>
          </>
        )}
        {phase === 'complete' && (
          <button onClick={handleBack} className="btn btn-primary">Back to exercises</button>
        )}
      </div>

      {phase !== 'idle' && clips.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {clips.map((clip, i) => (
            <button
              key={`${clip.label}-${i}`}
              onClick={() => replayAngle(i, replayReturn)}
              className={`text-[11px] uppercase tracking-wider px-3 py-1.5 border ${
                i === shownAngle && phase === 'demo'
                  ? 'border-brand-400 text-white'
                  : 'border-dark-500 text-[#9a9086] hover:text-white hover:border-brand-400'
              }`}
            >
              Replay {clip.label || `Angle ${i + 1}`}
            </button>
          ))}
        </div>
      )}
      {phase === 'demo' && (
        <p className="text-[#6b645c] text-xs mt-3">
          This angle loops for about {Math.round(demoDurationMs / 1000)} seconds, then you copy it. Replay if you missed it.
        </p>
      )}
      {phase === 'practice' && (
        <p className="text-[#6b645c] text-xs mt-3">
          {isHold
            ? 'Hold the pose. Replay the tutorial if you need another look.'
            : `Hit ${GOOD_REPS_NEEDED} solid reps. Replay the tutorial if the first demo was too fast.`}
        </p>
      )}
      {phase === 'complete' && (
        <p className="text-accent-green text-sm mt-3">
          All angles done. Replay any one above if you want another look.
        </p>
      )}
    </div>
  );
}
