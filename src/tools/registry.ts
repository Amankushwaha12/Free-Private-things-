import {
  Camera,
  Contrast,
  Crop,
  FileArchive,
  FileCode2,
  FileImage,
  FileOutput,
  FileSpreadsheet,
  FileType2,
  FormInput,
  GitCompare,
  Hash,
  Image as ImageIcon,
  Info,
  Layers,
  Layers2,
  LayoutGrid,
  LayoutPanelLeft,
  Maximize2,
  Pencil,
  PenTool,
  RotateCw,
  Scissors,
  ScrollText,
  ShieldAlert,
  Stamp,
  Tags,
  Trash2,
} from 'lucide-react';
import {lazy} from 'react';
import type {CategoryMeta, ToolDefinition} from '../types/tool';

const CollageToPdfTool = lazy(() =>
  import('./convert/CollageToPdfTool').then((m) => ({default: m.CollageToPdfTool})),
);
const CsvToPdfTool = lazy(() =>
  import('./convert/CsvToPdfTool').then((m) => ({default: m.CsvToPdfTool})),
);
const GrayscaleTool = lazy(() =>
  import('./convert/GrayscaleTool').then((m) => ({default: m.GrayscaleTool})),
);
const JpgToPdfTool = lazy(() =>
  import('./convert/JpgToPdfTool').then((m) => ({default: m.JpgToPdfTool})),
);
const PdfToJpgTool = lazy(() =>
  import('./convert/PdfToJpgTool').then((m) => ({default: m.PdfToJpgTool})),
);
const PdfToLongImageTool = lazy(() =>
  import('./convert/PdfToLongImageTool').then((m) => ({default: m.PdfToLongImageTool})),
);
const PdfToMarkdownTool = lazy(() =>
  import('./convert/PdfToMarkdownTool').then((m) => ({default: m.PdfToMarkdownTool})),
);
const ScanToPdfTool = lazy(() =>
  import('./convert/ScanToPdfTool').then((m) => ({default: m.ScanToPdfTool})),
);
const TextToPdfTool = lazy(() =>
  import('./convert/TextToPdfTool').then((m) => ({default: m.TextToPdfTool})),
);
const CropTool = lazy(() =>
  import('./edit/CropTool').then((m) => ({default: m.CropTool})),
);
const EditPdfTool = lazy(() =>
  import('./edit/EditPdfTool').then((m) => ({default: m.EditPdfTool})),
);
const FormsTool = lazy(() =>
  import('./edit/FormsTool').then((m) => ({default: m.FormsTool})),
);
const PageNumbersTool = lazy(() =>
  import('./edit/PageNumbersTool').then((m) => ({default: m.PageNumbersTool})),
);
const SignPdfTool = lazy(() =>
  import('./edit/SignPdfTool').then((m) => ({default: m.SignPdfTool})),
);
const WatermarkTool = lazy(() =>
  import('./edit/WatermarkTool').then((m) => ({default: m.WatermarkTool})),
);
const ExtractTool = lazy(() =>
  import('./organize/ExtractTool').then((m) => ({default: m.ExtractTool})),
);
const MergeTool = lazy(() =>
  import('./organize/MergeTool').then((m) => ({default: m.MergeTool})),
);
const OrganizeTool = lazy(() =>
  import('./organize/OrganizeTool').then((m) => ({default: m.OrganizeTool})),
);
const RemoveTool = lazy(() =>
  import('./organize/RemoveTool').then((m) => ({default: m.RemoveTool})),
);
const ResizeNUpTool = lazy(() =>
  import('./organize/ResizeNUpTool').then((m) => ({default: m.ResizeNUpTool})),
);
const RotateTool = lazy(() =>
  import('./organize/RotateTool').then((m) => ({default: m.RotateTool})),
);
const SplitTool = lazy(() =>
  import('./organize/SplitTool').then((m) => ({default: m.SplitTool})),
);
const CompareTool = lazy(() =>
  import('./security/CompareTool').then((m) => ({default: m.CompareTool})),
);
const FlattenTool = lazy(() =>
  import('./security/FlattenTool').then((m) => ({default: m.FlattenTool})),
);
const RedactTool = lazy(() =>
  import('./security/RedactTool').then((m) => ({default: m.RedactTool})),
);
const CompressTool = lazy(() =>
  import('./utilities/CompressTool').then((m) => ({default: m.CompressTool})),
);
const InspectTool = lazy(() =>
  import('./utilities/InspectTool').then((m) => ({default: m.InspectTool})),
);
const MetadataTool = lazy(() =>
  import('./utilities/MetadataTool').then((m) => ({default: m.MetadataTool})),
);

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'organize',
    label: 'Organize',
    description: 'Join files together, split them apart, or rearrange pages.',
  },
  {
    id: 'convert',
    label: 'Convert',
    description: 'Convert between PDFs, photos, collages, long images, Markdown, and CSV tables.',
  },
  {
    id: 'edit',
    label: 'Edit',
    description: 'Sign, add notes, fill forms, crop margins, or add page numbers.',
  },
  {
    id: 'security',
    label: 'Security',
    description: 'Permanently black out private details or spot changes between files.',
  },
  {
    id: 'utilities',
    label: 'Utilities',
    description: 'View page sizes or remove hidden author and file details.',
  },
];

