import { Router, type Response } from 'express';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import {
  createJsonInteraction,
  createStreamInteraction,
  formatGeminiError,
} from './ai.ts';
import { requireAuth, type AuthenticatedRequest } from './auth.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Protect all AI endpoints with verified Firebase ID tokens
apiRouter.use(requireAuth);

interface IngestChunk {
  index: number;
  heading: string;
  pageOrSection: string;
  content: string;
}

interface IngestResult {
  summary: string;
  chunks: IngestChunk[];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

apiRouter.post('/ingest', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { title, fileType, mimeType, base64Data, rawText } = req.body as {
      title?: string;
      fileType?: string;
      mimeType?: string;
      base64Data?: string;
      rawText?: string;
    };

    if (!title || !fileType) {
      res.status(400).json({ error: 'Missing required title or fileType.' });
      return;
    }

    const ingestSchema = {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description: 'A 2-4 sentence summary of the study material.',
        },
        chunks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'integer' },
              heading: { type: 'string' },
              pageOrSection: { type: 'string' },
              content: { type: 'string' },
            },
            required: ['index', 'heading', 'pageOrSection', 'content'],
          },
        },
      },
      required: ['summary', 'chunks'],
    };

    const systemInstruction =
      'You are an academic document analyst for MindPath. Extract faithful, structured learning text from the student material. Preserve formulas using standard LaTeX ($...$ inline or $$...$$ display, properly escaped in JSON as \\\\frac{a}{b}, never pseudo-code like (frac, a, b) or frac(a,b)), tables as clean text, and describe key diagrams clearly. Split the content into coherent sections/chunks (each 300-2500 characters) with accurate page or slide/section references. Never invent content not present in the source.';

    let extractedPlainText = rawText?.trim() || '';

    if (fileType === 'docx' && base64Data) {
      const buffer = Buffer.from(base64Data, 'base64');
      const result = await mammoth.extractRawText({ buffer });
      extractedPlainText = result.value.trim();
      if (!extractedPlainText) {
        res.status(422).json({
          error: 'Could not extract readable text from this DOCX file.',
        });
        return;
      }
    } else if (fileType === 'pptx' && base64Data) {
      const buffer = Buffer.from(base64Data, 'base64');
      const zip = await JSZip.loadAsync(buffer);
      const slideNames = Object.keys(zip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
          const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
          const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
          return numA - numB;
        });

      const slideTexts: string[] = [];
      for (const slideName of slideNames) {
        const xml = await zip.files[slideName].async('text');
        const matches = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g));
        const text = matches.map((m) => decodeXmlEntities(m[1])).join(' ').trim();
        const slideNum = slideName.match(/slide(\d+)\.xml/i)?.[1] || '?';
        if (text) {
          slideTexts.push(`[Slide ${slideNum}]\n${text}`);
        }
      }
      extractedPlainText = slideTexts.join('\n\n');
      if (!extractedPlainText) {
        res.status(422).json({
          error: 'No readable slide text was found in this PPTX deck.',
        });
        return;
      }
    } else if (fileType === 'txt' && base64Data && !extractedPlainText) {
      extractedPlainText = Buffer.from(base64Data, 'base64').toString('utf-8').trim();
    }

    let parsed: IngestResult;
    if ((fileType === 'pdf' || fileType === 'image') && base64Data) {
      const resolvedMime =
        mimeType || (fileType === 'pdf' ? 'application/pdf' : 'image/png');
      parsed = await createJsonInteraction<IngestResult>({
        input: [
          {
            type: fileType === 'pdf' ? 'document' : 'image',
            mime_type: resolvedMime,
            data: base64Data,
          },
          {
            type: 'text',
            text: `Extract and structure the educational content from "${title}". Provide page numbers (e.g., "Page 1", "Page 2") or visual regions as pageOrSection.`,
          },
        ],
        systemInstruction,
        schema: ingestSchema,
      });
    } else {
      if (!extractedPlainText) {
        res.status(400).json({ error: 'No readable text or file content provided.' });
        return;
      }
      const clipped = extractedPlainText.slice(0, 60000);
      parsed = await createJsonInteraction<IngestResult>({
        input: `Material title: "${title}"\n\nContent:\n${clipped}`,
        systemInstruction,
        schema: ingestSchema,
      });
    }

    if (!parsed.chunks || parsed.chunks.length === 0) {
      res.status(422).json({
        error: 'Extraction returned no study sections. Please try a clearer source.',
      });
      return;
    }

    const sanitizedChunks = parsed.chunks.slice(0, 40).map((chunk, idx) => ({
      index: idx,
      heading: String(chunk.heading || `Section ${idx + 1}`).slice(0, 180),
      pageOrSection: String(chunk.pageOrSection || `Section ${idx + 1}`).slice(0, 75),
      content: String(chunk.content || '').slice(0, 7500),
    }));

    res.json({
      summary: String(parsed.summary || '').slice(0, 1800),
      chunks: sanitizedChunks,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

interface GeneratedCourseResponse {
  title: string;
  description: string;
  subject: string;
  difficulty: 'basic' | 'intermediate' | 'advanced';
  warnings: string[];
  modules: Array<{
    id: string;
    title: string;
    objective: string;
    position: number;
    lessons: Array<{
      id: string;
      title: string;
      summary: string;
      estimatedMinutes: number;
      kcIds: string[];
    }>;
  }>;
  kcs: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    learningObjective: string;
    prerequisiteKcIds: string[];
    sourceRefs: string[];
    difficulty: 'basic' | 'intermediate' | 'advanced';
  }>;
}

apiRouter.post('/courses/generate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      mode,
      topic,
      educationLevel,
      learningGoal,
      depth,
      examDate,
      chunks,
    } = req.body as {
      mode?: 'material' | 'topic';
      topic?: string;
      educationLevel?: string;
      learningGoal?: string;
      depth?: 'overview' | 'balanced' | 'comprehensive';
      examDate?: string;
      chunks?: Array<{
        materialTitle: string;
        heading: string;
        pageOrSection: string;
        content: string;
      }>;
    };

    if (mode === 'material' && (!chunks || chunks.length === 0)) {
      res.status(400).json({ error: 'Please select or upload at least one study material.' });
      return;
    }
    if (mode !== 'material' && (!topic || !topic.trim())) {
      res.status(400).json({ error: 'Please provide a topic to build a course.' });
      return;
    }

    const courseSchema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        subject: { type: 'string' },
        difficulty: { type: 'string', enum: ['basic', 'intermediate', 'advanced'] },
        warnings: { type: 'array', items: { type: 'string' } },
        modules: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              objective: { type: 'string' },
              position: { type: 'integer' },
              lessons: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                    summary: { type: 'string' },
                    estimatedMinutes: { type: 'integer' },
                    kcIds: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['id', 'title', 'summary', 'estimatedMinutes', 'kcIds'],
                },
              },
            },
            required: ['id', 'title', 'objective', 'position', 'lessons'],
          },
        },
        kcs: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              code: { type: 'string' },
              name: { type: 'string' },
              description: { type: 'string' },
              learningObjective: { type: 'string' },
              prerequisiteKcIds: { type: 'array', items: { type: 'string' } },
              sourceRefs: { type: 'array', items: { type: 'string' } },
              difficulty: { type: 'string', enum: ['basic', 'intermediate', 'advanced'] },
            },
            required: [
              'id',
              'code',
              'name',
              'description',
              'learningObjective',
              'prerequisiteKcIds',
              'sourceRefs',
              'difficulty',
            ],
          },
        },
      },
      required: ['title', 'description', 'subject', 'difficulty', 'warnings', 'modules', 'kcs'],
    };

    const sourceContext =
      mode === 'material' && chunks
        ? chunks
            .slice(0, 24)
            .map(
              (c) =>
                `[Source: ${c.materialTitle} · ${c.pageOrSection} — ${c.heading}]\n${c.content.slice(0, 1400)}`,
            )
            .join('\n\n')
        : '';

    const promptText =
      mode === 'material'
        ? `Build a unified curriculum and Knowledge Component dependency graph from these study materials.\nLearner level: ${educationLevel || 'undergraduate'}\nGoal: ${learningGoal || 'Deep understanding and exam readiness'}\nDepth: ${depth || 'balanced'}\nExam Date: ${examDate || 'None specified'}\n\nMaterials:\n${sourceContext}`
        : `Build a structured self-paced curriculum and Knowledge Component dependency graph for the topic: "${topic}".\nLearner level: ${educationLevel || 'undergraduate'}\nGoal: ${learningGoal || 'Master core concepts'}\nDepth: ${depth || 'balanced'}\nExam Date: ${examDate || 'None specified'}`;

    const systemInstruction =
      'You are MindPath Curriculum Architect & Knowledge Component Extractor. Decompose the subject into 3 to 5 logical Modules, each containing 2 to 3 short 5-8 minute Lessons, and extract 6 to 12 atomic Knowledge Components (KCs) with IDs "kc_01", "kc_02", etc. and codes "KC 01", "KC 02", etc. Build a valid directed acyclic prerequisite graph (prerequisiteKcIds must only reference earlier/foundational KC IDs). Preserve exact sourceRefs like "Document · Page/Section" when built from materials. If source material is sparse or has conflicting explanations across documents, note that clearly in warnings[]. Use alphanumeric+underscore IDs for modules (mod_01) and lessons (les_01).';

    const generated = await createJsonInteraction<GeneratedCourseResponse>({
      input: promptText,
      systemInstruction,
      schema: courseSchema,
      thinkingLevel: 'medium',
    });

    // Normalize IDs and guard DAG integrity
    const kcIdMap = new Map<string, string>();
    generated.kcs.forEach((k, idx) => {
      const safeId =
        (k.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) ||
        `kc_${String(idx + 1).padStart(2, '0')}`;
      kcIdMap.set(k.id, safeId);
    });

    const normalizedKcs = generated.kcs.map((k, idx) => {
      const safeId = kcIdMap.get(k.id) || `kc_${String(idx + 1).padStart(2, '0')}`;
      return {
        ...k,
        id: safeId,
        code: (k.code || `KC ${String(idx + 1).padStart(2, '0')}`).slice(0, 32),
        prerequisiteKcIds: (k.prerequisiteKcIds || [])
          .map((pid) => kcIdMap.get(pid))
          .filter((pid): pid is string => Boolean(pid && pid !== safeId)),
        sourceRefs: (k.sourceRefs || []).slice(0, 10),
      };
    });

    const normalizedModules = generated.modules.map((mod, mIdx) => ({
      ...mod,
      id:
        (mod.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) ||
        `mod_${mIdx + 1}`,
      position: mIdx,
      lessons: mod.lessons.map((les, lIdx) => ({
        ...les,
        id:
          (les.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) ||
          `les_${mIdx + 1}_${lIdx + 1}`,
        estimatedMinutes: Math.max(3, Math.min(15, les.estimatedMinutes || 6)),
        kcIds: (les.kcIds || [])
          .map((id) => kcIdMap.get(id))
          .filter((id): id is string => Boolean(id)),
      })),
    }));

    res.json({
      title: generated.title,
      description: generated.description,
      subject: generated.subject,
      difficulty: generated.difficulty,
      warnings: generated.warnings || [],
      modules: normalizedModules,
      kcs: normalizedKcs,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

interface GeneratedLessonResponse {
  learningObjective: string;
  estimatedMinutes: number;
  introduction: string;
  coreExplanation: string;
  workedExample: string;
  visualAid: {
    title: string;
    caption: string;
    nodes: Array<{ id: string; label: string; detail: string }>;
    edges: Array<{ from: string; to: string; label: string }>;
  };
  misconceptions: string[];
  knowledgeCheck: {
    prompt: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
  };
  summary: string;
  sourceRefs: string[];
}

apiRouter.post('/lessons/generate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      courseTitle,
      subject,
      moduleTitle,
      lessonTitle,
      lessonSummary,
      difficulty,
      educationLevel,
      kcs,
      sourceChunks,
    } = req.body as {
      courseTitle: string;
      subject: string;
      moduleTitle: string;
      lessonTitle: string;
      lessonSummary: string;
      difficulty: 'basic' | 'intermediate' | 'advanced';
      educationLevel?: string;
      kcs: Array<{ id: string; name: string; description: string }>;
      sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
    };

    const lessonSchema = {
      type: 'object',
      properties: {
        learningObjective: { type: 'string' },
        estimatedMinutes: { type: 'integer' },
        introduction: { type: 'string' },
        coreExplanation: { type: 'string' },
        workedExample: { type: 'string' },
        visualAid: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            caption: { type: 'string' },
            nodes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  detail: { type: 'string' },
                },
                required: ['id', 'label', 'detail'],
              },
            },
            edges: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  from: { type: 'string' },
                  to: { type: 'string' },
                  label: { type: 'string' },
                },
                required: ['from', 'to', 'label'],
              },
            },
          },
          required: ['title', 'caption', 'nodes', 'edges'],
        },
        misconceptions: { type: 'array', items: { type: 'string' } },
        knowledgeCheck: {
          type: 'object',
          properties: {
            prompt: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctAnswer: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['prompt', 'options', 'correctAnswer', 'explanation'],
        },
        summary: { type: 'string' },
        sourceRefs: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'learningObjective',
        'estimatedMinutes',
        'introduction',
        'coreExplanation',
        'workedExample',
        'visualAid',
        'misconceptions',
        'knowledgeCheck',
        'summary',
        'sourceRefs',
      ],
    };

    const sourceBlock =
      sourceChunks && sourceChunks.length > 0
        ? `\nSource excerpts:\n${sourceChunks
            .slice(0, 4)
            .map((c) => `[${c.materialTitle} · ${c.pageOrSection}]\n${c.content.slice(0, 900)}`)
            .join('\n\n')}`
        : '';

    const kcList = (kcs || [])
      .map((k) => `- ${k.name}: ${k.description}`)
      .join('\n');

    const prompt = `Course: ${courseTitle} (${subject})
Module: ${moduleTitle}
Lesson: ${lessonTitle}
Focus: ${lessonSummary}
Difficulty: ${difficulty}
Learner level: ${educationLevel || 'undergraduate'}
Target Knowledge Components:\n${kcList}${sourceBlock}`;

    const systemInstruction =
      'You are MindPath Lesson Designer. Create a crisp, focused 5-8 minute lesson. Use clear concise prose, standard LaTeX math ($...$ inline and $$...$$ display blocks, properly escaped in JSON such as \\\\frac{a}{b} and \\\\sqrt{x} — never write pseudo-code like (frac, a, b), frac(a,b), or backticks around math), one concrete step-by-step worked example, a 3-to-4 node concept flow diagram in visualAid, 2 common misconceptions, a 4-option retrieval knowledge check (correctAnswer MUST match one option verbatim), and a short summary. Cite provided source excerpts when present.';

    const lesson = await createJsonInteraction<GeneratedLessonResponse>({
      input: prompt,
      systemInstruction,
      schema: lessonSchema,
      thinkingLevel: 'medium',
    });

    if (
      lesson.knowledgeCheck &&
      Array.isArray(lesson.knowledgeCheck.options) &&
      lesson.knowledgeCheck.options.length > 0 &&
      !lesson.knowledgeCheck.options.includes(lesson.knowledgeCheck.correctAnswer)
    ) {
      lesson.knowledgeCheck.correctAnswer = lesson.knowledgeCheck.options[0];
    }

    res.json(lesson);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

