import {Eraser, Save} from 'lucide-react';
import {PDFName} from 'pdf-lib';
import {useEffect, useState} from 'react';
import {DropZone} from '../../components/DropZone';
import {ProgressPanel} from '../../components/ProgressPanel';
import {ResultPanel} from '../../components/ResultPanel';
import {ToolWorkspace} from '../../components/ToolWorkspace';
import {
  checkAborted,
  loadPdfLibDocument,
  pdfBytesToBlob,
  withFileSuffix,
} from '../../lib/pdfUtils';
import {useSinglePdf} from '../../lib/useSinglePdf';
import type {ToolProps} from '../../types/tool';

export function MetadataTool({onBack}: ToolProps) {
  const pdf = useSinglePdf();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [subject, setSubject] = useState('');
  const [keywords, setKeywords] = useState('');
  const [creator, setCreator] = useState('');
  const [producer, setProducer] = useState('');

  useEffect(() => {
    if (pdf.meta) {
      setTitle(pdf.meta.title);
      setAuthor(pdf.meta.author);
      setSubject(pdf.meta.subject);
      setKeywords(pdf.meta.keywords);
      setCreator(pdf.meta.creator);
      setProducer(pdf.meta.producer);
    }
  }, [pdf.meta]);

  const saveMetadata = async (stripAll: boolean) => {
    if (!pdf.file) return;
    const file = pdf.file;

    const res = await pdf.startTask(async (signal, update) => {
      update(18, 'Loading PDF document...');
      const doc = await loadPdfLibDocument(file);
      checkAborted(signal);

      if (stripAll) {
        update(55, 'Stripping all PDF & XMP metadata...');
        doc.setTitle('');
        doc.setAuthor('');
        doc.setSubject('');
        doc.setKeywords([]);
        doc.setCreator('');
        doc.setProducer('');
        // Also remove XMP metadata stream from the PDF catalog if present
        try {
          doc.catalog.delete(PDFName.of('Metadata'));
        } catch {
          // Ignore if not present
        }
      } else {
        update(55, 'Updating PDF metadata fields...');
        doc.setTitle(title);
        doc.setAuthor(author);
        doc.setSubject(subject);
        const kwList = keywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        doc.setKeywords(kwList);
        doc.setCreator(creator);
        doc.setProducer(producer);
      }

      checkAborted(signal);
      update(90, 'Saving PDF...');
      const bytes = await doc.save({updateFieldAppearances: false});
      const blob = pdfBytesToBlob(bytes);
      return {
        blob,
        fileName: withFileSuffix(
          file.name,
          stripAll ? '_metadata_stripped' : '_metadata',
          '.pdf',
        ),
        mimeType: 'application/pdf',
        size: blob.size,
        summary: stripAll
          ? 'Stripped all document metadata fields and XMP metadata streams.'
          : 'Saved updated document metadata without altering page content.',
      };
    });

    if (res) pdf.setResult(res);
  };

  return (
    <ToolWorkspace
      title="Metadata editor"
      description="Inspect and edit document title, author, subject, keywords, creator, and producer — or strip all metadata in one click."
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
      ) : !pdf.meta ? (
        <DropZone
          label={pdf.loading ? 'Reading metadata...' : 'Select a PDF to inspect or edit metadata'}
          disabled={pdf.loading}
          onFiles={(files) => files[0] && pdf.loadFile(files[0])}
        />
      ) : (
        <div className="space-y-6">
          <div className="mx-auto max-w-2xl rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] p-6 dark:border-[#1F2937] dark:bg-[#131A26]">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] pb-4 dark:border-[#1F2937]">
              <div>
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Document properties
                </h2>
                <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">
                  Edit fields below or strip every identifying tag for privacy.
                </p>
              </div>
              <button
                type="button"
                disabled={pdf.progress.active}
                onClick={() => saveMetadata(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2] dark:border-[#7F1D1D] dark:bg-[#450A0A]/40 dark:text-[#FCA5A5] cursor-pointer"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Strip all metadata</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="meta-title" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Title
                </label>
                <input
                  id="meta-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label htmlFor="meta-author" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Author
                </label>
                <input
                  id="meta-author"
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label htmlFor="meta-subject" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Subject
                </label>
                <input
                  id="meta-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="meta-keywords" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Keywords (comma-separated)
                </label>
                <input
                  id="meta-keywords"
                  type="text"
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  placeholder="report, quarterly, finance"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label htmlFor="meta-creator" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Creator application
                </label>
                <input
                  id="meta-creator"
                  type="text"
                  value={creator}
                  onChange={(e) => setCreator(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label htmlFor="meta-producer" className="block text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  PDF producer
                </label>
                <input
                  id="meta-producer"
                  type="text"
                  value={producer}
                  onChange={(e) => setProducer(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-[#F8F9FA] px-3 text-sm text-[#111827] dark:border-[#253143] dark:bg-[#0B0F17] dark:text-[#F3F4F6]"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                disabled={pdf.progress.active}
                onClick={() => saveMetadata(false)}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#254EDB] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-40 dark:bg-[#4F75FF] cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>Save metadata</span>
              </button>
            </div>
          </div>

          <ProgressPanel progress={pdf.progress} onCancel={pdf.cancelTask} />
        </div>
      )}
    </ToolWorkspace>
  );
}
