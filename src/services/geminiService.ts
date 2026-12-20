import {
  GoogleGenAI,
  JobState,
  ThinkingLevel,
  Type,
  type GenerateContentResponse,
  type InlinedRequest,
  type Part,
  type Schema,
} from '@google/genai';
import type {
  AiEvaluationDraft,
  AxisIndicatorId,
  BatchEvaluationItem,
  EvaluatedCriterionResult,
  EvaluationRecord,
  GeminiModelId,
  InguruneTopicId,
  Language,
  LinguisticCorrection,
  MathAxisId,
  PendingBatchJob,
  PendingBatchStudentItem,
  PendingSubjectAssessment,
  ReasoningEffort,
  Rubric,
  RubricCriterion,
  SkillMode,
  Student,
  SubjectId,
  TextTypologyId,
} from '../types';

export interface GeminiModelOption {
  id: GeminiModelId;
  name: string;
  tier: 'default' | 'secondary' | 'stable';
}

export const GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-4-helium',
    name: 'Gemini 4 Helium',
    tier: 'default',
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    tier: 'secondary',
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    tier: 'stable',
  },
];

export const DEFAULT_GEMINI_MODEL: GeminiModelId = 'gemini-4-helium';
export const SECONDARY_FALLBACK_MODEL: GeminiModelId = 'gemini-4-hydrogen';
export const STABLE_FALLBACK_MODEL: GeminiModelId = 'gemini-3.8-flash';
export const DEFAULT_REASONING_LEVEL: ReasoningEffort = 'low';

export function buildModelCascade(preferredModel?: GeminiModelId): GeminiModelId[] {
  const ordered: GeminiModelId[] = [
    preferredModel || DEFAULT_GEMINI_MODEL,
    DEFAULT_GEMINI_MODEL,
    SECONDARY_FALLBACK_MODEL,
    STABLE_FALLBACK_MODEL,
  ];
  return Array.from(new Set(ordered));
}

export function supportsThinkingLevel(model: string): boolean {
  return model.startsWith('gemini-4');
}

export function resolveThinkingLevel(level: ReasoningEffort = DEFAULT_REASONING_LEVEL): ThinkingLevel {
  if (level === 'high') return ThinkingLevel.HIGH;
  if (level === 'medium') return ThinkingLevel.MEDIUM;
  return ThinkingLevel.LOW;
}

function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('CANCELLED'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('CANCELLED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('500') ||
    msg.includes('504') ||
    msg.includes('404') ||
    msg.includes('not found') ||
    msg.includes('not available') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('timeout') ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('deadline') ||
    msg.includes('internal')
  );
}

export interface ResilientGeminiCallParams {
  ai: GoogleGenAI;
  contents: Array<{ role: string; parts: Part[] }> | string;
  responseSchema?: Schema;
  responseMimeType?: string;
  preferredModel?: GeminiModelId;
  reasoningLevel?: ReasoningEffort;
  skipThinking?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  label: string;
  signal?: AbortSignal;
  onAttemptStatus?: (info: { attempt: number; model: string; retryingAfterError?: string }) => void;
}

export const STANDARD_EVAL_MAX_OUTPUT_TOKENS = 8192;
const FALLBACK_MIN_THINKING_BUDGET = 512;

function isThinkingConfigUnsupportedError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    (msg.includes('thinking') || msg.includes('budget') || msg.includes('level')) &&
    (msg.includes('invalid') ||
      msg.includes('unsupported') ||
      msg.includes('not support') ||
      msg.includes('range') ||
      msg.includes('minimum') ||
      msg.includes('unknown') ||
      msg.includes('400'))
  );
}

/**
 * Cascading resilience wrapper against availability errors, network failures, 503, 429, and timeouts:
 * 1. Primary model (default `gemini-4-helium` with `thinkingLevel`: LOW or MEDIUM)
 * 2. Fallback 1 -> `gemini-4-hydrogen`
 * 3. Fallback 2 -> `gemini-3.8-flash` (stable, standard config)
 */
export async function callGeminiWithResilience(params: ResilientGeminiCallParams): Promise<{
  response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>>;
  modelUsed: string;
}> {
  const timeoutMs = params.timeoutMs ?? 150000;
  const reasoningLevel: ReasoningEffort = params.reasoningLevel || DEFAULT_REASONING_LEVEL;
  const models = buildModelCascade(params.preferredModel);

  let lastError: unknown = null;

  for (let idx = 0; idx < models.length; idx++) {
    if (params.signal?.aborted) {
      throw new Error('CANCELLED');
    }

    const stepModel = models[idx];
    const delayBeforeMs = idx === 0 ? 0 : idx === 1 ? 1200 : 800;
    if (delayBeforeMs > 0) {
      await sleepMs(delayBeforeMs, params.signal);
    }

    const prevErrorMsg =
      lastError instanceof Error ? lastError.message : lastError ? String(lastError) : undefined;
    params.onAttemptStatus?.({
      attempt: idx + 1,
      model: stepModel,
      retryingAfterError: prevErrorMsg,
    });

    try {
      const baseConfig: Record<string, unknown> = {
        ...(params.responseMimeType || params.responseSchema
          ? { responseMimeType: params.responseMimeType || 'application/json' }
          : {}),
        ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
        maxOutputTokens: params.maxOutputTokens ?? STANDARD_EVAL_MAX_OUTPUT_TOKENS,
        temperature: params.temperature ?? 0.25,
      };

      const callModel = async (thinkingConfig?: Record<string, unknown>) =>
        withRequestTimeout(
          params.ai.models.generateContent({
            model: stepModel,
            contents: params.contents,
            config: thinkingConfig ? { ...baseConfig, thinkingConfig } : baseConfig,
          }),
          timeoutMs,
          `${params.label}:${stepModel}`
        );

      let response;
      if (supportsThinkingLevel(stepModel)) {
        if (params.skipThinking) {
          try {
            response = await callModel({ thinkingBudget: 0 });
          } catch (budgetErr) {
            if (isThinkingConfigUnsupportedError(budgetErr)) {
              try {
                response = await callModel({ thinkingBudget: FALLBACK_MIN_THINKING_BUDGET });
              } catch (minErr) {
                if (isThinkingConfigUnsupportedError(minErr)) {
                  try {
                    response = await callModel({ thinkingLevel: ThinkingLevel.LOW });
                  } catch (lvlErr) {
                    if (isThinkingConfigUnsupportedError(lvlErr)) {
                      response = await callModel();
                    } else {
                      throw lvlErr;
                    }
                  }
                } else {
                  throw minErr;
                }
              }
            } else {
              throw budgetErr;
            }
          }
        } else {
          try {
            response = await callModel({
              thinkingLevel: resolveThinkingLevel(reasoningLevel),
            });
          } catch (levelErr) {
            if (isThinkingConfigUnsupportedError(levelErr)) {
              const fallbackBudget = reasoningLevel === 'medium' ? 1024 : 0;
              try {
                response = await callModel({ thinkingBudget: fallbackBudget });
              } catch (budgetErr) {
                if (isThinkingConfigUnsupportedError(budgetErr)) {
                  response = await callModel();
                } else {
                  throw budgetErr;
                }
              }
            } else {
              throw levelErr;
            }
          }
        }
      } else {
        response = await callModel();
      }

      return { response, modelUsed: stepModel };
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        throw err;
      }
      lastError = err;
      const isLast = idx === models.length - 1;
      if (isLast || !isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError || 'Gemini failed'));
}

/**
 * Cleans markdown code fences (```json ... ```) and extracts the JSON payload safely.
 */
