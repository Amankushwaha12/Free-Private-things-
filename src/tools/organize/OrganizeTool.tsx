import {
  ArrowLeft,
  ArrowRight,
  Copy,
  RotateCw,
  Save,
  Trash2,
} from 'lucide-react';
import {degrees, PDFDocument} from 'pdf-lib';
import {useEffect, useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  checkAborted,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

interface PageSlot {
  uid: string;
  sourcePage: number; // 1-based original page number
  rotation: number; // 0, 90, 180, 270
}

export function OrganizeTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [slots, setSlots] = useState<PageSlot[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  useEffect(() => {
    if (pdf.meta) {
      setSlots(
        Array.from({length: pdf.meta.pageCount}, (_, i) => ({
          uid: `slot-${i + 1}-${Date.now()}`,
          sourcePage: i + 1,
          rotation: 0,
        })),
      );
    } else {
      setSlots([]);
    }
  }, [pdf.meta]);

  const moveSlot = (from: number, to: number) => {
    if (to < 0 || to >= slots.length || from === to) return;
    setSlots((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const rotateSlot = (uid: string) => {
    setSlots((prev) =>
      prev.map((s) =>
        s.uid === uid ? {...s, rotation: (s.rotation + 90) % 360} : s,
      ),
    );
  };

  const duplicateSlot = (idx: number) => {
    setSlots((prev) => {
      const orig = prev[idx];
      const clone: PageSlot = {
        ...orig,
        uid: `dup-${orig.sourcePage}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
  };

  const deleteSlot = (uid: string) => {
    if (slots.length <= 1) {
      pdf.setError('A PDF must keep at least one page.');
      return;
    }
    setSlots((prev) => prev.filter((s) => s.uid !== uid));
  };

  const resetOrder = () => {
    if (!pdf.meta) return;
    setSlots(
      Array.from({length: pdf.meta.pageCount}, (_, i) => ({
        uid: `reset-${i + 1}-${Date.now()}`,
        sourcePage: i + 1,
        rotation: 0,
      })),
    );
  };

  const handleSave = async () => {
    if (!pdf.file || slots.length === 0) return;
    const file = pdf.file;
    const currentSlots = [...slots];

    const res = await pdf.startTask(async (signal, update) => {
      update(8, 'Loading original PDF...');
      const srcDoc = await loadPdfLibDocument(file);
      checkAborted(signal);

      const outDoc = await PDFDocument.create();
      for (let i = 0; i < currentSlots.length; i++) {
        checkAborted(signal);
        const slot = currentSlots[i];
        const [copied] = await outDoc.copyPages(srcDoc, [slot.sourcePage - 1]);
        if (slot.rotation !== 0) {
          const existing = copied.getRotation().angle;
          copied.setRotation(degrees((existing + slot.rotation) % 360));
        }
        outDoc.addPage(copied);
        if (i % 6 === 0) {
          update(
            12 + Math.round(((i + 1) / currentSlots.length) * 80),
            `Building page ${i + 1} of ${currentSlots.length}...`,
          );
          await yieldToMain();
        }
      }

      checkAborted(signal);
      update(94, 'Saving organized PDF...');
      const bytes = await outDoc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_organized', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Saved ${currentSlots.length} organized pages.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Organize PDF"
      description="Drag thumbnails to reorder pages, rotate individual pages, duplicate them, or delete unwanted ones."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      onResetFile={pdf.reset}
    >
      {pdf.result ? (
        <ResultPanel
          result={pdf.result}
          onProcessAnother={pdf.reset}
          onBack={onBack}
        />
      ) : !pdf.doc || !pdf.meta ? (
        <DropZone
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to organize'}
          disabled={pdf.loading}
          onFiles={(files) => files[0] && pdf.loadFile(files[0])}
        />
      ) : (
        <div className="space-y-6">
          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
              {slots.length} {slots.length === 1 ? 'page' : 'pages'} in output · Drag cards to reorder
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetOrder}
                className="inline-flex h-9 items-center rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Reset changes
              </button>
              <button
                type="button"
                disabled={pdf.progress.active || slots.length === 0}
                onClick={handleSave}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#254EDB] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] dark:hover:bg-[#3B62F0] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save organized PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {slots.map((slot, idx) => (
              <div
                key={slot.uid}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIdx(idx);
                }}
                onDragLeave={() => setOverIdx(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx !== null && dragIdx !== idx) {
                    moveSlot(dragIdx, idx);
                  }
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                className={`flex flex-col rounded-xl border bg-[var(--bg-surface)] p-2.5 transition-colors cursor-grab active:cursor-grabbing ${
 overIdx === idx
 ?'border-[#254EDB] ring-2 ring-[#254EDB]/20 dark:border-[#60A5FA]'
 :'border-[var(--border-subtle)]'
 }`}
              >
                <PdfThumbnail
                  doc={pdf.doc!}
                  pageNumber={slot.sourcePage}
                  rotation={slot.rotation}
                  width={150}
                />

                <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-semibold text-[var(--text-primary)]">
                    #{idx + 1}
                  </span>
                  <span className="text-[#64748B]">
                    orig p.{slot.sourcePage}
                    {slot.rotation ? ` · ${slot.rotation}°` : ''}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-1 border-t border-[var(--border-subtle)] pt-2">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => moveSlot(idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label={`Move page ${idx + 1} left`}
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSlot(idx, idx + 1)}
                      disabled={idx === slots.length - 1}
                      aria-label={`Move page ${idx + 1} right`}
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => rotateSlot(slot.uid)}
                      aria-label={`Rotate page ${idx + 1} clockwise`}
                      title="Rotate 90°"
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[#254EDB] cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateSlot(idx)}
                      aria-label={`Duplicate page ${idx + 1}`}
                      title="Duplicate"
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[#254EDB] cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSlot(slot.uid)}
                      aria-label={`Delete page ${idx + 1}`}
                      title="Delete"
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[#FEF2F2] hover:text-[#DC2626] dark:hover:bg-[#450A0A] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />
        </div>
      )}
    </ToolWorkspace>
  );
}
