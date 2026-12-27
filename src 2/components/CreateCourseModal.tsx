import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  FolderOpen,
  Home,
  Lightbulb,
  Loader2,
  Sparkles,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { generateCourseCurriculum, ingestStudyMaterial } from '../lib/api';
import {
  createCourseWithKcs,
  loadMaterialChunks,
  makeId,
  saveMaterialAndChunks,
} from '../lib/db';
import type { Course, KnowledgeComponent, StudyMaterial, UserProfile } from '../types/mindpath';

interface CreateCourseModalProps {
  uid: string;
  profile: UserProfile;
  materials: StudyMaterial[];
  preselectedMaterialIds: string[];
  onClose: () => void;
  onCourseCreated: (course: Course, kcs: KnowledgeComponent[]) => void;
  onMaterialCreated?: (material: StudyMaterial) => void;
}

type BuildStage = 0 | 1 | 2 | 3 | 4;

const BUILD_STEPS = [
  { title: 'Reading your files', subtitle: 'Gathering key sections, notes, and formulas' },
  { title: 'Finding key ideas', subtitle: 'Mapping concepts and prerequisites gently' },
  { title: 'Organizing modules', subtitle: 'Grouping ideas into a calm, logical order' },
  { title: 'Saving your course', subtitle: 'Creating your outline and mastery tracker' },
  { title: 'Ready to explore', subtitle: 'Opening your new study space' },
];

