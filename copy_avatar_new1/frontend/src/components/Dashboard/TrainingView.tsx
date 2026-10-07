'use client';

import { useRef, useEffect, useState } from 'react';
import { useAppStore } from '@/store/appStore';
import { useSocket }   from '@/hooks/useSocket';
import { AvatarCanvas } from '@/components/Avatar/AvatarCanvas';
import { poseDetectorInstance } from '@/lib/pose/poseDetector';
import axios from 'axios';
import toast from 'react-hot-toast';
import type { JointAngles } from '@shared/types';

const API = process.env.NODE_ENV === 'development' ? 'http://localhost:4000' : 'https://206f7aad-5914-4f94-952f-7ca67651ffda-00-cg7idyc9hp6e.sisko.replit.dev';

export function TrainingView() {
  const store      = useAppStore();
  const socket     = useSocket();
  const videoRef      = useRef<HTMLVideoElement>(null);
  const streamRef     = useRef<MediaStream | null>(null);
  const [camReady,       setCamReady]       = useState(false);
  const [detectorStatus, setDetectorStatus] = useState('Waiting for pose…');
  const [countdown,      setCountdown]      = useState<number | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Start webcam
  useEffect(() => {
    navigator.mediaDevices
      .getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } })
      .then(stream => {
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setCamReady(true);
        }
      })
      .catch(() => toast.error('Camera access denied'));

    return () => {
      poseDetectorInstance.stop();
      streamRef.current?.getTracks().forEach(t => t.stop());
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, []);

  // Start pose detection once camera is ready.
  // Use useAppStore.getState() inside the callback to always read CURRENT
  // state — avoids the stale-closure problem where isRecording/sessionId
  // are frozen at the values they had when camReady first became true.
  useEffect(() => {
    if (!camReady || !videoRef.current) return;

    setDetectorStatus('Loading AI model…');
    poseDetectorInstance
      .start(videoRef.current, frame => {
        useAppStore.getState().setCurrentFrame(frame);
        setDetectorStatus(poseDetectorInstance.statusText);
        const { isRecording, sessionId } = useAppStore.getState();
        if (isRecording && sessionId) {
          socket.sendPoseFrame(sessionId, frame);
        }
      })
      .catch(err => {
        const msg = err?.message ?? 'Unknown error';
        setDetectorStatus(`Error: ${msg}`);
        toast.error(`Pose detection failed: ${msg}`);
      });
  }, [camReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const beginRecording = async () => {
    if (!store.selectedExercise) return;
    try {
      const { data } = await axios.post(`${API}/api/sessions`, {
        exerciseId: store.selectedExercise.id,
        mode:       'training',
      });
      const sessionId = data.data.sessionId;
      store.setSessionId(sessionId);
      socket.joinSession(sessionId);
      socket.startTraining(sessionId, store.selectedExercise.id);
      store.setIsRecording(true);
      toast.success('Recording started — perform the exercise!');
    } catch {
      toast.error('Failed to start session');
    }
  };

  const handleStartRecording = () => {
    if (!store.selectedExercise || !camReady) return;
    setCountdown(3);
    let count = 3;
    countdownRef.current = setInterval(() => {
      count--;
      if (count <= 0) {
        clearInterval(countdownRef.current!);
        countdownRef.current = null;
        setCountdown(null);
        beginRecording();
      } else {
        setCountdown(count);
      }
    }, 1000);
  };

  const handleStopRecording = () => {
    if (!store.sessionId) return;
    socket.stopTraining(store.sessionId);
    store.setIsRecording(false);
    // Exercise list reload + success toast happen in useSocket's training:saved handler
    // once the server confirms the template was written to the DB.
  };

  const handleBack = () => {
    poseDetectorInstance.stop();
    streamRef.current?.getTracks().forEach(t => t.stop());
    store.resetSession();
    store.setMode('home');
  };

  const currentFrame = useAppStore(s => s.currentFrame);
  const angles       = (currentFrame?.angles ?? {}) as Partial<JointAngles>;

  return (
    <div className="min-h-screen flex flex-col p-5 max-w-6xl mx-auto">
      <div className="flex items-end justify-between mb-6 border-b border-dark-600 pb-4">
        <button onClick={handleBack} className="text-sm text-[#9a9086] hover:text-white">Back</button>
        <div className="text-center">
          <h2 className="text-white text-xl">Record</h2>
          <p className="text-brand-300 text-sm" style={{ textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--font-sans)' }}>
            {store.selectedExercise?.name}
          </p>
        </div>
        <div className="text-sm w-16 text-right">
          {store.isRecording && (
            <span className="flex items-center justify-end gap-1.5 text-accent-red text-[11px] uppercase tracking-wider">
              <span className="w-2 h-2 bg-accent-red record-pulse" />
              Rec
            </span>
          )}
        </div>
      </div>

      {/* Main grid — aspect-[4/3] matches webcam ratio so skeleton maps 1:1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Webcam — no skeleton overlay here */}
        <div className="panel relative overflow-hidden aspect-[4/3]">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover webcam-mirror"
          />
          {!camReady && (
            <div className="absolute inset-0 flex items-center justify-center text-[#9a9086]">
              Starting camera…
            </div>
          )}
          {countdown !== null && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60">
              <div className="text-8xl font-display text-white">
                {countdown}
              </div>
              <div className="text-[#9a9086] text-sm mt-3 uppercase tracking-widest">Get ready</div>
            </div>
          )}
        </div>

        {/* Skeleton canvas — same ratio as webcam so joints map correctly */}
        <div className="panel overflow-hidden aspect-[4/3]">
          <AvatarCanvas
            landmarks={currentFrame?.landmarks ?? null}
            angles={angles}
            jointMap={store.jointMap}
            label="Your Skeleton"
            status={detectorStatus}
          />
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
        <div className="panel p-4">
          <div className="text-2xl font-display text-brand-300">{store.trainingRepCount}</div>
          <div className="text-[11px] uppercase tracking-wider text-[#9a9086] mt-1">
            {['yoga','stretching'].includes((store.selectedExercise as any)?.category)
              ? 'Holds'
              : 'Reps'}
          </div>
        </div>
        <div className="panel p-4">
          <div className="text-2xl font-display text-brand-300">{store.trainingFrameCount}</div>
          <div className="text-[11px] uppercase tracking-wider text-[#9a9086] mt-1">Frames</div>
        </div>
        <div className="panel p-4">
          <div className={`text-2xl font-display ${store.isRecording ? 'text-accent-red' : 'text-[#6b645c]'}`}>
            {store.isRecording ? 'Recording' : 'Ready'}
          </div>
          <div className="text-[11px] uppercase tracking-wider text-[#9a9086] mt-1">Status</div>
        </div>
      </div>

      <div className="mt-5">
        {!store.isRecording ? (
          <button
            onClick={handleStartRecording}
            disabled={!camReady || countdown !== null}
            className="btn btn-primary"
          >
            {countdown !== null ? `Starting in ${countdown}…` : 'Start recording'}
          </button>
        ) : (
          <button onClick={handleStopRecording} className="btn btn-danger">
            Stop and save
          </button>
        )}
      </div>

      <p className="text-[#6b645c] text-xs mt-3">
        Do it slowly and clearly. Aim for 5+ reps.
      </p>
    </div>
  );
}