/**
 * Single extensible tool registry.
 * Phase 2/3 tools (OCR, compress, encrypt/unlock, Office conversion) can be added
 * simply by registering a new module entry here.
 */
export const TOOL_REGISTRY: ToolDefinition[] = [
  // Organize (1–7)
  {
    id: 'merge',
    name: 'Merge PDF',
    shortDescription: 'Join two or more PDFs into one file in any order.',
    category: 'organize',
    workspaceLayout: 'organizer',
    icon: Layers,
    keywords: ['combine', 'join', 'append', 'concat'],
    steps: ['Pick 2 or more PDFs', 'Drag to set order', 'Download combined PDF'],
    tip: 'Drag files up or down to change their order. Leave the Pages box blank to include every page.',
    popular: true,
    component: MergeTool,
  },
  {
    id: 'split',
    name: 'Split PDF',
    shortDescription: 'Break one PDF into smaller files or separate pages.',
    category: 'organize',
    workspaceLayout: 'organizer',
    icon: Scissors,
    keywords: ['divide', 'separate', 'cut', 'zip'],
    steps: ['Pick a PDF', 'Choose how to split', 'Download files'],
    tip: 'Pick custom page ranges, split every N pages, or save every page as its own file inside a ZIP.',
    popular: true,
    component: SplitTool,
  },
  {
    id: 'extract',
    name: 'Extract pages',
    shortDescription: 'Save only the pages you click or type into a new PDF.',
    category: 'organize',
    workspaceLayout: 'organizer',
    icon: FileOutput,
    keywords: ['subset', 'pick', 'export pages', 'range'],
    steps: ['Pick a PDF', 'Click pages to keep', 'Download new PDF'],
    tip: 'Click any page thumbnail to highlight it in blue, or type a range like 1-3, 7.',
    component: ExtractTool,
  },
  {
    id: 'remove',
    name: 'Remove pages',
    shortDescription: 'Click unwanted pages to delete them from your PDF.',
    category: 'organize',
    workspaceLayout: 'organizer',
    icon: Trash2,
    keywords: ['delete', 'drop', 'strip pages'],
    steps: ['Pick a PDF', 'Click pages to remove', 'Download cleaned PDF'],
    tip: 'Pages highlighted in red will be deleted. Everything else stays exactly as it was.',
    component: RemoveTool,
  },
  {
    id: 'organize',
    name: 'Organize PDF',
    shortDescription: 'Drag pages to reorder, rotate, copy, or delete them.',
    category: 'organize',
    workspaceLayout: 'organizer',
    icon: LayoutGrid,
    keywords: ['reorder', 'rearrange', 'sort', 'duplicate'],
    steps: ['Pick a PDF', 'Drag or rotate pages', 'Save updated PDF'],
    tip: 'Grab any page card to drag it into a new spot, or use the small buttons below each page.',
    component: OrganizeTool,
  },
  {
    id: 'rotate',
    name: 'Rotate PDF',
    shortDescription: 'Turn sideways or upside-down pages upright.',
    category: 'organize',
    workspaceLayout: 'organizer',
    icon: RotateCw,
    keywords: ['turn', 'orientation', 'clockwise', 'odd', 'even'],
    steps: ['Pick a PDF', 'Choose angle & pages', 'Download rotated PDF'],
    tip: 'Choose 90°, 180°, or 270°, then click individual pages if you only want to rotate a few.',
    component: RotateTool,
  },
  {
    id: 'resize',
    name: 'Resize & N-Up PDF',
    shortDescription: 'Standardize pages to A4/Letter or put 2 or 4 pages per sheet.',
    category: 'organize',
    workspaceLayout: 'utility',
    icon: Maximize2,
    keywords: ['a4', 'letter', 'paper size', '2-up', '4-up', 'booklet', 'handout', 'scale'],
    steps: ['Pick a PDF', 'Choose size or N-Up layout', 'Download resized PDF'],
    tip: 'Use 2-Up or 4-Up mode to turn slides and notes into compact printable handouts while keeping crisp vector text.',
    component: ResizeNUpTool,
  },

  // Convert (8–16)
  {
    id: 'jpg-to-pdf',
    name: 'JPG to PDF',
    shortDescription: 'Convert images to PDF with live preview, filters, rotation, and Portrait defaults.',
    category: 'convert',
    workspaceLayout: 'studio',
    icon: FileImage,
    keywords: [
      'png',
      'webp',
      'bmp',
      'gif',
      'images to pdf',
      'photo',
      'filter',
      'scan',
      'rotate',
      'portrait',
    ],
    steps: ['Pick your images', 'Preview, filter & rotate', 'Download PDF'],
    tip: 'Pages default to A4 Portrait with a live WYSIWYG output preview. Open Advanced options for Landscape, Auto orientation, custom margins, fit mode, and brightness/contrast.',
    popular: true,
    component: JpgToPdfTool,
  },
  {
    id: 'collage-to-pdf',
    name: 'Photo Collage to PDF',
    shortDescription: 'Style photos into Polaroid, Scrapbook, Filmstrip, or Grid collages and export PDF.',
    category: 'convert',
    workspaceLayout: 'studio',
    icon: LayoutPanelLeft,
    keywords: [
      'collage',
      'photo grid',
      'polaroid',
      'scrapbook',
      'filmstrip',
      'magazine',
      'style',
      'filter',
      'montage',
      'contact sheet',
      'pictures to pdf',
      'album',
      'layout',
    ],
    steps: ['Pick your photos', 'Pick a Collage Style & grid', 'Download collage PDF or PNG'],
    tip: 'Switch between Clean Grid, Polaroid, Scrapbook, Gallery Mat, Filmstrip, and Magazine styles in one click, or drag photos to swap slots.',
    popular: true,
    component: CollageToPdfTool,
  },
  {
    id: 'pdf-to-jpg',
    name: 'PDF to JPG',
    shortDescription: 'Save PDF pages as JPG or PNG images, or pull photos out.',
    category: 'convert',
    workspaceLayout: 'organizer',
    icon: ImageIcon,
    keywords: ['png', 'export', 'raster', 'extract images', 'dpi'],
    steps: ['Pick a PDF', 'Pick format & quality', 'Download images'],
    tip: '150 DPI works great for screens; pick 300 DPI for sharp printing.',
    component: PdfToJpgTool,
  },
  {
    id: 'pdf-to-long-image',
    name: 'PDF to Long Image',
    shortDescription: 'Stitch PDF pages vertically into one continuous scrollable PNG or JPG.',
    category: 'convert',
    workspaceLayout: 'studio',
    icon: ScrollText,
    keywords: [
      'long image',
      'stitch',
      'combine image',
      'vertical',
      'scroll',
      'screenshot',
      'share',
      'png',
      'jpg',
    ],
    steps: ['Pick a PDF', 'Choose pages, gap & scale', 'Download stitched image'],
    tip: 'Ideal for sharing multi-page receipts, notes, or brochures in chat apps as one clean scrollable image.',
    component: PdfToLongImageTool,
  },
  {
    id: 'text-to-pdf',
    name: 'Text & Markdown to PDF',
    shortDescription: 'Write or upload Markdown/TXT notes and export a crisp, formatted PDF.',
    category: 'convert',
    workspaceLayout: 'studio',
    icon: FileType2,
    keywords: [
      'txt',
      'markdown',
      'md',
      'notes',
      'document',
      'write',
      'create pdf',
      'text to pdf',
    ],
    steps: ['Type, paste, or load TXT/MD', 'Pick font & paper size', 'Download vector PDF'],
    tip: 'Use # Headings, - bullet lists, > callout quotes, and --- dividers to generate clean printable PDFs instantly.',
    component: TextToPdfTool,
  },
  {
    id: 'csv-to-pdf',
    name: 'CSV / Table to PDF',
    shortDescription: 'Turn CSV or spreadsheet data into a clean, multi-page styled PDF table.',
    category: 'convert',
    workspaceLayout: 'studio',
    icon: FileSpreadsheet,
    keywords: [
      'csv',
      'tsv',
      'excel',
      'spreadsheet',
      'table',
      'data',
      'report',
      'rows',
      'columns',
    ],
    steps: ['Paste or upload CSV/TSV', 'Pick orientation & style', 'Download PDF table'],
    tip: 'Switch to Landscape for wide tables with many columns. Column headers automatically repeat on every page.',
    component: CsvToPdfTool,
  },
  {
    id: 'scan-to-pdf',
    name: 'Scan to PDF',
    shortDescription: 'Snap paper documents with your camera and make a clean PDF.',
    category: 'convert',
    workspaceLayout: 'organizer',
    icon: Camera,
    keywords: ['camera', 'document scan', 'grayscale', 'black and white'],
    steps: ['Snap or upload photos', 'Crop & pick B&W filter', 'Download PDF'],
    tip: 'Use "Crisp B&W" for receipts and text pages so they read like a real scanner.',
    component: ScanToPdfTool,
  },
  {
    id: 'pdf-to-markdown',
    name: 'PDF to Text',
    shortDescription: 'Copy or download clean Markdown or plain text from a PDF.',
    category: 'convert',
    workspaceLayout: 'utility',
    icon: FileCode2,
    keywords: ['text', 'txt', 'md', 'markdown', 'extract text', 'copy'],
    steps: ['Pick a PDF', 'Extract text', 'Copy or download'],
    tip: 'Headings, bullet lists, and tables are detected automatically in Markdown mode.',
    component: PdfToMarkdownTool,
  },
  {
    id: 'grayscale',
    name: 'Grayscale PDF',
    shortDescription: 'Convert color PDFs to clean black-and-white to save printer ink.',
    category: 'convert',
    workspaceLayout: 'utility',
    icon: Contrast,
    keywords: ['black and white', 'bw', 'monochrome', 'print saver', 'ink', 'toner'],
    steps: ['Pick a color PDF', 'Choose grayscale style', 'Download B&W PDF'],
    tip: 'Print-Saver B&W whitens tinted backgrounds so slides and scans print cleanly using less toner.',
    component: GrayscaleTool,
  },

  // Edit (13–18)
  {
    id: 'page-numbers',
    name: 'Add page numbers',
    shortDescription: 'Place clean page numbers on the top or bottom of pages.',
    category: 'edit',
    workspaceLayout: 'studio',
    icon: Hash,
    keywords: ['numbering', 'footer', 'header', 'pagination'],
    steps: ['Pick a PDF', 'Pick corner & style', 'Download numbered PDF'],
    tip: 'Watch the live preview on the left to check placement before saving.',
    component: PageNumbersTool,
  },
  {
    id: 'watermark',
    name: 'Watermark',
    shortDescription: 'Stamp text like "DRAFT" or a logo across your pages.',
    category: 'edit',
    workspaceLayout: 'studio',
    icon: Stamp,
    keywords: ['confidential', 'draft', 'logo', 'stamp', 'tile'],
    steps: ['Pick a PDF', 'Type text or add logo', 'Download stamped PDF'],
    tip: 'Adjust opacity so the stamp stays readable without hiding your text.',
    component: WatermarkTool,
  },
  {
    id: 'crop',
    name: 'Crop PDF',
    shortDescription: 'Trim extra margins by dragging a box over the page.',
    category: 'edit',
    workspaceLayout: 'studio',
    icon: Crop,
    keywords: ['trim', 'margins', 'cut borders'],
    steps: ['Pick a PDF', 'Drag the crop box', 'Download cropped PDF'],
    tip: 'Everything inside the bright frame is kept; shaded edges are trimmed away.',
    component: CropTool,
  },
  {
    id: 'edit-pdf',
    name: 'Edit PDF',
    shortDescription: 'Type text, highlight lines, draw shapes, or paste images.',
    category: 'edit',
    workspaceLayout: 'studio',
    icon: Pencil,
    keywords: ['annotate', 'draw', 'shapes', 'highlight', 'text'],
    steps: ['Pick a PDF', 'Add text or drawings', 'Download edited PDF'],
    tip: 'Choose a tool in the bar above, click on the page to place it, then use Select to move or resize.',
    popular: true,
    component: EditPdfTool,
  },
  {
    id: 'forms',
    name: 'Fill PDF forms',
    shortDescription: 'Fill out form boxes and checkboxes, or add new ones.',
    category: 'edit',
    workspaceLayout: 'studio',
    icon: FormInput,
    keywords: ['acroform', 'checkbox', 'dropdown', 'fill', 'flatten'],
    steps: ['Pick a PDF form', 'Fill or add fields', 'Download filled PDF'],
    tip: 'Turn on "Flatten form fields" at the bottom if you want to lock your answers so they cannot be changed.',
    component: FormsTool,
  },
  {
    id: 'sign',
    name: 'Sign PDF',
    shortDescription: 'Draw, type, or upload your signature and place it anywhere.',
    category: 'edit',
    workspaceLayout: 'studio',
    icon: PenTool,
    keywords: ['signature', 'esign', 'handwriting', 'autograph'],
    steps: ['Pick a PDF', 'Create & place signature', 'Download signed PDF'],
    tip: 'Drag your signature into place and pull the bottom-right corner to resize it.',
    popular: true,
    component: SignPdfTool,
  },

  // Security (19–21)
  {
    id: 'redact',
    name: 'Redact PDF',
    shortDescription: 'Permanently black out private text so it cannot be recovered.',
    category: 'security',
    workspaceLayout: 'studio',
    icon: ShieldAlert,
    keywords: ['censor', 'blackout', 'privacy', 'sanitize', 'remove text'],
    steps: ['Pick a PDF', 'Draw or search boxes', 'Download redacted PDF'],
    tip: 'Use "Search & auto-box" on the right to find and cover a name, email, or number on every page at once.',
    popular: true,
    component: RedactTool,
  },
  {
    id: 'compare',
    name: 'Compare PDF',
    shortDescription: 'See every text or visual change between two PDF versions.',
    category: 'security',
    workspaceLayout: 'compare',
    icon: GitCompare,
    keywords: ['diff', 'differences', 'revision', 'overlay', 'side by side'],
    steps: ['Pick Original PDF (A)', 'Pick Modified PDF (B)', 'Review highlighted changes'],
    tip: 'Green shows added text, red shows removed text. Switch to Visual Pixel Diff to catch layout changes.',
    component: CompareTool,
  },
  {
    id: 'flatten',
    name: 'Flatten PDF',
    shortDescription: 'Lock form fields, signatures, and annotations into non-editable pages.',
    category: 'security',
    workspaceLayout: 'utility',
    icon: Layers2,
    keywords: ['lock', 'bake', 'form fields', 'static', 'non-editable', 'rasterize'],
    steps: ['Pick a PDF', 'Choose vector or full flatten', 'Download locked PDF'],
    tip: 'Use Flatten Form Fields to keep text selectable, or Full Visual Flatten to lock stamps and signatures permanently.',
    component: FlattenTool,
  },

  // Utilities (22–24)
  {
    id: 'compress',
    name: 'Compress PDF',
    shortDescription: 'Reduce PDF file size locally with lossless or image compression.',
    category: 'utilities',
    workspaceLayout: 'utility',
    icon: FileArchive,
    keywords: ['shrink', 'reduce size', 'optimize', 'smaller', 'email limit', 'mb'],
    steps: ['Pick a PDF', 'Choose compression preset', 'Download smaller PDF'],
    tip: 'Try Lossless Cleanup first for text PDFs, or Balanced mode for big scanned documents and photo decks.',
    popular: true,
    component: CompressTool,
  },
  {
    id: 'metadata',
    name: 'Edit or strip info',
    shortDescription: 'Change or wipe hidden title, author, and software tags.',
    category: 'utilities',
    workspaceLayout: 'utility',
    icon: Tags,
    keywords: ['metadata', 'properties', 'author', 'title', 'strip', 'clean', 'xmp'],
    steps: ['Pick a PDF', 'Edit or strip details', 'Download updated PDF'],
    tip: 'Click "Strip all metadata" to erase all hidden author and app info in one click.',
    component: MetadataTool,
  },
  {
    id: 'inspect',
    name: 'PDF size & info',
    shortDescription: 'Check page count, file size, and paper size (A4, Letter, etc.).',
    category: 'utilities',
    workspaceLayout: 'utility',
    icon: Info,
    keywords: ['dimensions', 'a4', 'letter', 'page count', 'size', 'inspector'],
    steps: ['Pick a PDF', 'Review page details', 'Done'],
    tip: 'Great for checking whether a document mixes Portrait and Landscape or A4 and US Letter pages.',
    component: InspectTool,
  },
];

export function getToolById(id: string | null): ToolDefinition | undefined {
  if (!id) return undefined;
  return TOOL_REGISTRY.find((t) => t.id === id);
}

export function getCategoryById(id: string | null): CategoryMeta | undefined {
  if (!id) return undefined;
  return CATEGORIES.find((c) => c.id === id);
}