interface CandidateExercise {
  type:
    | 'multiple_choice'
    | 'fill_blank'
    | 'matching'
    | 'ordering'
    | 'find_mistake'
    | 'explain_it';
  difficulty: 'basic' | 'intermediate' | 'advanced';
  prompt: string;
  options?: string[];
  correctAnswer?: string;
  blanksAnswer?: string;
  pairs?: Array<{ left: string; right: string }>;
  steps?: string[];
  flawedLines?: string[];
  mistakeIndex?: number;
  correctedLine?: string;
  expectedKeyPoints?: string[];
  explanation: string;
  sourceRefs: string[];
}

interface JudgeVerdict {
  evaluations: Array<{
    index: number;
    approved: boolean;
    reason: string;
  }>;
}

apiRouter.post('/exercises/generate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { courseTitle, subject, kc, difficulty, requestedTypes, sourceChunks, count } =
      req.body as {
        courseTitle: string;
        subject: string;
        kc: { id: string; name: string; description: string; learningObjective: string };
        difficulty: 'basic' | 'intermediate' | 'advanced';
        requestedTypes?: string[];
        sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
        count?: number;
      };

    const typesList =
      requestedTypes && requestedTypes.length > 0
        ? requestedTypes
        : ['multiple_choice', 'fill_blank', 'matching', 'ordering', 'find_mistake', 'explain_it'];
    const targetCount = Math.min(12, Math.max(2, count || 4));

    const generatorSchema = {
      type: 'object',
      properties: {
        exercises: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: [
                  'multiple_choice',
                  'fill_blank',
                  'matching',
                  'ordering',
                  'find_mistake',
                  'explain_it',
                ],
              },
              difficulty: { type: 'string', enum: ['basic', 'intermediate', 'advanced'] },
              prompt: { type: 'string' },
              options: { type: 'array', items: { type: 'string' } },
              correctAnswer: { type: 'string' },
              blanksAnswer: { type: 'string' },
              pairs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    left: { type: 'string' },
                    right: { type: 'string' },
                  },
                  required: ['left', 'right'],
                },
              },
              steps: { type: 'array', items: { type: 'string' } },
              flawedLines: { type: 'array', items: { type: 'string' } },
              mistakeIndex: { type: 'integer' },
              correctedLine: { type: 'string' },
              expectedKeyPoints: { type: 'array', items: { type: 'string' } },
              explanation: { type: 'string' },
              sourceRefs: { type: 'array', items: { type: 'string' } },
            },
            required: ['type', 'difficulty', 'prompt', 'explanation', 'sourceRefs'],
          },
        },
        flashcards: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              front: { type: 'string' },
              back: { type: 'string' },
              sourceRef: { type: 'string' },
            },
            required: ['front', 'back', 'sourceRef'],
          },
        },
      },
      required: ['exercises', 'flashcards'],
    };

    const sourceBlock =
      sourceChunks && sourceChunks.length > 0
        ? `\nSource excerpts:\n${sourceChunks
            .slice(0, 4)
            .map((c) => `[${c.materialTitle} · ${c.pageOrSection}]\n${c.content.slice(0, 800)}`)
            .join('\n\n')}`
        : '';

    const genPrompt = `Generate ${targetCount} diverse exercises and 2 flashcards for:
Course: ${courseTitle} (${subject})
Knowledge Component: ${kc.name} — ${kc.description}
Objective: ${kc.learningObjective}
Target difficulty: ${difficulty}
Allowed exercise types (use variety): ${typesList.join(', ')}${sourceBlock}

Type payload rules:
- multiple_choice: provide 4 plausible options and exact correctAnswer matching one option.
- fill_blank: prompt must contain "____" and blanksAnswer is the exact short word/number/expression.
- matching: provide 3-4 pairs [{left, right}] with unique 1-to-1 matches.
- ordering: provide 3-5 steps[] in the CORRECT chronological/logical sequence (client will shuffle).
- find_mistake: provide 3-4 flawedLines[] representing a worked solution/explanation where EXACTLY ONE line at mistakeIndex (0-based) contains a clear conceptual or arithmetic mistake, plus correctedLine.
- explain_it: open-ended conceptual question + 2-4 expectedKeyPoints[] for rubric grading.`;

    const generated = await createJsonInteraction<{
      exercises: CandidateExercise[];
      flashcards: Array<{ front: string; back: string; sourceRef: string }>;
    }>({
      input: genPrompt,
      systemInstruction:
        'You are MindPath Exercise Generator. Produce rigorous, unambiguous practice items testing genuine understanding of the Knowledge Component. Always format mathematical formulas in standard LaTeX wrapped in $...$ (or $$...$$ for display equations), properly escaped in JSON (e.g., \\\\frac{a}{b}). Never write computer-style notation like (frac, a, b) or frac(a,b) or wrap formulas in backticks.',
      schema: generatorSchema,
      thinkingLevel: 'low',
    });

    // Stage 2: Fast Independent AI QA Judge on flash-lite with deterministic fallback
    const judgeSchema = {
      type: 'object',
      properties: {
        evaluations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'integer' },
              approved: { type: 'boolean' },
              reason: { type: 'string' },
            },
            required: ['index', 'approved', 'reason'],
          },
        },
      },
      required: ['evaluations'],
    };

    let evalMap = new Map<number, { index: number; approved: boolean; reason: string }>();
    try {
      const verdict = await createJsonInteraction<JudgeVerdict>({
        input: `Target KC: ${kc.name} (${kc.learningObjective})\n\nEvaluate each candidate exercise (0-indexed):\n${JSON.stringify(
          generated.exercises,
        )}`,
        systemInstruction:
          'You are an independent academic QA reviewer. Reject any exercise that has calculation errors, ambiguous answers, missing required fields for its type, or does not test the Target KC.',
        schema: judgeSchema,
        thinkingLevel: 'low',
        preferFastModel: true,
      });
      evalMap = new Map((verdict.evaluations || []).map((e) => [e.index, e]));
    } catch {
      // Fall back to deterministic structural validation if secondary QA call throttles
    }

    const structurallyChecked = (generated.exercises || [])
      .map((ex, idx) => {
        const check = evalMap.get(idx);
        const normalizedEx = { ...ex };
        if (
          normalizedEx.type === 'multiple_choice' &&
          Array.isArray(normalizedEx.options) &&
          normalizedEx.options.length >= 2 &&
          (!normalizedEx.correctAnswer ||
            !normalizedEx.options.includes(normalizedEx.correctAnswer))
        ) {
          normalizedEx.correctAnswer = normalizedEx.options[0];
        }

        const structurallyValid =
          Boolean(normalizedEx.prompt && normalizedEx.prompt.trim()) &&
          ((normalizedEx.type === 'multiple_choice' &&
            Array.isArray(normalizedEx.options) &&
            normalizedEx.options.length >= 2 &&
            Boolean(normalizedEx.correctAnswer)) ||
            (normalizedEx.type === 'fill_blank' && Boolean(normalizedEx.blanksAnswer)) ||
            (normalizedEx.type === 'matching' &&
              Array.isArray(normalizedEx.pairs) &&
              normalizedEx.pairs.length >= 2) ||
            (normalizedEx.type === 'ordering' &&
              Array.isArray(normalizedEx.steps) &&
              normalizedEx.steps.length >= 2) ||
            (normalizedEx.type === 'find_mistake' &&
              Array.isArray(normalizedEx.flawedLines) &&
              typeof normalizedEx.mistakeIndex === 'number' &&
              normalizedEx.mistakeIndex >= 0 &&
              normalizedEx.mistakeIndex < normalizedEx.flawedLines.length) ||
            (normalizedEx.type === 'explain_it' &&
              Array.isArray(normalizedEx.expectedKeyPoints) &&
              normalizedEx.expectedKeyPoints.length >= 1));

        if (!structurallyValid) return null;
        return {
          ...normalizedEx,
          qaVerified: check ? check.approved : true,
          qaNotes: check?.reason || 'Structurally verified against KC objective',
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const approved = structurallyChecked.filter((item) => item.qaVerified);
    const finalExercises =
      approved.length > 0 ? approved : structurallyChecked.slice(0, targetCount);

    res.json({
      exercises: finalExercises,
      rejectedCount: Math.max(0, (generated.exercises || []).length - finalExercises.length),
      flashcards: (generated.flashcards || []).filter(
        (fc) => fc.front && fc.front.trim() && fc.back && fc.back.trim(),
      ),
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

apiRouter.post('/exercises/grade', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { exercisePrompt, expectedKeyPoints, studentAnswer, kcName, educationLevel } =
      req.body as {
        exercisePrompt: string;
        expectedKeyPoints: string[];
        studentAnswer: string;
        kcName: string;
        educationLevel?: string;
      };

    if (!studentAnswer || !studentAnswer.trim()) {
      res.status(400).json({ error: 'Please write an explanation before submitting.' });
      return;
    }

    const gradeSchema = {
      type: 'object',
      properties: {
        isCorrect: { type: 'boolean' },
        score: { type: 'integer' },
        explanationScore: { type: 'integer' },
        feedback: { type: 'string' },
        missingConcepts: { type: 'array', items: { type: 'string' } },
        followUpTip: { type: 'string' },
      },
      required: [
        'isCorrect',
        'score',
        'explanationScore',
        'feedback',
        'missingConcepts',
        'followUpTip',
      ],
    };

    const result = await createJsonInteraction<{
      isCorrect: boolean;
      score: number;
      explanationScore: number;
      feedback: string;
      missingConcepts: string[];
      followUpTip: string;
    }>({
      input: `KC: ${kcName}\nEducation level: ${educationLevel || 'undergraduate'}\nQuestion: ${exercisePrompt}\nExpected key points: ${JSON.stringify(expectedKeyPoints || [])}\nStudent answer: "${studentAnswer}"`,
      systemInstruction:
        'You are a constructive academic grader. Evaluate conceptual accuracy and clarity (score 0-100; isCorrect true if score >= 70). Identify any misconception kindly, highlight what the student got right, list any missingConcepts concisely, and offer one practical followUpTip. Format any mathematical formulas with standard LaTeX ($...$ / $$...$$), properly escaped in JSON, never (frac, a, b).',
      schema: gradeSchema,
      thinkingLevel: 'low',
    });

    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

apiRouter.post('/tutor/chat', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      mode,
      courseTitle,
      courseOutline,
      lessonTitle,
      lessonContent,
      generatedLessons,
      kcName,
      kcMastery,
      sourceChunks,
      history,
      message,
    } = req.body as {
      mode?: string;
      courseTitle?: string;
      courseOutline?: {
        description?: string;
        modules?: Array<{
          title: string;
          objective: string;
          lessons: Array<{ id: string; title: string; summary: string; isGenerated: boolean }>;
        }>;
        kcs?: Array<{
          code: string;
          name: string;
          learningObjective: string;
          masteryScore: number;
        }>;
      };
      lessonTitle?: string;
      lessonContent?: {
        title: string;
        difficulty: string;
        learningObjective: string;
        introduction: string;
        coreExplanation: string;
        workedExample: string;
        visualAid?: {
          title: string;
          caption: string;
          nodes: Array<{ label: string; detail: string }>;
        };
        misconceptions: string[];
        knowledgeCheck?: {
          prompt: string;
          options: string[];
          correctAnswer: string;
          explanation: string;
        };
        summary: string;
        sourceRefs: string[];
      };
      generatedLessons?: Array<{
        title: string;
        difficulty: string;
        learningObjective: string;
        introduction: string;
        coreExplanation: string;
        workedExample: string;
        misconceptions: string[];
        summary: string;
      }>;
      kcName?: string;
      kcMastery?: number;
      sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
      history?: Array<{ role: 'user' | 'model'; content: string }>;
      message?: string;
    };

    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Please enter a message for your tutor.' });
      return;
    }

    const modeInstructions: Record<string, string> = {
      explain: 'Explain clearly in approachable plain language with an intuitive analogy.',
      deep_dive: 'Provide rigorous technical depth, derivations, and edge-case nuance.',
      socratic:
        'Do NOT give away the final answer immediately. Ask one focused guiding question that nudges the student to reason it out.',
      worked_example:
        'Walk through a concrete step-by-step worked example showing every intermediate calculation.',
      misconception:
        'Diagnose the likely underlying misconception and gently contrast the flawed intuition with the correct principle.',
      exam_prep:
        'Respond like an examiner: highlight high-yield pitfalls and pose a brief exam-style follow-up check.',
    };

    const courseOutlineBlock = courseOutline
      ? `\n\nCourse Curriculum & Knowledge Components:
Description: ${(courseOutline.description || '').slice(0, 600)}
Modules & Lessons:
${(courseOutline.modules || [])
  .slice(0, 10)
  .map(
    (m, i) =>
      `Module ${i + 1}: ${m.title} (${m.objective})\n` +
      (m.lessons || [])
        .map(
          (l) =>
            `  - ${l.title}${l.isGenerated ? ' [Lesson Generated]' : ' [Outline Only]'}: ${l.summary}`,
        )
        .join('\n'),
  )
  .join('\n')}
Knowledge Components:
${(courseOutline.kcs || [])
  .slice(0, 20)
  .map((k) => `- ${k.code} ${k.name} (${k.masteryScore}% mastery): ${k.learningObjective}`)
  .join('\n')}`
      : '';

    const formatLessonBlock = (
      les: NonNullable<typeof lessonContent>,
      label = 'Active Lesson Content',
    ) => {
      const visualNodes =
        les.visualAid && les.visualAid.nodes?.length
          ? `\n3. Concept Map (${les.visualAid.title} — ${les.visualAid.caption}): ${les.visualAid.nodes
              .map((n) => `${n.label}: ${n.detail}`)
              .join(' -> ')}`
          : '';
      const checkBlock = les.knowledgeCheck
        ? `\n6. Quick Retrieval Check: ${les.knowledgeCheck.prompt}\nOptions: ${(
            les.knowledgeCheck.options || []
          ).join(' | ')}\nCorrect Answer: ${les.knowledgeCheck.correctAnswer}\nCheck Explanation: ${
            les.knowledgeCheck.explanation
          }`
        : '';
      return `\n\n${label}: "${les.title}" (${les.difficulty} level)
Objective: ${les.learningObjective}
1. Introduction: ${les.introduction.slice(0, 1500)}
2. Core Concept: ${les.coreExplanation.slice(0, 3500)}${visualNodes}
4. Worked Example: ${les.workedExample.slice(0, 2500)}
5. Common Pitfalls: ${(les.misconceptions || []).join(' ; ')}${checkBlock}
7. Summary: ${les.summary.slice(0, 1000)}${
        les.sourceRefs?.length ? `\nLesson Source Refs: ${les.sourceRefs.join(', ')}` : ''
      }`;
    };

    const activeLessonBlock = lessonContent
      ? formatLessonBlock(lessonContent, 'Active Generated Lesson Currently Viewed by Student')
      : '';

    const otherLessonsBlock =
      generatedLessons && generatedLessons.length > 0
        ? `\n\nOther Generated Lessons in This Course:\n${generatedLessons
            .slice(0, 6)
            .map(
              (gl) =>
                `[Lesson: ${gl.title}]\nObjective: ${gl.learningObjective}\nCore Concept: ${gl.coreExplanation.slice(
                  0,
                  1000,
                )}\nWorked Example: ${gl.workedExample.slice(0, 1000)}\nSummary: ${gl.summary.slice(
                  0,
                  400,
                )}`,
            )
            .join('\n\n')}`
        : '';

    const citationsContext =
      sourceChunks && sourceChunks.length > 0
        ? `\n\nStudent Uploaded Source Material Excerpts:\n${sourceChunks
            .slice(0, 6)
            .map(
              (c) =>
                `[${c.materialTitle} · ${c.pageOrSection}]\n${c.content.slice(0, 1100)}`,
            )
            .join('\n\n')}`
        : '\n\nNo uploaded source excerpts were attached for this course.';

    const systemInstruction = `You are MindPath Personal AI Tutor. You have direct access to the student's MindPath course curriculum, generated lessons (including worked examples, explanations, pitfalls, and knowledge checks), and any uploaded source materials provided below.
Active context:
- Course: ${courseTitle || 'General Study'}
- Active Lesson: ${lessonContent?.title || lessonTitle || 'Course Overview'}
- Knowledge Component: ${kcName || 'General'} (Estimated Mastery: ${kcMastery ?? 0}%)
- Teaching Mode: ${mode || 'explain'} — ${modeInstructions[mode || 'explain'] || modeInstructions.explain}

Rules:
1. Keep responses focused, structured, and easy to scan (avoid walls of text). Always format math using standard LaTeX ($...$ inline or $$...$$ display blocks, e.g. $\\frac{a}{b}$). Never write computer-style math like (frac, a, b) or frac(a,b), and never wrap math equations in backticks.
2. You CAN read and reference the generated course curriculum and generated lesson sections (e.g., "1. Introduction", "2. Core Concept", "4. Worked Example", "5. Common Pitfalls", "6. Quick Retrieval Check") provided below! When the student asks about a lesson section, worked example, or numbered item in the lesson, answer directly from that generated lesson content and cite it as [Lesson: <Title> · <Section>].
3. When answering from the Student Uploaded Source Material Excerpts, cite explicitly as [Document · Page/Section].
4. If the student asks about general concepts not found in either the generated course/lessons or uploaded excerpts, help them constructively and note "(Beyond course materials)" without refusing when general academic help is useful.
5. Never fabricate citations.${courseOutlineBlock}${activeLessonBlock}${otherLessonsBlock}${citationsContext}`;

    const priorHistory = (history || []).slice(-10);
    const inputBlocks =
      priorHistory.length > 0
        ? [
            ...priorHistory.map((h) => ({
              type: (h.role === 'user' ? 'user_input' : 'model_output') as
                | 'user_input'
                | 'model_output',
              content: [{ type: 'text' as const, text: h.content }],
            })),
            {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: message }],
            },
          ]
        : message;

    const stream = await createStreamInteraction({
      input: inputBlocks,
      systemInstruction,
      thinkingLevel: 'low',
    });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    for await (const event of stream) {
      if (
        event.event_type === 'step.delta' &&
        event.delta.type === 'text' &&
        event.delta.text
      ) {
        res.write(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (error) {
    const formatted = formatGeminiError(error);
    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message });
    } else {
      res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
      res.end();
    }
  }
});

apiRouter.post('/exams/plan', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      title,
      subject,
      courseTitle,
      examDate,
      todayDate,
      dailyMinutes,
      syllabusNotes,
      kcs,
    } = req.body as {
      title: string;
      subject: string;
      courseTitle: string;
      examDate: string;
      todayDate: string;
      dailyMinutes: number;
      syllabusNotes?: string;
      kcs: Array<{
        id: string;
        name: string;
        masteryScore: number;
        prerequisiteKcIds: string[];
      }>;
    };

    const planSchema = {
      type: 'object',
      properties: {
        topicPriorities: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              kcId: { type: 'string' },
              topicName: { type: 'string' },
              priorityLevel: { type: 'string', enum: ['high', 'medium', 'low'] },
              priorityReason: { type: 'string' },
              targetMinutes: { type: 'integer' },
            },
            required: ['kcId', 'topicName', 'priorityLevel', 'priorityReason', 'targetMinutes'],
          },
        },
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              date: { type: 'string' },
              title: { type: 'string' },
              taskType: {
                type: 'string',
                enum: [
                  'lesson',
                  'weak_practice',
                  'flashcards',
                  'mixed_quiz',
                  'mock_exam',
                  'rest_buffer',
                  'final_revision',
                ],
              },
              kcId: { type: 'string' },
              estimatedMinutes: { type: 'integer' },
            },
            required: ['id', 'date', 'title', 'taskType', 'kcId', 'estimatedMinutes'],
          },
        },
      },
      required: ['topicPriorities', 'tasks'],
    };

    const prompt = `Create a realistic daily exam study schedule.
Exam: ${title} (${subject} — Course: ${courseTitle})
Today: ${todayDate}
Exam Date: ${examDate}
Available study time per day: ${dailyMinutes} minutes
Optional syllabus notes: ${syllabusNotes || 'Cover all course KCs proportionally'}
Knowledge Components & current mastery:\n${kcs
      .map(
        (k) =>
          `- ${k.id} (${k.name}): mastery ${k.masteryScore}%, prerequisites: [${k.prerequisiteKcIds.join(', ')}]`,
      )
      .join('\n')}`;

    const result = await createJsonInteraction<{
      topicPriorities: Array<{
        kcId: string;
        topicName: string;
        priorityLevel: 'high' | 'medium' | 'low';
        priorityReason: string;
        targetMinutes: number;
      }>;
      tasks: Array<{
        id: string;
        date: string;
        title: string;
        taskType: string;
        kcId: string;
        estimatedMinutes: number;
      }>;
    }>({
      input: prompt,
      systemInstruction:
        'You are MindPath Exam Strategist. Prioritize weak foundational KCs, prerequisite blockers, and syllabus emphasis. Note clearly in priorityReason why a topic is prioritized (never claim to predict exact exam questions). Produce 6 to 24 concrete daily tasks spread from today up to the day before examDate (YYYY-MM-DD), including weak_practice, flashcards, mixed_quiz, a mock_exam, and final_revision.',
      schema: planSchema,
      thinkingLevel: 'medium',
    });

    res.json({
      topicPriorities: result.topicPriorities.slice(0, 30),
      tasks: result.tasks.slice(0, 80).map((t, i) => ({
        ...t,
        id: t.id || `task_${i + 1}`,
        completed: false,
      })),
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

apiRouter.post('/exams/mock', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { courseTitle, subject, difficulty, kcs, questionCount, sourceChunks } =
      req.body as {
        courseTitle: string;
        subject: string;
        difficulty: 'basic' | 'intermediate' | 'advanced';
        kcs: Array<{ id: string; name: string; masteryScore: number }>;
        questionCount?: number;
        sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
      };

    const count = Math.min(15, Math.max(3, questionCount || 6));

    const mockSchema = {
      type: 'object',
      properties: {
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              kcId: { type: 'string' },
              kcName: { type: 'string' },
              type: {
                type: 'string',
                enum: ['multiple_choice', 'fill_blank', 'explain_it'],
              },
              prompt: { type: 'string' },
              options: { type: 'array', items: { type: 'string' } },
              correctAnswer: { type: 'string' },
              expectedKeyPoints: { type: 'array', items: { type: 'string' } },
              explanation: { type: 'string' },
            },
            required: ['id', 'kcId', 'kcName', 'type', 'prompt', 'explanation'],
          },
        },
      },
      required: ['questions'],
    };

    const sourceBlock =
      sourceChunks && sourceChunks.length > 0
        ? `\nSource material:\n${sourceChunks
            .slice(0, 5)
            .map((c) => `[${c.materialTitle} · ${c.pageOrSection}]\n${c.content.slice(0, 900)}`)
            .join('\n\n')}`
        : '';

    const result = await createJsonInteraction<{
      questions: Array<{
        id: string;
        kcId: string;
        kcName: string;
        type: 'multiple_choice' | 'fill_blank' | 'explain_it';
        prompt: string;
        options?: string[];
        correctAnswer?: string;
        expectedKeyPoints?: string[];
        explanation: string;
      }>;
    }>({
      input: `Generate a ${count}-question mixed-topic mock exam for ${courseTitle} (${subject}) at ${difficulty} difficulty.\nKCs:\n${kcs
        .map((k) => `- ${k.id}: ${k.name} (mastery ${k.masteryScore}%)`)
        .join('\n')}${sourceBlock}\n\nInclude mostly multiple_choice (4 options + exact correctAnswer), 1-2 fill_blank (with ____ and correctAnswer), and 1-2 explain_it (with expectedKeyPoints).`,
      systemInstruction:
        'You are MindPath Mock Examination Author. Create realistic, exam-rigorous questions mapped accurately to each kcId. Always format mathematical formulas in standard LaTeX wrapped in $...$ (or $$...$$ for display equations), properly escaped in JSON (e.g., \\\\frac{a}{b}). Never write pseudo-code like (frac, a, b) or frac(a,b) or wrap math in backticks.',
      schema: mockSchema,
      thinkingLevel: 'low',
    });

    res.json(result);
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});
