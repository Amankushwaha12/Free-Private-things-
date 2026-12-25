import type {ToolDefinition} from '../types/tool';

export interface ToolFaqItem {
  question: string;
  answer: string;
}

const TOOL_SPECIFIC_FAQS: Record<string, ToolFaqItem[]> = {
  merge: [
    {
      question: 'Does merging PDFs reduce text sharpness or image quality?',
      answer:
        'No. Merge PDF copies the original vector pages, fonts, and embedded images losslessly into a new document without re-encoding them.',
    },
    {
      question: 'Can I pick specific pages from each PDF before merging?',
      answer:
        'Yes. Enter optional page ranges (such as 1-3, 5) next to any file in the list, or leave it blank to include every page.',
    },
  ],
  split: [
    {
      question: 'How are multiple split PDFs downloaded?',
      answer:
        'When your split creates more than one file, PDF bundles all output PDFs neatly into a single ZIP archive created locally in your browser.',
    },
    {
      question: 'Can I split a PDF into individual single-page files?',
      answer:
        'Yes. Choose the "Extract every page" mode to generate one standalone PDF per page.',
    },
  ],
  extract: [
    {
      question: 'Does extracting pages modify my original PDF file?',
      answer:
        'No. Your original file stays untouched on your device and PDF generates a brand-new PDF containing only the pages you selected.',
    },
    {
      question: 'Can I type custom ranges instead of clicking thumbnails?',
      answer:
        'Yes. You can click thumbnails visually or type ranges like 1-3, 7, 10-12 in the range input.',
    },
  ],
  remove: [
    {
      question: 'Is deleting pages reversible before downloading?',
      answer:
        'Yes. Clicking a highlighted page again unmarks it immediately, and your original file on disk is never overwritten.',
    },
    {
      question: 'Are bookmarks and page formatting kept on remaining pages?',
      answer:
        'Remaining pages are copied losslessly at full vector quality so fonts, vectors, and layout stay intact.',
    },
  ],
  organize: [
    {
      question: 'Can I duplicate and rotate pages while reordering?',
      answer:
        'Yes. Drag page cards into any order, or use the quick action buttons under each page to rotate, duplicate, or delete it.',
    },
    {
      question: 'Does reordering pages work on large multi-page documents?',
      answer:
        'Yes. Thumbnails render progressively on demand inside a local Web Worker so even long PDFs stay responsive.',
    },
  ],
  rotate: [
    {
      question: 'Can I rotate only odd, even, or specific pages?',
      answer:
        'Yes. Choose All, Odd, Even, or Custom pages and rotate by 90°, 180°, or 270° clockwise.',
    },
    {
      question: 'Will rotated pages stay upright in every PDF viewer?',
      answer:
        'Yes. PDF updates each page rotation value directly inside the PDF structure so every viewer displays it upright.',
    },
  ],
  resize: [
    {
      question: 'What is the difference between Standardize Size and N-Up layout?',
      answer:
        'Standardize Size scales each page cleanly onto a uniform paper size like A4 or US Letter. N-Up places 2 or 4 pages side-by-side on a single sheet for handouts.',
    },
    {
      question: 'Does Resize & N-Up keep text sharp and selectable?',
      answer:
        'Yes. Pages are embedded as crisp PDF vectors rather than rasterized bitmaps, so text stays sharp when printed or zoomed.',
    },
  ],
  'jpg-to-pdf': [
    {
      question: 'Which filters and rotation controls are included?',
      answer:
        'Preview and export images with Original, Clean Scan, Crisp B&W, Grayscale, Enhance, Warm, Sepia, or Invert filters, plus individual or bulk 90° rotation and a live Before/After preview toggle.',
    },
    {
      question: 'Can I switch from Portrait to Landscape, Auto, or Fit image?',
      answer:
        'Yes. JPG to PDF defaults cleanly to A4 Portrait, and you can open Advanced options to switch to Landscape, Auto orientation, Letter/Legal/A5/Square/Fit image, Fill & Crop mode, margins, background color, and JPEG compression.',
    },
  ],
  'collage-to-pdf': [
    {
      question: 'Which collage styles and filters are included?',
      answer:
        'Choose from six one-click styles—Clean Grid, Polaroid (with handwritten captions), Scrapbook (tilted photo prints), Gallery Mat, Filmstrip (cinema sprockets), and Magazine—plus Original, Warm, B&W, Vintage, and Vivid photo filters.',
    },
    {
      question: 'What happens if I add more photos than fit on one collage template?',
      answer:
        'PDF automatically creates extra collage pages using the same style and grid, lets you drag photos to swap slots, and exports either a multi-page PDF or the current page as a PNG.',
    },
  ],
  'pdf-to-jpg': [
    {
      question: 'What DPI setting should I choose when converting PDF to images?',
      answer:
        'Use 150 DPI for crisp screen sharing and smaller files, or 300 DPI for high-resolution printing and archiving.',
    },
    {
      question: 'Can I export PNG images instead of JPG?',
      answer:
        'Yes. Switch between JPG (smaller file size) and lossless PNG directly in the export options.',
    },
  ],
  'pdf-to-long-image': [
    {
      question: 'Can I stitch only certain pages into a long image?',
      answer:
        'Yes. Choose All Pages or type a custom range such as 1-3, 5 to stitch only the pages you need into one vertical PNG or JPG.',
    },
    {
      question: 'What happens if my PDF has many pages?',
      answer:
        'PDF automatically scales tall outputs safely within browser canvas limits so the stitched image stays crisp without crashing.',
    },
  ],
  'text-to-pdf': [
    {
      question: 'Which Markdown features are formatted in the exported PDF?',
      answer:
        'Headings (#, ##, ###), bullet and numbered lists, blockquotes (>), horizontal dividers (---), and paragraphs are rendered as crisp, selectable vector PDF text.',
    },
    {
      question: 'Can I open an existing .txt or .md file from my computer?',
      answer:
        'Yes. Click Load .txt/.md in the editor toolbar or type and paste directly to see a live paper preview before exporting.',
    },
  ],
  'csv-to-pdf': [
    {
      question: 'Does CSV / Table to PDF handle multi-page spreadsheets automatically?',
      answer:
        'Yes. Long tables automatically paginate cleanly across multiple PDF pages and repeat the styled header row at the top of each page.',
    },
    {
      question: 'What if my CSV has many columns?',
      answer:
        'Switch Orientation to Landscape (the default) and turn on Compact sizing to fit wide tables cleanly without clipping.',
    },
  ],
  'scan-to-pdf': [
    {
      question: 'Does the camera feed ever leave my device?',
      answer:
        'Never. Camera capture, perspective cropping, and B&W enhancement run 100% locally inside your browser.',
    },
    {
      question: 'Which filter works best for receipts and printed text?',
      answer:
        'Select "Crisp B&W" to boost ink contrast and clean up paper shadows so documents read like a flatbed scan.',
    },
  ],
  'pdf-to-markdown': [
    {
      question: 'Can it preserve headings, lists, and paragraphs?',
      answer:
        'Yes. Markdown mode inspects font sizes and spacing to structure headings, bullet lists, and paragraphs cleanly.',
    },
    {
      question: 'Why does a scanned image PDF return no text?',
      answer:
        'PDF to Text extracts embedded digital text layers. Image-only scans do not contain embedded text characters.',
    },
  ],
  grayscale: [
    {
      question: 'What is the difference between Standard Grayscale and Print-Saver B&W?',
      answer:
        'Standard Grayscale preserves smooth photo shading, while Print-Saver B&W whitens colored or gray backgrounds to cut printer toner usage.',
    },
    {
      question: 'Can I preview the black-and-white output before converting?',
      answer:
        'Yes. Page 1 updates in real time as you switch between Standard Grayscale, High Contrast, and Print-Saver B&W.',
    },
  ],
  'page-numbers': [
    {
      question: 'Can I skip numbering the cover page?',
      answer:
        'Yes. Set the start page or starting number so title pages remain clean while body pages begin at page 1.',
    },
    {
      question: 'Can I choose header or footer placement?',
      answer:
        'Yes. Place numbers in any of the six top or bottom positions with custom font size and formatting.',
    },
  ],
  watermark: [
    {
      question: 'Can I stamp both text and an image logo?',
      answer:
        'Yes. Add custom text such as "CONFIDENTIAL" or upload a PNG/JPG logo, and control rotation, opacity, and tiling.',
    },
    {
      question: 'Will my watermark hide the text underneath?',
      answer:
        'Adjust the opacity slider (for example 15%–30%) so your watermark stays clearly visible while keeping body text readable.',
    },
  ],
  crop: [
    {
      question: 'Can I apply the same crop box to every page at once?',
      answer:
        'Yes. Drag the crop frame on one page and apply it to all pages, odd/even pages, or just the current page.',
    },
    {
      question: 'Does cropping lower the resolution of my PDF?',
      answer:
        'No. Cropping updates each page crop box cleanly without re-encoding text or vector graphics.',
    },
  ],
  'edit-pdf': [
    {
      question: 'What edits can I add directly onto a PDF?',
      answer:
        'You can add typed text boxes, freehand ink drawings, highlights, rectangles, arrows, whiteout patches, and inserted images.',
    },
    {
      question: 'Are my annotations embedded permanently into the downloaded PDF?',
      answer:
        'Yes. Clicking Download bakes all annotations cleanly onto each page so they appear identically in every PDF reader.',
    },
  ],
  forms: [
    {
      question: 'Can I lock my filled form so recipients cannot edit my answers?',
      answer:
        'Yes. Enable "Flatten form fields" before downloading to convert interactive form values into permanent page content.',
    },
    {
      question: 'Does it work with checkboxes, dropdowns, and radio buttons?',
      answer:
        'Yes. Existing AcroForm text inputs, checkboxes, radio groups, and dropdown menus are detected automatically.',
    },
  ],
  sign: [
    {
      question: 'How can I create my signature?',
      answer:
        'Draw with your mouse or touchscreen, type your name in a handwriting style, or upload a transparent signature image.',
    },
    {
      question: 'Is my signature image stored on any server?',
      answer:
        'No. Your signature stays strictly in browser memory and disappears as soon as you close or refresh the tab.',
    },
  ],
  redact: [
    {
      question: 'Is redacted text truly removed or just covered by a black box?',
      answer:
        'PDF permanently burns redactions into rasterized page output so the underlying private text cannot be copied or recovered.',
    },
    {
      question: 'Can I automatically redact every match of a name or email?',
      answer:
        'Yes. Use "Search & auto-box" to locate and mark matching text across all pages in one step before applying redaction.',
    },
  ],
  compare: [
    {
      question: 'Can Compare PDF spot both wording changes and layout shifts?',
      answer:
        'Yes. Text Diff highlights added and removed words, while Visual Pixel Diff overlays both pages to catch visual and formatting edits.',
    },
    {
      question: 'Are both confidential documents kept private?',
      answer:
        'Yes. Both PDFs are compared side-by-side strictly in your browser memory with zero network traffic.',
    },
  ],
  flatten: [
    {
      question: 'Should I pick Flatten Form Fields or Full Visual Flatten?',
      answer:
        'Pick Flatten Form Fields to lock form inputs while keeping text selectable. Pick Full Visual Flatten to convert every page into a locked, non-editable snapshot.',
    },
    {
      question: 'Why flatten a PDF before emailing or submitting it?',
      answer:
        'Flattening prevents broken form rendering across PDF viewers and stops recipients from accidentally moving stamps, signatures, or annotations.',
    },
  ],
  compress: [
    {
      question: 'When should I use Lossless Cleanup vs Balanced Compression?',
      answer:
        'Use Lossless Cleanup for text-heavy PDFs to keep vector text selectable. Use Balanced or Maximum mode for large scanned documents or image-heavy slide decks.',
    },
    {
      question: 'Will Compress PDF tell me how much space I saved?',
      answer:
        'Yes. As soon as compression finishes, PDF shows the exact original size, new size, and percentage saved.',
    },
  ],
  metadata: [
    {
      question: 'What hidden information is stored inside PDF metadata?',
      answer:
        'PDFs often embed Author, Creator software, Producer tool, Creation Date, Subject, and Keywords that can reveal personal or company details.',
    },
    {
      question: 'Can I remove all metadata fields in one click?',
      answer:
        'Yes. Click "Strip all metadata" to clear hidden document properties cleanly before sharing your file.',
    },
  ],
  inspect: [
    {
      question: 'What details does PDF Size & Info show?',
      answer:
        'It reports total file size, page count, exact dimensions in points, millimetres, and inches, detected standard paper sizes (A4, Letter, Legal), and orientation.',
    },
    {
      question: 'Can it help diagnose mixed page sizes before printing?',
      answer:
        'Yes. You can see every page size at a glance and then open Resize & N-Up PDF to standardize them to A4 or US Letter.',
    },
  ],
};

export function getToolFaqs(tool: ToolDefinition): ToolFaqItem[] {
  const specific = TOOL_SPECIFIC_FAQS[tool.id] ?? [
    {
      question: `How does ${tool.name} work in PDF?`,
      answer: `${tool.shortDescription} All processing runs directly in your browser using local Web Workers and WebAssembly.`,
    },
    {
      question: `Is ${tool.name} free to use with no watermarks?`,
      answer:
        'Yes. Every tool in PDF by Lobaverse is free with no account sign-up, no file limits, and no added branding.',
    },
  ];

  return [
    ...specific,
    {
      question: `Are my files uploaded when I use ${tool.name}?`,
      answer:
        'Never. PDF runs 100% offline in your browser with a strict Content Security Policy (connect-src none) that blocks all external uploads.',
    },
  ];
}
