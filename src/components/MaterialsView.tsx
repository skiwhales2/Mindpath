import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookPlus,
  CheckSquare,
  FileText,
  FolderOpen,
  Loader2,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ingestStudyMaterial } from '../lib/api';
import {
  deleteMaterialRecord,
  loadMaterialChunks,
  makeId,
  saveMaterialAndChunks,
} from '../lib/db';
import type { MaterialChunk, StudyMaterial } from '../types/mindpath';
import { MathText } from './MathText';

interface MaterialsViewProps {
  uid: string;
  materials: StudyMaterial[];
  onMaterialsChange: React.Dispatch<React.SetStateAction<StudyMaterial[]>>;
  onBuildCourseFromMaterials: (materialIds: string[]) => void;
}

const FOLDER_SUGGESTIONS = [
  'Electrical Engineering',
  'Mathematics',
  'Physics',
  'Computer Science',
  'Biology',
  'Exam Preparation',
  'General',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function detectFileType(
  file: File,
): { fileType: StudyMaterial['fileType']; mimeType: string } | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return { fileType: 'pdf', mimeType: 'application/pdf' };
  }
  if (lower.endsWith('.docx')) {
    return {
      fileType: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  if (lower.endsWith('.pptx')) {
    return {
      fileType: 'pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    };
  }
  if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) {
    return { fileType: 'txt', mimeType: 'text/plain' };
  }
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    file.type.startsWith('image/')
  ) {
    return { fileType: 'image', mimeType: file.type || 'image/png' };
  }
  return null;
}

