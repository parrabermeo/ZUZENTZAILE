import mammoth from 'mammoth';
import type { ImageQualityMode, Student } from '../types';
import { optimizeJpegForGemini, type OptimizedJpegResult } from '../utils/imageOptimizer';

export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const PDF_MIME_TYPE = 'application/pdf';

export const STUDENT_UPLOAD_ACCEPT = `image/*,.docx,.pdf,${DOCX_MIME_TYPE},${PDF_MIME_TYPE}`;

export interface ParsedDocxResult {
  fileName: string;
  sizeBytes: number;
  extractedText: string;
  wordCount: number;
  charCount: number;
  paragraphCount: number;
}

export interface DocxStudentMatch {
  student: Student;
  confidence: 'high' | 'medium';
}

export function isDocxFile(file: File): boolean {
  if (!file) return false;
  const lower = (file.name || '').trim().toLowerCase();
  return file.type === DOCX_MIME_TYPE || lower.endsWith('.docx');
}

export function isPdfFile(file: File): boolean {
  if (!file) return false;
  const lower = (file.name || '').trim().toLowerCase();
  return file.type === PDF_MIME_TYPE || lower.endsWith('.pdf');
}

export function isSupportedImageFile(file: File): boolean {
  if (!file) return false;
  const lower = (file.name || '').trim().toLowerCase();
  return (
    (typeof file.type === 'string' && file.type.startsWith('image/')) ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.heic')
  );
}

/**
 * Reliable exam-file validator across Windows/Chrome/Android (where `.docx` files
 * frequently have `file.type === ""` or `application/octet-stream`).
 */
export function isSupportedExamFile(file: File): boolean {
  if (!file) return false;
  return isSupportedImageFile(file) || isDocxFile(file) || isPdfFile(file);
}

export interface ParsedBatchExamItem {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  previewUrl: string;
  kind: 'image' | 'docx';
  optimizedSizeKb?: number;
  optimizedResult?: OptimizedJpegResult;
  extractedText?: string;
  wordCount?: number;
  preMatchedStudentId?: string | null;
  preMatchedStudentName?: string;
}

/**
 * Validates and prepares one or multiple uploaded exam files (images and/or `.docx`)
 * in parallel using `Promise.all`, extracting Word text, auto-matching students by filename,
 * and optimizing images (grayscale + contrast + longest-side cap + JPEG 0.75) to show final KB.
 */
