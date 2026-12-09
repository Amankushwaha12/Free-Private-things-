import {FolderOpen, Lock, Upload} from 'lucide-react';
import {useId, useRef, useState} from 'react';
import type {ChangeEvent, DragEvent} from 'react';
import {useActiveToolTheme} from '../lib/categoryTheme';

interface DropZoneProps {
  accept?: string;
  multiple?: boolean;
  label?: string;
  hint?: string;
  compact?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
}

export function DropZone({
  accept = '.pdf,application/pdf',
  multiple = false,
  label = 'Pick a PDF file',
  hint = 'or drag and drop it right into this box',
  compact = false,
  disabled = false,
  onFiles,
}: DropZoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const {theme} = useActiveToolTheme();

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (list && list.length > 0) {
      onFiles(Array.from(list));
    }
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) {
      onFiles(multiple ? dropped : [dropped[0]]);
    }
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed transition-colors cursor-pointer select-none ${
        compact ? 'px-5 py-6' : 'px-6 py-12 sm:py-16'
      } ${
        disabled
          ? 'opacity-50 cursor-not-allowed border-[#E4E7EC] bg-[#F8F9FA] dark:border-[#1F2937] dark:bg-[#131A26]'
          : dragging
            ? theme.dropZoneDrag
            : theme.dropZoneIdle
      }`}
    >
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleChange}
        className="sr-only"
      />
      <div
        className={`flex items-center justify-center rounded-2xl border transition-transform duration-150 group-hover:-translate-y-0.5 ${theme.iconBox} ${
          compact ? 'mb-2.5 h-10 w-10' : 'mb-4 h-14 w-14'
        }`}
      >
        <Upload className={compact ? 'h-5 w-5' : 'h-6 w-6'} aria-hidden="true" />
      </div>

      <p
        className={`font-bold text-[#111827] dark:text-[#F3F4F6] ${
          compact ? 'text-sm' : 'text-base sm:text-lg'
        }`}
      >
        {dragging ? 'Drop here to open' : label}
      </p>

      {!compact && (
        <span
          className={`mt-4 inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold shadow-xs transition-colors ${theme.solidBg}`}
        >
          <FolderOpen className="h-4 w-4" aria-hidden="true" />
          <span>{multiple ? 'Choose files from device' : 'Choose file from device'}</span>
        </span>
      )}

      <p className="mt-2.5 max-w-md text-center text-xs sm:text-sm text-[#526071] dark:text-[#9CA3AF]">
        {hint}
      </p>

      {!compact && (
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#059669] dark:text-[#34D399]">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Processed locally — your file never leaves your browser</span>
        </p>
      )}
    </div>
  );
}