export const MaterialsView: React.FC<MaterialsViewProps> = ({
  uid,
  materials,
  onMaterialsChange,
  onBuildCourseFromMaterials,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [folder, setFolder] = useState('General');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [activeFolderFilter, setActiveFolderFilter] = useState<string>('All');
  const [viewFilter, setViewFilter] = useState<'all' | 'needs_look'>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [processingQueue, setProcessingQueue] = useState<
    Array<{
      tempId: string;
      title: string;
      status: 'processing' | 'error';
      errorMessage?: string;
      retryPayload?: Parameters<typeof ingestStudyMaterial>[0];
    }>
  >([]);
  const [previewMaterial, setPreviewMaterial] = useState<StudyMaterial | null>(
    materials[0] || null,
  );
  const [previewChunks, setPreviewChunks] = useState<MaterialChunk[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);

  const folders = useMemo(
    () => Array.from(new Set(['All', ...materials.map((m) => m.folder)])),
    [materials],
  );

  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (activeFolderFilter !== 'All' && m.folder !== activeFolderFilter) return false;
      if (viewFilter === 'needs_look' && m.status === 'ready' && m.chunkCount > 0) return false;
      const q = search.trim().toLowerCase();
      if (q && !`${m.title} ${m.folder} ${m.summary}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [materials, activeFolderFilter, viewFilter, search]);

  const runIngestion = async (
    tempId: string,
    payload: Parameters<typeof ingestStudyMaterial>[0],
    targetFolder: string,
  ) => {
    setProcessingQueue((prev) => {
      const existing = prev.find((p) => p.tempId === tempId);
      if (existing) {
        return prev.map((p) =>
          p.tempId === tempId ? { ...p, status: 'processing', errorMessage: undefined } : p,
        );
      }
      return [...prev, { tempId, title: payload.title, status: 'processing', retryPayload: payload }];
    });

    try {
      const extracted = await ingestStudyMaterial(payload);
      const materialId = makeId('mat');
      const saved = await saveMaterialAndChunks(
        uid,
        {
          id: materialId,
          title: payload.title,
          folder: targetFolder,
          fileType: payload.fileType,
          status: 'ready',
          summary: extracted.summary,
          chunkCount: extracted.chunks.length,
          courseIds: [],
        },
        extracted.chunks,
      );
      onMaterialsChange((prev) => [saved, ...prev]);
      setPreviewMaterial(saved);
      setPreviewChunks(
        extracted.chunks.map((c, idx) => ({
          id: `preview_${idx}`,
          ownerId: uid,
          materialId: saved.id,
          heading: c.heading,
          pageOrSection: c.pageOrSection,
          content: c.content,
          index: idx,
        })),
      );
      setProcessingQueue((prev) => prev.filter((p) => p.tempId !== tempId));
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Extraction failed.';
      setProcessingQueue((prev) =>
        prev.map((p) =>
          p.tempId === tempId
            ? { ...p, status: 'error', errorMessage: msg, retryPayload: payload }
            : p,
        ),
      );
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    for (const file of Array.from(fileList)) {
      const detected = detectFileType(file);
      const tempId = makeId('job');
      if (!detected) {
        setProcessingQueue((prev) => [
          ...prev,
          {
            tempId,
            title: file.name,
            status: 'error',
            errorMessage: 'Use PDF, DOCX, PPTX, TXT, or JPG/PNG/WEBP images.',
          },
        ]);
        continue;
      }
      if (file.size > 15 * 1024 * 1024) {
        setProcessingQueue((prev) => [
          ...prev,
          {
            tempId,
            title: file.name,
            status: 'error',
            errorMessage: 'File exceeds 15 MB limit. Split into smaller chapters first.',
          },
        ]);
        continue;
      }
      if (detected.fileType === 'txt') {
        const rawText = await file.text();
        await runIngestion(
          tempId,
          { title: file.name.replace(/\.[^.]+$/, ''), fileType: 'txt', rawText },
          folder,
        );
      } else {
        const base64Data = await fileToBase64(file);
        await runIngestion(
          tempId,
          {
            title: file.name.replace(/\.[^.]+$/, ''),
            fileType: detected.fileType,
            mimeType: detected.mimeType,
            base64Data,
          },
          folder,
        );
      }
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteTitle.trim() || !pasteText.trim()) return;
    const tempId = makeId('job');
    const title = pasteTitle.trim();
    const rawText = pasteText.trim();
    setPasteTitle('');
    setPasteText('');
    await runIngestion(tempId, { title, fileType: 'pasted', rawText }, folder);
  };

  const handleSelectPreview = async (mat: StudyMaterial) => {
    setPreviewMaterial(mat);
    setLoadingChunks(true);
    try {
      const chunks = await loadMaterialChunks(uid, [mat.id]);
      setPreviewChunks(chunks);
    } finally {
      setLoadingChunks(false);
    }
  };

  const handleDelete = async (materialId: string) => {
    await deleteMaterialRecord(uid, materialId);
    onMaterialsChange((prev) => prev.filter((m) => m.id !== materialId));
    setSelectedIds((prev) => prev.filter((id) => id !== materialId));
    if (previewMaterial?.id === materialId) {
      setPreviewMaterial(null);
      setPreviewChunks([]);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2F8F74] dark:text-[#6AD4B2]">
            Your library
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#2B2733] dark:text-[#F8F5EE]">
            Uploaded materials
          </h1>
          <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            Keep slides, PDFs, photos of notes, and pasted excerpts ready to reuse anytime.
          </p>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your files and notes"
          aria-label="Search your files and notes"
          className="w-full rounded-2xl border border-[#EAE5DA] bg-white px-4 py-2.5 text-sm text-[#2B2733] sm:w-72 dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
        />

        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onBuildCourseFromMaterials(selectedIds)}
            className="btn-teal px-5 py-2.5 text-sm"
          >
            <BookPlus className="h-4 w-4" />
            <span>
              Start a course from {selectedIds.length} {selectedIds.length === 1 ? 'file' : 'files'}
            </span>
          </button>
        )}
      </div>

      {/* Upload / Paste Dropzone */}
      <div className="card-figma p-5 sm:p-6 dark:border-[#363344] dark:bg-[#272531]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-xl bg-[#F3EFE6] p-1 dark:bg-[#1E1D25]">
            <button
              type="button"
              onClick={() => setInputMode('upload')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                inputMode === 'upload'
                  ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                  : 'text-[#6B716E] dark:text-[#9A96A8]'
              }`}
            >
              Upload files
            </button>
            <button
              type="button"
              onClick={() => setInputMode('paste')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                inputMode === 'paste'
                  ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                  : 'text-[#6B716E] dark:text-[#9A96A8]'
              }`}
            >
              Paste notes
            </button>
          </div>

          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-[#6B716E]" />
            <select
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className="rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-1.5 text-xs text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            >
              {FOLDER_SUGGESTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
        </div>

        {inputMode === 'upload' ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#C9C2B4] bg-[#FCFBF8] px-6 py-8 text-center transition-colors hover:border-[#2F8F74] hover:bg-[#DDF0E9]/40 dark:border-[#3A384A] dark:bg-[#1E1D25] dark:hover:border-[#6AD4B2]"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
              <Upload className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#2B2733] dark:text-[#F8F5EE]">
              Drop your files here, or browse
            </p>
            <p className="mt-1 text-xs text-[#6B716E] dark:text-[#9A96A8]">
              PDF, PPTX, DOCX, TXT, or photos of handwritten notes · up to 15 MB each
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        ) : (
          <form onSubmit={(e) => void handlePasteSubmit(e)} className="mt-4 space-y-3">
            <input
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="Title (e.g., Week 4 Thermodynamics Lecture)"
              required
              className="w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            />
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={4}
              required
              placeholder="Paste lecture notes, textbook excerpts, or syllabus outlines..."
              className="w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2.5 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="btn-teal px-5 py-2 text-xs"
              >
                Save material
              </button>
            </div>
          </form>
        )}

        {processingQueue.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-[#EFECE5] pt-4 dark:border-[#363344]">
            {processingQueue.map((job) => (
              <div
                key={job.tempId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-2.5 text-xs dark:border-[#363344] dark:bg-[#1E1D25]"
              >
                <div className="flex items-center gap-2.5">
                  {job.status === 'processing' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#2F8F74] dark:text-[#6AD4B2]" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-[#C4533E]" />
                  )}
                  <span className="font-semibold text-[#2B2733] dark:text-[#F8F5EE]">
                    {job.title}
                  </span>
                  <span className="text-[#6B716E] dark:text-[#9A96A8]">
                    {job.status === 'processing' ? 'Reading pages & ideas...' : job.errorMessage}
                  </span>
                </div>
                {job.status === 'error' && (
                  <div className="flex items-center gap-2">
                    {job.retryPayload && (
                      <button
                        type="button"
                        onClick={() => void runIngestion(job.tempId, job.retryPayload!, folder)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#EAE5DA] bg-white px-2.5 py-1 font-medium text-[#2B2733] dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setProcessingQueue((prev) => prev.filter((p) => p.tempId !== job.tempId))
                      }
                      className="text-[#6B716E]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3-Column Library: Folders | Materials List | Preview Rail */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Folders Column */}
        <aside className="card-figma min-w-0 p-4 lg:col-span-3 dark:border-[#363344] dark:bg-[#272531]">
          <p className="px-2 text-[11px] font-semibold uppercase tracking-widest text-[#6B716E] dark:text-[#9A96A8]">
            Folders
          </p>
          <div className="mt-2.5 space-y-1">
            {folders.map((f) => {
              const count =
                f === 'All' ? materials.length : materials.filter((m) => m.folder === f).length;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setActiveFolderFilter(f)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    activeFolderFilter === f
                      ? 'bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                      : 'text-[#4F5A56] hover:bg-[#F3EFE6] dark:text-[#C4C0CE] dark:hover:bg-[#2C2A38]'
                  }`}
                >
                  <span className="truncate">{f}</span>
                  <span className="font-mono text-[11px] opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Materials List Column */}
        <div className="min-w-0 space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1 rounded-xl bg-[#F3EFE6] p-1 dark:bg-[#1E1D25]">
              <button
                type="button"
                onClick={() => setViewFilter('all')}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${
                  viewFilter === 'all'
                    ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                    : 'text-[#6B716E] dark:text-[#9A96A8]'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setViewFilter('needs_look')}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${
                  viewFilter === 'needs_look'
                    ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                    : 'text-[#6B716E] dark:text-[#9A96A8]'
                }`}
              >
                Needs a look
              </button>
            </div>
            <span className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
              {filteredMaterials.length} item{filteredMaterials.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredMaterials.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D9D3C7] bg-white p-10 text-center dark:border-[#363344] dark:bg-[#272531]">
              <FileText className="mx-auto h-7 w-7 text-[#8E938F]" />
              <p className="mt-3 text-sm font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                Nothing here yet
              </p>
              <p className="mt-1 text-xs text-[#6B716E] dark:text-[#9A96A8]">
                {search ? 'No files match your search.' : 'Drop a file above to see it indexed and ready to study.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMaterials.map((mat) => {
                const selected = selectedIds.includes(mat.id);
                const active = previewMaterial?.id === mat.id;
                return (
                  <div
                    key={mat.id}
                    onClick={() => void handleSelectPreview(mat)}
                    className={`cursor-pointer rounded-2xl border bg-white p-4 transition-all dark:bg-[#272531] ${
                      active
                        ? 'border-[#2F8F74] ring-2 ring-[#2F8F74]/15 dark:border-[#6AD4B2]'
                        : 'border-[#EAE5DA] hover:border-[#2F8F74]/40 dark:border-[#363344]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelect(mat.id);
                          }}
                          className="mt-0.5 shrink-0"
                          aria-label={`Select ${mat.title}`}
                        >
                          {selected ? (
                            <CheckSquare className="h-4 w-4 text-[#2F8F74] dark:text-[#6AD4B2]" />
                          ) : (
                            <Square className="h-4 w-4 text-[#B7B1A3] dark:text-[#666277]" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                            {mat.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                            {mat.folder} · {mat.fileType.toUpperCase()} · {mat.chunkCount} sections
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(mat.id);
                        }}
                        aria-label={`Delete ${mat.title}`}
                        className="rounded-lg p-1 text-[#8E938F] hover:bg-[#FDEEE9] hover:text-[#C4533E]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Live Preview Rail */}
        <aside className="card-figma min-w-0 p-5 lg:col-span-4 dark:border-[#363344] dark:bg-[#272531]">
          {!previewMaterial ? (
            <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center text-xs text-[#6B716E] dark:text-[#9A96A8]">
              <FileText className="h-7 w-7 opacity-40" />
              <p className="mt-2">Select a file to preview its extracted notes & formulas.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <span className="rounded-md bg-[#DDF0E9] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                  {previewMaterial.fileType}
                </span>
                <h3 className="mt-2 font-display text-lg font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                  {previewMaterial.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4F5A56] dark:text-[#C4C0CE]">
                  {previewMaterial.summary}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onBuildCourseFromMaterials([previewMaterial.id])}
                className="btn-teal w-full px-4 py-2.5 text-xs"
              >
                <BookPlus className="h-4 w-4" />
                <span>Start a course from this</span>
              </button>

              <div className="space-y-2.5 border-t border-[#EFECE5] pt-4 dark:border-[#363344]">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#6B716E] dark:text-[#9A96A8]">
                  Extracted preview
                </p>
                {loadingChunks ? (
                  <div className="flex items-center gap-2 text-xs text-[#6B716E]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Loading preview...</span>
                  </div>
                ) : previewChunks.length === 0 ? (
                  <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                    Tap again to load extracted sections.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {previewChunks.slice(0, 6).map((chunk) => (
                      <div
                        key={chunk.id}
                        className="rounded-xl border border-[#EFECE5] bg-[#FCFBF8] p-3 text-xs dark:border-[#363344] dark:bg-[#1E1D25]"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-[#2B2733] dark:text-[#F8F5EE]">
                          <span className="truncate">{chunk.heading}</span>
                          <span className="shrink-0 font-mono text-[10px] text-[#6B716E]">
                            {chunk.pageOrSection}
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-4 text-[#4F5A56] dark:text-[#C4C0CE]">
                          <MathText text={chunk.content} inline />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
