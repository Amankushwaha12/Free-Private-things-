import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '../lib/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs font-semibold text-[#92400E] shadow-lg dark:border-[#92400E] dark:bg-[#451A03] dark:text-[#FDE68A]"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Offline mode — all 28 PDF tools work locally</span>
    </div>
  );
}
