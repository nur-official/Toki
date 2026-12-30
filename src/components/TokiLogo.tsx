import type { CSSProperties } from 'react';

interface TokiLogoProps {
  /** 'lockup' renders icon mark + toki wordmark; 'mark' renders icon only. */
  variant?: 'lockup' | 'mark';
  /** Target surface contrast mode so the mark and wordmark stay crisp on dark or light backgrounds. */
  surface?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 30, text: 'text-[19px]', gap: 'gap-2.5' },
  md: { icon: 36, text: 'text-[22px]', gap: 'gap-3' },
  lg: { icon: 46, text: 'text-[28px]', gap: 'gap-3.5' },
} as const;

export function TokiLogo({
  variant = 'lockup',
  surface = 'dark',
  size = 'sm',
  className = '',
}: TokiLogoProps) {
  const { icon, text, gap } = SIZE_MAP[size];
  const isLight = surface === 'light';

  const bgFill = isLight ? '#0F172A' : '#141822';
  const strokeColor = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.14)';
  const ringAccent = '#7C8CFF';
  const coreFill = isLight ? '#F8FAFC' : '#F1F5F9';

  const wordmarkStyle: CSSProperties = {
    fontFamily: '"Bricolage Grotesque", system-ui, -apple-system, sans-serif',
  };

  return (
    <span className={`inline-flex items-center ${gap} select-none ${className}`}>
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Minimal dark hardware aperture emblem */}
        <defs>
          <linearGradient id="tokiLogoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="52%" stopColor="#A78BFA" />
            <stop offset="100%" stopColor="#E879A8" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="18.5" fill={bgFill} stroke={strokeColor} strokeWidth="1.2" />
        {/* Outer open acoustic orbit arc */}
        <path
          d="M28.5 11.5A12 12 0 1 1 11.5 28.5"
          stroke={isLight ? ringAccent : 'url(#tokiLogoGrad)'}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Flowing continuous voice ribbon wave */}
        <path
          d="M11 21C13.6 21 14.8 14.5 17.5 14.5C20.2 14.5 20.6 25.5 23.3 25.5C26 25.5 26.8 19 29 19"
          stroke={coreFill}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Precision focal accent node */}
        <circle cx="28.6" cy="11.4" r="2.2" fill={isLight ? ringAccent : '#E879A8'} />
      </svg>

      {variant === 'lockup' && (
        <span
          style={wordmarkStyle}
          className={`${text} font-bold tracking-[-0.02em] leading-none whitespace-nowrap flex items-baseline gap-1 ${
            isLight ? 'text-[#0F172A]' : 'text-white'
          }`}
        >
          <span>toki</span>
          <span className={`text-[0.68em] font-semibold tracking-[0.06em] ${isLight ? 'text-[#4F46E5]' : 'gemini-text'}`}>
            AI
          </span>
        </span>
      )}
    </span>
  );
}
