import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Mic, MicOff, Moon, Square, Volume2 } from 'lucide-react';
import type { VoiceState } from '../types/toki';
import { UI_COPY, type UiLanguage } from '../utils/i18n';

interface VoiceOrbProps {
  state: VoiceState;
  audioLevel: number;
  isMuted: boolean;
  isStandby?: boolean;
  uiLanguage: UiLanguage;
  onPress: () => void;
}

const CORE_RING_COLOR: Record<VoiceState, string> = {
  idle: 'rgba(139, 92, 246, 0.34)',
  connecting: 'rgba(96, 165, 250, 0.5)',
  listening: 'rgba(96, 165, 250, 0.92)',
  processing: 'rgba(167, 139, 250, 0.72)',
  speaking: 'rgba(217, 101, 112, 0.92)',
  error: 'rgba(248, 113, 113, 0.72)',
};

export function VoiceOrb({
  state,
  audioLevel,
  isMuted,
  isStandby = false,
  uiLanguage,
  onPress,
}: VoiceOrbProps) {
  const copy = UI_COPY[uiLanguage].orb;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(audioLevel);
  const smoothLevelRef = useRef(0);
  const stateRef = useRef(state);
  const standbyRef = useRef(isStandby);
  const [rippleKey, setRippleKey] = useState(0);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    standbyRef.current = isStandby;
  }, [isStandby]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = 340;
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const curState = stateRef.current;
      const sleeping = standbyRef.current && curState === 'idle';
      smoothLevelRef.current += (levelRef.current - smoothLevelRef.current) * 0.22;
      const lvl = sleeping ? 0 : smoothLevelRef.current;

      if (!prefersReduced) {
        phase +=
          sleeping
            ? 0.008
            : curState === 'speaking'
              ? 0.056
              : curState === 'listening'
                ? 0.044
                : curState === 'processing' || curState === 'connecting'
                  ? 0.036
                  : 0.015;
      }

      // Multi-hue orbiting Gemini aurora blobs
      const outerRadius = 118 + lvl * 42 + (curState === 'speaking' ? 14 : 0);
      const palette =
        curState === 'error'
          ? ['rgba(248,113,113,0.34)', 'rgba(239,68,68,0.18)', 'rgba(244,114,182,0.12)']
          : sleeping
            ? ['rgba(99,102,241,0.18)', 'rgba(71,85,105,0.1)', 'rgba(56,189,248,0.08)']
            : ['rgba(66,133,244,0.34)', 'rgba(139,92,246,0.30)', 'rgba(217,101,112,0.26)'];

      palette.forEach((color, idx) => {
        const angle = phase * 0.7 + idx * ((Math.PI * 2) / 3);
        const offset = curState === 'idle' ? 18 : 24 + lvl * 12;
        const bx = cx + Math.cos(angle) * offset;
        const by = cy + Math.sin(angle) * offset;
        const grad = ctx.createRadialGradient(bx, by, 10, bx, by, outerRadius);
        grad.addColorStop(0, color);
        grad.addColorStop(0.55, color.replace(/0\.\d+\)$/, '0.08)'));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, outerRadius, 0, Math.PI * 2);
        ctx.fill();
      });

      // Harmonic gradient wave contours
      const ringCount = curState === 'idle' ? 2 : 3;
      for (let r = 0; r < ringCount; r++) {
        const breathe = curState === 'idle' ? Math.sin(phase * 1.3 + r) * 2.4 : 0;
        const baseRadius = 90 + r * 19 + lvl * (14 + r * 8) + breathe;
        const amp =
          curState === 'speaking'
            ? 4.4 + lvl * 12
            : curState === 'listening'
              ? 3.0 + lvl * 9.5
              : curState === 'processing' || curState === 'connecting'
                ? 2.4
                : 1.3;

        ctx.beginPath();
        const segments = 120;
        for (let i = 0; i <= segments; i++) {
          const theta = (i / segments) * Math.PI * 2;
          const harmonic =
            Math.sin(theta * (3 + r) + phase * (r % 2 === 0 ? 1.05 : -1.12)) * amp +
            Math.cos(theta * (5 + r) - phase * 0.78) * (amp * 0.42);
          const rad = baseRadius + harmonic;
          const x = cx + Math.cos(theta) * rad;
          const y = cy + Math.sin(theta) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();

        if (curState === 'error') {
          ctx.strokeStyle = `rgba(248, 113, 113, ${0.46 - r * 0.13})`;
        } else if (curState === 'listening' || curState === 'speaking') {
          const strokeGrad = ctx.createLinearGradient(cx - baseRadius, cy - baseRadius, cx + baseRadius, cy + baseRadius);
          strokeGrad.addColorStop(0, `rgba(96, 165, 250, ${0.72 - r * 0.18})`);
          strokeGrad.addColorStop(0.5, `rgba(167, 139, 250, ${0.68 - r * 0.18})`);
          strokeGrad.addColorStop(1, `rgba(217, 101, 112, ${0.62 - r * 0.18})`);
          ctx.strokeStyle = strokeGrad;
        } else if (curState === 'processing' || curState === 'connecting') {
          ctx.strokeStyle = `rgba(147, 197, 253, ${0.38 - r * 0.1})`;
        } else {
          ctx.strokeStyle = `rgba(167, 139, 250, ${0.24 - r * 0.07})`;
        }
        ctx.lineWidth = r === 0 ? 1.8 : 1.0;
        ctx.stroke();
      }

      // Precision orbital sweep arc while connecting or processing
      if (curState === 'connecting' || curState === 'processing') {
        const arcStart = phase * 2.2;
        const arcRadius = 86;
        const arcGrad = ctx.createLinearGradient(cx - arcRadius, cy, cx + arcRadius, cy);
        arcGrad.addColorStop(0, 'rgba(66, 133, 244, 0.95)');
        arcGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.95)');
        arcGrad.addColorStop(1, 'rgba(217, 101, 112, 0.95)');
        ctx.beginPath();
        ctx.arc(cx, cy, arcRadius, arcStart, arcStart + Math.PI * 0.78);
        ctx.strokeStyle = arcGrad;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Fine radial acoustic tick ring during listening/speaking
      if (curState === 'listening' || curState === 'speaking') {
        const tickCount = 36;
        const tickInner = 84;
        for (let i = 0; i < tickCount; i++) {
          const theta = (i / tickCount) * Math.PI * 2;
          const wave = 0.25 + 0.75 * Math.abs(Math.sin(theta * 4 + phase * 1.6));
          const len = 3 + lvl * 14 * wave;
          const x1 = cx + Math.cos(theta) * tickInner;
          const y1 = cy + Math.sin(theta) * tickInner;
          const x2 = cx + Math.cos(theta) * (tickInner + len);
          const y2 = cy + Math.sin(theta) * (tickInner + len);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle =
            i % 3 === 0
              ? `rgba(96, 165, 250, ${0.34 + lvl * 0.56})`
              : i % 3 === 1
                ? `rgba(167, 139, 250, ${0.34 + lvl * 0.56})`
                : `rgba(217, 101, 112, ${0.32 + lvl * 0.54})`;
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const sleeping = isStandby && state === 'idle';
  const isActive = state === 'listening' || state === 'speaking' || state === 'connecting';
  const ariaLabel = sleeping
    ? copy.wakeAria
    : state === 'listening'
      ? copy.stopListeningAria
      : state === 'speaking'
        ? copy.stopSpeakingAria
        : state === 'connecting'
          ? copy.cancelConnectAria
          : copy.talkAria;

  const handleClick = () => {
    setRippleKey((k) => k + 1);
    onPress();
  };

  const orbScale =
    state === 'listening' || state === 'speaking'
      ? 1 + Math.min(0.065, audioLevel * 0.08)
      : 1;

  return (
    <div className="relative flex h-[284px] w-[284px] sm:h-[336px] sm:w-[336px] items-center justify-center select-none">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Tactile click ripple */}
      <AnimatePresence>
        {rippleKey > 0 && (
          <motion.span
            key={rippleKey}
            aria-hidden="true"
            initial={{ scale: 0.9, opacity: 0.58 }}
            animate={{ scale: 1.88, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute h-40 w-40 rounded-full border border-[#8B5CF6]/65"
          />
        )}
      </AnimatePresence>

      {/* Main circular push-to-talk sphere */}
      <motion.button
        type="button"
        onClick={handleClick}
        aria-label={ariaLabel}
        aria-pressed={isActive}
        animate={{ scale: orbScale }}
        whileHover={{ scale: orbScale * 1.04 }}
        whileTap={{ scale: 0.95 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        style={{
          boxShadow:
            state === 'listening'
              ? `0 0 0 1.5px ${CORE_RING_COLOR[state]}, inset 0 1px 0 rgba(255,255,255,0.45), 0 28px 80px -16px rgba(66, 133, 244, 0.62)`
              : state === 'speaking'
                ? `0 0 0 1.5px ${CORE_RING_COLOR[state]}, inset 0 1px 0 rgba(255,255,255,0.22), 0 28px 80px -18px rgba(139, 92, 246, 0.55)`
                : sleeping
                  ? '0 0 0 1px rgba(129, 140, 248, 0.3), inset 0 1px 0 rgba(255,255,255,0.08), 0 24px 60px -18px rgba(0, 0, 0, 0.96)'
                  : `0 0 0 1px ${CORE_RING_COLOR[state]}, inset 0 1px 0 rgba(255,255,255,0.14), 0 26px 70px -20px rgba(66, 133, 244, 0.32)`,
        }}
        className={`relative z-10 flex h-36 w-36 sm:h-[162px] sm:w-[162px] flex-col items-center justify-center gap-2 rounded-full transition-colors duration-200 cursor-pointer ${
          state === 'listening'
            ? 'gemini-surface-pill text-white'
            : state === 'speaking'
              ? 'bg-gradient-to-br from-[#13182A] via-[#1B1732] to-[#231526] text-[#C4B5FD]'
              : state === 'error'
                ? 'bg-gradient-to-b from-[#251517] to-[#160E10] text-rose-400'
                : sleeping
                  ? 'bg-gradient-to-b from-[#111524] to-[#080A12] text-indigo-200/90 hover:from-[#161C30] hover:to-[#0C101C]'
                  : 'bg-gradient-to-br from-[#121829] via-[#0F1322] to-[#191326] text-white hover:from-[#182036] hover:to-[#221933]'
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${state}-${isMuted ? 'm' : 'u'}-${sleeping ? 's' : 'a'}-${uiLanguage}`}
            initial={{ opacity: 0, scale: 0.78 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.78 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center gap-2"
          >
            {state === 'connecting' || state === 'processing' ? (
              <Loader2 className="h-11 w-11 animate-spin text-[#93C5FD]" aria-hidden="true" />
            ) : state === 'speaking' ? (
              <Volume2 className="h-11 w-11 text-[#E879A8]" aria-hidden="true" />
            ) : state === 'listening' ? (
              isMuted ? (
                <MicOff className="h-11 w-11" aria-hidden="true" />
              ) : (
                <Square className="h-9 w-9 fill-current" aria-hidden="true" />
              )
            ) : sleeping ? (
              <Moon className="h-10 w-10 text-indigo-300/90" aria-hidden="true" />
            ) : (
              <Mic
                className={`h-11 w-11 ${
                  state === 'error' ? 'text-rose-400' : 'text-[#93C5FD]'
                }`}
                aria-hidden="true"
              />
            )}

            <span className="text-[11px] font-semibold tracking-[0.03em]">
              {sleeping
                ? copy.sleeping
                : state === 'listening'
                  ? isMuted
                    ? copy.muted
                    : copy.tapToStop
                  : state === 'speaking'
                    ? copy.speaking
                    : state === 'processing'
                      ? copy.thinking
                      : state === 'connecting'
                        ? copy.connecting
                        : state === 'error'
                          ? copy.retry
                          : copy.talk}
            </span>
          </motion.div>
        </AnimatePresence>
      </motion.button>
    </div>
  );
}
