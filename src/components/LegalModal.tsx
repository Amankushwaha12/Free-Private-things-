import {Check, Copy, Download, Scale, ShieldCheck, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  buildThirdPartyNoticesText,
  FULL_LICENSE_TEXTS,
  LEGAL_COPYRIGHT_OWNER,
  THIRD_PARTY_PACKAGES,
} from '../lib/legalNotices';
import type {NoticeGroup} from '../lib/legalNotices';

interface LegalModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUP_SECTIONS: Array<{id: NoticeGroup; title: string; subtitle: string}> = [
  {
    id: 'runtime',
    title: 'Bundled Runtime Libraries',
    subtitle: 'Core open-source libraries embedded in this standalone file.',
  },
  {
    id: 'font',
    title: 'Bundled Fonts (SIL OFL 1.1)',
    subtitle: 'Typefaces embedded locally for offline rendering and signatures.',
  },
  {
    id: 'transitive',
    title: 'Transitive Runtime Dependencies',
    subtitle: 'Helper packages bundled automatically by runtime libraries.',
  },
];

export function LegalModal({open, onClose}: LegalModalProps) {
  const [tab, setTab] = useState<'packages' | 'licenses'>('packages');
  const [copied, setCopied] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const currentYear = new Date().getFullYear();

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleDownloadNotices = () => {
    const text = buildThirdPartyNoticesText();
    const blob = new Blob([text], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'THIRD_PARTY_NOTICES.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyNotices = async () => {
    try {
      await navigator.clipboard.writeText(buildThirdPartyNoticesText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be restricted on some file:// contexts
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#1E40AF] dark:bg-[#172554] dark:text-[#93C5FD]">
              <Scale className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="legal-modal-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Legal &amp; Open Source Licences
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Embedded offline notices for standalone distribution
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close legal and open source licences"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Top Legal Summary */}
          <section
            aria-label="Legal summary"
            className="mb-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 text-xs leading-relaxed text-[var(--text-secondary)]"
          >
            <p className="font-semibold text-[var(--text-primary)]">
              Copyright &copy; {currentYear} {LEGAL_COPYRIGHT_OWNER}. All rights
              reserved.
            </p>
            <ul className="mt-2.5 space-y-1.5 list-disc pl-4">
              <li>
                All processing happens 100% locally in your browser; no files,
                text, or metadata are uploaded to or stored on any server.
              </li>
              <li>
                This software is provided &ldquo;as-is&rdquo; without warranty
                of any kind, express or implied.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text-primary)]">
                  jszip
                </strong>{' '}
                is explicitly used under the{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  MIT License
                </strong>{' '}
                (elected from its dual MIT OR GPL-3.0-or-later license).
              </li>
              <li>
                Bundled fonts are licensed under{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  SIL OFL 1.1
                </strong>{' '}
                and are not sold standalone.
              </li>
              <li>
                All workspace background patterns are original, royalty-free
                CSS/SVG geometric tiles bundled locally with no third-party
                imagery.
              </li>
            </ul>
            <div className="mt-3 inline-flex items-center gap-1.5 font-medium text-[#059669] dark:text-[#34D399]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Zero remote scripts, fonts, or network requests — all notices
                are bundled locally.
              </span>
            </div>
          </section>

          {/* View Switcher */}
          <div
            role="tablist"
            aria-label="Licence sections"
            className="mb-5 inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={tab === 'packages'}
              onClick={() => setTab('packages')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'packages'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Components &amp; Copyrights ({THIRD_PARTY_PACKAGES.length})
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={tab === 'licenses'}
              onClick={() => setTab('licenses')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'licenses'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Full Licence Texts ({FULL_LICENSE_TEXTS.length})
            </button>
          </div>

          {tab === 'packages' ? (
            <div className="space-y-6">
              {GROUP_SECTIONS.map((section) => {
                const items = THIRD_PARTY_PACKAGES.filter(
                  (p) => p.group === section.id,
                );
                return (
                  <section key={section.id}>
                    <div className="mb-2.5">
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {section.title}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {section.subtitle}
                      </p>
                    </div>
                    <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                      {items.map((pkg) => (
                        <div key={`${pkg.name}@${pkg.version}`} className="p-3.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                              {pkg.name}@{pkg.version}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-[#1D4ED8] dark:text-[#93C5FD]">
                              {pkg.license}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {pkg.copyright}
                          </p>
                          {pkg.note && (
                            <p className="mt-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {pkg.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {FULL_LICENSE_TEXTS.map((lic) => (
                <details
                  key={lic.id}
                  open={lic.id === 'MIT' || lic.id === 'Apache-2.0'}
                  className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                >
                  <summary className="flex cursor-pointer items-center justify-between gap-3 bg-[var(--bg-subtle)] px-4 py-3 text-xs font-bold text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
                    <span>{lic.title}</span>
                    <span className="font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                      {lic.id}
                    </span>
                  </summary>
                  <pre className="max-h-72 overflow-auto border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[var(--text-secondary)]">
                    {lic.text}
                  </pre>
                </details>
              ))}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadNotices}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download notices (.txt)</span>
            </button>
            <button
              type="button"
              onClick={handleCopyNotices}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#059669] dark:text-[#34D399]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy all</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