export async function parseBatchExamFiles(
  incoming: FileList | File[],
  roster: Student[],
  idPrefix = 'bfile',
  qualityMode: ImageQualityMode = 'economy'
): Promise<{
  hasSupportedFiles: boolean;
  items: ParsedBatchExamItem[];
  errors: Array<{ fileName: string; message: string }>;
}> {
  const validFiles = Array.from(incoming).filter((file) => isSupportedExamFile(file));

  if (validFiles.length === 0) {
    return { hasSupportedFiles: false, items: [], errors: [] };
  }

  validFiles.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  const settled = await Promise.all(
    validFiles.map(async (file, idx) => {
      const id = `${idPrefix}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;

      if (isDocxFile(file)) {
        try {
          const parsed = await extractTextFromDocx(file);
          const match = matchStudentByDocxFileName(file.name, roster);
          const item: ParsedBatchExamItem = {
            id,
            file,
            name: file.name,
            sizeBytes: file.size,
            previewUrl: '',
            kind: 'docx',
            extractedText: parsed.extractedText,
            wordCount: parsed.wordCount,
            preMatchedStudentId: match?.student.id || null,
            preMatchedStudentName: match?.student.fullName,
          };
          return { ok: true as const, item };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return { ok: false as const, fileName: file.name, message };
        }
      }

      try {
        const optimized = await optimizeJpegForGemini(file, {
          qualityMode,
          quality: 0.75,
          enhanceDocument: true,
        });
        const item: ParsedBatchExamItem = {
          id,
          file,
          name: file.name,
          sizeBytes: file.size,
          previewUrl: optimized.dataUrl,
          kind: 'image',
          optimizedSizeKb: optimized.sizeKb,
          optimizedResult: optimized,
        };
        return { ok: true as const, item };
      } catch {
        const item: ParsedBatchExamItem = {
          id,
          file,
          name: file.name,
          sizeBytes: file.size,
          previewUrl: URL.createObjectURL(file),
          kind: 'image',
        };
        return { ok: true as const, item };
      }
    })
  );

  const items: ParsedBatchExamItem[] = [];
  const errors: Array<{ fileName: string; message: string }> = [];

  for (const res of settled) {
    if (res.ok) {
      items.push(res.item);
    } else {
      errors.push({ fileName: res.fileName, message: res.message });
    }
  }

  return { hasSupportedFiles: true, items, errors };
}

/**
 * Normalizes raw extracted Word text while preserving paragraph breaks and list structure.
 */
function normalizeExtractedDocxText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts raw text directly in the browser from a `.docx` file using `mammoth`,
 * preserving paragraph breaks and lists. Throws a clear, user-facing error if the
 * file is empty, unreadable, or corrupted.
 */
export async function extractTextFromDocx(file: File): Promise<ParsedDocxResult> {
  if (!isDocxFile(file)) {
    throw new Error(
      `El archivo "${file.name}" no es un documento de Word (.docx) válido.`
    );
  }

  if (!file.size || file.size === 0) {
    throw new Error(
      `El documento "${file.name}" está vacío (0 bytes). Comprueba el archivo antes de subirlo.`
    );
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch {
    throw new Error(
      `No se pudo leer el archivo "${file.name}". Comprueba que no esté dañado ni bloqueado.`
    );
  }

  let rawText = '';
  try {
    const result = await mammoth.extractRawText({ arrayBuffer });
    rawText = typeof result?.value === 'string' ? result.value : '';
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `El documento Word "${file.name}" está dañado o no es un .docx válido (${detail}).`
    );
  }

  const extractedText = normalizeExtractedDocxText(rawText);
  if (!extractedText) {
    throw new Error(
      `El documento Word "${file.name}" no contiene texto legible (está vacío o solo contiene imágenes).`
    );
  }

  const words = extractedText.split(/\s+/).filter(Boolean);
  const paragraphs = extractedText
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    fileName: file.name,
    sizeBytes: file.size,
    extractedText,
    wordCount: words.length,
    charCount: extractedText.length,
    paragraphCount: paragraphs.length,
  };
}

const FILENAME_NOISE_TOKENS = new Set([
  'docx',
  'doc',
  'lh6',
  'lh5',
  'lh4',
  '6a',
  '6b',
  '6c',
  '6d',
  'euskera',
  'euskara',
  'lengua',
  'castellano',
  'gaztelania',
  'idazlana',
  'idazmena',
  'irakurmena',
  'redaccion',
  'comprension',
  'expresion',
  'prueba',
  'proba',
  'examen',
  'azterketa',
  'actividad',
  'jarduera',
  'ejercicio',
  'ariketa',
  'lan',
  'lana',
  'trabajo',
  'tarea',
  'texto',
  'testua',
  'entrega',
  'copia',
  'final',
  'definitivo',
  'v1',
  'v2',
]);

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeStudentName(fullName: string): {
  fullNormalized: string;
  reversedNormalized: string;
  tokens: string[];
  firstNameTokens: string[];
  surnameTokens: string[];
} {
  const trimmed = fullName.trim();
  const fullNormalized = normalizeText(trimmed);

  let reversedNormalized = fullNormalized;
  let firstNameTokens: string[] = [];
  let surnameTokens: string[] = [];

  if (trimmed.includes(',')) {
    // Format: "Apellido1 Apellido2, Nombre"
    const [surnamesPart, firstPart] = trimmed.split(',').map((s) => s.trim());
    const sNorm = normalizeText(surnamesPart || '');
    const fNorm = normalizeText(firstPart || '');
    reversedNormalized = `${fNorm} ${sNorm}`.trim();
    firstNameTokens = fNorm.split(' ').filter((t) => t.length >= 2);
    surnameTokens = sNorm.split(' ').filter((t) => t.length >= 2);
  } else {
    const parts = fullNormalized.split(' ').filter((t) => t.length >= 2);
    if (parts.length >= 2) {
      firstNameTokens = [parts[0]];
      surnameTokens = parts.slice(1);
      reversedNormalized = `${parts.slice(1).join(' ')} ${parts[0]}`.trim();
    } else {
      firstNameTokens = parts;
    }
  }

  const tokens = fullNormalized.split(' ').filter((t) => t.length >= 2);
  return {
    fullNormalized,
    reversedNormalized,
    tokens,
    firstNameTokens,
    surnameTokens,
  };
}

/**
 * Matches a `.docx` filename against the class roster (ignoring accents, casing,
 * separators, common activity keywords, and `.docx` extension).
 */
export function matchStudentByDocxFileName(
  fileName: string,
  roster: Student[]
): DocxStudentMatch | null {
  if (!fileName || !Array.isArray(roster) || roster.length === 0) return null;

  const baseName = fileName.replace(/\.docx$/i, '');
  const normalizedBase = normalizeText(baseName);
  if (!normalizedBase) return null;

  const rawTokens = normalizedBase.split(' ').filter((t) => t.length >= 2);
  const meaningfulTokens = rawTokens.filter(
    (t) => !FILENAME_NOISE_TOKENS.has(t) && !/^\d+$/.test(t)
  );
  const meaningfulSet = new Set(meaningfulTokens);
  const cleanedPhrase = meaningfulTokens.join(' ');

  if (meaningfulTokens.length === 0) return null;

  const parsedRoster = roster.map((student) => ({
    student,
    ...tokenizeStudentName(student.fullName),
  }));

  // 1. Exact full-name or reversed-name match (e.g. "Aimar Bejarano.docx" or "Bejarano_Perez_Aimar.docx")
  for (const item of parsedRoster) {
    if (
      cleanedPhrase === item.fullNormalized ||
      cleanedPhrase === item.reversedNormalized ||
      normalizedBase === item.fullNormalized ||
      normalizedBase === item.reversedNormalized
    ) {
      return { student: item.student, confidence: 'high' };
    }
  }

  // 2. Strong multi-token overlap (at least 2 matching name tokens, or all student tokens present)
  const strongCandidates: Array<{ student: Student; score: number }> = [];
  for (const item of parsedRoster) {
    if (item.tokens.length === 0) continue;
    const matchedTokens = item.tokens.filter((t) => meaningfulSet.has(t));
    const hasFirst = item.firstNameTokens.some((t) => meaningfulSet.has(t));
    const hasSurname = item.surnameTokens.some((t) => meaningfulSet.has(t));

    if (
      matchedTokens.length === item.tokens.length ||
      (hasFirst && hasSurname) ||
      (meaningfulTokens.length >= 2 &&
        meaningfulTokens.every((t) => item.tokens.includes(t)))
    ) {
      strongCandidates.push({
        student: item.student,
        score: matchedTokens.length * 10 + (hasFirst && hasSurname ? 5 : 0),
      });
    }
  }

  if (strongCandidates.length === 1) {
    return { student: strongCandidates[0].student, confidence: 'high' };
  }
  if (strongCandidates.length > 1) {
    strongCandidates.sort((a, b) => b.score - a.score);
    if (strongCandidates[0].score > strongCandidates[1].score) {
      return { student: strongCandidates[0].student, confidence: 'high' };
    }
  }

  // 3. Unique first-name match in this class (e.g. "Aimar_Idazlana.docx" when there is only one Aimar)
  const firstNameMatches = parsedRoster.filter(
    (item) =>
      item.firstNameTokens.length > 0 &&
      item.firstNameTokens.every((t) => meaningfulSet.has(t))
  );
  if (firstNameMatches.length === 1) {
    return { student: firstNameMatches[0].student, confidence: 'medium' };
  }

  // 4. Unique surname match in this class (e.g. "Bejarano.docx")
  const surnameMatches = parsedRoster.filter(
    (item) =>
      item.surnameTokens.length > 0 &&
      item.surnameTokens.some((t) => t.length >= 4 && meaningfulSet.has(t))
  );
  if (surnameMatches.length === 1) {
    return { student: surnameMatches[0].student, confidence: 'medium' };
  }

  return null;
}