function cleanAndParseJson<T>(rawText: string, contextLabel: string): T {
  let cleaned = (rawText || '').trim();
  if (!cleaned) {
    throw new Error(`[${contextLabel}] Empty response from Gemini API.`);
  }

  // Strip leading/trailing markdown fences like ```json ... ``` or ``` ... ```
  cleaned = cleaned
    .replace(/^```(?:json|JSON)?\s*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();

  // If surrounding prose leaked outside the outermost JSON braces, slice the JSON object/array
  const firstObj = cleaned.indexOf('{');
  const lastObj = cleaned.lastIndexOf('}');
  const firstArr = cleaned.indexOf('[');
  const lastArr = cleaned.lastIndexOf(']');

  if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
    cleaned = cleaned.slice(firstObj, lastObj + 1);
  } else if (firstArr !== -1 && lastArr > firstArr) {
    cleaned = cleaned.slice(firstArr, lastArr + 1);
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch (err) {
    const parseMsg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `[${contextLabel}] JSON parse error (possible truncated response): ${parseMsg}`
    );
  }
}

function withRequestTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `[${label}] Request timeout after ${Math.round(timeoutMs / 1000)}s. Intenta con menos páginas por lote o revisa tu conexión.`
        )
      );
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

let syncedCloudGeminiApiKey = '';

export function setSyncedGeminiApiKey(apiKey: string): void {
  syncedCloudGeminiApiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
}

export function getSyncedGeminiApiKey(): string {
  return syncedCloudGeminiApiKey;
}

export function getEnvGeminiApiKey(): string {
  const envKey = import.meta.env.VITE_GEMINI_API_KEY;
  return typeof envKey === 'string' ? envKey.trim() : '';
}

export function resolveGeminiApiKey(userApiKey?: string): string {
  const manual = userApiKey?.trim();
  if (manual) return manual;
  if (syncedCloudGeminiApiKey) return syncedCloudGeminiApiKey;
  return getEnvGeminiApiKey();
}

export function createGeminiClient(userApiKey?: string): GoogleGenAI {
  const apiKey = resolveGeminiApiKey(userApiKey);
  if (!apiKey) {
    throw new Error('Missing Gemini API Key');
  }
  return new GoogleGenAI({ apiKey });
}

export async function testGeminiConnection(
  userApiKey: string,
  model: GeminiModelId = DEFAULT_GEMINI_MODEL,
  reasoningLevel: ReasoningEffort = DEFAULT_REASONING_LEVEL
): Promise<{ ok: boolean; reply?: string; modelUsed?: string; error?: string }> {
  try {
    const ai = createGeminiClient(userApiKey);
    const { response, modelUsed } = await callGeminiWithResilience({
      ai,
      contents: 'Respond only with OK.',
      preferredModel: model,
      reasoningLevel,
      maxOutputTokens: 64,
      temperature: 0,
      timeoutMs: 30000,
      label: 'testGeminiConnection',
    });
    return {
      ok: true,
      reply: response.text?.trim() || 'OK',
      modelUsed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: message,
    };
  }
}

export function calculateWeightedScore(criteria: EvaluatedCriterionResult[]): number {
  const totalWeight = criteria.reduce((acc, c) => acc + (Number(c.weight) || 0), 0);
  if (totalWeight <= 0) return 0;

  const earned = criteria.reduce((acc, c) => {
    const clampedLevel = Math.min(4, Math.max(1, c.level));
    return acc + (clampedLevel / 4) * (Number(c.weight) || 0);
  }, 0);

  const normalized = (earned / totalWeight) * 10;
  return Number(Math.min(10, Math.max(0, normalized)).toFixed(1));
}

/**
 * Derives numeric axis scores (0-10) for Ingurune (`OJ`, `OJE`) and Matematika (`ZE`, `ENE`, `PE`)
 * based on the axes explicitly selected for the test and the evaluated rubric criteria.
 */
export function buildAxisScoresFromEvaluation(
  subject: SubjectId,
  evaluatedAxes: AxisIndicatorId[] | undefined,
  criteria: EvaluatedCriterionResult[],
  overallScore: number
): Partial<Record<AxisIndicatorId, number>> | undefined {
  const safeScore = Number(Math.min(10, Math.max(0, overallScore)).toFixed(1));

  if (subject === 'ingurune') {
    const axes: AxisIndicatorId[] =
      evaluatedAxes && evaluatedAxes.length > 0 ? evaluatedAxes : ['OJ', 'OJE'];
    const result: Partial<Record<AxisIndicatorId, number>> = {};

    if (axes.includes('OJ') && axes.includes('OJE') && criteria.length >= 2) {
      const ojeCrits = criteria.filter(
        (c) =>
          /\.4$/i.test(c.code.trim()) ||
          /oje/i.test(c.code) ||
          /mapa|eskema|praktik|argument/i.test(c.name)
      );
      const ojCrits = criteria.filter((c) => !ojeCrits.includes(c));
      result.OJ = ojCrits.length > 0 ? calculateWeightedScore(ojCrits) : safeScore;
      result.OJE = ojeCrits.length > 0 ? calculateWeightedScore(ojeCrits) : safeScore;
      return result;
    }

    for (const axis of axes) {
      if (axis === 'OJ' || axis === 'OJE') {
        result[axis] = safeScore;
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }

  if (subject === 'matematika') {
    if (!evaluatedAxes || evaluatedAxes.length === 0) return undefined;
    const result: Partial<Record<AxisIndicatorId, number>> = {};
    for (const axis of evaluatedAxes) {
      if (axis === 'ZE' || axis === 'ENE' || axis === 'PE') {
        result[axis] = safeScore;
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }

  return undefined;
}

const RUBRIC_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Concise pedagogical title for the customized rubric.',
    },
    criteria: {
      type: Type.ARRAY,
      description: 'Evaluation criteria weighted so that the sum of all weights equals exactly 10.',
      items: {
        type: Type.OBJECT,
        properties: {
          code: {
            type: Type.STRING,
            description: 'Decreto 77/2023 specific competency code (e.g. CE5.1, CE5.2, CE4.1).',
          },
          name: {
            type: Type.STRING,
            description: 'Criterion title.',
          },
          weight: {
            type: Type.NUMBER,
            description: 'Numeric weight out of 10 points (e.g. 2, 2.5, 1.5). Total sum must be 10.',
          },
          level1: {
            type: Type.STRING,
            description: 'Descriptor for Level 1 (Hasiberria / Iniciado).',
          },
          level2: {
            type: Type.STRING,
            description: 'Descriptor for Level 2 (Garapenean / En desarrollo).',
          },
          level3: {
            type: Type.STRING,
            description: 'Descriptor for Level 3 (Aurreratua / Avanzado).',
          },
          level4: {
            type: Type.STRING,
            description: 'Descriptor for Level 4 (Bikaina / Experto).',
          },
        },
        required: ['code', 'name', 'weight', 'level1', 'level2', 'level3', 'level4'],
      },
    },
  },
  required: ['title', 'criteria'],
};

interface AiRubricRawResponse {
  title: string;
  criteria: Array<{
    code: string;
    name: string;
    weight: number;
    level1: string;
    level2: string;
    level3: string;
    level4: string;
  }>;
}

export interface GenerateRubricParams {
  userApiKey: string;
  model?: GeminiModelId;
  skill: SkillMode;
  typology?: TextTypologyId;
  typologyLabel?: string;
  language: Language;
  topic: string;
  extraNotes?: string;
  baseRubric: Rubric;
}

export async function generateRubricWithAI(params: GenerateRubricParams): Promise<Rubric> {
  const ai = createGeminiClient(params.userApiKey);
  const langName = params.language === 'eu' ? 'Euskara (Batua, hezkuntza-erregistroa)' : 'Castellano';

  const baseCriteriaSummary = params.baseRubric.criteria
    .map((c) => `- [${c.code}] ${c.name} (${c.weight} pt)`)
    .join('\n');

  const skillDesc =
    params.skill === 'writing'
      ? `Expresión Escrita (Idazmena) - Tipología textual: ${params.typologyLabel || params.typology}`
      : 'Comprensión Escrita (Irakurmenaren Ulermena)';

  const subjectLabel = params.language === 'eu' ? 'Euskara (Euskera)' : 'Lengua Castellana';

  const languageOrthographyGuidance =
    params.language === 'eu'
      ? 'Al tratarse de la asignatura de EUSKERA (LH6, Decreto 77/2023), asegúrate de evaluar criterios lingüísticos propios del euskera: ortografía (h letra, s/z/x, ts/tz/tx), deklinabidea (ergatiboa -k y casos), aditza (NOR/NOR-NORI/NOR-NORK/NOR-NORI-NORK), léxico (hiztegia) y coherencia/cohesión.'
      : 'Al tratarse de la asignatura de LENGUA CASTELLANA (6º Primaria, Decreto 77/2023), asegúrate de evaluar criterios lingüísticos propios del castellano: acentuación (reglas generales, hiatos, tilde diacrítica), ortografía (b/v, h, g/j, ll/y, puntuación), concordancia verbal y nominal, conectores, léxico y adecuación.';

  const prompt = `Eres un experto pedagogo de 6º de Educación Primaria (LH6) en Euskadi, especialista en el Decreto 77/2023 (Currículo de Educación Básica de la CAPV).

Genera una rúbrica de evaluación personalizada en ${langName} para el siguiente ejercicio:
- Asignatura: ${subjectLabel}
- Destreza: ${skillDesc}
- Tema o título del ejercicio: "${params.topic}"
${params.extraNotes?.trim() ? `- Indicaciones adicionales del docente: "${params.extraNotes.trim()}"` : ''}

Estructura base de criterios que debes mantener y adaptar al tema concreto (la suma total de "weight" DEBE ser exactamente 10):
${baseCriteriaSummary}

Escala de 4 niveles obligatoria:
- level1: Hasiberria / Iniciado (1)
- level2: Garapenean / En desarrollo (2)
- level3: Aurreratua / Avanzado (3)
- level4: Bikaina / Experto (4)

Requisitos pedagógicos:
1. Todos los textos (título, nombres de criterios y descriptores de los 4 niveles) deben escribirse íntegramente en ${langName}.
2. Haz que cada descriptor sea observable, claro, específico para 6º de Primaria (11-12 años) y directamente vinculado al tema "${params.topic}".
3. ${languageOrthographyGuidance}
4. Mantén las ponderaciones ("weight") sumando exactamente 10 puntos.`;

  const rubricModel = params.model || DEFAULT_GEMINI_MODEL;
  const { response } = await callGeminiWithResilience({
    ai,
    contents: prompt,
    responseSchema: RUBRIC_RESPONSE_SCHEMA,
    preferredModel: rubricModel,
    reasoningLevel: 'medium',
    temperature: 0.45,
    timeoutMs: 90000,
    label: 'generateRubricWithAI',
  });

  const parsed = cleanAndParseJson<AiRubricRawResponse>(response.text || '', 'generateRubricWithAI');
  if (!parsed || !Array.isArray(parsed.criteria) || parsed.criteria.length === 0) {
    throw new Error('Invalid structured rubric JSON returned by Gemini 4');
  }

  const criteria: RubricCriterion[] = parsed.criteria.map((item, idx) => ({
    id: `crit-ai-${Date.now()}-${idx}`,
    code: item.code?.trim() || (params.skill === 'writing' ? `CE5.${idx + 1}` : `CE4.${idx + 1}`),
    name: item.name?.trim() || `Criterio ${idx + 1}`,
    weight: typeof item.weight === 'number' && !Number.isNaN(item.weight) ? item.weight : 2,
    levels: {
      1: item.level1?.trim() || '',
      2: item.level2?.trim() || '',
      3: item.level3?.trim() || '',
      4: item.level4?.trim() || '',
    },
  }));

  const sum = criteria.reduce((acc, c) => acc + c.weight, 0);
  if (sum > 0 && Math.abs(sum - 10) > 0.05) {
    let running = 0;
    criteria.forEach((c, idx) => {
      if (idx === criteria.length - 1) {
        c.weight = Math.max(0.5, Number((10 - running).toFixed(1)));
      } else {
        c.weight = Number(((c.weight / sum) * 10).toFixed(1));
        running += c.weight;
      }
    });
  }

  const now = new Date().toISOString();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `rub-${crypto.randomUUID()}`
      : `rub-${Date.now()}`;

  return {
    id,
    title: parsed.title?.trim() || params.topic,
    topic: params.topic.trim(),
    asignatura: params.language === 'es' ? 'castellano' : 'euskera',
    skill: params.skill,
    typology: params.skill === 'writing' ? params.typology : undefined,
    language: params.language,
    criteria,
    isBase: false,
    generatedByAI: true,
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// Module 3: AI-Assisted Evaluation Engine (gemini-4-neon / gemini-4-hydrogen)
// ---------------------------------------------------------------------------

const EVALUATION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    transcripcion: {
      type: Type.STRING,
      description:
        'Transcripción fiel del texto manuscrito si se adjuntó imagen (manteniendo los errores originales del alumno para su diagnóstico), o el texto evaluado.',
    },
    criterios: {
      type: Type.ARRAY,
      description: 'Evaluación exacta de cada uno de los criterios de la rúbrica proporcionada.',
      items: {
        type: Type.OBJECT,
        properties: {
          criterionId: {
            type: Type.STRING,
            description: 'Exact id of the rubric criterion.',
          },
          criterio: {
            type: Type.STRING,
            description: 'Name of the rubric criterion.',
          },
          nivel: {
            type: Type.INTEGER,
            description: 'Assigned achievement level: 1, 2, 3, or 4.',
          },
          justificacion: {
            type: Type.STRING,
            description: 'Brief, concrete justification citing evidence from the student work.',
          },
        },
        required: ['criterionId', 'criterio', 'nivel', 'justificacion'],
      },
    },
    notaFinal: {
      type: Type.NUMBER,
      description: 'Final weighted numerical grade out of 10 with 1 decimal (e.g. 7.8).',
    },
    puntosFuertes: {
      type: Type.ARRAY,
      description: 'List of 2 to 4 concrete strengths (Indarguneak).',
      items: { type: Type.STRING },
    },
    aspectosMejorar: {
      type: Type.ARRAY,
      description: 'List of 2 to 4 concrete, actionable improvements (Hobetzekoak).',
      items: { type: Type.STRING },
    },
    correccionLinguistica: {
      type: Type.ARRAY,
      description:
        'Detected spelling, morphosyntactic, punctuation, or lexical errors with their proposed correction.',
      items: {
        type: Type.OBJECT,
        properties: {
          original: {
            type: Type.STRING,
            description: 'Original erroneous fragment written by the student.',
          },
          correccion: {
            type: Type.STRING,
            description: 'Corrected fragment.',
          },
          explicacion: {
            type: Type.STRING,
            description: 'Short, clear pedagogical explanation for 6th grade.',
          },
          tipo: {
            type: Type.STRING,
            description: 'One of: orthography, grammar, punctuation, vocabulary.',
          },
        },
        required: ['original', 'correccion', 'explicacion', 'tipo'],
      },
    },
    feedbackAlumno: {
      type: Type.STRING,
      description:
        'Warm, motivating, and constructive feedback message addressed directly to the 6th-grade student in the test language.',
    },
    valoracionPendiente: {
      type: Type.OBJECT,
      description:
        'Include ONLY when the student has a pending subject from 4th (LH4) or 5th (LH5) grade in this evaluated language. Evaluates whether the demonstrated level is sufficient to pass that pending subject.',
      properties: {
        cursoPendiente: {
          type: Type.STRING,
          description: 'Pending grade level: "LH4" or "LH5".',
        },
        suficiente: {
          type: Type.BOOLEAN,
          description:
            'true if the level shown in this exercise meets the minimum curricular criteria to pass the pending 4th or 5th grade subject; false otherwise.',
        },
        justificacion: {
          type: Type.STRING,
          description:
            'Brief pedagogical justification (2-3 sentences in the test language) explaining why the student meets or does not yet meet the minimum criteria of LH4/LH5.',
        },
      },
      required: ['cursoPendiente', 'suficiente', 'justificacion'],
    },
  },
  required: [
    'transcripcion',
    'criterios',
    'notaFinal',
    'puntosFuertes',
    'aspectosMejorar',
    'correccionLinguistica',
    'feedbackAlumno',
  ],
};

interface RawPendingAssessment {
  cursoPendiente?: string;
  suficiente?: boolean;
  justificacion?: string;
}

interface AiEvaluationRawResponse {
  transcripcion: string;
  criterios: Array<{
    criterionId: string;
    criterio: string;
    nivel: number;
    justificacion: string;
  }>;
  notaFinal: number;
  puntosFuertes: string[];
  aspectosMejorar: string[];
  correccionLinguistica: Array<{
    original: string;
    correccion: string;
    explicacion: string;
    tipo?: string;
  }>;
  feedbackAlumno: string;
  valoracionPendiente?: RawPendingAssessment;
}

function normalizePendingAssessment(
  raw: RawPendingAssessment | undefined,
  evalLanguage: Language,
  expectedCourse?: 'LH4' | 'LH5' | null
): PendingSubjectAssessment | undefined {
  if (!expectedCourse && !raw?.justificacion?.trim()) return undefined;
  const rawCourse = (raw?.cursoPendiente || expectedCourse || '').toUpperCase().trim();
  const pendingCourse: 'LH4' | 'LH5' | null =
    rawCourse === 'LH4' || rawCourse.includes('4')
      ? 'LH4'
      : rawCourse === 'LH5' || rawCourse.includes('5')
        ? 'LH5'
        : expectedCourse || null;

  if (!pendingCourse) return undefined;
  const justification = typeof raw?.justificacion === 'string' ? raw.justificacion.trim() : '';
  if (!justification && !expectedCourse) return undefined;

  return {
    subject: evalLanguage === 'es' ? 'castellano' : 'euskera',
    pendingCourse,
    sufficient: Boolean(raw?.suficiente),
    justification,
  };
}

export interface UploadedImageInput {
  mimeType: string;
  base64Data: string;
  fileName: string;
}

export interface EvaluateStudentWorkParams {
  userApiKey: string;
  model: GeminiModelId;
  reasoningLevel: ReasoningEffort;
  evalLanguage: Language;
  skill: SkillMode;
  typologyLabel?: string;
  activityTitle: string;
  exerciseContext?: string;
  referenceImages?: UploadedImageInput[];
  rubric: Rubric;
  studentName: string;
  studentTags?: string[];
  pendingCourse?: 'LH4' | 'LH5' | null;
  studentText?: string;
  images?: UploadedImageInput[];
  isDigitalDocx?: boolean;
  reusedTranscription?: boolean;
  sourceFileName?: string;
}

const REFERENCE_TRUTH_DIRECTIVE =
  'Usa el texto base/preguntas adjuntas como referencia exacta para comprobar las respuestas.';

const CONCISE_JSON_RULES = `REGLAS DE CONCISIÓN (OBLIGATORIAS):
- transcripcion (solo si es manuscrito): texto directo y fiel sin formato innecesario ni adornos.
- justificacion por criterio: 1 frase corta (máximo 15-20 palabras), directa y concreta.
- puntosFuertes (Indarguneak) y aspectosMejorar (Hobetzekoak): máximo 3 puntos breves por bloque.
- correccionLinguistica: lista SOLO errores reales detectados ("original" -> "correccion"), con explicacion ultra-breve (máx. 6 palabras), sin párrafos largos.
- feedbackAlumno: 2-3 frases cercanas y claras dirigidas al alumno.`;

export async function evaluateStudentWorkWithAI(
  params: EvaluateStudentWorkParams
): Promise<AiEvaluationDraft> {
  const ai = createGeminiClient(params.userApiKey);
  const isDigitalDocx = Boolean(params.isDigitalDocx);
  const isReusedTranscription = Boolean(params.reusedTranscription && params.studentText?.trim());
  // Never send image inlineData for digital Word (.docx) or when reusing saved transcription
  const hasImages =
    !isDigitalDocx && !isReusedTranscription && Boolean(params.images && params.images.length > 0);
  const hasReferenceImages = Boolean(params.referenceImages && params.referenceImages.length > 0);
  const hasReferenceText = Boolean(params.exerciseContext?.trim());
  const langName = params.evalLanguage === 'eu' ? 'Euskara (Batua)' : 'Castellano';

  const rubricBlock = params.rubric.criteria
    .map(
      (c) =>
        `- id:"${c.id}" [${c.code}] ${c.name} (${c.weight}pt) | N1:${c.levels[1]} | N2:${c.levels[2]} | N3:${c.levels[3]} | N4:${c.levels[4]}`
    )
    .join('\n');

  const effectiveSubject: SubjectId =
    params.rubric.asignatura || (params.evalLanguage === 'es' ? 'castellano' : 'euskera');
  const subjectLabel =
    effectiveSubject === 'ingurune'
      ? 'Ingurune (Ciencias de la Naturaleza · LH6)'
      : effectiveSubject === 'matematika'
        ? 'Matematika (LH6)'
        : params.evalLanguage === 'eu'
          ? 'Euskara'
          : 'Lengua Castellana';
  const modalityLabel =
    effectiveSubject === 'ingurune' || effectiveSubject === 'matematika'
      ? params.rubric.topic || params.rubric.title
      : params.skill === 'writing'
        ? `Idazmena (${params.typologyLabel || 'Expresión Escrita'})`
        : 'Irakurmena (Comprensión Escrita)';

  const linguisticFocus =
    effectiveSubject === 'ingurune'
      ? 'Foco Ingurune LH6 (Decreto 77/2023): rigor científico/histórico, precisión de conceptos, interpretación de mapas/esquemas y terminología correcta en euskera.'
      : effectiveSubject === 'matematika'
        ? 'Foco Matematika LH6 (Decreto 77/2023): exactitud del cálculo y algoritmos, estrategias de resolución, unidades de medida, gráficos/geometría y claridad del procedimiento.'
        : params.evalLanguage === 'eu'
          ? 'Foco lingüístico Euskara LH6: ortografia (h, s/z/x, ts/tz/tx, puntuazioa), deklinabidea (ergatiboa -k), aditza, hiztegia.'
          : 'Foco lingüístico Castellano 6º EP: tildes, ortografía (b/v, h, g/j, puntuación), concordancia, léxico.';

  const referenceDirectiveBlock =
    hasReferenceText || hasReferenceImages
      ? `\nREFERENCIA: ${REFERENCE_TRUTH_DIRECTIVE}${
          hasReferenceImages ? ` (${params.referenceImages!.length} img adjunta(s)).` : ''
        }`
      : '';

  const contextSection = hasReferenceText
    ? `\nENUNCIADO:\n"""\n${params.exerciseContext!.trim()}\n"""`
    : '';

  const tagsNote =
    params.studentTags && params.studentTags.length > 0
      ? `\nAtención a la diversidad (${params.studentTags.join(', ')}): aplica la rúbrica con rigor y cuida un feedbackAlumno claro y motivador.`
      : '';

  const pendingGradeLabel =
    params.pendingCourse === 'LH4'
      ? 'LH4 (4º EP)'
      : params.pendingCourse === 'LH5'
        ? 'LH5 (5º EP)'
        : null;

  const pendingSubjectDirective =
    params.pendingCourse && pendingGradeLabel
      ? `\nPENDIENTE ${pendingGradeLabel} (${subjectLabel}): incluye "valoracionPendiente" ({ cursoPendiente:"${params.pendingCourse}", suficiente:boolean, justificacion:"2 frases en ${langName}" }).`
      : '';

  const inputInstruction = isDigitalDocx
    ? `ENTREGA WORD DIGITAL (.docx${params.sourceFileName ? `: ${params.sourceFileName}` : ''}, sin OCR):
"""
${params.studentText?.trim() || ''}
"""
Evalúa ortografía, puntuación, coherencia y rúbrica con total precisión. Deja "transcripcion": "" (ya conservamos el texto exacto).`
    : isReusedTranscription
      ? `ENTREGA (transcripción guardada, reevaluación sin imagen):
"""
${params.studentText?.trim() || ''}
"""
Deja "transcripcion": "" (ya conservamos el texto guardado).`
      : hasImages
        ? `ENTREGA MANUSCRITA (${params.images!.length} foto(s)): transcribe fielmente en "transcripcion" manteniendo errores reales.${
            params.studentText?.trim() ? `\nNota auxiliar: """${params.studentText.trim()}"""` : ''
          }`
        : `ENTREGA TEXTO:\n"""\n${params.studentText?.trim() || ''}\n"""\nDeja "transcripcion": "" (ya conservamos el texto).`;

  const promptText = `Docente LH6 (Decreto 77/2023). Evalúa ESTRICTAMENTE con la rúbrica activa. Idioma respuesta: ${langName}.
Área: ${subjectLabel} | Destreza: ${modalityLabel} | Alumno: ${params.studentName} | Actividad: ${params.activityTitle || 'LH6'}${referenceDirectiveBlock}${contextSection}${tagsNote}${pendingSubjectDirective}

RÚBRICA ACTIVA (1-4, sobre 10):
${rubricBlock}

${inputInstruction}

INSTRUCCIONES:
1. Evalúa los ${params.rubric.criteria.length} criterios usando su exacto "criterionId" (nivel 1-4) y calcula "notaFinal" (1 decimal).
2. ${linguisticFocus}
${CONCISE_JSON_RULES}`;

  const parts: Part[] = [{ text: promptText }];
  if (hasReferenceImages) {
    params.referenceImages!.forEach((refImg, idx) => {
      parts.push({
        text: `--- PRUEBA / LECTURA DE REFERENCIA (IMAGEN ${idx + 1} de ${params.referenceImages!.length}) ---`,
      });
      parts.push({
        inlineData: {
          mimeType: refImg.mimeType,
          data: refImg.base64Data,
        },
      });
    });
  }
  if (hasImages) {
    params.images!.forEach((img, idx) => {
      parts.push({
        text: `--- HOJA / TRABAJO DEL ALUMNO (IMAGEN ${idx + 1} de ${params.images!.length}) ---`,
      });
      parts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.base64Data,
        },
      });
    });
  }

  const evalModel = params.model || DEFAULT_GEMINI_MODEL;
  const { response, modelUsed } = await callGeminiWithResilience({
    ai,
    contents: [{ role: 'user', parts }],
    responseSchema: EVALUATION_RESPONSE_SCHEMA,
    preferredModel: evalModel,
    reasoningLevel: params.reasoningLevel || DEFAULT_REASONING_LEVEL,
    maxOutputTokens: STANDARD_EVAL_MAX_OUTPUT_TOKENS,
    temperature: 0.25,
    timeoutMs: 150000,
    label: 'evaluateStudentWorkWithAI',
  });

  const parsed = cleanAndParseJson<AiEvaluationRawResponse>(
    response.text || '',
    `evaluateStudentWorkWithAI:${modelUsed}`
  );
  if (!parsed || !Array.isArray(parsed.criterios)) {
    throw new Error('Invalid structured evaluation JSON returned by Gemini 4');
  }

  // Align returned criteria cleanly with active rubric criteria order & weights
  const returnedById = new Map(parsed.criterios.map((c) => [c.criterionId, c]));
  const criteria: EvaluatedCriterionResult[] = params.rubric.criteria.map((rubCrit, idx) => {
    const matched = returnedById.get(rubCrit.id) || parsed.criterios[idx];
    const rawLevel = matched?.nivel ?? 2;
    const clampedLevel = Math.min(4, Math.max(1, Math.round(rawLevel))) as 1 | 2 | 3 | 4;
    return {
      criterionId: rubCrit.id,
      code: rubCrit.code,
      name: rubCrit.name,
      weight: rubCrit.weight,
      level: clampedLevel,
      justification: matched?.justificacion?.trim() || '',
    };
  });

  const computedScore = calculateWeightedScore(criteria);

  const linguisticCorrections: LinguisticCorrection[] = (parsed.correccionLinguistica || [])
    .filter((item) => item && (item.original?.trim() || item.correccion?.trim()))
    .map((item, idx) => {
      const cat = item.tipo?.toLowerCase();
      const category: LinguisticCorrection['category'] =
        cat === 'orthography' ||
        cat === 'grammar' ||
        cat === 'punctuation' ||
        cat === 'vocabulary'
          ? cat
          : 'grammar';
      return {
        id: `lc-${Date.now()}-${idx}`,
        original: item.original?.trim() || '',
        correction: item.correccion?.trim() || '',
        explanation: item.explicacion?.trim() || '',
        category,
      };
    });

  const pendingSubjectAssessment = normalizePendingAssessment(
    parsed.valoracionPendiente,
    params.evalLanguage,
    params.pendingCourse
  );

  return {
    transcription:
      !hasImages && params.studentText?.trim()
        ? params.studentText.trim()
        : parsed.transcripcion?.trim() || params.studentText?.trim() || '',
    criteria,
    finalScore: computedScore,
    strengths: (parsed.puntosFuertes || []).map((s) => s.trim()).filter(Boolean).slice(0, 3),
    improvements: (parsed.aspectosMejorar || []).map((s) => s.trim()).filter(Boolean).slice(0, 3),
    linguisticCorrections,
    studentFeedback: parsed.feedbackAlumno?.trim() || '',
    actualModelUsed: modelUsed,
    ...(pendingSubjectAssessment ? { pendingSubjectAssessment } : {}),
  };
}

// ---------------------------------------------------------------------------
// Module 3 Extension: Batch PDF Classroom Evaluation (gemini-4-neon · HIGH)
// ---------------------------------------------------------------------------

const BATCH_PDF_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    evaluacionesLote: {
      type: Type.ARRAY,
      description:
        'Array con una evaluación completa por cada alumno detectado en el PDF escaneado del aula.',
      items: {
        type: Type.OBJECT,
        properties: {
          paginas: {
            type: Type.STRING,
            description: 'Número o rango de páginas del PDF donde aparece este alumno (ej. "1", "2-3").',
          },
          nombreDetectado: {
            type: Type.STRING,
            description:
              'Nombre manuscrito leído en la cabecera de la hoja (o "Ilegible" si no puede leerse).',
          },
          studentId: {
            type: Type.STRING,
            description:
              'ID exacto del alumno de la lista proporcionada si coincide, o cadena vacía "" si no puede emparejarse con seguridad.',
          },
          confianzaEmparejamiento: {
            type: Type.STRING,
            description: 'Uno de: "high", "medium", "unmatched".',
          },
          continuacionAlumnoAnterior: {
            type: Type.BOOLEAN,
            description:
              'true ÚNICAMENTE si esta página NO tiene un nuevo nombre de alumno en la cabecera y continúa claramente el ejercicio de la página inmediatamente anterior.',
          },
          transcripcion: {
            type: Type.STRING,
            description:
              'Transcripción fiel del texto manuscrito del alumno conservando sus errores originales para diagnóstico.',
          },
          criterios: {
            type: Type.ARRAY,
            description: 'Evaluación exacta de cada criterio de la rúbrica.',
            items: {
              type: Type.OBJECT,
              properties: {
                criterionId: { type: Type.STRING },
                criterio: { type: Type.STRING },
                nivel: { type: Type.INTEGER },
                justificacion: { type: Type.STRING },
              },
              required: ['criterionId', 'criterio', 'nivel', 'justificacion'],
            },
          },
          notaFinal: {
            type: Type.NUMBER,
            description: 'Nota ponderada sobre 10 con 1 decimal.',
          },
          puntosFuertes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          aspectosMejorar: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          correccionLinguistica: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                original: { type: Type.STRING },
                correccion: { type: Type.STRING },
                explicacion: { type: Type.STRING },
                tipo: { type: Type.STRING },
              },
              required: ['original', 'correccion', 'explicacion', 'tipo'],
            },
          },
          feedbackAlumno: {
            type: Type.STRING,
            description: 'Feedback motivador y constructivo dirigido al alumno en el idioma de la prueba.',
          },
          valoracionPendiente: {
            type: Type.OBJECT,
            description:
              'Incluir ÚNICAMENTE si el alumno emparejado tiene pendiente esta asignatura de 4º (LH4) o 5º (LH5) según la lista oficial del grupo.',
            properties: {
              cursoPendiente: { type: Type.STRING },
              suficiente: { type: Type.BOOLEAN },
              justificacion: { type: Type.STRING },
            },
            required: ['cursoPendiente', 'suficiente', 'justificacion'],
          },
        },
        required: [
          'paginas',
          'nombreDetectado',
          'studentId',
          'confianzaEmparejamiento',
          'continuacionAlumnoAnterior',
          'transcripcion',
          'criterios',
          'notaFinal',
          'puntosFuertes',
          'aspectosMejorar',
          'correccionLinguistica',
          'feedbackAlumno',
        ],
      },
    },
  },
  required: ['evaluacionesLote'],
};

interface BatchPdfRawItem extends AiEvaluationRawResponse {
  paginas: string;
  nombreDetectado: string;
  studentId: string;
  confianzaEmparejamiento: string;
  continuacionAlumnoAnterior?: boolean;
}

interface BatchPdfRawResponse {
  evaluacionesLote: BatchPdfRawItem[];
}

export interface EvaluateBatchPhotoParams {
  userApiKey: string;
  model?: GeminiModelId;
  reasoningLevel?: ReasoningEffort;
  photoNumber: number;
  totalPhotos: number;
  base64Data: string;
  mimeType: 'image/jpeg';
  previousStudentHint?: string;
  evalLanguage: Language;
  skill: SkillMode;
  typologyLabel?: string;
  activityTitle: string;
  exerciseContext?: string;
  referenceImages?: UploadedImageInput[];
  rubric: Rubric;
  roster: Student[];
  signal?: AbortSignal;
  onAttemptStatus?: (info: { attempt: number; model: string; retryingAfterError?: string }) => void;
}

export async function evaluateBatchPhotoWithAI(
  params: EvaluateBatchPhotoParams
): Promise<BatchEvaluationItem[]> {
  const ai = createGeminiClient(params.userApiKey);
  const langName =
    params.evalLanguage === 'eu' ? 'Euskara (Batua, hezkuntza-erregistroa)' : 'Castellano';

  const safeRoster = Array.isArray(params.roster) ? params.roster : [];
  const safeRubricCriteria = Array.isArray(params.rubric?.criteria) ? params.rubric.criteria : [];
  const hasReferenceImages = Boolean(params.referenceImages && params.referenceImages.length > 0);
  const hasReferenceText = Boolean(params.exerciseContext?.trim());

  const effectiveSubject: SubjectId =
    params.rubric.asignatura || (params.evalLanguage === 'es' ? 'castellano' : 'euskera');
  const isLangSubj = effectiveSubject === 'euskera' || effectiveSubject === 'castellano';

  const rosterBlock = safeRoster
    .map((s) => {
      const pendingForSubject = !isLangSubj
        ? null
        : params.evalLanguage === 'eu'
          ? s.pendingSubjects?.euskera ?? null
          : s.pendingSubjects?.lengua ?? null;
      return `- studentId: "${s.id}" | Código: ${s.code} | Nombre completo: "${s.fullName}"${
        s.tags.length > 0 ? ` | Etiquetas: ${s.tags.join(', ')}` : ''
      }${
        pendingForSubject
          ? ` | ASIGNATURA PENDIENTE DE CURSO ANTERIOR: ${
              params.evalLanguage === 'eu' ? 'Euskera' : 'Lengua Castellana'
            } ${pendingForSubject}`
          : ''
      }`;
    })
    .join('\n');

  const hasAnyPendingInRoster =
    isLangSubj &&
    safeRoster.some((s) =>
      params.evalLanguage === 'eu'
        ? Boolean(s.pendingSubjects?.euskera)
        : Boolean(s.pendingSubjects?.lengua)
    );

  const rubricBlock = safeRubricCriteria
    .map(
      (c) =>
        `- id:"${c.id}" [${c.code}] ${c.name} (${c.weight}pt) | N1:${c.levels[1]} | N2:${c.levels[2]} | N3:${c.levels[3]} | N4:${c.levels[4]}`
    )
    .join('\n');

  const subjectLabel =
    effectiveSubject === 'ingurune'
      ? 'Ingurune (Ciencias de la Naturaleza · LH6)'
      : effectiveSubject === 'matematika'
        ? 'Matematika (LH6)'
        : params.evalLanguage === 'eu'
          ? 'Euskara'
          : 'Lengua Castellana';
  const modalityLabel =
    effectiveSubject === 'ingurune' || effectiveSubject === 'matematika'
      ? params.rubric.topic || params.rubric.title
      : params.skill === 'writing'
        ? `Idazmena (${params.typologyLabel || 'Expresión Escrita'})`
        : 'Irakurmena (Comprensión Escrita)';

  const linguisticFocus =
    effectiveSubject === 'ingurune'
      ? 'Foco Ingurune LH6 (Decreto 77/2023): rigor científico/histórico, conceptos clave, mapas/esquemas y terminología en euskera.'
      : effectiveSubject === 'matematika'
        ? 'Foco Matematika LH6 (Decreto 77/2023): exactitud del cálculo, estrategias de resolución, unidades de medida y claridad del procedimiento.'
        : params.evalLanguage === 'eu'
          ? 'Foco lingüístico Euskara LH6: ortografia (h, s/z/x, ts/tz/tx, puntuazioa), deklinabidea (ergatiboa -k), aditza, hiztegia.'
          : 'Foco lingüístico Castellano 6º EP: tildes, ortografía (b/v, h, g/j, puntuación), concordancia, léxico.';

  const referenceDirectiveBlock =
    hasReferenceText || hasReferenceImages
      ? `\nREFERENCIA: ${REFERENCE_TRUTH_DIRECTIVE}${
          hasReferenceImages
            ? ` (${params.referenceImages!.length} img de referencia adjuntas ANTES de la hoja del alumno).`
            : ''
        }`
      : '';

  const contextSection = hasReferenceText
    ? `\nENUNCIADO:\n"""\n${params.exerciseContext!.trim()}\n"""`
    : '';

  const photoLabel = String(params.photoNumber);

  const prevHintSection = params.previousStudentHint
    ? `\nCONTINUIDAD: foto anterior (${params.photoNumber - 1}) = "${params.previousStudentHint}". Marca "continuacionAlumnoAnterior": true SOLO si esta hoja NO tiene nombre nuevo y continúa claramente la anterior; si no, false.`
    : `\nPrimera foto: "continuacionAlumnoAnterior": false.`;

  const promptText = `Docente LH6 (Decreto 77/2023). Evalúa la foto ${photoLabel}/${params.totalPhotos}. Idioma respuesta: ${langName}.
Área: ${subjectLabel} | Destreza: ${modalityLabel} | Actividad: ${params.activityTitle || 'LH6'}${referenceDirectiveBlock}${contextSection}${prevHintSection}

ALUMNADO:
${rosterBlock || '(Sin alumnos)'}

RÚBRICA ACTIVA (1-4, sobre 10):
${rubricBlock}

INSTRUCCIONES:
1. Devuelve en "evaluacionesLote" solo el alumno de esta hoja (o [] si está en blanco). "paginas": "${photoLabel}".
2. Empareja el nombre manuscrito con su "studentId" de ALUMNADO (o "" + "unmatched" si no coincide).
3. Transcribe fielmente en "transcripcion" conservando errores reales.
4. Evalúa los ${safeRubricCriteria.length} criterios por "criterionId" (1-4) y calcula "notaFinal" (1 decimal).
5. ${linguisticFocus}
${CONCISE_JSON_RULES}${
    hasAnyPendingInRoster
      ? `\n- Si el alumno tiene ASIGNATURA PENDIENTE (LH4/LH5), incluye "valoracionPendiente" ({ cursoPendiente, suficiente, justificacion en ${langName} }).`
      : ''
  }
Devuelve SOLO JSON válido con "evaluacionesLote".`;

  const parts: Part[] = [{ text: promptText }];
  if (hasReferenceImages) {
    params.referenceImages!.forEach((refImg, idx) => {
      parts.push({
        text: `--- PRUEBA / LECTURA DE REFERENCIA (IMAGEN ${idx + 1} de ${params.referenceImages!.length}) ---`,
      });
      parts.push({
        inlineData: {
          mimeType: refImg.mimeType,
          data: refImg.base64Data,
        },
      });
    });
  }
  parts.push({ text: `--- HOJA DEL ALUMNO · FOTO ${photoLabel} DE ${params.totalPhotos} ---` });
  parts.push({
    inlineData: {
      mimeType: params.mimeType,
      data: params.base64Data,
    },
  });

  const { response, modelUsed } = await callGeminiWithResilience({
    ai,
    contents: [{ role: 'user', parts }],
    responseSchema: BATCH_PDF_RESPONSE_SCHEMA,
    preferredModel: params.model || DEFAULT_GEMINI_MODEL,
    reasoningLevel: params.reasoningLevel || DEFAULT_REASONING_LEVEL,
    maxOutputTokens: STANDARD_EVAL_MAX_OUTPUT_TOKENS,
    temperature: 0.25,
    timeoutMs: 150000,
    label: `evaluateBatchPhoto(${photoLabel})`,
    signal: params.signal,
    onAttemptStatus: params.onAttemptStatus,
  });

  const finishReason = response?.candidates?.[0]?.finishReason;
  const rawText = response?.text ?? '';

  let parsed: BatchPdfRawResponse | BatchPdfRawItem[];
  try {
    parsed = cleanAndParseJson<BatchPdfRawResponse | BatchPdfRawItem[]>(
      rawText,
      `evaluateBatchPhoto(${photoLabel}):${modelUsed}`
    );
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    const reasonSuffix = finishReason ? ` [finishReason: ${finishReason}]` : '';
    throw new Error(`${baseMsg}${reasonSuffix}`);
  }

  const rawList: BatchPdfRawItem[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.evaluacionesLote)
      ? parsed.evaluacionesLote
      : [];

  if (rawList.length === 0) {
    return [];
  }

  const validRosterIds = new Set(safeRoster.map((s) => s.id));

  return rawList
    .filter((rawItem) => {
      if (!rawItem || typeof rawItem !== 'object') return false;
      const hasText = Boolean(rawItem?.transcripcion?.trim());
      const hasCriteria = Array.isArray(rawItem?.criterios) && rawItem.criterios.length > 0;
      const hasName = Boolean(rawItem?.nombreDetectado?.trim());
      return hasText || hasCriteria || hasName;
    })
    .map((rawItem, itemIdx) => {
      const rawStudentId = typeof rawItem?.studentId === 'string' ? rawItem.studentId.trim() : '';
      const detectedName =
        typeof rawItem?.nombreDetectado === 'string' ? rawItem.nombreDetectado.trim() : '';

      let matchedStudentId: string | null =
        rawStudentId && validRosterIds.has(rawStudentId) ? rawStudentId : null;

      if (!matchedStudentId && detectedName) {
        const normDetected = normalizeNameForFallbackMatch(detectedName);
        if (normDetected.length >= 3) {
          const exactMatch = safeRoster.find(
            (s) => normalizeNameForFallbackMatch(s?.fullName || '') === normDetected
          );
          if (exactMatch) {
            matchedStudentId = exactMatch.id;
          }
        }
      }

      const rawConf =
        typeof rawItem?.confianzaEmparejamiento === 'string'
          ? rawItem.confianzaEmparejamiento.toLowerCase()
          : '';
      const matchConfidence: BatchEvaluationItem['matchConfidence'] = !matchedStudentId
        ? 'unmatched'
        : rawConf === 'high' || rawConf === 'medium'
          ? rawConf
          : 'medium';

      const rawCriterios = Array.isArray(rawItem?.criterios) ? rawItem.criterios : [];
      const returnedById = new Map(
        rawCriterios
          .filter((c) => c && typeof c?.criterionId === 'string')
          .map((c) => [c.criterionId, c])
      );

      const criteria: EvaluatedCriterionResult[] = safeRubricCriteria.map((rubCrit, idx) => {
        const matched = returnedById.get(rubCrit.id) || rawCriterios[idx];
        const rawLevel = typeof matched?.nivel === 'number' ? matched.nivel : 2;
        const clampedLevel = Math.min(4, Math.max(1, Math.round(rawLevel))) as 1 | 2 | 3 | 4;
        return {
          criterionId: rubCrit.id,
          code: rubCrit.code || `C${idx + 1}`,
          name: rubCrit.name || `Criterio ${idx + 1}`,
          weight: typeof rubCrit.weight === 'number' ? rubCrit.weight : 2,
          level: clampedLevel,
          justification:
            typeof matched?.justificacion === 'string' ? matched.justificacion.trim() : '',
        };
      });

      const computedScore = calculateWeightedScore(criteria);

      const rawCorrections = Array.isArray(rawItem?.correccionLinguistica)
        ? rawItem.correccionLinguistica
        : [];
      const linguisticCorrections: LinguisticCorrection[] = rawCorrections
        .filter((item) => item && (item?.original?.trim() || item?.correccion?.trim()))
        .map((item, idx) => {
          const cat = typeof item?.tipo === 'string' ? item.tipo.toLowerCase() : '';
          const category: LinguisticCorrection['category'] =
            cat === 'orthography' ||
            cat === 'grammar' ||
            cat === 'punctuation' ||
            cat === 'vocabulary'
              ? cat
              : 'grammar';
          return {
            id: `lc-photo-${Date.now()}-${params.photoNumber}-${itemIdx}-${idx}`,
            original: typeof item?.original === 'string' ? item.original.trim() : '',
            correction: typeof item?.correccion === 'string' ? item.correccion.trim() : '',
            explanation: typeof item?.explicacion === 'string' ? item.explicacion.trim() : '',
            category,
          };
        });

      const strengths = Array.isArray(rawItem?.puntosFuertes)
        ? rawItem.puntosFuertes
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      const improvements = Array.isArray(rawItem?.aspectosMejorar)
        ? rawItem.aspectosMejorar
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      const uniqueBatchId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `batch-${crypto.randomUUID()}`
          : `batch-${Date.now()}-${params.photoNumber}-${itemIdx}-${Math.random().toString(36).slice(2, 8)}`;

      const matchedStudentObj = matchedStudentId
        ? safeRoster.find((s) => s.id === matchedStudentId)
        : undefined;
      const expectedPendingCourse = matchedStudentObj
        ? params.evalLanguage === 'eu'
          ? matchedStudentObj.pendingSubjects?.euskera ?? null
          : matchedStudentObj.pendingSubjects?.lengua ?? null
        : null;
      const pendingSubjectAssessment = normalizePendingAssessment(
        rawItem?.valoracionPendiente,
        params.evalLanguage,
        expectedPendingCourse
      );

      return {
        batchItemId: uniqueBatchId,
        pages: photoLabel,
        detectedName,
        matchedStudentId,
        matchConfidence,
        isContinuation: Boolean(rawItem?.continuacionAlumnoAnterior),
        actualModelUsed: modelUsed,
        selected: Boolean(matchedStudentId),
        saved: false,
        draft: {
          transcription:
            typeof rawItem?.transcripcion === 'string' ? rawItem.transcripcion.trim() : '',
          criteria,
          finalScore: computedScore,
          strengths,
          improvements,
          linguisticCorrections,
          studentFeedback:
            typeof rawItem?.feedbackAlumno === 'string' ? rawItem.feedbackAlumno.trim() : '',
          actualModelUsed: modelUsed,
          ...(pendingSubjectAssessment ? { pendingSubjectAssessment } : {}),
        },
      };
    });
}

export interface EvaluateBatchDocxParams {
  userApiKey: string;
  model?: GeminiModelId;
  reasoningLevel?: ReasoningEffort;
  itemNumber: number;
  totalItems: number;
  fileName: string;
  extractedText: string;
  preMatchedStudent?: Student | null;
  preMatchConfidence?: 'high' | 'medium';
  evalLanguage: Language;
  skill: SkillMode;
  typologyLabel?: string;
  activityTitle: string;
  exerciseContext?: string;
  referenceImages?: UploadedImageInput[];
  rubric: Rubric;
  roster: Student[];
  signal?: AbortSignal;
  onAttemptStatus?: (info: { attempt: number; model: string; retryingAfterError?: string }) => void;
}

/**
 * Evaluates a single digital Word (.docx) submission inside a classroom batch.
 * NEVER sends image inlineData for the student's work — sends the extracted text
 * directly inside the prompt using the same resilient Gemini cascade.
 */
export async function evaluateBatchDocxWithAI(
  params: EvaluateBatchDocxParams
): Promise<BatchEvaluationItem[]> {
  const ai = createGeminiClient(params.userApiKey);
  const langName =
    params.evalLanguage === 'eu' ? 'Euskara (Batua, hezkuntza-erregistroa)' : 'Castellano';

  const safeRoster = Array.isArray(params.roster) ? params.roster : [];
  const safeRubricCriteria = Array.isArray(params.rubric?.criteria) ? params.rubric.criteria : [];
  const hasReferenceImages = Boolean(params.referenceImages && params.referenceImages.length > 0);
  const hasReferenceText = Boolean(params.exerciseContext?.trim());
  const cleanExtractedText = params.extractedText.trim();

  const effectiveSubject: SubjectId =
    params.rubric.asignatura || (params.evalLanguage === 'es' ? 'castellano' : 'euskera');
  const isLangSubj = effectiveSubject === 'euskera' || effectiveSubject === 'castellano';

  const rosterBlock = safeRoster
    .map((s) => {
      const pendingForSubject = !isLangSubj
        ? null
        : params.evalLanguage === 'eu'
          ? s.pendingSubjects?.euskera ?? null
          : s.pendingSubjects?.lengua ?? null;
      return `- studentId: "${s.id}" | Código: ${s.code} | Nombre completo: "${s.fullName}"${
        s.tags.length > 0 ? ` | Etiquetas: ${s.tags.join(', ')}` : ''
      }${
        pendingForSubject
          ? ` | ASIGNATURA PENDIENTE DE CURSO ANTERIOR: ${
              params.evalLanguage === 'eu' ? 'Euskera' : 'Lengua Castellana'
            } ${pendingForSubject}`
          : ''
      }`;
    })
    .join('\n');

  const hasAnyPendingInRoster =
    isLangSubj &&
    safeRoster.some((s) =>
      params.evalLanguage === 'eu'
        ? Boolean(s.pendingSubjects?.euskera)
        : Boolean(s.pendingSubjects?.lengua)
    );

  const rubricBlock = safeRubricCriteria
    .map(
      (c) =>
        `- id:"${c.id}" [${c.code}] ${c.name} (${c.weight}pt) | N1:${c.levels[1]} | N2:${c.levels[2]} | N3:${c.levels[3]} | N4:${c.levels[4]}`
    )
    .join('\n');

  const subjectLabel =
    effectiveSubject === 'ingurune'
      ? 'Ingurune (Ciencias de la Naturaleza · LH6)'
      : effectiveSubject === 'matematika'
        ? 'Matematika (LH6)'
        : params.evalLanguage === 'eu'
          ? 'Euskara'
          : 'Lengua Castellana';
  const modalityLabel =
    effectiveSubject === 'ingurune' || effectiveSubject === 'matematika'
      ? params.rubric.topic || params.rubric.title
      : params.skill === 'writing'
        ? `Idazmena (${params.typologyLabel || 'Expresión Escrita'})`
        : 'Irakurmena (Comprensión Escrita)';

  const linguisticFocus =
    effectiveSubject === 'ingurune'
      ? 'Foco Ingurune LH6 (Decreto 77/2023): rigor científico/histórico, conceptos clave, mapas/esquemas y terminología en euskera.'
      : effectiveSubject === 'matematika'
        ? 'Foco Matematika LH6 (Decreto 77/2023): exactitud del cálculo, estrategias de resolución, unidades de medida y claridad del procedimiento.'
        : params.evalLanguage === 'eu'
          ? 'Foco lingüístico Euskara LH6: ortografia (h, s/z/x, ts/tz/tx, puntuazioa), deklinabidea (ergatiboa -k), aditza, hiztegia.'
          : 'Foco lingüístico Castellano 6º EP: tildes, ortografía (b/v, h, g/j, puntuación), concordancia, léxico.';

  const referenceDirectiveBlock =
    hasReferenceText || hasReferenceImages
      ? `\nREFERENCIA: ${REFERENCE_TRUTH_DIRECTIVE}${
          hasReferenceImages ? ` (${params.referenceImages!.length} img adjunta(s)).` : ''
        }`
      : '';

  const contextSection = hasReferenceText
    ? `\nENUNCIADO:\n"""\n${params.exerciseContext!.trim()}\n"""`
    : '';

  const itemLabel = String(params.itemNumber);
  const preMatchHint = params.preMatchedStudent
    ? `\nALUMNO POR NOMBRE DE ARCHIVO ("${params.fileName}"): studentId="${params.preMatchedStudent.id}", nombre="${params.preMatchedStudent.fullName}".`
    : `\nARCHIVO WORD: "${params.fileName}". Identifica el alumno en ALUMNADO por archivo o cabecera (si no coincide: studentId="" y "unmatched").`;

  const promptText = `Docente LH6 (Decreto 77/2023). Evalúa Word digital (.docx) ${itemLabel}/${params.totalItems}. Idioma respuesta: ${langName}.
Área: ${subjectLabel} | Destreza: ${modalityLabel} | Actividad: ${params.activityTitle || 'LH6'}${referenceDirectiveBlock}${contextSection}${preMatchHint}

ALUMNADO:
${rosterBlock || '(Sin alumnos)'}

RÚBRICA ACTIVA (1-4, sobre 10):
${rubricBlock}

TEXTO DIGITAL WORD (.docx, sin OCR):
"""
${cleanExtractedText}
"""

INSTRUCCIONES:
1. Devuelve en "evaluacionesLote" exactamente 1 elemento. "paginas": "${itemLabel}", "continuacionAlumnoAnterior": false.
2. Deja "transcripcion": "" (ya conservamos el texto exacto).
3. Evalúa los ${safeRubricCriteria.length} criterios por "criterionId" (1-4) y calcula "notaFinal" (1 decimal).
4. ${linguisticFocus}
${CONCISE_JSON_RULES}${
    hasAnyPendingInRoster
      ? `\n- Si el alumno tiene ASIGNATURA PENDIENTE (LH4/LH5), incluye "valoracionPendiente" ({ cursoPendiente, suficiente, justificacion en ${langName} }).`
      : ''
  }
Devuelve SOLO JSON válido con "evaluacionesLote".`;

  const parts: Part[] = [{ text: promptText }];
  // Only optional reference test images (Step 4) are attached; NEVER student image inlineData
  if (hasReferenceImages) {
    params.referenceImages!.forEach((refImg, idx) => {
      parts.push({
        text: `--- PRUEBA / LECTURA DE REFERENCIA (IMAGEN ${idx + 1} de ${params.referenceImages!.length}) ---`,
      });
      parts.push({
        inlineData: {
          mimeType: refImg.mimeType,
          data: refImg.base64Data,
        },
      });
    });
  }

  const { response, modelUsed } = await callGeminiWithResilience({
    ai,
    contents: [{ role: 'user', parts }],
    responseSchema: BATCH_PDF_RESPONSE_SCHEMA,
    preferredModel: params.model || DEFAULT_GEMINI_MODEL,
    reasoningLevel: params.reasoningLevel || DEFAULT_REASONING_LEVEL,
    maxOutputTokens: STANDARD_EVAL_MAX_OUTPUT_TOKENS,
    temperature: 0.25,
    timeoutMs: 150000,
    label: `evaluateBatchDocx(${itemLabel})`,
    signal: params.signal,
    onAttemptStatus: params.onAttemptStatus,
  });

  const finishReason = response?.candidates?.[0]?.finishReason;
  const rawText = response?.text ?? '';

  let parsed: BatchPdfRawResponse | BatchPdfRawItem[];
  try {
    parsed = cleanAndParseJson<BatchPdfRawResponse | BatchPdfRawItem[]>(
      rawText,
      `evaluateBatchDocx(${itemLabel}):${modelUsed}`
    );
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    const reasonSuffix = finishReason ? ` [finishReason: ${finishReason}]` : '';
    throw new Error(`${baseMsg}${reasonSuffix}`);
  }

  const rawList: BatchPdfRawItem[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.evaluacionesLote)
      ? parsed.evaluacionesLote
      : [];

  if (rawList.length === 0) {
    return [];
  }

  const validRosterIds = new Set(safeRoster.map((s) => s.id));
  const rawItem = rawList[0];
  if (!rawItem || typeof rawItem !== 'object') return [];

  const rawStudentId = typeof rawItem?.studentId === 'string' ? rawItem.studentId.trim() : '';
  const detectedName =
    (typeof rawItem?.nombreDetectado === 'string' ? rawItem.nombreDetectado.trim() : '') ||
    params.preMatchedStudent?.fullName ||
    params.fileName.replace(/\.docx$/i, '');

  let matchedStudentId: string | null =
    rawStudentId && validRosterIds.has(rawStudentId)
      ? rawStudentId
      : params.preMatchedStudent?.id || null;

  if (!matchedStudentId && detectedName) {
    const normDetected = normalizeNameForFallbackMatch(detectedName);
    if (normDetected.length >= 3) {
      const exactMatch = safeRoster.find(
        (s) => normalizeNameForFallbackMatch(s?.fullName || '') === normDetected
      );
      if (exactMatch) {
        matchedStudentId = exactMatch.id;
      }
    }
  }

  const rawConf =
    typeof rawItem?.confianzaEmparejamiento === 'string'
      ? rawItem.confianzaEmparejamiento.toLowerCase()
      : '';
  const matchConfidence: BatchEvaluationItem['matchConfidence'] = !matchedStudentId
    ? 'unmatched'
    : params.preMatchedStudent && matchedStudentId === params.preMatchedStudent.id
      ? params.preMatchConfidence || 'high'
      : rawConf === 'high' || rawConf === 'medium'
        ? rawConf
        : 'medium';

  const rawCriterios = Array.isArray(rawItem?.criterios) ? rawItem.criterios : [];
  const returnedById = new Map(
    rawCriterios
      .filter((c) => c && typeof c?.criterionId === 'string')
      .map((c) => [c.criterionId, c])
  );

  const criteria: EvaluatedCriterionResult[] = safeRubricCriteria.map((rubCrit, idx) => {
    const matched = returnedById.get(rubCrit.id) || rawCriterios[idx];
    const rawLevel = typeof matched?.nivel === 'number' ? matched.nivel : 2;
    const clampedLevel = Math.min(4, Math.max(1, Math.round(rawLevel))) as 1 | 2 | 3 | 4;
    return {
      criterionId: rubCrit.id,
      code: rubCrit.code || `C${idx + 1}`,
      name: rubCrit.name || `Criterio ${idx + 1}`,
      weight: typeof rubCrit.weight === 'number' ? rubCrit.weight : 2,
      level: clampedLevel,
      justification:
        typeof matched?.justificacion === 'string' ? matched.justificacion.trim() : '',
    };
  });

  const computedScore = calculateWeightedScore(criteria);

  const rawCorrections = Array.isArray(rawItem?.correccionLinguistica)
    ? rawItem.correccionLinguistica
    : [];
  const linguisticCorrections: LinguisticCorrection[] = rawCorrections
    .filter((item) => item && (item?.original?.trim() || item?.correccion?.trim()))
    .map((item, idx) => {
      const cat = typeof item?.tipo === 'string' ? item.tipo.toLowerCase() : '';
      const category: LinguisticCorrection['category'] =
        cat === 'orthography' ||
        cat === 'grammar' ||
        cat === 'punctuation' ||
        cat === 'vocabulary'
          ? cat
          : 'grammar';
      return {
        id: `lc-docx-${Date.now()}-${params.itemNumber}-${idx}`,
        original: typeof item?.original === 'string' ? item.original.trim() : '',
        correction: typeof item?.correccion === 'string' ? item.correccion.trim() : '',
        explanation: typeof item?.explicacion === 'string' ? item.explicacion.trim() : '',
        category,
      };
    });

  const strengths = Array.isArray(rawItem?.puntosFuertes)
    ? rawItem.puntosFuertes
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const improvements = Array.isArray(rawItem?.aspectosMejorar)
    ? rawItem.aspectosMejorar
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const uniqueBatchId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `batch-${crypto.randomUUID()}`
      : `batch-docx-${Date.now()}-${params.itemNumber}-${Math.random().toString(36).slice(2, 8)}`;

  const matchedStudentObj = matchedStudentId
    ? safeRoster.find((s) => s.id === matchedStudentId)
    : undefined;
  const expectedPendingCourse = matchedStudentObj
    ? params.evalLanguage === 'eu'
      ? matchedStudentObj.pendingSubjects?.euskera ?? null
      : matchedStudentObj.pendingSubjects?.lengua ?? null
    : null;
  const pendingSubjectAssessment = normalizePendingAssessment(
    rawItem?.valoracionPendiente,
    params.evalLanguage,
    expectedPendingCourse
  );

  return [
    {
      batchItemId: uniqueBatchId,
      pages: itemLabel,
      detectedName,
      matchedStudentId,
      matchConfidence,
      isContinuation: false,
      actualModelUsed: modelUsed,
      sourceDocxFileName: params.fileName,
      extractedText: cleanExtractedText,
      selected: Boolean(matchedStudentId),
      saved: false,
      draft: {
        transcription: cleanExtractedText,
        criteria,
        finalScore: computedScore,
        strengths,
        improvements,
        linguisticCorrections,
        studentFeedback:
          typeof rawItem?.feedbackAlumno === 'string' ? rawItem.feedbackAlumno.trim() : '',
        actualModelUsed: modelUsed,
        ...(pendingSubjectAssessment ? { pendingSubjectAssessment } : {}),
      },
    },
  ];
}

function normalizeNameForFallbackMatch(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Module 4: AI Evolutionary Pedagogical Report Generator (gemini-4-hydrogen)
// ---------------------------------------------------------------------------

export interface StudentEvolutionReport {
  title: string;
  temporalEvolution: string;
  modalityAndTypologyAnalysis: string;
  consolidatedStrengths: string;
  improvementObjectives: string;
  generatedAt: string;
  language: Language;
  modelUsed: string;
}

const EVOLUTION_REPORT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Formal pedagogical report title for the student.',
    },
    temporalEvolution: {
      type: Type.STRING,
      description:
        'Detailed analysis of chronological progress comparing earliest deliveries with the most recent ones.',
    },
    modalityAndTypologyAnalysis: {
      type: Type.STRING,
      description:
        'Differentiated performance analysis between Comprensión Escrita and Expresión Escrita and across worked text typologies.',
    },
    consolidatedStrengths: {
      type: Type.STRING,
      description: 'Consolidated strengths and linguistic achievements demonstrated consistently.',
    },
    improvementObjectives: {
      type: Type.STRING,
      description:
        'Concrete, actionable improvement goals for the next term and practical recommendations for families.',
    },
  },
  required: [
    'title',
    'temporalEvolution',
    'modalityAndTypologyAnalysis',
    'consolidatedStrengths',
    'improvementObjectives',
  ],
};

interface EvolutionReportRaw {
  title: string;
  temporalEvolution: string;
  modalityAndTypologyAnalysis: string;
  consolidatedStrengths: string;
  improvementObjectives: string;
}

export interface GenerateEvolutionReportParams {
  userApiKey: string;
  model?: GeminiModelId;
  reportLanguage: Language;
  subject: SubjectId;
  evaluations: Student['evaluations'];
  student: Student;
  groupName: string;
}

export async function generateStudentEvolutionReportWithAI(
  params: GenerateEvolutionReportParams
): Promise<StudentEvolutionReport> {
  const ai = createGeminiClient(params.userApiKey);
  const langName =
    params.reportLanguage === 'eu'
      ? 'Euskara (Batua, hezkuntza-txosten formal eta hurbila familientzat eta irakasleentzat)'
      : 'Castellano (registro pedagógico formal, claro y constructivo para boletín escolar y familias)';

  const subjectDisplay =
    params.subject === 'euskera'
      ? params.reportLanguage === 'eu'
        ? 'Euskara'
        : 'Euskera'
      : params.subject === 'ingurune'
        ? 'Ingurune (Ciencias de la Naturaleza)'
        : params.subject === 'matematika'
          ? 'Matematika'
          : params.reportLanguage === 'eu'
            ? 'Gaztelania'
            : 'Lengua Castellana';

  const sortedEvals = [...params.evaluations].sort((a, b) => a.date.localeCompare(b.date));

  const historySummary = sortedEvals
    .map((ev, idx) => {
      const criteriaText = (ev.criteriaResults || [])
        .map((c) => `${c.code} ${c.name}: ${c.level}/4 (${c.justification})`)
        .join('; ');
      const strengths = (ev.strengths || []).join(' | ');
      const improvements = (ev.improvements || []).join(' | ');
      return `${idx + 1}. Fecha: ${ev.date} | Asignatura: ${subjectDisplay} | Título: "${ev.title}" | Modalidad: ${
        ev.type === 'writing' ? `Expresión Escrita (${ev.typology || 'general'})` : 'Comprensión Escrita'
      } | Nota: ${ev.overallScore.toFixed(1)}/10
   - Criterios: ${criteriaText || 'N/A'}
   - Puntos fuertes: ${strengths || 'N/A'}
   - Aspectos a mejorar: ${improvements || 'N/A'}`;
    })
    .join('\n\n');

  const prompt = `Eres un tutor/a especialista de 6º de Educación Primaria (LH6) en Euskadi (Decreto 77/2023).
Redacta un INFORME EVOLUTIVO PEDAGÓGICO específico para la asignatura de ${subjectDisplay}, formal, riguroso y constructivo, dirigido al seguimiento trimestral y a las familias del alumno/a.

IDIOMA OBLIGATORIO DE TODO EL INFORME: ${langName}.
ASIGNATURA EVALUADA (no mezcles otras lenguas ni áreas): ${subjectDisplay}.

DATOS DEL ALUMNO/A:
- Nombre: ${params.student.fullName}
- Grupo: ${params.groupName}
- Asignatura: ${subjectDisplay}
- Etiquetas de atención a la diversidad: ${params.student.tags.length > 0 ? params.student.tags.join(', ') : 'Ninguna'}
- Notas del docente: ${params.student.notes || 'Ninguna'}
- Total de pruebas evaluadas en ${subjectDisplay}: ${sortedEvals.length}

HISTORIAL CRONOLÓGICO COMPLETO DE ENTREGAS EN ${subjectDisplay.toUpperCase()} (de la más antigua a la más reciente):
${historySummary}

ESTRUCTURA OBLIGATORIA DEL INFORME (en formato JSON estructurado):
1. "title": Título formal del informe pedagógico evolutivo mencionando la asignatura (${subjectDisplay}) y al alumno/a.
2. "temporalEvolution": Analiza la evolución temporal del alumno en ${subjectDisplay} comparando sus primeras entregas con las más recientes (menciona fechas, progresión de notas y cambios observables en su autonomía).
3. "modalityAndTypologyAnalysis": Analiza de forma diferenciada su desempeño en Comprensión Escrita vs Expresión Escrita dentro de ${subjectDisplay}, detallando cómo responde ante las distintas tipologías textuales trabajadas.
4. "consolidatedStrengths": Sintetiza sus fortalezas consolidadas en ${subjectDisplay} en los criterios competenciales propios de esta lengua según el Decreto 77/2023.
5. "improvementObjectives": Propón 3-4 objetivos concretos y alcanzables de mejora en ${subjectDisplay} para el siguiente trimestre junto con orientaciones prácticas y motivadoras para la familia.

Tono: profesional, respetuoso, basado en evidencias reales del historial proporcionado y alineado con el Decreto 77/2023 de Euskadi.`;

  const reportModel = params.model || DEFAULT_GEMINI_MODEL;

  const { response, modelUsed } = await callGeminiWithResilience({
    ai,
    contents: prompt,
    responseSchema: EVOLUTION_REPORT_SCHEMA,
    preferredModel: reportModel,
    reasoningLevel: 'medium',
    temperature: 0.4,
    timeoutMs: 120000,
    label: 'generateStudentEvolutionReport',
  });

  const parsed = cleanAndParseJson<EvolutionReportRaw>(
    response.text || '',
    `generateStudentEvolutionReport:${modelUsed}`
  );

  return {
    title: parsed.title?.trim() || params.student.fullName,
    temporalEvolution: parsed.temporalEvolution?.trim() || '',
    modalityAndTypologyAnalysis: parsed.modalityAndTypologyAnalysis?.trim() || '',
    consolidatedStrengths: parsed.consolidatedStrengths?.trim() || '',
    improvementObjectives: parsed.improvementObjectives?.trim() || '',
    generatedAt: new Date().toISOString(),
    language: params.reportLanguage,
    modelUsed,
  };
}

// ---------------------------------------------------------------------------
// Ultra-Light Teacher-Graded Exam Reader (0 thinking tokens, maxOutputTokens: 500)
// ---------------------------------------------------------------------------

const GRADED_EXAM_SCAN_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    nombreDetectado: {
      type: Type.STRING,
      description: 'Nombre del alumno escrito en la hoja del examen (o "Ilegible" si no se ve).',
    },
    studentId: {
      type: Type.STRING,
      description: 'ID exacto del alumno de la lista proporcionada, o "" si no coincide con seguridad.',
    },
    confianzaEmparejamiento: {
      type: Type.STRING,
      description: 'Uno de: "high", "medium", "unmatched".',
    },
    notaNumerica: {
      type: Type.NUMBER,
      description:
        'Nota numérica exacta (0 a 10, puede tener decimales ej. 7.5) escrita a mano por el profesor. Si no es visible pon -1.',
    },
    notaBreve: {
      type: Type.STRING,
      description:
        'Frase corta opcional (máximo 20 palabras) resumiendo los fallos marcados por el profesor si son visibles, o cadena vacía "".',
    },
  },
  required: [
    'nombreDetectado',
    'studentId',
    'confianzaEmparejamiento',
    'notaNumerica',
    'notaBreve',
  ],
};

interface GradedExamScanRaw {
  nombreDetectado?: string;
  studentId?: string;
  confianzaEmparejamiento?: string;
  notaNumerica?: number;
  notaBreve?: string;
}

export interface ReadGradedExamPhotoParams {
  userApiKey: string;
  base64Data: string;
  mimeType: 'image/jpeg';
  evalLanguage: Language;
  roster: Student[];
  signal?: AbortSignal;
  onAttemptStatus?: (info: { attempt: number; model: string; retryingAfterError?: string }) => void;
}

export interface GradedExamScanResult {
  detectedName: string;
  matchedStudentId: string | null;
  matchConfidence: 'high' | 'medium' | 'unmatched';
  teacherGrade: number | null; // 0..10 (1 decimal) or null if unreadable
  shortNote: string;
  modelUsed: string;
}

function normalizeTextForNameMatch(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fallbackMatchStudentByName(
  detectedName: string,
  roster: Student[]
): { studentId: string; confidence: 'high' | 'medium' } | null {
  const norm = normalizeTextForNameMatch(detectedName);
  if (!norm || norm === 'ilegible' || norm.length < 2) return null;

  const tokens = norm.split(' ').filter((t) => t.length >= 2);
  let bestId: string | null = null;
  let bestScore = 0;

  for (const st of roster) {
    const stNorm = normalizeTextForNameMatch(st.fullName);
    if (stNorm === norm) return { studentId: st.id, confidence: 'high' };
    if (stNorm.includes(norm) || norm.includes(stNorm)) {
      return { studentId: st.id, confidence: 'high' };
    }
    const stTokens = stNorm.split(' ').filter((t) => t.length >= 2);
    let overlap = 0;
    for (const tk of tokens) {
      if (stTokens.some((stk) => stk === tk || stk.startsWith(tk) || tk.startsWith(stk))) {
        overlap += 1;
      }
    }
    const score = overlap / Math.max(tokens.length, 1);
    if (overlap >= 1 && score > bestScore) {
      bestScore = score;
      bestId = st.id;
    }
  }

  if (bestId && bestScore >= 0.5) {
    return { studentId: bestId, confidence: bestScore >= 0.9 ? 'high' : 'medium' };
  }
  return null;
}

/**
 * Ultra-lightweight reader for exams ALREADY graded by the teacher on paper.
 * Uses thinkingConfig: { thinkingBudget: 0 } and maxOutputTokens: 500.
 * Instructs Gemini NOT to re-grade the exam — only read student name, exact teacher grade,
 * and an optional brief note (<= 20 words) about visible teacher marks.
 */
export async function readGradedExamPhoto(
  params: ReadGradedExamPhotoParams
): Promise<GradedExamScanResult> {
  const ai = createGeminiClient(params.userApiKey);
  const safeRoster = Array.isArray(params.roster) ? params.roster : [];
  const noteLang = params.evalLanguage === 'eu' ? 'Euskara' : 'Castellano';

  const rosterLines = safeRoster
    .map((s) => `- "${s.id}": ${s.fullName}`)
    .join('\n');

  const prompt = `NO vuelvas a corregir ni evaluar este examen. Este examen YA está corregido a mano por el profesor.
Tu ÚNICA tarea es leer y devolver JSON:
1. "nombreDetectado": nombre del alumno escrito en la hoja y emparejarlo con "studentId" de la lista.
2. "notaNumerica": nota numérica exacta (0 a 10, ej. 8.5) escrita a mano por el profesor (respétala literalmente; si no aparece, devuelve -1).
3. "notaBreve": opcional, 1 frase corta (máx. 20 palabras, en ${noteLang}) resumiendo los fallos marcados por el profesor si son visibles, o "".

LISTA DE ALUMNOS:
${rosterLines || '(Sin lista)'}`;

  const { response, modelUsed } = await callGeminiWithResilience({
    ai,
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
          { text: prompt },
        ],
      },
    ],
    responseSchema: GRADED_EXAM_SCAN_SCHEMA,
    preferredModel: DEFAULT_GEMINI_MODEL,
    reasoningLevel: 'low',
    skipThinking: true,
    maxOutputTokens: 500,
    temperature: 0.1,
    timeoutMs: 45000,
    label: 'readGradedExamPhoto',
    signal: params.signal,
    onAttemptStatus: params.onAttemptStatus,
  });

  const parsed = cleanAndParseJson<GradedExamScanRaw>(
    response.text || '',
    `readGradedExamPhoto:${modelUsed}`
  );

  const detectedName = (parsed.nombreDetectado || '').trim() || 'Ilegible';
  const rawId = (parsed.studentId || '').trim();
  const validDirectMatch = safeRoster.find((s) => s.id === rawId);

  let matchedStudentId: string | null = validDirectMatch ? validDirectMatch.id : null;
  let matchConfidence: 'high' | 'medium' | 'unmatched' =
    validDirectMatch
      ? parsed.confianzaEmparejamiento === 'medium'
        ? 'medium'
        : 'high'
      : 'unmatched';

  if (!matchedStudentId) {
    const fallback = fallbackMatchStudentByName(detectedName, safeRoster);
    if (fallback) {
      matchedStudentId = fallback.studentId;
      matchConfidence = fallback.confidence;
    }
  }

  let teacherGrade: number | null = null;
  if (
    typeof parsed.notaNumerica === 'number' &&
    Number.isFinite(parsed.notaNumerica) &&
    parsed.notaNumerica >= 0 &&
    parsed.notaNumerica <= 10
  ) {
    teacherGrade = Number(parsed.notaNumerica.toFixed(1));
  }

  const shortNote = (parsed.notaBreve || '').trim();

  return {
    detectedName,
    matchedStudentId,
    matchConfidence,
    teacherGrade,
    shortNote,
    modelUsed,
  };
}


// ---------------------------------------------------------------------------
// Module 5: Gemini Native Batch API (50% cost reduction, async background jobs)
// ---------------------------------------------------------------------------

export interface BatchJobSubmissionItem {
  label: string;
  studentId?: string | null;
  studentName?: string;
  sourceDocxFileName?: string;
  extractedText?: string;
  images?: UploadedImageInput[];
}

export interface SubmitEvaluationBatchJobParams {
  userApiKey: string;
  model?: GeminiModelId;
  reasoningLevel?: ReasoningEffort;
  groupId: string;
  groupName: string;
  asignatura: SubjectId;
  evalLanguage: Language;
  skill: SkillMode;
  typology?: TextTypologyId;
  typologyLabel?: string;
  inguruneTopicId?: InguruneTopicId;
  inguruneTopicTitle?: string;
  mathAxis?: MathAxisId;
  evaluatedAxes?: AxisIndicatorId[];
  mathTopicId?: string;
  mathTopicTitle?: string;
  activityTitle: string;
  date: string;
  exerciseContext?: string;
  referenceImages?: UploadedImageInput[];
  rubric: Rubric;
  roster: Student[];
  items: BatchJobSubmissionItem[];
}

function buildBatchItemPromptAndParts(
  params: SubmitEvaluationBatchJobParams,
  item: BatchJobSubmissionItem,
  index: number,
  total: number
): { parts: Part[]; usesRosterBatchSchema: boolean } {
  const langName =
    params.evalLanguage === 'eu' ? 'Euskara (Batua, hezkuntza-erregistroa)' : 'Castellano';
  const safeRoster = Array.isArray(params.roster) ? params.roster : [];
  const safeRubricCriteria = Array.isArray(params.rubric?.criteria) ? params.rubric.criteria : [];
  const hasReferenceImages = Boolean(params.referenceImages && params.referenceImages.length > 0);
  const hasReferenceText = Boolean(params.exerciseContext?.trim());
  const effectiveSubject = params.asignatura;
  const isLangSubj = effectiveSubject === 'euskera' || effectiveSubject === 'castellano';

  const rubricBlock = safeRubricCriteria
    .map(
      (c) =>
        `- id:"${c.id}" [${c.code}] ${c.name} (${c.weight}pt) | N1:${c.levels[1]} | N2:${c.levels[2]} | N3:${c.levels[3]} | N4:${c.levels[4]}`
    )
    .join('\n');

  const subjectLabel =
    effectiveSubject === 'ingurune'
      ? 'Ingurune (Ciencias de la Naturaleza · LH6)'
      : effectiveSubject === 'matematika'
        ? 'Matematika (LH6)'
        : params.evalLanguage === 'eu'
          ? 'Euskara'
          : 'Lengua Castellana';

  const modalityLabel =
    effectiveSubject === 'ingurune' || effectiveSubject === 'matematika'
      ? params.inguruneTopicTitle || params.mathTopicTitle || params.rubric.topic || params.rubric.title
      : params.skill === 'writing'
        ? `Idazmena (${params.typologyLabel || 'Expresión Escrita'})`
        : 'Irakurmena (Comprensión Escrita)';

  const linguisticFocus =
    effectiveSubject === 'ingurune'
      ? 'Foco Ingurune LH6 (Decreto 77/2023): rigor científico/histórico, conceptos clave, mapas/esquemas y terminología en euskera.'
      : effectiveSubject === 'matematika'
        ? 'Foco Matematika LH6 (Decreto 77/2023): exactitud del cálculo, estrategias de resolución, unidades de medida y claridad del procedimiento.'
        : params.evalLanguage === 'eu'
          ? 'Foco lingüístico Euskara LH6: ortografia (h, s/z/x, ts/tz/tx, puntuazioa), deklinabidea (ergatiboa -k), aditza, hiztegia.'
          : 'Foco lingüístico Castellano 6º EP: tildes, ortografía (b/v, h, g/j, puntuación), concordancia, léxico.';

  const referenceDirectiveBlock =
    hasReferenceText || hasReferenceImages
      ? `\nREFERENCIA: ${REFERENCE_TRUTH_DIRECTIVE}${
          hasReferenceImages ? ` (${params.referenceImages!.length} img adjunta(s)).` : ''
        }`
      : '';

  const contextSection = hasReferenceText
    ? `\nENUNCIADO:\n"""\n${params.exerciseContext!.trim()}\n"""`
    : '';

  const matchedStudent = item.studentId
    ? safeRoster.find((s) => s.id === item.studentId)
    : undefined;

  const isDocx = Boolean(item.sourceDocxFileName && item.extractedText?.trim());
  const hasImages = !isDocx && Boolean(item.images && item.images.length > 0);
  const itemNum = String(index + 1);

  const parts: Part[] = [];

  // Direct single-student schema if studentId is explicitly known and not an unassigned photo batch
  if (matchedStudent && !(!isDocx && total > 1 && !item.studentId)) {
    const pendingCourse = !isLangSubj
      ? null
      : params.evalLanguage === 'eu'
        ? matchedStudent.pendingSubjects?.euskera ?? null
        : matchedStudent.pendingSubjects?.lengua ?? null;
    const pendingGradeLabel =
      pendingCourse === 'LH4' ? 'LH4 (4º EP)' : pendingCourse === 'LH5' ? 'LH5 (5º EP)' : null;
    const pendingSubjectDirective =
      pendingCourse && pendingGradeLabel
        ? `\nPENDIENTE ${pendingGradeLabel} (${subjectLabel}): incluye "valoracionPendiente" ({ cursoPendiente:"${pendingCourse}", suficiente:boolean, justificacion:"2 frases en ${langName}" }).`
        : '';

    const tagsNote =
      matchedStudent.tags.length > 0
        ? `\nAtención a la diversidad (${matchedStudent.tags.join(', ')}): aplica la rúbrica con rigor y cuida un feedbackAlumno claro y motivador.`
        : '';

    const inputInstruction = isDocx
      ? `ENTREGA WORD DIGITAL (.docx: ${item.sourceDocxFileName}, sin OCR):\n"""\n${item.extractedText!.trim()}\n"""\nEvalúa con total precisión. Deja "transcripcion": "" (ya conservamos el texto exacto).`
      : hasImages
        ? `ENTREGA MANUSCRITA (${item.images!.length} foto(s)): transcribe fielmente en "transcripcion" manteniendo errores reales.${
            item.extractedText?.trim() ? `\nNota auxiliar: """${item.extractedText.trim()}"""` : ''
          }`
        : `ENTREGA TEXTO:\n"""\n${item.extractedText?.trim() || ''}\n"""\nDeja "transcripcion": "".`;

    const promptText = `Docente LH6 (Decreto 77/2023). Evalúa ESTRICTAMENTE con la rúbrica activa. Idioma respuesta: ${langName}.
Área: ${subjectLabel} | Destreza: ${modalityLabel} | Alumno: ${matchedStudent.fullName} | Actividad: ${params.activityTitle || 'LH6'}${referenceDirectiveBlock}${contextSection}${tagsNote}${pendingSubjectDirective}

RÚBRICA ACTIVA (1-4, sobre 10):
${rubricBlock}

${inputInstruction}

INSTRUCCIONES:
1. Evalúa los ${safeRubricCriteria.length} criterios usando su exacto "criterionId" (nivel 1-4) y calcula "notaFinal" (1 decimal).
2. ${linguisticFocus}
${CONCISE_JSON_RULES}`;

    parts.push({ text: promptText });
    if (hasReferenceImages) {
      params.referenceImages!.forEach((refImg, rIdx) => {
        parts.push({ text: `--- REFERENCIA (${rIdx + 1}/${params.referenceImages!.length}) ---` });
        parts.push({ inlineData: { mimeType: refImg.mimeType, data: refImg.base64Data } });
      });
    }
    if (hasImages) {
      item.images!.forEach((img, imgIdx) => {
        parts.push({ text: `--- TRABAJO DEL ALUMNO (${imgIdx + 1}/${item.images!.length}) ---` });
        parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64Data } });
      });
    }

    return { parts, usesRosterBatchSchema: false };
  }

  // Roster-matching batch schema for unassigned classroom photos or docx files
  const rosterBlock = safeRoster
    .map((s) => {
      const pendingForSubject = !isLangSubj
        ? null
        : params.evalLanguage === 'eu'
          ? s.pendingSubjects?.euskera ?? null
          : s.pendingSubjects?.lengua ?? null;
      return `- studentId: "${s.id}" | Código: ${s.code} | Nombre completo: "${s.fullName}"${
        s.tags.length > 0 ? ` | Etiquetas: ${s.tags.join(', ')}` : ''
      }${
        pendingForSubject
          ? ` | ASIGNATURA PENDIENTE: ${params.evalLanguage === 'eu' ? 'Euskera' : 'Lengua Castellana'} ${pendingForSubject}`
          : ''
      }`;
    })
    .join('\n');

  const hasAnyPending =
    isLangSubj &&
    safeRoster.some((s) =>
      params.evalLanguage === 'eu'
        ? Boolean(s.pendingSubjects?.euskera)
        : Boolean(s.pendingSubjects?.lengua)
    );

  const bodyBlock = isDocx
    ? `ARCHIVO WORD (.docx): "${item.sourceDocxFileName}".\nTEXTO DIGITAL (sin OCR):\n"""\n${item.extractedText!.trim()}\n"""\nDeja "transcripcion": "".`
    : `FOTO ${itemNum}/${total}: Identifica el nombre manuscrito en la cabecera con ALUMNADO y transcribe fielmente en "transcripcion".`;

  const promptText = `Docente LH6 (Decreto 77/2023). Evalúa entrega ${itemNum}/${total}. Idioma respuesta: ${langName}.
Área: ${subjectLabel} | Destreza: ${modalityLabel} | Actividad: ${params.activityTitle || 'LH6'}${referenceDirectiveBlock}${contextSection}

ALUMNADO:
${rosterBlock || '(Sin alumnos)'}

RÚBRICA ACTIVA (1-4, sobre 10):
${rubricBlock}

${bodyBlock}

INSTRUCCIONES:
1. Devuelve en "evaluacionesLote" solo el alumno de esta entrega (o [] si está en blanco). "paginas": "${itemNum}", "continuacionAlumnoAnterior": false.
2. Empareja el nombre con "studentId" de ALUMNADO (o "" + "unmatched" si no coincide).
3. Evalúa los ${safeRubricCriteria.length} criterios por "criterionId" (1-4) y calcula "notaFinal" (1 decimal).
4. ${linguisticFocus}
${CONCISE_JSON_RULES}${
    hasAnyPending
      ? `\n- Si el alumno tiene ASIGNATURA PENDIENTE (LH4/LH5), incluye "valoracionPendiente" ({ cursoPendiente, suficiente, justificacion en ${langName} }).`
      : ''
  }
Devuelve SOLO JSON válido con "evaluacionesLote".`;

  parts.push({ text: promptText });
  if (hasReferenceImages) {
    params.referenceImages!.forEach((refImg, rIdx) => {
      parts.push({ text: `--- REFERENCIA (${rIdx + 1}/${params.referenceImages!.length}) ---` });
      parts.push({ inlineData: { mimeType: refImg.mimeType, data: refImg.base64Data } });
    });
  }
  if (hasImages) {
    item.images!.forEach((img, imgIdx) => {
      parts.push({ text: `--- HOJA DEL ALUMNO (${imgIdx + 1}/${item.images!.length}) ---` });
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64Data } });
    });
  }

  return { parts, usesRosterBatchSchema: true };
}

/**
 * Submits an asynchronous Gemini Batch API job (`ai.batches.create`) for 50% cost reduction,
 * with automatic fallback across `gemini-4-helium` -> `gemini-4-hydrogen` -> `gemini-3.8-flash`.
 * Returns a lightweight `PendingBatchJob` (zero Base64 images) safe to store in Cloud Firestore & IndexedDB.
 */
export async function submitEvaluationBatchJob(
  params: SubmitEvaluationBatchJobParams
): Promise<{ pendingBatchJob: PendingBatchJob; modelUsed: GeminiModelId }> {
  if (!params.items || params.items.length === 0) {
    throw new Error('No hay entregas para enviar en modo Batch API.');
  }

  const ai = createGeminiClient(params.userApiKey);
  const reasoningLevel: ReasoningEffort = params.reasoningLevel || DEFAULT_REASONING_LEVEL;
  const models = buildModelCascade(params.model);

  const builtEntries = params.items.map((item, idx) =>
    buildBatchItemPromptAndParts(params, item, idx, params.items.length)
  );

  const safeDisplayName = `zuzentzaile_${params.asignatura}_${params.date}_${Date.now()}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );

  let lastError: unknown = null;

  for (let idx = 0; idx < models.length; idx++) {
    const stepModel = models[idx];
    const buildRequests = (includeThinkingConfig: boolean): InlinedRequest[] =>
      builtEntries.map((entry, reqIdx) => {
        const config: Record<string, unknown> = {
          responseMimeType: 'application/json',
          responseSchema: entry.usesRosterBatchSchema
            ? BATCH_PDF_RESPONSE_SCHEMA
            : EVALUATION_RESPONSE_SCHEMA,
          maxOutputTokens: STANDARD_EVAL_MAX_OUTPUT_TOKENS,
          temperature: 0.25,
        };
        if (includeThinkingConfig && supportsThinkingLevel(stepModel)) {
          config.thinkingConfig = {
            thinkingLevel: resolveThinkingLevel(reasoningLevel),
          };
        }
        return {
          contents: [{ role: 'user', parts: entry.parts }],
          config,
          metadata: {
            requestIndex: String(reqIdx),
            schemaMode: entry.usesRosterBatchSchema ? 'roster_batch' : 'single',
          },
        };
      });

    try {
      let created;
      try {
        created = await withRequestTimeout(
          ai.batches.create({
            model: stepModel,
            src: buildRequests(true),
            config: { displayName: safeDisplayName },
          }),
          90000,
          `batches.create:${stepModel}`
        );
      } catch (thinkingErr) {
        if (supportsThinkingLevel(stepModel) && isThinkingConfigUnsupportedError(thinkingErr)) {
          created = await withRequestTimeout(
            ai.batches.create({
              model: stepModel,
              src: buildRequests(false),
              config: { displayName: safeDisplayName },
            }),
            90000,
            `batches.create:${stepModel}:noThinking`
          );
        } else {
          throw thinkingErr;
        }
      }

      if (!created?.name) {
        throw new Error('La API Batch de Gemini no devolvió un identificador de trabajo (batchJobId).');
      }

      const now = new Date().toISOString();
      const jobLocalId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `pbatch-${crypto.randomUUID()}`
          : `pbatch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const lightweightItems: PendingBatchStudentItem[] = params.items.map((it, reqIdx) => ({
        requestIndex: reqIdx,
        label: it.label,
        ...(it.studentId ? { studentId: it.studentId } : {}),
        ...(it.studentName ? { studentName: it.studentName } : {}),
        ...(it.sourceDocxFileName ? { sourceDocxFileName: it.sourceDocxFileName } : {}),
        ...(it.extractedText ? { extractedText: it.extractedText } : {}),
      }));

      const pendingBatchJob: PendingBatchJob = {
        id: jobLocalId,
        batchJobId: created.name,
        status: 'pending_batch',
        modelUsed: stepModel,
        actualModelUsed: stepModel,
        reasoningLevel,
        groupId: params.groupId,
        groupName: params.groupName,
        asignatura: params.asignatura,
        language: params.evalLanguage,
        skill: params.skill,
        ...(params.typology ? { typology: params.typology } : {}),
        ...(params.inguruneTopicId ? { inguruneTopicId: params.inguruneTopicId } : {}),
        ...(params.inguruneTopicTitle ? { inguruneTopicTitle: params.inguruneTopicTitle } : {}),
        ...(params.mathAxis ? { mathAxis: params.mathAxis } : {}),
        ...(params.evaluatedAxes && params.evaluatedAxes.length > 0
          ? { evaluatedAxes: params.evaluatedAxes }
          : {}),
        ...(params.mathTopicId ? { mathTopicId: params.mathTopicId } : {}),
        ...(params.mathTopicTitle ? { mathTopicTitle: params.mathTopicTitle } : {}),
        title: params.activityTitle.trim() || params.rubric.title,
        date: params.date,
        ...(params.exerciseContext?.trim() ? { context: params.exerciseContext.trim() } : {}),
        rubric: params.rubric,
        items: lightweightItems,
        createdAt: now,
        acknowledged: false,
      };

      return { pendingBatchJob, modelUsed: stepModel };
    } catch (err) {
      lastError = err;
      const isLast = idx === models.length - 1;
      if (isLast || !isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError || 'Batch creation failed'));
}

function extractTextFromGenerateContentResponse(resp?: GenerateContentResponse | null): string {
  if (!resp) return '';
  if (typeof resp.text === 'string' && resp.text.trim()) {
    return resp.text;
  }
  const parts = resp.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    return parts
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

export interface BatchCheckResult {
  status: 'pending_batch' | 'completed' | 'failed';
  remoteState?: string;
  entries?: Array<{ studentId: string; record: EvaluationRecord }>;
  unmatchedCount?: number;
  failedItemsCount?: number;
  error?: string;
}

/**
 * Checks the remote Gemini Batch API job status and, when complete, parses all responses
 * into ready-to-save `EvaluationRecord` entries for Firestore & IndexedDB.
 */
export async function checkAndParseEvaluationBatchJob(params: {
  userApiKey: string;
  job: PendingBatchJob;
  roster: Student[];
}): Promise<BatchCheckResult> {
  const apiKey = resolveGeminiApiKey(params.userApiKey);
  const ai = createGeminiClient(apiKey);

  const batchJob = await withRequestTimeout(
    ai.batches.get({ name: params.job.batchJobId }),
    35000,
    `batches.get:${params.job.batchJobId}`
  );

  const state = batchJob.state;
  const pendingStates = new Set<JobState | undefined>([
    undefined,
    JobState.JOB_STATE_UNSPECIFIED,
    JobState.JOB_STATE_QUEUED,
    JobState.JOB_STATE_PENDING,
    JobState.JOB_STATE_RUNNING,
    JobState.JOB_STATE_UPDATING,
    JobState.JOB_STATE_PAUSED,
  ]);

  if (pendingStates.has(state)) {
    return { status: 'pending_batch', remoteState: state ? String(state) : 'PENDING' };
  }

  if (
    state === JobState.JOB_STATE_FAILED ||
    state === JobState.JOB_STATE_CANCELLED ||
    state === JobState.JOB_STATE_CANCELLING ||
    state === JobState.JOB_STATE_EXPIRED
  ) {
    return {
      status: 'failed',
      remoteState: String(state),
      error: batchJob.error?.message || `Batch state: ${state}`,
    };
  }

  // Gather responses either from inlinedResponses or fallback JSONL download file
  const rawResponses: Array<{ text: string; error?: string }> = [];

  if (Array.isArray(batchJob.dest?.inlinedResponses) && batchJob.dest.inlinedResponses.length > 0) {
    for (const item of batchJob.dest.inlinedResponses) {
      if (item?.error?.message) {
        rawResponses.push({ text: '', error: item.error.message });
      } else {
        rawResponses.push({ text: extractTextFromGenerateContentResponse(item?.response) });
      }
    }
  } else if (batchJob.dest?.fileName) {
    const fileUrl = `https://generativelanguage.googleapis.com/download/v1beta/${batchJob.dest.fileName}:download?alt=media&key=${encodeURIComponent(apiKey)}`;
    const dlRes = await fetch(fileUrl);
    if (!dlRes.ok) {
      return {
        status: 'failed',
        error: `No se pudo descargar el archivo de resultados Batch (${dlRes.status}).`,
      };
    }
    const jsonlText = await dlRes.text();
    const lines = jsonlText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      try {
        const obj = JSON.parse(line) as {
          response?: GenerateContentResponse;
          error?: { message?: string };
        };
        if (obj.error?.message) {
          rawResponses.push({ text: '', error: obj.error.message });
        } else {
          rawResponses.push({ text: extractTextFromGenerateContentResponse(obj.response) });
        }
      } catch {
        rawResponses.push({ text: '', error: 'Invalid JSONL line in batch result' });
      }
    }
  }

  if (rawResponses.length === 0) {
    return {
      status: 'failed',
      error: 'El trabajo Batch finalizó pero no devolvió respuestas.',
    };
  }

  const safeRoster = Array.isArray(params.roster) ? params.roster : [];
  const validRosterIds = new Set(safeRoster.map((s) => s.id));
  const safeRubricCriteria = Array.isArray(params.job.rubric?.criteria)
    ? params.job.rubric.criteria
    : [];

  const entries: Array<{ studentId: string; record: EvaluationRecord }> = [];
  let unmatchedCount = 0;
  let failedItemsCount = 0;
  const nowIso = new Date().toISOString();

  const convertRawEvalToRecord = (
    rawItem: AiEvaluationRawResponse,
    matchedStudentId: string,
    itemMeta?: PendingBatchStudentItem,
    suffixIdx = 0
  ): EvaluationRecord => {
    const rawCriterios = Array.isArray(rawItem.criterios) ? rawItem.criterios : [];
    const returnedById = new Map(
      rawCriterios
        .filter((c) => c && typeof c?.criterionId === 'string')
        .map((c) => [c.criterionId, c])
    );

    const criteria: EvaluatedCriterionResult[] = safeRubricCriteria.map((rubCrit, idx) => {
      const matched = returnedById.get(rubCrit.id) || rawCriterios[idx];
      const rawLevel = typeof matched?.nivel === 'number' ? matched.nivel : 2;
      const clampedLevel = Math.min(4, Math.max(1, Math.round(rawLevel))) as 1 | 2 | 3 | 4;
      return {
        criterionId: rubCrit.id,
        code: rubCrit.code || `C${idx + 1}`,
        name: rubCrit.name || `Criterio ${idx + 1}`,
        weight: typeof rubCrit.weight === 'number' ? rubCrit.weight : 2,
        level: clampedLevel,
        justification:
          typeof matched?.justificacion === 'string' ? matched.justificacion.trim() : '',
      };
    });

    const overallScore = calculateWeightedScore(criteria);
    const axisScores = buildAxisScoresFromEvaluation(
      params.job.asignatura,
      params.job.evaluatedAxes,
      criteria,
      overallScore
    );

    const criteriaScores: Record<string, number> = {};
    for (const c of criteria) {
      criteriaScores[c.criterionId] = c.level;
    }

    const rawCorrections = Array.isArray(rawItem.correccionLinguistica)
      ? rawItem.correccionLinguistica
      : [];
    const linguisticCorrections: LinguisticCorrection[] = rawCorrections
      .filter((c) => c && (c.original?.trim() || c.correccion?.trim()))
      .map((c, idx) => {
        const cat = typeof c.tipo === 'string' ? c.tipo.toLowerCase() : '';
        const category: LinguisticCorrection['category'] =
          cat === 'orthography' ||
          cat === 'grammar' ||
          cat === 'punctuation' ||
          cat === 'vocabulary'
            ? cat
            : 'grammar';
        return {
          id: `lc-bapi-${Date.now()}-${suffixIdx}-${idx}`,
          original: typeof c.original === 'string' ? c.original.trim() : '',
          correction: typeof c.correccion === 'string' ? c.correccion.trim() : '',
          explanation: typeof c.explicacion === 'string' ? c.explicacion.trim() : '',
          category,
        };
      });

    const matchedStudentObj = safeRoster.find((s) => s.id === matchedStudentId);
    const isLangSubj =
      params.job.asignatura === 'euskera' || params.job.asignatura === 'castellano';
    const expectedPendingCourse =
      isLangSubj && matchedStudentObj
        ? params.job.language === 'eu'
          ? matchedStudentObj.pendingSubjects?.euskera ?? null
          : matchedStudentObj.pendingSubjects?.lengua ?? null
        : null;
    const pendingSubjectAssessment = normalizePendingAssessment(
      rawItem.valoracionPendiente,
      params.job.language,
      expectedPendingCourse
    );

    const evalId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `eval-${crypto.randomUUID()}`
        : `eval-${Date.now()}-${suffixIdx}-${Math.random().toString(36).slice(2, 7)}`;

    const isDocx = Boolean(itemMeta?.sourceDocxFileName);
    const transcriptionText = isDocx
      ? itemMeta?.extractedText?.trim() || rawItem.transcripcion?.trim() || ''
      : rawItem.transcripcion?.trim() || itemMeta?.extractedText?.trim() || '';

    return {
      id: evalId,
      studentId: matchedStudentId,
      date: params.job.date,
      title: params.job.title,
      asignatura: params.job.asignatura,
      language: params.job.language,
      type: params.job.skill,
      modalidad: params.job.skill === 'writing' ? 'expresion' : 'comprension',
      ...(params.job.typology ? { typology: params.job.typology } : {}),
      ...(params.job.inguruneTopicId ? { inguruneTopicId: params.job.inguruneTopicId } : {}),
      ...(params.job.inguruneTopicTitle ? { topic: params.job.inguruneTopicTitle } : {}),
      ...(params.job.mathAxis ? { mathAxis: params.job.mathAxis } : {}),
      ...(params.job.evaluatedAxes && params.job.evaluatedAxes.length > 0
        ? { evaluatedAxes: params.job.evaluatedAxes }
        : {}),
      ...(axisScores ? { axisScores } : {}),
      ...(params.job.mathTopicId ? { mathTopicId: params.job.mathTopicId } : {}),
      ...(params.job.mathTopicTitle ? { mathTopicTitle: params.job.mathTopicTitle } : {}),
      rubricId: params.job.rubric.id,
      rubricTitle: params.job.rubric.title,
      ...(params.job.context ? { context: params.job.context } : {}),
      inputMode: isDocx ? 'docx_batch' : 'photo_batch',
      photoNumbers: String((itemMeta?.requestIndex ?? suffixIdx) + 1),
      transcription: transcriptionText,
      ...(isDocx && itemMeta?.extractedText ? { extractedText: itemMeta.extractedText } : {}),
      ...(itemMeta?.sourceDocxFileName
        ? { sourceDocxFileName: itemMeta.sourceDocxFileName }
        : {}),
      overallScore,
      criteriaScores,
      criteriaResults: criteria,
      strengths: Array.isArray(rawItem.puntosFuertes)
        ? rawItem.puntosFuertes.map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
        : [],
      improvements: Array.isArray(rawItem.aspectosMejorar)
        ? rawItem.aspectosMejorar.map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
        : [],
      linguisticCorrections,
      feedbackSummary:
        typeof rawItem.feedbackAlumno === 'string' ? rawItem.feedbackAlumno.trim() : '',
      ...(pendingSubjectAssessment ? { pendingSubjectAssessment } : {}),
      modelUsed: params.job.modelUsed,
      actualModelUsed: params.job.actualModelUsed || params.job.modelUsed,
      reasoningLevel: params.job.reasoningLevel,
      createdAt: nowIso,
    };
  };

  for (let i = 0; i < rawResponses.length; i++) {
    const resp = rawResponses[i];
    const itemMeta = params.job.items[i];

    if (resp.error || !resp.text.trim()) {
      failedItemsCount += 1;
      continue;
    }

    try {
      const parsed = cleanAndParseJson<
        BatchPdfRawResponse | BatchPdfRawItem[] | AiEvaluationRawResponse
      >(resp.text, `batchJob[${i}]`);

      // Case 1: Roster batch wrapper `{ evaluacionesLote: [...] }` or array
      const batchList: BatchPdfRawItem[] | null = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            'evaluacionesLote' in parsed &&
            Array.isArray((parsed as BatchPdfRawResponse).evaluacionesLote)
          ? (parsed as BatchPdfRawResponse).evaluacionesLote
          : null;

      if (batchList) {
        for (let j = 0; j < batchList.length; j++) {
          const bItem = batchList[j];
          const rawId = typeof bItem?.studentId === 'string' ? bItem.studentId.trim() : '';
          let matchedId: string | null =
            rawId && validRosterIds.has(rawId)
              ? rawId
              : itemMeta?.studentId && validRosterIds.has(itemMeta.studentId)
                ? itemMeta.studentId
                : null;

          if (!matchedId && bItem?.nombreDetectado) {
            const fallback = fallbackMatchStudentByName(bItem.nombreDetectado, safeRoster);
            if (fallback) matchedId = fallback.studentId;
          }

          if (!matchedId) {
            unmatchedCount += 1;
            continue;
          }

          entries.push({
            studentId: matchedId,
            record: convertRawEvalToRecord(bItem, matchedId, itemMeta, i * 100 + j),
          });
        }
      } else if (parsed && typeof parsed === 'object' && 'criterios' in parsed) {
        // Case 2: Direct single-student `EVALUATION_RESPONSE_SCHEMA`
        const matchedId =
          itemMeta?.studentId && validRosterIds.has(itemMeta.studentId)
            ? itemMeta.studentId
            : null;
        if (!matchedId) {
          unmatchedCount += 1;
          continue;
        }
        entries.push({
          studentId: matchedId,
          record: convertRawEvalToRecord(parsed as AiEvaluationRawResponse, matchedId, itemMeta, i),
        });
      } else {
        failedItemsCount += 1;
      }
    } catch {
      failedItemsCount += 1;
    }
  }

  return {
    status: 'completed',
    remoteState: String(state),
    entries,
    unmatchedCount,
    failedItemsCount,
  };
}
