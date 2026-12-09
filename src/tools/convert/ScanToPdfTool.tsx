import {Camera, Crop, FilePlus2, Trash2, Upload, VideoOff} from 'lucide-react';
import {PDFDocument} from 'pdf-lib';
import {useEffect, useRef, useState} from 'react';
import type {ChangeEvent, PointerEvent} from 'react';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {processScanImage} from '../../lib/canvasHelpers';
import {checkAborted, pdfBytesToBlob, yieldToMain} from '../../lib/pdfUtils';
import type {OutputFile, ProgressState, ToolProps} from '../../types/tool';

type ScanFilter = 'original' | 'grayscale' | 'bw';

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ScannedPage {
  id: string;
  rawDataUrl: string;
  previewDataUrl: string;
  filter: ScanFilter;
  crop: CropRect;
}

const FULL_CROP: CropRect = {x: 0, y: 0, w: 1, h: 1};

export function ScanToPdfTool({onBack}: ToolProps) {
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OutputFile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    label: '',
  });
  const [cropping, setCropping] = useState(false);
  const [dragStart, setDragStart] = useState<{x: number; y: number} | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      abortRef.current?.abort();
    };
  }, []);

  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        'Camera capture is unavailable in this browser context. Use "Upload / Mobile Camera" instead.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: {ideal: 'environment'},
          width: {ideal: 1920},
          height: {ideal: 1080},
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch {
      setError(
        'Camera permission was denied or no camera was detected. You can still upload photos or use the mobile camera picker.',
      );
    }
  };

  const addRawDataUrl = async (rawDataUrl: string) => {
    const processed = await processScanImage(rawDataUrl, 'grayscale', FULL_CROP);
    const id = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newPage: ScannedPage = {
      id,
      rawDataUrl,
      previewDataUrl: processed.dataUrl,
      filter: 'grayscale',
      crop: FULL_CROP,
    };
    setPages((prev) => [...prev, newPage]);
    setSelectedId(id);
  };

  const captureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const rawDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    canvas.width = 0;
    canvas.height = 0;
    await addRawDataUrl(rawDataUrl);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    setError(null);
    for (const file of files) {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read photo.'));
        reader.readAsDataURL(file);
      });
      await addRawDataUrl(dataUrl);
    }
  };

  const selectedPage = pages.find((p) => p.id === selectedId) ?? pages[0] ?? null;

  const updateSelectedPage = async (
    patch: Partial<Pick<ScannedPage, 'filter' | 'crop'>>,
  ) => {
    if (!selectedPage) return;
    const nextFilter = patch.filter ?? selectedPage.filter;
    const nextCrop = patch.crop ?? selectedPage.crop;
    const processed = await processScanImage(
      selectedPage.rawDataUrl,
      nextFilter,
      nextCrop,
    );
    setPages((prev) =>
      prev.map((p) =>
        p.id === selectedPage.id
          ? {
              ...p,
              filter: nextFilter,
              crop: nextCrop,
              previewDataUrl: processed.dataUrl,
            }
          : p,
      ),
    );
  };

  const onCropPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!cropping || !previewBoxRef.current) return;
    const rect = previewBoxRef.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    setDragStart({x, y});
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCropPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!cropping || !dragStart || !previewBoxRef.current || !selectedPage) return;
    const rect = previewBoxRef.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const crop: CropRect = {
      x: Math.min(dragStart.x, x),
      y: Math.min(dragStart.y, y),
      w: Math.max(0.05, Math.abs(x - dragStart.x)),
      h: Math.max(0.05, Math.abs(y - dragStart.y)),
    };
    setPages((prev) =>
      prev.map((p) => (p.id === selectedPage.id ? {...p, crop} : p)),
    );
  };

  const onCropPointerUp = async () => {
    if (!cropping || !dragStart || !selectedPage) return;
    setDragStart(null);
    setCropping(false);
    const latest = pages.find((p) => p.id === selectedPage.id);
    if (latest) {
      await updateSelectedPage({crop: latest.crop});
    }
  };

  const handleBuildPdf = async () => {
    if (pages.length === 0) return;
    stopCamera();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setProgress({active: true, percent: 5, label: 'Building scanned PDF...'});

    try {
      const pdfDoc = await PDFDocument.create();
      for (let i = 0; i < pages.length; i++) {
        checkAborted(controller.signal);
        setProgress({
          active: true,
          percent: Math.round(((i + 1) / pages.length) * 85) + 5,
          label: `Processing scan ${i + 1} of ${pages.length}...`,
        });
        const p = pages[i];
        const processed = await processScanImage(p.rawDataUrl, p.filter, p.crop);
        const img = await pdfDoc.embedJpg(processed.bytes);
        // Fit cleanly onto A4 (portrait or landscape based on aspect)
        const isLandscape = img.width > img.height;
        const pw = isLandscape ? 841.89 : 595.28;
        const ph = isLandscape ? 595.28 : 841.89;
        const margin = 20;
        const scale = Math.min(
          (pw - margin * 2) / img.width,
          (ph - margin * 2) / img.height,
        );
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const page = pdfDoc.addPage([pw, ph]);
        page.drawImage(img, {
          x: (pw - drawW) / 2,
          y: (ph - drawH) / 2,
          width: drawW,
          height: drawH,
        });
        await yieldToMain();
      }

      checkAborted(controller.signal);
      setProgress({active: true, percent: 95, label: 'Saving PDF...'});
      const bytes = await pdfDoc.save();
      const blob = pdfBytesToBlob(bytes);
      const stamp = new Date().toISOString().slice(0, 10);
      setResult({
        blob,
        fileName: `scan_${stamp}.pdf`,
        mimeType: 'application/pdf',
        size: blob.size,
        summary: `Built ${pages.length}-page scanned PDF.`,
      });
      setProgress({active: false, percent: 100, label: ''});
    } catch (err) {
      setProgress({active: false, percent: 0, label: ''});
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Scan build cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to build scanned PDF.');
      }
    } finally {
      abortRef.current = null;
    }
  };

  const resetAll = () => {
    stopCamera();
    setPages([]);
    setSelectedId(null);
    setResult(null);
    setError(null);
  };

  return (
    <ToolWorkspace
      title="Scan to PDF"
      description="Capture document pages from your camera or upload photos, crop edges, apply Grayscale or crisp B&W filters, and compile into a PDF."
      onBack={onBack}
      error={error}
      onDismissError={() => setError(null)}
      step={result ? 3 : pages.length > 0 ? 2 : 1}
    >
      {result ? (
        <ResultPanel
          result={result}
          onProcessAnother={resetAll}
          onBack={onBack}
        />
      ) : (
        <div className="space-y-6">
          {/* Capture toolbar */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#254EDB] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] dark:bg-[#4F75FF] cursor-pointer"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Start camera</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={captureFrame}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#254EDB] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] dark:bg-[#4F75FF] cursor-pointer"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Capture page</span>
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E4E7EC] px-3.5 text-xs font-medium text-[#526071] hover:text-[#111827] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                >
                  <VideoOff className="h-4 w-4" aria-hidden="true" />
                  <span>Stop camera</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] px-4 text-xs font-semibold text-[#111827] hover:bg-[#ECEFF3] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6] cursor-pointer"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload / Mobile Camera</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              onChange={handleFileUpload}
              className="sr-only"
            />
          </div>

          {/* Live camera viewfinder */}
          {cameraActive && (
            <div className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-black dark:border-[#1F2937]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="mx-auto max-h-[420px] w-full object-contain"
              />
            </div>
          )}

          {pages.length > 0 && selectedPage && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Active scan editor */}
              <div className="lg:col-span-8">
                <div className="rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-4 dark:border-[#1F2937] dark:bg-[#131A26]">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {cropping
                        ? 'Drag across the image to set crop area'
                        : `Editing scan ${pages.findIndex((p) => p.id === selectedPage.id) + 1} of ${pages.length}`}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCropping((v) => !v)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                          cropping
                            ? 'border-[#254EDB] bg-[#254EDB] text-white'
                            : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                        }`}
                      >
                        <Crop className="h-3.5 w-3.5" />
                        <span>{cropping ? 'Drawing crop...' : 'Crop page'}</span>
                      </button>
                      {(selectedPage.crop.w < 0.99 || selectedPage.crop.h < 0.99) && (
                        <button
                          type="button"
                          onClick={() => updateSelectedPage({crop: FULL_CROP})}
                          className="h-8 rounded-lg border border-[#E4E7EC] px-2.5 text-xs text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF] cursor-pointer"
                        >
                          Reset crop
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    ref={previewBoxRef}
                    onPointerDown={onCropPointerDown}
                    onPointerMove={onCropPointerMove}
                    onPointerUp={onCropPointerUp}
                    className={`relative mx-auto inline-block max-w-full overflow-hidden rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] dark:border-[#253143] dark:bg-[#0B0F17] ${
                      cropping ? 'cursor-crosshair touch-none' : ''
                    }`}
                  >
                    <img
                      src={cropping ? selectedPage.rawDataUrl : selectedPage.previewDataUrl}
                      alt="Scanned page preview"
                      draggable={false}
                      className="block max-h-[520px] w-auto select-none"
                    />
                    {cropping && (
                      <div
                        className="pointer-events-none absolute border-2 border-[#254EDB] bg-[#254EDB]/15"
                        style={{
                          left: `${selectedPage.crop.x * 100}%`,
                          top: `${selectedPage.crop.y * 100}%`,
                          width: `${selectedPage.crop.w * 100}%`,
                          height: `${selectedPage.crop.h * 100}%`,
                        }}
                      />
                    )}
                  </div>

                  {/* Filter buttons */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-[#526071] dark:text-[#9CA3AF]">
                      Filter:
                    </span>
                    {(
                      [
                        {id: 'original', label: 'Original color'},
                        {id: 'grayscale', label: 'Grayscale'},
                        {id: 'bw', label: 'Crisp B&W'},
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateSelectedPage({filter: f.id})}
                        className={`h-8 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                          selectedPage.filter === f.id
                            ? 'border-[#254EDB] bg-[#254EDB] text-white dark:border-[#4F75FF] dark:bg-[#4F75FF]'
                            : 'border-[#E4E7EC] text-[#526071] dark:border-[#253143] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Scanned page queue & export */}
              <aside className="lg:col-span-4">
                <div className="sticky top-20 rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-5 dark:border-[#1F2937] dark:bg-[#131A26]">
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Captured pages ({pages.length})
                  </h2>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {pages.map((p, idx) => (
                      <div
                        key={p.id}
                        className={`group relative rounded-lg border-2 p-1 ${
                          p.id === selectedPage.id
                            ? 'border-[#254EDB] dark:border-[#6B8CFF]'
                            : 'border-[#E4E7EC] dark:border-[#253143]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedId(p.id)}
                          className="block w-full cursor-pointer"
                        >
                          <img
                            src={p.previewDataUrl}
                            alt={`Scan ${idx + 1}`}
                            className="aspect-[3/4] w-full rounded object-cover"
                          />
                          <span className="mt-1 block text-center font-mono text-[11px] text-[#526071] dark:text-[#9CA3AF]">
                            p.{idx + 1}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPages((prev) => prev.filter((item) => item.id !== p.id));
                          }}
                          aria-label={`Delete scan ${idx + 1}`}
                          className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded bg-black/70 text-white hover:bg-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={progress.active || pages.length === 0}
                    onClick={handleBuildPdf}
                    className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#254EDB] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
                  >
                    <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                    <span>Build PDF ({pages.length} {pages.length === 1 ? 'page' : 'pages'})</span>
                  </button>
                </div>
              </aside>
            </div>
          )}

          <ProgressPanel
            progress={progress}
            onCancel={() => abortRef.current?.abort()}
          />
        </div>
      )}
    </ToolWorkspace>
  );
}
