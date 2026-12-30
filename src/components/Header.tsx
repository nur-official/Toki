import { Gamepad2, Globe, Languages, MessageCircle, MessageSquare, Radio, Settings, Sparkles } from 'lucide-react';
import type { AppSection } from '../types/toki';
import { UI_COPY, type UiLanguage } from '../utils/i18n';
import { TokiLogo } from './TokiLogo';

interface HeaderProps {
  uiLanguage: UiLanguage;
  onToggleLanguage: () => void;
  activeSection: AppSection;
  connectUnreadCount?: number;
  onSelectSection: (section: AppSection) => void;
  onOpenSettings: () => void;
}

export function Header({
  uiLanguage,
  onToggleLanguage,
  activeSection,
  connectUnreadCount = 0,
  onSelectSection,
  onOpenSettings,
}: HeaderProps) {
  const copy = UI_COPY[uiLanguage];
  const isBn = uiLanguage === 'bn';

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#06070B]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-4 sm:gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectSection('voice');
          }}
          aria-label={copy.nav.homeAria}
          className="inline-flex items-center whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
        >
          <TokiLogo size="sm" surface="dark" />
        </a>

        {/* Zone 2: Clean single-line navigation links on desktop */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-5 text-[13px] font-medium"
        >
          <button
            type="button"
            onClick={() => onSelectSection('voice')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'voice'
                ? 'text-white'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            {copy.nav.studio}
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('companion')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'companion'
                ? 'text-[#A78BFA]'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBn ? 'কম্প্যানিয়ন' : 'Companion'}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('games')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'games'
                ? 'text-[#F472B6]'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBn ? 'গেমস' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('rooms')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'rooms'
                ? 'text-[#34D399]'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBn ? 'রুমস' : 'Rooms'}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('news')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'news'
                ? 'text-white'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            {copy.nav.news}
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('web')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'web'
                ? 'text-[#7C8CFF]'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.nav.web}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('connect')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'connect'
                ? 'text-[#7C8CFF]'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.nav.messages}</span>
            {connectUnreadCount > 0 && (
              <span className="inline-flex min-w-[18px] items-center justify-center rounded bg-[#7C8CFF] px-1 text-[10px] font-bold text-[#FFFFFF] tabular-nums">
                {connectUnreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('whatsapp')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'whatsapp'
                ? 'text-[#25D366]'
                : 'text-[#9AA6BE] hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBn ? 'হোয়াটসঅ্যাপ' : 'WhatsApp'}</span>
          </button>
        </nav>

        {/* Zone 3: Language switcher + Settings action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={copy.nav.switchLangAria}
            title={copy.nav.switchLangAria}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D111C] px-3 text-xs font-semibold text-white/90 transition-colors hover:border-[#7C8CFF]/50 hover:text-[#7C8CFF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Languages className="h-3.5 w-3.5 text-[#7C8CFF]" aria-hidden="true" />
            <span>{copy.nav.switchLangLabel}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={copy.nav.openSettingsAria}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#0D111C] px-3 text-xs font-medium text-white transition-colors hover:border-[#7C8CFF]/50 hover:text-[#7C8CFF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{copy.nav.settings}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
