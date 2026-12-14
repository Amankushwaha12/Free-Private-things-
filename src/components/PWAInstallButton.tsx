import {Download, Share, X} from 'lucide-react';
import {useState} from 'react';
import {usePWAInstall} from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'inline' | 'footer';
}

export function PWAInstallButton({variant = 'inline'}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'footer'
            ? 'inline-flex items-center gap-1.5 font-semibold text-[#2563EB] underline-offset-4 transition-colors hover:underline dark:text-[#60A5FA] whitespace-nowrap cursor-pointer'
            : 'inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] underline-offset-4 transition-colors hover:underline dark:text-[#60A5FA] whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Install offline app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'footer'
              ? 'inline-flex items-center gap-1.5 font-semibold text-[#2563EB] underline-offset-4 transition-colors hover:underline dark:text-[#60A5FA] whitespace-nowrap cursor-pointer'
              : 'inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] underline-offset-4 transition-colors hover:underline dark:text-[#60A5FA] whitespace-nowrap cursor-pointer'
          }
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="text-base font-bold text-[var(--text-primary)]"
                >
                  Install QuickPDFTools on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[var(--text-secondary)] list-decimal pl-5">
                <li>
                  Tap the{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                    <Share className="h-3.5 w-3.5" aria-hidden="true" />
                    Share
                  </span>{' '}
                  button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Add to Home Screen
                  </strong>
                  .
                </li>
                <li>
                  Launch QuickPDFTools anytime — all 28 tools work completely
                  offline.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-10 w-full rounded-xl bg-[#2563EB] text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
