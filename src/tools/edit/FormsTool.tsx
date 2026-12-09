import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FormInput,
  Save,
  Trash2,
} from 'lucide-react';
import {
  PDFCheckBox,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import type {PointerEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {renderPdfPageToCanvas} from '../../lib/pdfjs';
import {
  checkAborted,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

interface DetectedField {
  name: string;
  kind: 'text' | 'checkbox' | 'radio' | 'dropdown';
  value: string | boolean;
  options?: string[];
}

interface AddedField {
  id: string;
  name: string;
  kind: 'text' | 'checkbox';
  page: number;
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  initialText: string;
  initialChecked: boolean;
}

export function FormsTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [fields, setFields] = useState<DetectedField[]>([]);
  const [addedFields, setAddedFields] = useState<AddedField[]>([]);
  const [flatten, setFlatten] = useState(false);
  const [pageNum, setPageNum] = useState(1);
  const [placeMode, setPlaceMode] = useState<null | 'text' | 'checkbox'>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const handleLoad = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setFields([]);
    setAddedFields([]);
    setPageNum(1);
    setPlaceMode(null);
    await pdf.loadFile(f);

    try {
      const libDoc = await loadPdfLibDocument(f);
      const form = libDoc.getForm();
      const rawFields = form.getFields();
      const parsed: DetectedField[] = [];

      for (const field of rawFields) {
        const name = field.getName();
        if (field instanceof PDFTextField) {
          parsed.push({
            name,
            kind: 'text',
            value: field.getText() ?? '',
          });
        } else if (field instanceof PDFCheckBox) {
          parsed.push({
            name,
            kind: 'checkbox',
            value: field.isChecked(),
          });
        } else if (field instanceof PDFRadioGroup) {
          parsed.push({
            name,
            kind: 'radio',
            value: field.getSelected() ?? '',
            options: field.getOptions(),
          });
        } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
          const sel = field.getSelected();
          parsed.push({
            name,
            kind: 'dropdown',
            value: sel[0] ?? '',
            options: field.getOptions(),
          });
        }
      }
      setFields(parsed);
    } catch {
      // Document loaded without AcroForm dictionary
      setFields([]);
    }
  };

  useEffect(() => {
    if (!pdf.doc) return;
    let cancelled = false;
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const page = await pdf.doc!.getPage(pageNum);
        const vp = page.getViewport({scale: 1});
        const scale = Math.min(1.4, 680 / Math.max(1, vp.width));
        page.cleanup();
        if (!cancelled) {
          await renderPdfPageToCanvas(pdf.doc!, pageNum, canvas, scale);
        }
      } catch {
        // Ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf.doc, pageNum]);

  const onStageClick = (e: PointerEvent<HTMLDivElement>) => {
    if (!placeMode || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = Math.min(0.85, Math.max(0.02, (e.clientX - rect.left) / rect.width));
    const y = Math.min(0.92, Math.max(0.02, (e.clientY - rect.top) / rect.height));
    const idx = addedFields.length + 1;

    setAddedFields((prev) => [
      ...prev,
      {
        id: `newfield-${Date.now()}-${idx}`,
        name: placeMode === 'text' ? `text_field_${idx}` : `checkbox_${idx}`,
        kind: placeMode,
        page: pageNum,
        x,
        y,
        w: placeMode === 'text' ? 0.28 : 0.038,
        h: placeMode === 'text' ? 0.042 : 0.032,
        initialText: '',
        initialChecked: false,
      },
    ]);
    setPlaceMode(null);
  };

  const handleSave = async () => {
    if (!pdf.file) return;
    const file = pdf.file;

    const res = await pdf.startTask(async (signal, update) => {
      update(12, 'Loading PDF form...');
      const doc = await loadPdfLibDocument(file);
      checkAborted(signal);

      const form = doc.getForm();
      const pages = doc.getPages();

      // Update existing fields
      update(35, 'Filling existing AcroForm fields...');
      for (const f of fields) {
        try {
          if (f.kind === 'text') {
            form.getTextField(f.name).setText(String(f.value));
          } else if (f.kind === 'checkbox') {
            const cb = form.getCheckBox(f.name);
            if (f.value) cb.check();
            else cb.uncheck();
          } else if (f.kind === 'radio' && f.value) {
            form.getRadioGroup(f.name).select(String(f.value));
          } else if (f.kind === 'dropdown' && f.value) {
            form.getDropdown(f.name).select(String(f.value));
          }
        } catch {
          // Skip incompatible field encodings safely
        }
      }

      // Add newly created fields
      update(62, 'Adding new form fields...');
      for (const nf of addedFields) {
        const page = pages[nf.page - 1];
        if (!page) continue;
        const {width: pw, height: ph} = page.getSize();
        const x = nf.x * pw;
        const w = nf.w * pw;
        const h = nf.h * ph;
        const y = ph - (nf.y + nf.h) * ph;
        const uniqueName = nf.name.trim() || `field_${nf.id}`;

        if (nf.kind === 'text') {
          const tf = form.createTextField(uniqueName);
          if (nf.initialText) tf.setText(nf.initialText);
          tf.addToPage(page, {x, y, width: w, height: h});
        } else {
          const cb = form.createCheckBox(uniqueName);
          cb.addToPage(page, {x, y, width: Math.max(12, w), height: Math.max(12, h)});
          if (nf.initialChecked) cb.check();
        }
      }

      if (flatten) {
        update(82, 'Flattening form fields into static page content...');
        form.flatten();
      }

      checkAborted(signal);
      update(92, 'Saving PDF...');
      const bytes = await doc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(
          file.name,
          flatten ? '_form_flattened' : '_form_filled',
          '.pdf',
        ),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Saved ${fields.length} filled and ${addedFields.length} newly added form fields${flatten ? ' (flattened)' : ''}.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  const pageAddedFields = addedFields.filter((f) => f.page === pageNum);

  return (
    <ToolWorkspace
      title="PDF Forms"
      description="Detect and fill AcroForm fields (text, checkboxes, radios, dropdowns), add new fields directly on pages, and optionally flatten."
      onBack={onBack}
      error={pdf.error}
      onDismissError={() => pdf.setError(null)}
      pdfMeta={pdf.meta}
      onResetFile={() => {
        setFields([]);
        setAddedFields([]);
        pdf.reset();
      }}
    >
      {pdf.result ? (
        <ResultPanel
          result={pdf.result}
          onProcessAnother={() => {
            setFields([]);
            setAddedFields([]);
            pdf.reset();
          }}
          onBack={onBack}
        />
      ) : !pdf.doc || !pdf.meta ? (
        <DropZone
          label={pdf.loading ? 'Scanning PDF form fields...' : 'Select a PDF form'}
          disabled={pdf.loading}
          onFiles={handleLoad}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Page preview with add-field placement */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPlaceMode((m) => (m === 'text' ? null : 'text'))
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                        placeMode === 'text'
                          ? 'border-[#254EDB] bg-[#254EDB] text-white'
                          : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                      }`}
                    >
                      <FormInput className="h-3.5 w-3.5" />
                      <span>Add text field</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPlaceMode((m) => (m === 'checkbox' ? null : 'checkbox'))
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                        placeMode === 'checkbox'
                          ? 'border-[#254EDB] bg-[#254EDB] text-white'
                          : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                      }`}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      <span>Add checkbox</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pageNum <= 1}
                      onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="font-mono text-xs tabular-nums">
                      {pageNum} / {pdf.meta.pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={pageNum >= pdf.meta.pageCount}
                      onClick={() =>
                        setPageNum((p) => Math.min(pdf.meta!.pageCount, p + 1))
                      }
                      aria-label="Next page"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7EC] disabled:opacity-30 dark:border-[#253143] cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {placeMode && (
                  <p className="mb-2 text-xs font-medium text-[#254EDB] dark:text-[#6B8CFF]">
                    Click anywhere on the page below to place a new {placeMode === 'text' ? 'text field' : 'checkbox'}.
                  </p>
                )}

                <div className="flex justify-center overflow-auto rounded-lg bg-[#E2E8F0]/60 p-3 dark:bg-[#0B0F17]">
                  <div
                    ref={stageRef}
                    onPointerDown={onStageClick}
                    className={`relative inline-block shadow-sm ${
                      placeMode ? 'cursor-crosshair' : ''
                    }`}
                  >
                    <canvas ref={canvasRef} className="block max-w-full" />
                    {pageAddedFields.map((nf) => (
                      <div
                        key={nf.id}
                        className="absolute flex items-center justify-center border-2 border-[#254EDB] bg-[#254EDB]/15 text-[10px] font-mono text-[#1E3A8A]"
                        style={{
                          left: `${nf.x * 100}%`,
                          top: `${nf.y * 100}%`,
                          width: `${nf.w * 100}%`,
                          height: `${nf.h * 100}%`,
                        }}
                      >
                        {nf.kind === 'checkbox'
                          ? nf.initialChecked
                            ? '✓'
                            : '☐'
                          : nf.initialText || nf.name}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Form fields panel */}
            <aside className="lg:col-span-5">
              <div className="space-y-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Detected AcroForm fields ({fields.length})
                  </h2>
                  {fields.length === 0 ? (
                    <p className="mt-1.5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                      No existing AcroForm fields were detected in this PDF. You can add new text fields or checkboxes on the page preview.
                    </p>
                  ) : (
                    <div className="mt-3 max-h-[340px] space-y-3 overflow-y-auto pr-1">
                      {fields.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] p-3 dark:border-[#253143] dark:bg-[#0B0F17]"
                        >
                          <label className="block font-mono text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
                            {f.name}
                          </label>
                          {f.kind === 'text' && (
                            <input
                              type="text"
                              value={String(f.value)}
                              onChange={(e) =>
                                setFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? {...item, value: e.target.value} : item,
                                  ),
                                )
                              }
                              className="mt-1.5 h-9 w-full rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-xs text-[#111827] dark:border-[#253143] dark:bg-[#131A26] dark:text-[#F3F4F6]"
                            />
                          )}
                          {f.kind === 'checkbox' && (
                            <label className="mt-1.5 flex items-center gap-2 text-xs text-[#526071] dark:text-[#9CA3AF] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(f.value)}
                                onChange={(e) =>
                                  setFields((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {...item, value: e.target.checked}
                                        : item,
                                    ),
                                  )
                                }
                                className="h-4 w-4 accent-[#254EDB]"
                              />
                              <span>Checked</span>
                            </label>
                          )}
                          {(f.kind === 'radio' || f.kind === 'dropdown') && (
                            <select
                              value={String(f.value)}
                              onChange={(e) =>
                                setFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? {...item, value: e.target.value} : item,
                                  ),
                                )
                              }
                              className="mt-1.5 h-9 w-full rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-2 text-xs text-[#111827] dark:border-[#253143] dark:bg-[#131A26] dark:text-[#F3F4F6]"
                            >
                              <option value="">— Select —</option>
                              {(f.options ?? []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {addedFields.length > 0 && (
                  <div className="border-t border-[#E4E7EC] pt-4 dark:border-[#1F2937]">
                    <h3 className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Added fields ({addedFields.length})
                    </h3>
                    <div className="mt-2 max-h-48 space-y-2 overflow-y-auto">
                      {addedFields.map((nf) => (
                        <div
                          key={nf.id}
                          className="flex flex-col gap-1.5 rounded-lg border border-[#E4E7EC] p-2.5 text-xs dark:border-[#253143]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={nf.name}
                              onChange={(e) =>
                                setAddedFields((prev) =>
                                  prev.map((item) =>
                                    item.id === nf.id
                                      ? {...item, name: e.target.value}
                                      : item,
                                  ),
                                )
                              }
                              className="h-7 flex-1 rounded border border-[#CBD5E1] bg-[#F8F9FA] px-2 font-mono text-xs dark:border-[#253143] dark:bg-[#0B0F17]"
                            />
                            <span className="font-mono text-[11px] text-[#64748B]">
                              p.{nf.page}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setAddedFields((prev) =>
                                  prev.filter((item) => item.id !== nf.id),
                                )
                              }
                              aria-label="Delete added field"
                              className="text-[#526071] hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {nf.kind === 'text' ? (
                            <input
                              type="text"
                              value={nf.initialText}
                              placeholder="Initial value (optional)"
                              onChange={(e) =>
                                setAddedFields((prev) =>
                                  prev.map((item) =>
                                    item.id === nf.id
                                      ? {...item, initialText: e.target.value}
                                      : item,
                                  ),
                                )
                              }
                              className="h-7 rounded border border-[#CBD5E1] bg-[#FFFFFF] px-2 text-xs dark:border-[#253143] dark:bg-[#131A26]"
                            />
                          ) : (
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={nf.initialChecked}
                                onChange={(e) =>
                                  setAddedFields((prev) =>
                                    prev.map((item) =>
                                      item.id === nf.id
                                        ? {...item, initialChecked: e.target.checked}
                                        : item,
                                    ),
                                  )
                                }
                                className="h-3.5 w-3.5 accent-[#254EDB]"
                              />
                              <span className="text-[#526071] dark:text-[#9CA3AF]">
                                Checked by default
                              </span>
                            </label>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-[#E4E7EC] pt-4 dark:border-[#1F2937]">
                  <label className="flex items-start gap-2.5 text-xs text-[#111827] dark:text-[#F3F4F6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flatten}
                      onChange={(e) => setFlatten(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#254EDB]"
                    />
                    <span>
                      <strong className="font-semibold">Flatten form fields</strong>
                      <span className="block text-[#526071] dark:text-[#9CA3AF]">
                        Bake filled values into permanent page content so fields can no longer be edited.
                      </span>
                    </span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={handleSave}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Save PDF form</span>
                </button>
              </div>
            </aside>
          </div>

          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />
        </div>
      )}
    </ToolWorkspace>
  );
}
