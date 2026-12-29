import React, { useCallback, useRef, useState } from 'react';
import { Play, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import {
  clearAllSessions,
  deleteHistorySession,
  extractApiError,
  resolveAssetUrl,
  runProcessAll,
  updateSessionMeta,
  uploadImages,
} from '../services/api';
import type { InfrastructureCategory, InspectionSession, NavPage } from '../types/inspection';

interface UploadPageProps {
  sessions: InspectionSession[];
  onRefresh: (selectSessionId?: string) => Promise<void>;
  onSelectSession: (sessionId: string, page?: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface PendingFile {
  id: string;
  file: File;
  previewUrl: string;
  width: number | null;
  height: number | null;
  error: string | null;
}

const CATEGORIES: InfrastructureCategory[] = ['Road', 'Bridge', 'Building', 'Public Infrastructure'];
const MAX_MB = 12;

export const UploadPage: React.FC<UploadPageProps> = ({
  sessions,
  onRefresh,
  onSelectSession,
  onNotify,
}) => {
  const [category, setCategory] = useState<InfrastructureCategory>('Road');
  const [notes, setNotes] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);

  const inspectFile = (file: File): Promise<PendingFile> =>
    new Promise((resolve) => {
      const extOk = /\.(jpe?g|png)$/i.test(file.name);
      const mimeOk = ['image/jpeg', 'image/png', 'image/jpg'].includes(file.type.toLowerCase());
      const sizeOk = file.size <= MAX_MB * 1024 * 1024;
      const previewUrl = URL.createObjectURL(file);

      let error: string | null = null;
      if (!extOk || !mimeOk) error = 'Unsupported format (use JPG, JPEG, or PNG).';
      else if (!sizeOk) error = `Exceeds ${MAX_MB} MB limit.`;

      if (error) {
        resolve({ id: `${file.name}-${Date.now()}-${Math.random()}`, file, previewUrl, width: null, height: null, error });
        return;
      }

      const img = new Image();
      img.onload = () => {
        resolve({
          id: `${file.name}-${Date.now()}-${Math.random()}`,
          file,
          previewUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          error: null,
        });
      };
      img.onerror = () => {
        resolve({
          id: `${file.name}-${Date.now()}-${Math.random()}`,
          file,
          previewUrl,
          width: null,
          height: null,
          error: 'Could not read image dimensions.',
        });
      };
      img.src = previewUrl;
    });

  const handleAddFiles = useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const items = await Promise.all(files.map(inspectFile));
    setPending((prev) => [...prev, ...items]);
  }, []);

  const removePending = (id: string) => {
    setPending((prev) => {
      const found = prev.find((p) => p.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const clearPending = () => {
    for (const p of pending) URL.revokeObjectURL(p.previewUrl);
    setPending([]);
  };

  const handleUpload = async () => {
    const valid = pending.filter((p) => !p.error).map((p) => p.file);
    if (valid.length === 0) {
      onNotify('error', 'Select at least one valid JPG, JPEG, or PNG image.');
      return;
    }

    setUploading(true);
    setUploadPct(0);
    try {
      const res = await uploadImages(valid, category, notes.trim(), setUploadPct);
      clearPending();
      setNotes('');
      await onRefresh(res.sessions[0]?.id);
      onNotify(
        'success',
        `Uploaded ${res.uploadedCount} image${res.uploadedCount === 1 ? '' : 's'} securely to the backend.`
      );
      if (res.errors.length > 0) {
        onNotify('info', `${res.errors.length} file(s) skipped due to validation errors.`);
      }
    } catch (err) {
      onNotify('error', extractApiError(err, 'Image upload failed.'));
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  };

  const handleReplaceSaved = async (sessionId: string, file: File) => {
    try {
      const checked = await inspectFile(file);
      if (checked.error) {
        URL.revokeObjectURL(checked.previewUrl);
        onNotify('error', checked.error);
        return;
      }
      URL.revokeObjectURL(checked.previewUrl);
      const existing = sessions.find((s) => s.id === sessionId);
      const targetCategory = existing?.expectedCategory ?? category;
      const res = await uploadImages([file], targetCategory, existing?.notes ?? '');
      if (res.sessions[0]) {
        await deleteHistorySession(sessionId);
        await onRefresh(res.sessions[0].id);
        onNotify('success', `Replaced image with ${file.name}.`);
      }
    } catch (err) {
      onNotify('error', extractApiError(err, 'Failed to replace image.'));
    } finally {
      setReplacingId(null);
    }
  };

  const handleRunFull = async (sessionId: string) => {
    setProcessingId(sessionId);
    try {
      await runProcessAll(sessionId);
      await onRefresh(sessionId);
      onNotify('success', 'Full multi-level inspection pipeline completed.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Full pipeline processing failed.'));
    } finally {
      setProcessingId(null);
    }
  };

  const handleDeleteSaved = async (sessionId: string) => {
    try {
      await deleteHistorySession(sessionId);
      await onRefresh();
      onNotify('info', `Removed inspection session ${sessionId}.`);
    } catch (err) {
      onNotify('error', extractApiError(err, 'Failed to remove session.'));
    }
  };

  const handleClearAllSaved = async () => {
    try {
      const { deletedCount } = await clearAllSessions();
      setConfirmClearAll(false);
      await onRefresh();
      onNotify('info', `Cleared ${deletedCount} inspection session(s).`);
    } catch (err) {
      onNotify('error', extractApiError(err, 'Failed to clear sessions.'));
    }
  };

  const handleCategoryChange = async (sessionId: string, nextCategory: InfrastructureCategory) => {
    try {
      await updateSessionMeta(sessionId, nextCategory);
      await onRefresh(sessionId);
      onNotify('success', `Updated expected category to ${nextCategory}.`);
    } catch (err) {
      onNotify('error', extractApiError(err, 'Failed to update category.'));
    }
  };

  const validCount = pending.filter((p) => !p.error).length;

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white">Infrastructure Image Upload</h1>
            <p className="mt-1 text-sm text-slate-400">
              Upload real JPG, JPEG, or PNG images (max {MAX_MB} MB each). Every analysis stage processes your uploaded files directly on the backend.
            </p>
          </div>
        </div>

        {/* Category & Notes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="upload-category" className="block text-xs font-medium text-slate-300 mb-1.5">
              Expected Infrastructure Category
            </label>
            <select
              id="upload-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as InfrastructureCategory)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3.5 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="upload-notes" className="block text-xs font-medium text-slate-300 mb-1.5">
              Site / Location Notes (optional)
            </label>
            <input
              id="upload-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Northbound lane near junction marker 4"
              maxLength={300}
              className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleAddFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors cursor-pointer ${
            dragActive
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-slate-700 bg-[#0A111E] hover:border-cyan-400/60 hover:bg-slate-900/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleAddFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            <UploadCloud className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-100">
            Drag and drop infrastructure images here, or click to browse
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Supports multiple JPG, JPEG, and PNG files · Up to {MAX_MB} MB per image
          </p>
        </div>

        {/* Hidden replace input */}
        <input
          ref={replaceInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && replacingId) {
              void handleReplaceSaved(replacingId, file);
            }
            e.target.value = '';
          }}
        />

        {/* Pending Queue */}
        {pending.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-200">
                Ready to Upload ({validCount} valid of {pending.length})
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={clearPending}
                  disabled={uploading}
                  className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={uploading || validCount === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {uploading ? `Uploading ${uploadPct}%...` : `Upload ${validCount} Image${validCount === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>

            {uploading && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-all duration-150"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {pending.map((item) => (
                <div key={item.id} className="glass-subtle rounded-lg overflow-hidden">
                  <div className="aspect-[16/10] bg-[#060B14]">
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="p-3 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-slate-100 truncate">{item.file.name}</span>
                      <button
                        type="button"
                        onClick={() => removePending(item.id)}
                        className="text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      {(item.file.size / 1024).toFixed(1)} KB
                      {item.width && item.height ? ` · ${item.width}×${item.height} px` : ''}
                    </div>
                    {item.error ? (
                      <div className="text-[11px] text-rose-400">{item.error}</div>
                    ) : (
                      <div className="text-[11px] text-emerald-400">Validated · Ready</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Saved Uploaded Images */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Uploaded Infrastructure Images ({sessions.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Stored securely on backend disk and tracked in SQLite.
            </p>
          </div>
          {sessions.length > 0 && (
            <div>
              {!confirmClearAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All Images
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-rose-300">Delete all {sessions.length} sessions?</span>
                  <button
                    type="button"
                    onClick={handleClearAllSaved}
                    className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400 cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700/80 py-10 px-4 text-center text-sm text-slate-400">
            No images uploaded yet. Add road, bridge, building, or public infrastructure images above.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sessions.map((s) => (
              <div key={s.id} className="glass-subtle rounded-lg overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-[#060B14]">
                  <img
                    src={resolveAssetUrl(s.originalUrl)}
                    alt={s.originalFilename}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                      <span className="text-cyan-300">{s.id}</span>
                      <span className="capitalize">{s.processingStatus}</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-100 truncate">
                      {s.originalFilename}
                    </div>
                    <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-400">
                      {s.width}×{s.height} px · {(s.fileSizeBytes / 1024).toFixed(1)} KB
                    </div>
                  </div>

                  <select
                    value={s.expectedCategory}
                    onChange={(e) => void handleCategoryChange(s.id, e.target.value as InfrastructureCategory)}
                    aria-label={`Category for ${s.originalFilename}`}
                    className="w-full rounded-md border border-slate-700 bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      disabled={processingId === s.id}
                      onClick={() => void handleRunFull(s.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {processingId === s.id ? 'Processing...' : 'Run Full Analysis'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectSession(s.id, 'low-level')}
                      className="rounded-md border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplacingId(s.id);
                        replaceInputRef.current?.click();
                      }}
                      title="Replace image"
                      aria-label={`Replace ${s.originalFilename}`}
                      className="rounded-md border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSaved(s.id)}
                      title="Remove image"
                      aria-label={`Remove ${s.originalFilename}`}
                      className="rounded-md border border-slate-700 p-1.5 text-slate-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
