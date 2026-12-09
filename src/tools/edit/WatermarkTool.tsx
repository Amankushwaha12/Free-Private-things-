import {Stamp, Upload} from 'lucide-react';
import {degrees, PDFDocument, StandardFonts} from 'pdf-lib';
import type {PDFFont, PDFImage, PDFPage} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import type {ChangeEvent} from 'react';
import {DropZone} from '../../components/DropZone';
import {PdfThumbnail} from '../../components/PdfThumbnail';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {convertImageFileForPdf} from '../../lib/canvasHelpers';
import {
  checkAborted,
  hexToPdfRgb,
  loadPdfLibDocument,
  parsePageRange,
  pdfBytesToBlob,
  withFileSuffix,
  yieldToMain,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

type WatermarkKind = 'text' | 'image';
type WatermarkPos =
  | 'center'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'tiled';
type LayerMode = 'over' | 'under';
type FontChoice = 'HelveticaBold' | 'TimesRomanBold' | 'CourierBold';

export function WatermarkTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [kind, setKind] = useState<WatermarkKind>('text');
  const [text, setText] = useState('CONFIDENTIAL');
  const [fontChoice, setFontChoice] = useState<FontChoice>('HelveticaBold');
  const [fontSize, setFontSize] = useState(48);
  const [color, setColor] = useState('#DC2626');
  const [opacity, setOpacity] = useState(0.28);
  const [rotation, setRotation] = useState(45);
  const [position, setPosition] = useState<WatermarkPos>('center');
  const [layer, setLayer] = useState<LayerMode>('over');
  const [pageRange, setPageRange] = useState('');
  const [imageScale, setImageScale] = useState(0.35);

  const [imgFile, setImgFile] = useState<File | null>(null);
  const [imgPreview, setImgPreview] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (imgPreview) URL.revokeObjectURL(imgPreview);
    };
  }, [imgPreview]);

  const handleImgSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (imgPreview) URL.revokeObjectURL(imgPreview);
    setImgFile(f);
    setImgPreview(URL.createObjectURL(f));
  };

  const drawWatermarkOnPage = (
    page: PDFPage,
    font: PDFFont | null,
    embeddedImg: PDFImage | null,
  ) => {
    const {width, height} = page.getSize();
    const pdfColor = hexToPdfRgb(color);
    const rad = (rotation * Math.PI) / 180;

    if (kind === 'text' && font) {
      const tw = font.widthOfTextAtSize(text, fontSize);
      const th = fontSize;

      const drawAtCenter = (cx: number, cy: number) => {
        // Rotate around the center of the text box
        const dx = (-tw / 2) * Math.cos(rad) - (-th / 2) * Math.sin(rad);
        const dy = (-tw / 2) * Math.sin(rad) + (-th / 2) * Math.cos(rad);
        page.drawText(text, {
          x: cx + dx,
          y: cy + dy,
          size: fontSize,
          font,
          color: pdfColor,
          opacity,
          rotate: degrees(rotation),
        });
      };

      if (position === 'tiled') {
        const stepX = Math.max(140, tw + 70);
        const stepY = Math.max(110, th * 2.8);
        for (let cy = 60; cy < height + stepY; cy += stepY) {
          for (let cx = 60; cx < width + stepX; cx += stepX) {
            drawAtCenter(cx, cy);
          }
        }
      } else {
        const padX = Math.max(48, tw / 2 + 24);
        const padY = Math.max(48, th + 24);
        const cx =
          position === 'center'
            ? width / 2
            : position.endsWith('left')
              ? padX
              : width - padX;
        const cy =
          position === 'center'
            ? height / 2
            : position.startsWith('top')
              ? height - padY
              : padY;
        drawAtCenter(cx, cy);
      }
    } else if (kind === 'image' && embeddedImg) {
      const targetW = width * imageScale;
      const aspect = embeddedImg.height / Math.max(1, embeddedImg.width);
      const targetH = targetW * aspect;

      const drawImgCenter = (cx: number, cy: number) => {
        const dx = (-targetW / 2) * Math.cos(rad) - (-targetH / 2) * Math.sin(rad);
        const dy = (-targetW / 2) * Math.sin(rad) + (-targetH / 2) * Math.cos(rad);
        page.drawImage(embeddedImg, {
          x: cx + dx,
          y: cy + dy,
          width: targetW,
          height: targetH,
          opacity,
          rotate: degrees(rotation),
        });
      };

      if (position === 'tiled') {
        const stepX = Math.max(120, targetW + 50);
        const stepY = Math.max(120, targetH + 50);
        for (let cy = targetH / 2 + 20; cy < height + stepY; cy += stepY) {
          for (let cx = targetW / 2 + 20; cx < width + stepX; cx += stepX) {
            drawImgCenter(cx, cy);
          }
        }
      } else {
        const cx =
          position === 'center'
            ? width / 2
            : position.endsWith('left')
              ? targetW / 2 + 28
              : width - targetW / 2 - 28;
        const cy =
          position === 'center'
            ? height / 2
            : position.startsWith('top')
              ? height - targetH / 2 - 28
              : targetH / 2 + 28;
        drawImgCenter(cx, cy);
      }
    }
  };

  const handleApply = async () => {
    if (!pdf.file || !pdf.meta) return;
    if (kind === 'text' && !text.trim()) {
      pdf.setError('Enter watermark text.');
      return;
    }
    if (kind === 'image' && !imgFile) {
      pdf.setError('Upload a watermark image first.');
      return;
    }

    const parsed = parsePageRange(pageRange, pdf.meta.pageCount, {
      allowEmptyAsAll: true,
    });
    if (parsed.error) {
      pdf.setError(parsed.error);
      return;
    }
    const targetSet = new Set(parsed.pages);
    if (targetSet.size === 0) {
      pdf.setError('No pages matched your range.');
      return;
    }

    const file = pdf.file;
    const totalPages = pdf.meta.pageCount;

    const res = await pdf.startTask(async (signal, update) => {
      update(8, 'Loading source PDF...');
      const srcDoc = await loadPdfLibDocument(file);
      checkAborted(signal);

      let imgData: {bytes: Uint8Array; format: 'jpeg' | 'png'} | null = null;
      if (kind === 'image' && imgFile) {
        update(14, 'Preparing watermark image...');
        const converted = await convertImageFileForPdf(imgFile, {format: 'png'});
        imgData = {bytes: converted.bytes, format: converted.format};
      }

      const fontKey =
        fontChoice === 'TimesRomanBold'
          ? StandardFonts.TimesRomanBold
          : fontChoice === 'CourierBold'
            ? StandardFonts.CourierBold
            : StandardFonts.HelveticaBold;

      if (layer === 'over') {
        const font = kind === 'text' ? await srcDoc.embedFont(fontKey) : null;
        const embeddedImg =
          imgData
            ? imgData.format === 'png'
              ? await srcDoc.embedPng(imgData.bytes)
              : await srcDoc.embedJpg(imgData.bytes)
            : null;
        const pages = srcDoc.getPages();
        for (let i = 0; i < pages.length; i++) {
          checkAborted(signal);
          if (targetSet.has(i + 1)) {
            drawWatermarkOnPage(pages[i], font, embeddedImg);
          }
          if (i % 10 === 0) {
            update(
              18 + Math.round(((i + 1) / totalPages) * 74),
              `Watermarking page ${i + 1} of ${totalPages}...`,
            );
            await yieldToMain();
          }
        }
        update(94, 'Saving watermarked PDF...');
        const bytes = await srcDoc.save();
        const blob = pdfBytesToBlob(bytes);
        return {
          blob,
          fileName: withFileSuffix(file.name, '_watermarked', '.pdf'),
          mimeType: 'application/pdf',
          size: blob.size,
          summary: `Applied ${kind} watermark over content on ${targetSet.size} pages.`,
        };
      }

      // Layer === 'under': draw watermark first on fresh page, then stamp original vector page on top
      const outDoc = await PDFDocument.create();
      const font = kind === 'text' ? await outDoc.embedFont(fontKey) : null;
      const embeddedImg =
        imgData
          ? imgData.format === 'png'
            ? await outDoc.embedPng(imgData.bytes)
            : await outDoc.embedJpg(imgData.bytes)
          : null;

      for (let i = 0; i < totalPages; i++) {
        checkAborted(signal);
        if (!targetSet.has(i + 1)) {
          const [copied] = await outDoc.copyPages(srcDoc, [i]);
          outDoc.addPage(copied);
        } else {
          const srcPage = srcDoc.getPage(i);
          const {width, height} = srcPage.getSize();
          const newPage = outDoc.addPage([width, height]);
          drawWatermarkOnPage(newPage, font, embeddedImg);
          const [embeddedPage] = await outDoc.embedPdf(srcDoc, [i]);
          newPage.drawPage(embeddedPage, {x: 0, y: 0, width, height});
        }
        if (i % 6 === 0) {
          update(
            18 + Math.round(((i + 1) / totalPages) * 74),
            `Layering watermark under page ${i + 1} of ${totalPages}...`,
          );
          await yieldToMain();
        }
      }

      checkAborted(signal);
      update(94, 'Saving watermarked PDF...');
      const bytes = await outDoc.save();
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(file.name, '_watermarked', '.pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Applied ${kind} watermark under content on ${targetSet.size} pages.`,
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Watermark"
      description="Add customizable text or image watermarks with opacity, rotation, tiling, page range, and over/under content placement."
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
          label={pdf.loading ? 'Reading PDF...' : 'Select a PDF to watermark'}
          disabled={pdf.loading}
          onFiles={(files) => files[0] && pdf.loadFile(files[0])}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Live preview */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <p className="mb-3 text-xs font-semibold text-[#526071] dark:text-[#9CA3AF]">
                  Watermark preview (Page 1 · {layer === 'over' ? 'Over content' : 'Under content'})
                </p>
                <div className="relative mx-auto max-w-[400px] overflow-hidden rounded-lg border border-[#E4E7EC] bg-white dark:border-[#253143]">
                  <PdfThumbnail doc={pdf.doc} pageNumber={1} width={400} />
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    {position === 'tiled' ? (
                      <div className="grid h-full w-full grid-cols-2 place-items-center gap-6 p-4">
                        {[0, 1, 2, 3, 4, 5].map((cell) => (
                          <div
                            key={cell}
                            style={{
                              opacity,
                              transform: `rotate(${-rotation}deg)`,
                            }}
                          >
                            {kind === 'text' ? (
                              <span
                                className="font-bold whitespace-nowrap"
                                style={{
                                  color,
                                  fontSize: Math.max(12, Math.round(fontSize * 0.45)),
                                }}
                              >
                                {text}
                              </span>
                            ) : imgPreview ? (
                              <img
                                src={imgPreview}
                                alt=""
                                style={{width: `${Math.round(imageScale * 220)}px`}}
                              />
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div
                        className={`absolute flex items-center justify-center ${
                          position === 'center'
                            ? 'inset-0'
                            : position === 'top-left'
                              ? 'left-6 top-6'
                              : position === 'top-right'
                                ? 'right-6 top-6'
                                : position === 'bottom-left'
                                  ? 'bottom-6 left-6'
                                  : 'bottom-6 right-6'
                        }`}
                      >
                        <div
                          style={{
                            opacity,
                            transform: `rotate(${-rotation}deg)`,
                          }}
                        >
                          {kind === 'text' ? (
                            <span
                              className="font-bold whitespace-nowrap"
                              style={{
                                color,
                                fontSize: Math.max(14, Math.round(fontSize * 0.58)),
                              }}
                            >
                              {text}
                            </span>
                          ) : imgPreview ? (
                            <img
                              src={imgPreview}
                              alt=""
                              style={{width: `${Math.round(imageScale * 340)}px`}}
                            />
                          ) : null}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Settings */}
            <aside className="lg:col-span-5">
              <div className="space-y-4 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] p-1 dark:border-[#253143] dark:bg-[#0B0F17]">
                  <button
                    type="button"
                    onClick={() => setKind('text')}
                    className={`h-8 rounded-md text-xs font-semibold cursor-pointer ${
                      kind === 'text'
                        ? 'bg-[#FFFFFF] text-[#111827] shadow-xs dark:bg-[#1C2536] dark:text-[#F3F4F6]'
                        : 'text-[#526071] dark:text-[#9CA3AF]'
                    }`}
                  >
                    Text watermark
                  </button>
                  <button
                    type="button"
                    onClick={() => setKind('image')}
                    className={`h-8 rounded-md text-xs font-semibold cursor-pointer ${
                      kind === 'image'
                        ? 'bg-[#FFFFFF] text-[#111827] shadow-xs dark:bg-[#1C2536] dark:text-[#F3F4F6]'
                        : 'text-[#526071] dark:text-[#9CA3AF]'
                    }`}
                  >
                    Image watermark
                  </button>
                </div>

                {kind === 'text' ? (
                  <>
                    <div>
                      <label htmlFor="wm-text" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        Watermark text
                      </label>
                      <input
                        id="wm-text"
                        type="text"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label htmlFor="wm-font" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          Font
                        </label>
                        <select
                          id="wm-font"
                          value={fontChoice}
                          onChange={(e) => setFontChoice(e.target.value as FontChoice)}
                          className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2 text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                        >
                          <option value="HelveticaBold">Sans</option>
                          <option value="TimesRomanBold">Serif</option>
                          <option value="CourierBold">Mono</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="wm-size" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          Size (pt)
                        </label>
                        <input
                          id="wm-size"
                          type="number"
                          min={10}
                          max={160}
                          value={fontSize}
                          onChange={(e) => setFontSize(Math.max(10, Math.min(160, Number(e.target.value) || 48)))}
                          className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                        />
                      </div>
                      <div>
                        <label htmlFor="wm-color" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          Color
                        </label>
                        <input
                          id="wm-color"
                          type="color"
                          value={color}
                          onChange={(e) => setColor(e.target.value)}
                          className="mt-1.5 h-9 w-full cursor-pointer rounded-lg border border-[#CBD5E1] bg-transparent p-0.5 dark:border-[#253143]"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => imgInputRef.current?.click()}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8F9FA] text-xs font-semibold text-[#111827] hover:border-[#254EDB] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6] cursor-pointer"
                    >
                      <Upload className="h-4 w-4" />
                      <span>{imgFile ? imgFile.name : 'Choose watermark image (PNG/JPG)'}</span>
                    </button>
                    <input
                      ref={imgInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImgSelect}
                      className="sr-only"
                    />
                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-[#111827] dark:text-[#F3F4F6]">Width scale</span>
                        <span className="font-mono tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                          {Math.round(imageScale * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={85}
                        value={Math.round(imageScale * 100)}
                        onChange={(e) => setImageScale(Number(e.target.value) / 100)}
                        className="mt-1 w-full accent-[#254EDB]"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[#111827] dark:text-[#F3F4F6]">Opacity</span>
                      <span className="font-mono tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                        {Math.round(opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={Math.round(opacity * 100)}
                      onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                      className="mt-1.5 w-full accent-[#254EDB]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[#111827] dark:text-[#F3F4F6]">Rotation</span>
                      <span className="font-mono tabular-nums text-[#526071] dark:text-[#9CA3AF]">
                        {rotation}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      value={rotation}
                      onChange={(e) => setRotation(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#254EDB]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Placement
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        {id: 'center', label: 'Center'},
                        {id: 'tiled', label: 'Tiled'},
                        {id: 'top-left', label: 'Top Left'},
                        {id: 'top-right', label: 'Top Right'},
                        {id: 'bottom-left', label: 'Bottom Left'},
                        {id: 'bottom-right', label: 'Bottom Right'},
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPosition(p.id)}
                        className={`h-8 rounded-lg border text-xs font-medium cursor-pointer ${
                          position === p.id
                            ? 'border-[#254EDB] bg-[#254EDB] text-white dark:border-[#4F75FF] dark:bg-[#4F75FF]'
                            : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Layer order
                    </label>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLayer('over')}
                        className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                          layer === 'over'
                            ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                            : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                        }`}
                      >
                        Over
                      </button>
                      <button
                        type="button"
                        onClick={() => setLayer('under')}
                        className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                          layer === 'under'
                            ? 'border-[#254EDB] bg-[#254EDB]/[0.08] text-[#254EDB] dark:border-[#6B8CFF] dark:text-[#6B8CFF]'
                            : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                        }`}
                      >
                        Under
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="wm-range" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Page range
                    </label>
                    <input
                      id="wm-range"
                      type="text"
                      value={pageRange}
                      onChange={(e) => setPageRange(e.target.value)}
                      placeholder={`All (1-${pdf.meta.pageCount})`}
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-2.5 font-mono text-xs text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={pdf.progress.active}
                  onClick={handleApply}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
                >
                  <Stamp className="h-4 w-4" aria-hidden="true" />
                  <span>Apply watermark</span>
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
