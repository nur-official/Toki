import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, Volume2, X } from 'lucide-react';
import type { GlobalMessageNotification } from '../types/connectBridge';
import type { UiLanguage } from '../utils/i18n';

interface MessageNotificationPopupProps {
  notification: GlobalMessageNotification | null;
  uiLanguage: UiLanguage;
  onOpenAndListen: (notif: GlobalMessageNotification) => void;
  onDismiss: () => void;
}

export function MessageNotificationPopup({
  notification,
  uiLanguage,
  onOpenAndListen,
  onDismiss,
}: MessageNotificationPopupProps) {
  const isEn = uiLanguage === 'en';

  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed inset-x-3 top-3 z-50 flex justify-center sm:left-auto sm:right-5 sm:top-5 sm:w-[400px] sm:justify-end"
    >
      <AnimatePresence>
        {notification && (
          <motion.div
            key={notification.id}
            role="alert"
            initial={{ opacity: 0, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="pointer-events-auto relative w-full overflow-hidden rounded-2xl border border-[#7C8CFF]/55 bg-[#0D111A]/96 shadow-[0_18px_50px_rgba(0,0,0,0.65),0_0_28px_rgba(52, 211, 153,0.22)] backdrop-blur-xl"
          >
            <div className="flex items-start gap-3 p-4">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7C8CFF]/18 text-[#7C8CFF] border border-[#7C8CFF]/35">
                <BellRing className="h-5 w-5 animate-bounce" aria-hidden="true" />
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-[#7C8CFF] shadow-[0_0_10px_#7C8CFF]"
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-sm font-bold text-white">
                    {isEn
                      ? `${notification.senderName} sent a message`
                      : `${notification.senderName} মেসেজ পাঠিয়েছেন`}
                  </p>
                  <button
                    type="button"
                    onClick={onDismiss}
                    aria-label={isEn ? 'Dismiss notification' : 'নোটিফিকেশন বন্ধ করুন'}
                    className="-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9AA6BE] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/85">
                  “{notification.body}”
                </p>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAndListen(notification)}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3.5 text-xs font-bold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEn ? 'Open & Listen' : 'খোলো ও শোনো'}
                  </button>
                </div>
              </div>
            </div>

            {/* Subtle countdown bar */}
            <motion.div
              key={`${notification.id}-bar`}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 25, ease: 'linear' }}
              className="h-1 origin-left bg-gradient-to-r from-[#7C8CFF] to-[#A78BFA]"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