export const CreateCourseModal: React.FC<CreateCourseModalProps> = ({
  uid,
  profile,
  materials,
  preselectedMaterialIds,
  onClose,
  onCourseCreated,
  onMaterialCreated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceTab, setSourceTab] = useState<'upload' | 'paste' | 'topic'>(
    preselectedMaterialIds.length > 0 ? 'upload' : 'upload',
  );
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>(
    preselectedMaterialIds,
  );
  const [courseNameHint, setCourseNameHint] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [learningGoal, setLearningGoal] = useState(
    profile.learningGoal || 'Build calm understanding and steady exam readiness',
  );
  const [depth, setDepth] = useState<'overview' | 'balanced' | 'comprehensive'>('balanced');
  const [examDate, setExamDate] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [buildStage, setBuildStage] = useState<BuildStage>(0);
  const [buildModulesPreview, setBuildModulesPreview] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    if (!generating) return;
    const timers = [
      window.setTimeout(() => setBuildStage((s) => (s < 1 ? 1 : s)), 1800),
      window.setTimeout(() => setBuildStage((s) => (s < 2 ? 2 : s)), 4500),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [generating]);

  const toggleMaterial = (id: string) => {
    setSelectedMaterialIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setUploadingFile(true);

    try {
      for (const file of Array.from(files)) {
        setUploadStatus(`Reading ${file.name}...`);
        const ext = file.name.split('.').pop()?.toLowerCase() || 'txt';
        let fileType: StudyMaterial['fileType'] = 'txt';
        if (ext === 'pdf') fileType = 'pdf';
        else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) fileType = 'image';
        else if (ext === 'docx') fileType = 'docx';
        else if (ext === 'pptx') fileType = 'pptx';

        let ingested;
        if (fileType === 'txt') {
          const text = await file.text();
          ingested = await ingestStudyMaterial({
            title: file.name,
            fileType: 'txt',
            rawText: text,
          });
        } else {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const res = typeof reader.result === 'string' ? reader.result : '';
              resolve(res.split(',')[1] || res);
            };
            reader.onerror = () => reject(new Error('Could not read file.'));
            reader.readAsDataURL(file);
          });
          ingested = await ingestStudyMaterial({
            title: file.name,
            fileType,
            mimeType: file.type || undefined,
            base64Data,
          });
        }

        const mat = await saveMaterialAndChunks(
          uid,
          {
            id: makeId('mat'),
            title: file.name,
            folder: 'Course Uploads',
            fileType,
            status: 'ready',
            summary: ingested.summary,
            chunkCount: ingested.chunks.length,
            courseIds: [],
          },
          ingested.chunks,
        );
        onMaterialCreated?.(mat);
        setSelectedMaterialIds((prev) => [...prev, mat.id]);
        if (!courseNameHint.trim()) {
          setCourseNameHint(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
        }
      }
      setUploadStatus(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read uploaded file.');
      setUploadStatus(null);
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setWarnings([]);

    if (sourceTab === 'upload' && selectedMaterialIds.length === 0) {
      setErrorMsg('Upload a file, select one from your library, or switch to Paste text / Topic.');
      return;
    }
    if (sourceTab === 'paste' && !pastedText.trim()) {
      setErrorMsg('Paste some notes or text to build your course from.');
      return;
    }
    if (sourceTab === 'topic' && !topic.trim() && !courseNameHint.trim()) {
      setErrorMsg('Enter a topic name to generate your course.');
      return;
    }

    setGenerating(true);
    setBuildStage(0);
    setBuildModulesPreview([]);

    try {
      let sourceChunks: Array<{
        materialTitle: string;
        heading: string;
        pageOrSection: string;
        content: string;
      }> = [];
      let activeMaterialIds: string[] = [];
      const mode: 'material' | 'topic' = sourceTab === 'topic' ? 'topic' : 'material';

      if (sourceTab === 'paste') {
        setBuildStage(0);
        const title = pastedTitle.trim() || courseNameHint.trim() || 'Pasted Study Notes';
        const ingested = await ingestStudyMaterial({
          title,
          fileType: 'pasted',
          rawText: pastedText.trim(),
        });
        const mat = await saveMaterialAndChunks(
          uid,
          {
            id: makeId('mat'),
            title,
            folder: 'Pasted Notes',
            fileType: 'pasted',
            status: 'ready',
            summary: ingested.summary,
            chunkCount: ingested.chunks.length,
            courseIds: [],
          },
          ingested.chunks,
        );
        onMaterialCreated?.(mat);
        activeMaterialIds = [mat.id];
        sourceChunks = ingested.chunks.map((c) => ({
          materialTitle: title,
          heading: c.heading,
          pageOrSection: c.pageOrSection,
          content: c.content,
        }));
      } else if (sourceTab === 'upload') {
        activeMaterialIds = selectedMaterialIds;
        const matMap = new Map(materials.map((m) => [m.id, m.title]));
        const loaded = await loadMaterialChunks(uid, selectedMaterialIds);
        sourceChunks = loaded.map((c) => ({
          materialTitle: matMap.get(c.materialId) || 'Source Material',
          heading: c.heading,
          pageOrSection: c.pageOrSection,
          content: c.content,
        }));
      }

      setBuildStage(1);
      const generated = await generateCourseCurriculum({
        mode,
        topic:
          mode === 'topic'
            ? (topic.trim() || courseNameHint.trim())
            : courseNameHint.trim() || undefined,
        educationLevel: profile.educationLevel,
        learningGoal: learningGoal.trim(),
        depth,
        examDate: examDate || undefined,
        chunks: sourceChunks.length > 0 ? sourceChunks : undefined,
      });

      if (generated.warnings && generated.warnings.length > 0) {
        setWarnings(generated.warnings);
      }

      setBuildStage(2);
      setBuildModulesPreview(generated.modules.map((m) => m.title));

      setBuildStage(3);
      const courseId = makeId('crs');
      const { course, kcs } = await createCourseWithKcs(
        uid,
        {
          id: courseId,
          title: generated.title,
          description: generated.description,
          subject: generated.subject,
          difficulty: generated.difficulty,
          sourceType: mode,
          materialIds: activeMaterialIds,
          examDate: examDate || undefined,
          modules: generated.modules,
        },
        generated.kcs,
      );

      setBuildStage(4);
      window.setTimeout(() => onCourseCreated(course, kcs), 450);
    } catch (err) {
      setGenerating(false);
      setErrorMsg(
        (() => {
          if (!(err instanceof Error)) return 'Unable to generate course.';
          try {
            const parsed = JSON.parse(err.message) as { error?: string; path?: string };
            if (parsed?.error) return parsed.error;
          } catch {
            // Plain text error
          }
          return err.message;
        })(),
      );
    }
  };

  const selectedCount = sourceTab === 'upload' ? selectedMaterialIds.length : sourceTab === 'paste' ? (pastedText.trim() ? 1 : 0) : 0;
  const estModules = depth === 'overview' ? '2–3 modules' : depth === 'comprehensive' ? '4–6 modules' : '3–4 modules';
  const progressPct = [18, 42, 68, 88, 100][buildStage];

  // Building Your Course progress screen matching Desktop___Building_your_course
  if (generating) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-[#FBF6EE] text-[#2B2733] dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
        <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F2EE] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#1D6452] dark:bg-[#1D3731] dark:text-[#7ADBBC]">
            <Sparkles className="h-3 w-3" />
            Building · almost ready
          </span>
          <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">
            Building {courseNameHint || topic || 'your new course'}
          </h1>
          <p className="mt-1.5 text-sm text-[#5F6761] dark:text-[#B3AFA6]">
            Take a breath — we’re reading your material and shaping it into calm, bite-sized lessons.
          </p>

          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="card-figma p-6 shadow-xs lg:col-span-7 dark:border-[#363344] dark:bg-[#272531]">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span>Your course is taking shape</span>
                <span className="font-mono tabular-nums text-[#2F8F74] dark:text-[#6AD4B2]">
                  {progressPct}%
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EFEBE2] dark:bg-[#2E2C3A]">
                <div
                  className="h-full rounded-full bg-[#2F8F74] transition-all duration-700 dark:bg-[#6AD4B2]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="mt-6 space-y-4">
                {BUILD_STEPS.map((st, idx) => {
                  const done = idx < buildStage;
                  const active = idx === buildStage;
                  return (
                    <div key={st.title} className="flex items-start gap-3.5">
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                          done
                            ? 'border-[#2F8F74] bg-[#2F8F74] text-white dark:border-[#6AD4B2] dark:bg-[#6AD4B2] dark:text-[#1C1B23]'
                            : active
                              ? 'border-[#E09145] bg-[#FDF1E4] text-[#E09145] dark:bg-[#3B2E24]'
                              : 'border-[#E4DDD0] bg-[#F8F5EE] text-[#B5AEA1] dark:border-[#363344] dark:bg-[#292834]'
                        }`}
                      >
                        {done ? (
                          <Check className="h-4 w-4 stroke-[3]" />
                        ) : active ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-current" />
                        )}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                          <span className={idx > buildStage ? 'text-[#858D86]' : ''}>{st.title}</span>
                          {active && (
                            <span className="rounded-full bg-[#FDF1E4] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#9A5B1F] dark:bg-[#3B2E24] dark:text-[#F2A65A]">
                              In progress
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#747C76] dark:text-[#9A968E]">{st.subtitle}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-5 min-w-0 lg:col-span-5">
              {warnings.length > 0 && (
                <div className="rounded-3xl border border-[#F5E0A3] bg-[#FFF8E4] p-5 text-xs dark:border-[#5C4B1D] dark:bg-[#2E2716]">
                  <div className="font-semibold text-[#6F520B] dark:text-[#F5DC8E]">
                    A small heads-up about your notes
                  </div>
                  <p className="mt-1 leading-relaxed text-[#7D652B] dark:text-[#E5CF8B]">
                    {warnings[0]}
                  </p>
                </div>
              )}

              <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                  Modules appearing
                </p>
                <div className="mt-3 space-y-2.5">
                  {buildModulesPreview.length > 0 ? (
                    buildModulesPreview.map((title, i) => (
                      <div
                        key={title}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-[#EFEAE0] bg-[#FBF9F5] px-4 py-3 dark:border-[#2E2C3A] dark:bg-[#1B1A22]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E5F2EE] font-mono text-xs font-semibold text-[#1D6452] dark:bg-[#1D3731] dark:text-[#7ADBBC]">
                            {i + 1}
                          </span>
                          <span className="truncate text-sm font-medium">{title}</span>
                        </div>
                        <Check className="h-4 w-4 shrink-0 text-[#2F8F74] dark:text-[#6AD4B2]" />
                      </div>
                    ))
                  ) : (
                    [1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="flex items-center gap-3 rounded-2xl bg-[#F8F5EE] px-4 py-3 dark:bg-[#292834]"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/70 font-mono text-xs text-[#A39B8C] dark:bg-[#1D1C24]">
                          {n}
                        </span>
                        <div className="h-3 w-3/4 animate-pulse rounded-full bg-[#E5DEC9] dark:bg-[#3A384A]" />
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 flex items-center gap-4">
            <button
              type="button"
              onClick={onClose}
              className="btn-white px-5 py-2.5 text-sm"
            >
              <Home className="h-4 w-4" />
              <span>Keep browsing</span>
            </button>
            <span className="text-xs text-[#747C76] dark:text-[#9A968E]">
              We’ll open your course automatically once it’s ready.
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#1C1B23]/50 p-3 backdrop-blur-xs sm:p-6">
      <div className="mx-auto my-2 max-w-[980px] rounded-[28px] border border-[#EAE5DA] bg-[#FBF6EE] shadow-2xl dark:border-[#363344] dark:bg-[#1C1B23]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EAE5DA] px-6 py-5 sm:px-8 dark:border-[#2E2C3A]">
          <div>
            <p className="text-xs text-[#858D86]">Courses › New course</p>
            <h2 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">
              Create a course from your materials
            </h2>
            <p className="mt-1 text-sm text-[#5F6761] dark:text-[#B3AFA6]">
              Bring whatever you have — we’ll turn it into calm, bite-sized lessons and practice.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#5F6761] hover:bg-[#EFEBE2] dark:bg-[#272531] dark:text-[#D5D1C8]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 gap-6 p-3 sm:p-8 lg:grid-cols-12">
          {/* Left Column: Sources */}
          <div className="min-w-0 space-y-5 card-figma p-4 sm:p-5 lg:col-span-7 dark:border-[#363344] dark:bg-[#272531]">
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#F8F5EE] p-1 dark:bg-[#1B1A22]">
              {[
                { id: 'upload' as const, label: 'Upload files', icon: Upload },
                { id: 'paste' as const, label: 'Paste text', icon: ClipboardPaste },
                { id: 'topic' as const, label: 'Type a topic', icon: Type },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = sourceTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSourceTab(tab.id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#292834] dark:text-[#F4F1EB]'
                        : 'text-[#6B726C] dark:text-[#9A968E]'
                    }`}
                  >
                    <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {sourceTab === 'upload' && (
              <>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#82C0AE] bg-[#F4FBF8] px-5 py-8 text-center transition-colors hover:bg-[#EAF6F1] dark:border-[#356F5D] dark:bg-[#192B26]"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.pptx,.txt,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => void handleFileUpload(e.target.files)}
                    className="hidden"
                  />
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E5F2EE] text-[#2F8F74] dark:bg-[#23433A] dark:text-[#6AD4B2]">
                    {uploadingFile ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Upload className="h-5 w-5" />
                    )}
                  </span>
                  <div className="mt-3 text-sm font-semibold">
                    {uploadStatus || 'Drop your files here, or browse'}
                  </div>
                  <p className="mt-1 text-xs text-[#5F6761] dark:text-[#B3AFA6]">
                    Lecture PDFs, slides, handouts, photos of handwritten notes, Word docs.
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8CA] bg-white px-4 py-2 text-xs font-medium text-[#2B2733] dark:border-[#3A384A] dark:bg-[#292834] dark:text-[#F4F1EB]">
                    <FolderOpen className="h-3.5 w-3.5" />
                    Browse files
                  </span>
                </div>

                {/* Reuse from library */}
                <div className="rounded-2xl bg-[#F8F5EE] p-4 dark:bg-[#1B1A22]">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <FolderOpen className="h-3.5 w-3.5 text-[#5F6761]" />
                      Reuse from your library ({materials.length})
                    </span>
                    {selectedMaterialIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedMaterialIds([])}
                        className="font-medium text-[#747C76] hover:text-[#2B2733]"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                  {materials.length === 0 ? (
                    <p className="mt-2 text-xs text-[#747C76] dark:text-[#9A968E]">
                      Uploaded files will automatically be saved here so you can reuse them anytime.
                    </p>
                  ) : (
                    <div className="mt-3 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                      {materials.map((m) => {
                        const checked = selectedMaterialIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleMaterial(m.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                              checked
                                ? 'border-[#2F8F74] bg-[#E5F2EE] text-[#1D6452] dark:border-[#6AD4B2] dark:bg-[#1D3731] dark:text-[#7ADBBC]'
                                : 'border-[#DFD8CA] bg-white text-[#4D554F] dark:border-[#363344] dark:bg-[#272531] dark:text-[#D5D1C8]'
                            }`}
                          >
                            {checked ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" />
                            )}
                            <span className="max-w-[200px] truncate">{m.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            {sourceTab === 'paste' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                    Notes title
                  </label>
                  <input
                    type="text"
                    value={pastedTitle}
                    onChange={(e) => setPastedTitle(e.target.value)}
                    placeholder="e.g., Week 4 Transfer Functions Notes"
                    className="mt-1.5 w-full rounded-xl border border-[#DFD8CA] bg-[#FBF9F5] px-3.5 py-2.5 text-sm dark:border-[#363344] dark:bg-[#1B1A22]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                    Paste your notes or syllabus
                  </label>
                  <textarea
                    rows={8}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Paste lecture notes, textbook excerpts, or a course outline here..."
                    className="mt-1.5 w-full rounded-xl border border-[#DFD8CA] bg-[#FBF9F5] px-3.5 py-3 text-sm leading-relaxed dark:border-[#363344] dark:bg-[#1B1A22]"
                  />
                </div>
              </div>
            )}

            {sourceTab === 'topic' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                    What would you like to learn?
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g., Control Systems I: Laplace Transforms & Stability"
                    className="mt-1.5 w-full rounded-xl border border-[#DFD8CA] bg-[#FBF9F5] px-4 py-3 text-sm dark:border-[#363344] dark:bg-[#1B1A22]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                    Your goal (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={learningGoal}
                    onChange={(e) => setLearningGoal(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#DFD8CA] bg-[#FBF9F5] px-4 py-2.5 text-sm dark:border-[#363344] dark:bg-[#1B1A22]"
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-2xl border border-[#F0C8C8] bg-[#FCECEC] p-3 text-xs text-[#8F2E2E] dark:border-[#6B3232] dark:bg-[#3A1F22] dark:text-[#F5B4B4]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Right Column: Settings & Create CTA */}
          <div className="space-y-4 min-w-0 lg:col-span-5">
            <div className="space-y-5 card-figma p-5 dark:border-[#363344] dark:bg-[#272531]">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                  Course name (optional)
                </label>
                <input
                  type="text"
                  value={courseNameHint}
                  onChange={(e) => setCourseNameHint(e.target.value)}
                  placeholder="We’ll suggest one from your files"
                  className="mt-1.5 w-full rounded-xl border border-[#DFD8CA] bg-[#FBF9F5] px-3.5 py-2.5 text-sm dark:border-[#363344] dark:bg-[#1B1A22]"
                />
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                  Starting pace
                </p>
                <div className="mt-2 space-y-2">
                  {[
                    { id: 'overview' as const, label: 'Gentle start', desc: 'Lots of examples, small steps' },
                    { id: 'balanced' as const, label: 'Steady', desc: 'Balanced pace — recommended' },
                    { id: 'comprehensive' as const, label: 'Challenge me', desc: 'Fewer hints, deeper coverage' },
                  ].map((opt) => {
                    const active = depth === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDepth(opt.id)}
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all ${
                          active
                            ? 'border-2 border-[#2F8F74] bg-[#F2FAF7] dark:border-[#6AD4B2] dark:bg-[#192B26]'
                            : 'border-[#EAE5DA] bg-[#FBF9F5] dark:border-[#363344] dark:bg-[#1B1A22]'
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                            active
                              ? 'border-[#2F8F74] dark:border-[#6AD4B2]'
                              : 'border-[#C7BFB1]'
                          }`}
                        >
                          {active && (
                            <span className="h-2 w-2 rounded-full bg-[#2F8F74] dark:bg-[#6AD4B2]" />
                          )}
                        </span>
                        <div>
                          <div className="text-sm font-semibold">{opt.label}</div>
                          <div className="text-xs text-[#747C76] dark:text-[#9A968E]">{opt.desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#858D86]">
                  Exam date (optional)
                </label>
                <div className="relative mt-1.5">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#858D86]" />
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full rounded-xl border border-[#DFD8CA] bg-[#FBF9F5] py-2.5 pl-9 pr-3 text-sm dark:border-[#363344] dark:bg-[#1B1A22]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl border border-[#F4D5B5] bg-[#FDF1E4] px-4 py-3 text-xs dark:border-[#4D3B2B] dark:bg-[#2C241E]">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#E09145]" />
              <div>
                <div className="font-semibold text-[#5A3918] dark:text-[#F8DEC3]">
                  About {estModules}
                </div>
                <div className="text-[#8C6136] dark:text-[#CCA680]">
                  {selectedCount > 0
                    ? `Using ${selectedCount} selected source${selectedCount === 1 ? '' : 's'}. `
                    : ''}
                  Most lessons take 5–8 minutes.
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={uploadingFile}
              className="btn-teal w-full py-3.5 text-[14.5px]"
            >
              <BookOpen className="h-4 w-4" />
              <span>Create course</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
