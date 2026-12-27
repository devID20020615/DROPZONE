import React, { useRef, useState } from 'react';
import { ArrowLeft, FolderOpen, Plus, QrCode, Trash2, Upload, X } from 'lucide-react';
import { SelectedFile } from '../core/types';
import { formatBytes, getFileCategory, getFileExtension, sanitizeFilename } from '../core/utils';
import { FileCategoryIcon } from './Icons';

interface SenderSelectViewProps {
  files: SelectedFile[];
  allowMulti: boolean;
  isCreating: boolean;
  onToggleMulti: (allow: boolean) => void;
  onAddFiles: (newFiles: SelectedFile[]) => void;
  onRemoveFile: (id: string) => void;
  onClearAll: () => void;
  onStartSharing: () => void;
  onBack: () => void;
}

function buildSelectedFile(file: File, relativePath?: string): SelectedFile {
  const safeName = sanitizeFilename(file.name);
  const category = getFileCategory(safeName, file.type);
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  let thumbnailUrl: string | undefined;
  if (category === 'image' && file.size > 0 && file.size <= 25 * 1024 * 1024) {
    try {
      thumbnailUrl = URL.createObjectURL(file);
    } catch {
      thumbnailUrl = undefined;
    }
  }
  return {
    id,
    file,
    name: safeName,
    size: file.size,
    mimeType: file.type || 'application/octet-stream',
    extension: getFileExtension(safeName),
    category,
    relativePath,
    thumbnailUrl,
  };
}

export function SenderSelectView({
  files,
  allowMulti,
  isCreating,
  onToggleMulti,
  onAddFiles,
  onRemoveFile,
  onClearAll,
  onStartSharing,
  onBack,
}: SenderSelectViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const totalSize = files.reduce((sum, f) => sum + f.size, 0);

  const ingestFileList = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const mapped: SelectedFile[] = [];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || undefined;
      mapped.push(buildSelectedFile(f, rel));
    }
    onAddFiles(mapped);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    ingestFileList(e.dataTransfer.files);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
          What would you like to send?
        </h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          Select any files or a folder. Nothing is uploaded—files stay on your device until a paired
          receiver approves them.
        </p>
      </div>

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          ingestFileList(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        webkitdirectory=""
        onChange={(e) => {
          ingestFileList(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Drop Zone */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={`rounded-xl border border-dashed transition-colors ${
          dragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--surface)]'
        } ${files.length === 0 ? 'py-16 sm:py-20 px-6' : 'py-8 px-6'}`}
      >
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)]">
            <Upload className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-medium text-[var(--ink)]">
              {dragging ? 'Drop your files here' : 'Drag and drop files here'}
            </p>
            <p className="text-xs text-[var(--ink-muted)]">
              Images, videos, archives, PDFs, code, design files, or any format
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Select Files</span>
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-raised)] text-[var(--ink)] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Select Folder</span>
            </button>
          </div>
        </div>
      </div>

      {/* Selected file list */}
      {files.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-4">
            <div className="text-sm text-[var(--ink-secondary)]">
              <span className="font-semibold text-[var(--ink)] tabular-nums">{files.length}</span>{' '}
              {files.length === 1 ? 'file' : 'files'}
              <span aria-hidden="true" className="mx-2 text-[var(--ink-muted)]">·</span>
              <span className="font-mono text-[var(--ink)] tabular-nums">
                {formatBytes(totalSize)}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add more
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear all</span>
              </button>
            </div>
          </div>

          <ul className="divide-y divide-[var(--border)] max-h-[380px] overflow-y-auto">
            {files.map((item) => (
              <li
                key={item.id}
                className="px-5 py-3.5 flex items-center gap-3.5 hover:bg-[var(--surface-raised)]/60 transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center shrink-0 overflow-hidden text-[var(--ink-secondary)]">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <FileCategoryIcon category={item.category} className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--ink)] truncate">{item.name}</p>
                  <p className="text-xs text-[var(--ink-muted)] truncate flex items-center gap-1.5 mt-0.5">
                    <span className="font-mono">{formatBytes(item.size)}</span>
                    {item.extension && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase">{item.extension}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{item.mimeType}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveFile(item.id)}
                  aria-label={`Remove ${item.name}`}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>

          <div className="px-5 py-4 border-t border-[var(--border)] bg-[var(--surface-raised)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <label className="inline-flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowMulti}
                onChange={(e) => onToggleMulti(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
              />
              <span className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                <span className="font-medium text-[var(--ink)] block">
                  Allow multiple receivers (up to 6 devices)
                </span>
                Keeps the same QR code and 6-digit code open so several devices can join at once.
              </span>
            </label>
            <button
              type="button"
              disabled={isCreating}
              onClick={onStartSharing}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <QrCode className="w-4 h-4" />
              <span>{isCreating ? 'Creating session...' : 'Generate QR & Start Sharing'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
