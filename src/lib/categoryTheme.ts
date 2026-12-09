import {createContext, useContext} from 'react';
import type {ToolCategory, ToolDefinition} from '../types/tool';

export interface CategoryTheme {
  id: ToolCategory;
  name: string;
  /** Vivid primary accent hex (light mode) */
  hex: string;
  /** Vivid primary accent hex (dark mode) */
  darkHex: string;
  /** Solid button / active pill background & hover */
  solidBg: string;
  /** Clean tinted surface for icon squares and guidance banners */
  softBg: string;
  /** Subtle border matching the category tint */
  softBorder: string;
  /** High-contrast category text */
  text: string;
  /** Card hover border */
  hoverBorder: string;
  /** Icon container default + group hover */
  iconBox: string;
  /** Active underline bar in top navigation */
  navBar: string;
  /** Progress bar fill */
  progressFill: string;
  /** DropZone border & surface */
  dropZoneIdle: string;
  dropZoneDrag: string;
}

export const CATEGORY_THEMES: Record<ToolCategory, CategoryTheme> = {
  organize: {
    id: 'organize',
    name: 'Organize',
    hex: '#2563EB',
    darkHex: '#60A5FA',
    solidBg:
      'bg-[#2563EB] hover:bg-[#1D4ED8] text-white dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] dark:text-white',
    softBg: 'bg-[#EFF6FF] dark:bg-[#172554]',
    softBorder: 'border-[#BFDBFE] dark:border-[#1E40AF]',
    text: 'text-[#1D4ED8] dark:text-[#93C5FD]',
    hoverBorder: 'hover:border-[#2563EB] dark:hover:border-[#60A5FA]',
    iconBox:
      'bg-[#DBEAFE] text-[#1D4ED8] border-[#93C5FD] group-hover:bg-[#2563EB] group-hover:text-white group-hover:border-[#2563EB] dark:bg-[#1E3A8A] dark:text-[#93C5FD] dark:border-[#2563EB] dark:group-hover:bg-[#3B82F6] dark:group-hover:text-white',
    navBar: 'bg-[#2563EB] dark:bg-[#60A5FA]',
    progressFill: 'bg-[#2563EB] dark:bg-[#3B82F6]',
    dropZoneIdle:
      'border-[#60A5FA] bg-[var(--bg-surface)] hover:border-[#2563EB] hover:bg-[#EFF6FF] dark:border-[#2563EB] dark:bg-[var(--bg-surface)] dark:hover:border-[#60A5FA] dark:hover:bg-[#172554]',
    dropZoneDrag:
      'border-[#2563EB] bg-[#DBEAFE] dark:border-[#60A5FA] dark:bg-[#1E3A8A]',
  },
  convert: {
    id: 'convert',
    name: 'Convert',
    hex: '#059669',
    darkHex: '#34D399',
    solidBg:
      'bg-[#059669] hover:bg-[#047857] text-white dark:bg-[#10B981] dark:hover:bg-[#059669] dark:text-[#022C22]',
    softBg: 'bg-[#ECFDF5] dark:bg-[#064E3B]',
    softBorder: 'border-[#A7F3D0] dark:border-[#047857]',
    text: 'text-[#047857] dark:text-[#6EE7B7]',
    hoverBorder: 'hover:border-[#059669] dark:hover:border-[#34D399]',
    iconBox:
      'bg-[#D1FAE5] text-[#047857] border-[#6EE7B7] group-hover:bg-[#059669] group-hover:text-white group-hover:border-[#059669] dark:bg-[#065F46] dark:text-[#6EE7B7] dark:border-[#059669] dark:group-hover:bg-[#10B981] dark:group-hover:text-[#022C22]',
    navBar: 'bg-[#059669] dark:bg-[#34D399]',
    progressFill: 'bg-[#059669] dark:bg-[#10B981]',
    dropZoneIdle:
      'border-[#34D399] bg-[var(--bg-surface)] hover:border-[#059669] hover:bg-[#ECFDF5] dark:border-[#059669] dark:bg-[var(--bg-surface)] dark:hover:border-[#34D399] dark:hover:bg-[#064E3B]',
    dropZoneDrag:
      'border-[#059669] bg-[#D1FAE5] dark:border-[#34D399] dark:bg-[#065F46]',
  },
  edit: {
    id: 'edit',
    name: 'Edit',
    hex: '#D97706',
    darkHex: '#FBBF24',
    solidBg:
      'bg-[#D97706] hover:bg-[#B45309] text-white dark:bg-[#F59E0B] dark:hover:bg-[#D97706] dark:text-[#1C1917]',
    softBg: 'bg-[#FFFBEB] dark:bg-[#451A03]',
    softBorder: 'border-[#FDE68A] dark:border-[#92400E]',
    text: 'text-[#B45309] dark:text-[#FCD34D]',
    hoverBorder: 'hover:border-[#D97706] dark:hover:border-[#FBBF24]',
    iconBox:
      'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D] group-hover:bg-[#D97706] group-hover:text-white group-hover:border-[#D97706] dark:bg-[#78350F] dark:text-[#FDE68A] dark:border-[#D97706] dark:group-hover:bg-[#F59E0B] dark:group-hover:text-[#1C1917]',
    navBar: 'bg-[#D97706] dark:bg-[#FBBF24]',
    progressFill: 'bg-[#D97706] dark:bg-[#F59E0B]',
    dropZoneIdle:
      'border-[#FBBF24] bg-[var(--bg-surface)] hover:border-[#D97706] hover:bg-[#FFFBEB] dark:border-[#B45309] dark:bg-[var(--bg-surface)] dark:hover:border-[#FBBF24] dark:hover:bg-[#451A03]',
    dropZoneDrag:
      'border-[#D97706] bg-[#FEF3C7] dark:border-[#FBBF24] dark:bg-[#78350F]',
  },
  security: {
    id: 'security',
    name: 'Security',
    hex: '#E11D48',
    darkHex: '#FB7185',
    solidBg:
      'bg-[#E11D48] hover:bg-[#BE123C] text-white dark:bg-[#F43F5E] dark:hover:bg-[#E11D48] dark:text-white',
    softBg: 'bg-[#FFF1F2] dark:bg-[#4C0519]',
    softBorder: 'border-[#FECDD3] dark:border-[#9F1239]',
    text: 'text-[#BE123C] dark:text-[#FDA4AF]',
    hoverBorder: 'hover:border-[#E11D48] dark:hover:border-[#FB7185]',
    iconBox:
      'bg-[#FFE4E6] text-[#BE123C] border-[#FDA4AF] group-hover:bg-[#E11D48] group-hover:text-white group-hover:border-[#E11D48] dark:bg-[#881337] dark:text-[#FECDD3] dark:border-[#E11D48] dark:group-hover:bg-[#F43F5E] dark:group-hover:text-white',
    navBar: 'bg-[#E11D48] dark:bg-[#FB7185]',
    progressFill: 'bg-[#E11D48] dark:bg-[#F43F5E]',
    dropZoneIdle:
      'border-[#FB7185] bg-[var(--bg-surface)] hover:border-[#E11D48] hover:bg-[#FFF1F2] dark:border-[#BE123C] dark:bg-[var(--bg-surface)] dark:hover:border-[#FB7185] dark:hover:bg-[#4C0519]',
    dropZoneDrag:
      'border-[#E11D48] bg-[#FFE4E6] dark:border-[#FB7185] dark:bg-[#881337]',
  },
  utilities: {
    id: 'utilities',
    name: 'Utilities',
    hex: '#7C3AED',
    darkHex: '#A78BFA',
    solidBg:
      'bg-[#7C3AED] hover:bg-[#6D28D9] text-white dark:bg-[#8B5CF6] dark:hover:bg-[#7C3AED] dark:text-white',
    softBg: 'bg-[#F5F3FF] dark:bg-[#2E1065]',
    softBorder: 'border-[#DDD6FE] dark:border-[#5B21B6]',
    text: 'text-[#6D28D9] dark:text-[#DDD6FE]',
    hoverBorder: 'hover:border-[#7C3AED] dark:hover:border-[#A78BFA]',
    iconBox:
      'bg-[#EDE9FE] text-[#6D28D9] border-[#C4B5FD] group-hover:bg-[#7C3AED] group-hover:text-white group-hover:border-[#7C3AED] dark:bg-[#4C1D95] dark:text-[#DDD6FE] dark:border-[#7C3AED] dark:group-hover:bg-[#8B5CF6] dark:group-hover:text-white',
    navBar: 'bg-[#7C3AED] dark:bg-[#A78BFA]',
    progressFill: 'bg-[#7C3AED] dark:bg-[#8B5CF6]',
    dropZoneIdle:
      'border-[#A78BFA] bg-[var(--bg-surface)] hover:border-[#7C3AED] hover:bg-[#F5F3FF] dark:border-[#6D28D9] dark:bg-[var(--bg-surface)] dark:hover:border-[#A78BFA] dark:hover:bg-[#2E1065]',
    dropZoneDrag:
      'border-[#7C3AED] bg-[#EDE9FE] dark:border-[#A78BFA] dark:bg-[#4C1D95]',
  },
};

export interface ActiveToolContextValue {
  tool: ToolDefinition | null;
  theme: CategoryTheme;
}

export const ActiveToolContext = createContext<ActiveToolContextValue>({
  tool: null,
  theme: CATEGORY_THEMES.organize,
});

export function useActiveToolTheme(): ActiveToolContextValue {
  return useContext(ActiveToolContext);
}

export const WorkspaceDoneContext = createContext<(done: boolean) => void>(
  () => {},
);
