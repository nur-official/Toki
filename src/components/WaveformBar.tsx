import { motion } from 'framer-motion';
import type { VoiceState } from '../types/toki';

interface WaveformBarProps {
  bins: number[];
  state: VoiceState;
}

export function WaveformBar({ bins, state }: WaveformBarProps) {
  const isActive = state === 'listening' || state === 'speaking';
  const isBusy = state === 'processing' || state === 'connecting';

  // Build mirrored symmetrical bars around center for studio acoustic look
  const half = bins.slice(0, 18);
  const mirrored = [...half.slice().reverse(), ...half];

  return (
    <div
      aria-hidden="true"
      className="flex h-12 w-full max-w-[340px] items-center justify-center gap-[3px] px-2"
    >
      {mirrored.map((value, idx) => {
        const centerDist = Math.abs(idx - (mirrored.length - 1) / 2) / (mirrored.length / 2);
        const envelope = 1 - centerDist * 0.65;
        const idleScale = 0.1 + envelope * 0.11;
        const activeScale = Math.max(idleScale, Math.min(1, value * (0.7 + envelope * 0.7)));

        return (
          <motion.span
            key={idx}
            initial={false}
            animate={
              isBusy
                ? {
                    scaleY: [0.16, 0.42 * envelope + 0.18, 0.16],
                    opacity: [0.35, 0.85, 0.35],
                  }
                : {
                    scaleY: isActive ? activeScale : state === 'error' ? 0.14 : idleScale,
                    opacity: isActive
                      ? 0.45 + activeScale * 0.55
                      : state === 'error'
                        ? 0.42
                        : 0.24,
                  }
            }
            transition={
              isBusy
                ? {
                    duration: 1.05,
                    repeat: Infinity,
                    delay: Math.abs(idx - mirrored.length / 2) * 0.045,
                    ease: 'easeInOut',
                  }
                : {
                    duration: 0.09,
                    ease: 'easeOut',
                  }
            }
            className={`h-10 w-[3px] origin-center rounded-full ${
              state === 'error'
                ? 'bg-rose-400'
                : isActive || isBusy
                  ? 'gemini-surface-pill'
                  : 'bg-slate-400/50'
            }`}
          />
        );
      })}
    </div>
  );
}
