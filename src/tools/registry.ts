import {
  Camera,
  Crop,
  FileCode2,
  FileImage,
  FileOutput,
  FormInput,
  GitCompare,
  Hash,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  Pencil,
  PenTool,
  RotateCw,
  Scissors,
  ShieldAlert,
  Stamp,
  Tags,
  Trash2,
} from 'lucide-react';
import type {CategoryMeta, ToolDefinition} from '../types/tool';
import {JpgToPdfTool} from './convert/JpgToPdfTool';
import {PdfToJpgTool} from './convert/PdfToJpgTool';
import {PdfToMarkdownTool} from './convert/PdfToMarkdownTool';
import {ScanToPdfTool} from './convert/ScanToPdfTool';
import {CropTool} from './edit/CropTool';
import {EditPdfTool} from './edit/EditPdfTool';
import {FormsTool} from './edit/FormsTool';
import {PageNumbersTool} from './edit/PageNumbersTool';
import {SignPdfTool} from './edit/SignPdfTool';
import {WatermarkTool} from './edit/WatermarkTool';
import {ExtractTool} from './organize/ExtractTool';
import {MergeTool} from './organize/MergeTool';
import {OrganizeTool} from './organize/OrganizeTool';
import {RemoveTool} from './organize/RemoveTool';
import {RotateTool} from './organize/RotateTool';
import {SplitTool} from './organize/SplitTool';
import {CompareTool} from './security/CompareTool';
import {RedactTool} from './security/RedactTool';
import {InspectTool} from './utilities/InspectTool';
import {MetadataTool} from './utilities/MetadataTool';

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'organize',
    label: 'Organize',
    description: 'Join files together, split them apart, or rearrange pages.',
  },
  {
    id: 'convert',
    label: 'Convert',
    description: 'Turn PDFs into photos or text, or turn photos into a PDF.',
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
  // Organize (1–6)
  {
    id: 'merge',
    name: 'Merge PDF',
    shortDescription: 'Join two or more PDFs into one file in any order.',
    category: 'organize',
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
    icon: RotateCw,
    keywords: ['turn', 'orientation', 'clockwise', 'odd', 'even'],
    steps: ['Pick a PDF', 'Choose angle & pages', 'Download rotated PDF'],
    tip: 'Choose 90°, 180°, or 270°, then click individual pages if you only want to rotate a few.',
    component: RotateTool,
  },

  // Convert (7–10)
  {
    id: 'jpg-to-pdf',
    name: 'JPG to PDF',
    shortDescription: 'Turn photos or screenshots (JPG, PNG, WebP) into a PDF.',
    category: 'convert',
    icon: FileImage,
    keywords: ['png', 'webp', 'bmp', 'gif', 'images to pdf', 'photo'],
    steps: ['Pick your images', 'Set order & page size', 'Download PDF'],
    tip: 'Drag images into the order you want. Choose "Fit image" if you do not want white borders.',
    popular: true,
    component: JpgToPdfTool,
  },
  {
    id: 'pdf-to-jpg',
    name: 'PDF to JPG',
    shortDescription: 'Save PDF pages as JPG or PNG images, or pull photos out.',
    category: 'convert',
    icon: ImageIcon,
    keywords: ['png', 'export', 'raster', 'extract images', 'dpi'],
    steps: ['Pick a PDF', 'Pick format & quality', 'Download images'],
    tip: '150 DPI works great for screens; pick 300 DPI for sharp printing.',
    component: PdfToJpgTool,
  },
  {
    id: 'scan-to-pdf',
    name: 'Scan to PDF',
    shortDescription: 'Snap paper documents with your camera and make a clean PDF.',
    category: 'convert',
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
    icon: FileCode2,
    keywords: ['text', 'txt', 'md', 'markdown', 'extract text', 'copy'],
    steps: ['Pick a PDF', 'Extract text', 'Copy or download'],
    tip: 'Headings, bullet lists, and tables are detected automatically in Markdown mode.',
    component: PdfToMarkdownTool,
  },

  // Edit (11–16)
  {
    id: 'page-numbers',
    name: 'Add page numbers',
    shortDescription: 'Place clean page numbers on the top or bottom of pages.',
    category: 'edit',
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
    icon: PenTool,
    keywords: ['signature', 'esign', 'handwriting', 'autograph'],
    steps: ['Pick a PDF', 'Create & place signature', 'Download signed PDF'],
    tip: 'Drag your signature into place and pull the bottom-right corner to resize it.',
    popular: true,
    component: SignPdfTool,
  },

  // Security-lite (17–18)
  {
    id: 'redact',
    name: 'Redact PDF',
    shortDescription: 'Permanently black out private text so it cannot be recovered.',
    category: 'security',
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
    icon: GitCompare,
    keywords: ['diff', 'differences', 'revision', 'overlay', 'side by side'],
    steps: ['Pick Original PDF (A)', 'Pick Modified PDF (B)', 'Review highlighted changes'],
    tip: 'Green shows added text, red shows removed text. Switch to Visual Pixel Diff to catch layout changes.',
    component: CompareTool,
  },

  // Utilities (19–20)
  {
    id: 'metadata',
    name: 'Edit or strip info',
    shortDescription: 'Change or wipe hidden title, author, and software tags.',
    category: 'utilities',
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
