import type {ComponentType} from 'react';
import type {LucideIcon} from 'lucide-react';

export type ToolCategory =
  | 'organize'
  | 'convert'
  | 'edit'
  | 'security'
  | 'utilities';

export interface CategoryMeta {
  id: ToolCategory;
  label: string;
  description: string;
}

export interface ToolProps {
  onBack: () => void;
}

export type WorkspaceLayout = 'studio' | 'compare' | 'organizer' | 'utility';

export interface ToolDefinition {
  id: string;
  name: string;
  shortDescription: string;
  category: ToolCategory;
  /** Tailored workspace layout archetype for this tool */
  workspaceLayout: WorkspaceLayout;
  icon: LucideIcon;
  keywords: string[];
  /** Clear 3-step visual guide shown inside the tool */
  steps: [string, string, string];
  /** Short friendly guidance shown while working */
  tip: string;
  popular?: boolean;
  component: ComponentType<ToolProps>;
}

export interface PdfPageInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  widthMm: number;
  heightMm: number;
  rotation: number;
  orientation: 'Portrait' | 'Landscape' | 'Square';
  standardSize: string;
}

export interface PdfDocumentMeta {
  fileName: string;
  fileSize: number;
  pageCount: number;
  pages: PdfPageInfo[];
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  pdfVersion: string;
}

export interface OutputFile {
  blob: Blob;
  fileName: string;
  mimeType: string;
  size: number;
  summary?: string;
}

export interface ProgressState {
  active: boolean;
  percent: number;
  label: string;
}
