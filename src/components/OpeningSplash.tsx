import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

interface OpeningSplashProps {
  onComplete: () => void;
}

/**
 * Pure, textless seamless-blend opening transition (~2.2s):
 * A luminous Gemini aurora orb breathes gently out of an obsidian translucent veil,
 * blooms into flowing sapphire/violet/rose light ribbons, and seamlessly melts
 * directly into the live app with zero text, zero curtains, and zero hard edges.
 */
export function OpeningSplash({ onComplete }: OpeningSplashProps) {
  const [phase, setPhase] = useState<'bloom' | 'dissolve' | 'done'>('bloom');

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase('dissolve'), 1150);
    const t2 = window.setTimeout(() => {
      setPhase('done');
      onComplete();
    }, 2250);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  if (phase === 'done') return null;

  const dissolving = phase === 'dissolve';

  return (
    <motion.div
      aria-hidden="true"
      initial={{ opacity: 1 }}
      animate={{ opacity: dissolving ? 0 : 1 }}
      transition={{ duration: 1.05, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse at center, rgba(10, 14, 28, 0.94) 0%, rgba(6, 7, 13, 0.98) 65%, rgba(4, 5, 10, 1) 100%)',
        backdropFilter: dissolving ? 'blur(0px)' : 'blur(26px)',
        WebkitBackdropFilter: dissolving ? 'blur(0px)' : 'blur(26px)',
      }}
    >
      {/* Flowing multi-hue aurora mesh expanding seamlessly behind the pearl */}
      <motion.div
        initial={{ scale: 0.45, opacity: 0.15, rotate: -18 }}
        animate={
          dissolving
            ? { scale: 2.8, opacity: 0, rotate: 24 }
            : { scale: [0.45, 1.08, 1.2], opacity: [0.15, 0.9, 0.78], rotate: 8 }
        }
        transition={{
          duration: dissolving ? 1.15 : 1.15,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="absolute h-[58vmin] w-[58vmin] rounded-full will-change-transform"
        style={{
          background:
            'conic-gradient(from 40deg, rgba(66,133,244,0.85), rgba(139,92,246,0.82), rgba(217,101,112,0.78), rgba(56,189,248,0.8), rgba(66,133,244,0.85))',
          filter: 'blur(72px)',
        }}
      />

      {/* Secondary soft counter-rotating cyan-violet mist */}
      <motion.div
        initial={{ scale: 0.3, opacity: 0, rotate: 25 }}
        animate={
          dissolving
            ? { scale: 3.1, opacity: 0, rotate: -20 }
            : { scale: [0.3, 0.92, 1.05], opacity: [0, 0.65, 0.52], rotate: -10 }
        }
        transition={{
          duration: dissolving ? 1.1 : 1.15,
          ease: [0.22, 1, 0.36, 1],
        }}
        className="absolute h-[42vmin] w-[42vmin] rounded-full will-change-transform"
        style={{
          background:
            'radial-gradient(circle at 35% 35%, rgba(56,189,248,0.75) 0%, rgba(139,92,246,0.5) 50%, transparent 74%)',
          filter: 'blur(54px)',
        }}
      />

      {/* Thin expanding luminous wave halo */}
      <motion.span
        initial={{ scale: 0.25, opacity: 0 }}
        animate={
          dissolving
            ? { scale: 4.4, opacity: 0 }
            : { scale: [0.25, 1.55, 2.05], opacity: [0, 0.6, 0.18] }
        }
        transition={{
          duration: dissolving ? 1.0 : 1.15,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="absolute h-44 w-44 rounded-full will-change-transform"
        style={{
          border: '1px solid rgba(196, 181, 253, 0.42)',
          boxShadow:
            '0 0 60px rgba(96, 165, 250, 0.28), inset 0 0 40px rgba(217, 101, 112, 0.18)',
        }}
      />

      {/* Pure four-point luminous core pearl — zero text */}
      <motion.div
        initial={{ scale: 0.15, opacity: 0 }}
        animate={
          dissolving
            ? { scale: 2.4, opacity: 0 }
            : { scale: [0.15, 1.18, 1], opacity: [0, 1, 0.96] }
        }
        transition={{
          duration: dissolving ? 0.85 : 0.9,
          times: dissolving ? undefined : [0, 0.62, 1],
          ease: [0.16, 1, 0.3, 1],
        }}
        className="relative flex h-20 w-20 items-center justify-center will-change-transform"
      >
        <div
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 38% 35%, #FFFFFF 0%, #93C5FD 26%, #A78BFA 56%, rgba(217,101,112,0.55) 78%, transparent 100%)',
            filter: 'blur(2px)',
            boxShadow:
              '0 0 48px rgba(96, 165, 250, 0.85), 0 0 110px rgba(139, 92, 246, 0.55), 0 0 160px rgba(217, 101, 112, 0.35)',
          }}
        />
        <motion.svg
          viewBox="0 0 48 48"
          className="relative h-11 w-11"
          initial={{ rotate: -20, scale: 0.7 }}
          animate={{ rotate: dissolving ? 35 : 0, scale: dissolving ? 1.5 : 1 }}
          transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
        >
          <defs>
            <linearGradient id="tokiSplashStar" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="50%" stopColor="#DBEAFE" />
              <stop offset="100%" stopColor="#F5D0FE" />
            </linearGradient>
          </defs>
          <path
            d="M24 2C24 14.15 33.85 24 46 24C33.85 24 24 33.85 24 46C24 33.85 14.15 24 2 24C14.15 24 24 14.15 24 2Z"
            fill="url(#tokiSplashStar)"
          />
        </motion.svg>
      </motion.div>
    </motion.div>
  );
}
