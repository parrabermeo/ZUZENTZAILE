import { auth } from '../firebase.js';
import type { Language, LinguisticCorrection, SubjectId } from '../types';

export interface BuildReportEmailParams {
  studentName: string;
  studentEmail?: string;
  senderEmail?: string | null;
  asignatura: SubjectId;
  testTitle: string;
  language?: Language;
  strengths: string[];
  improvements: string[];
  linguisticCorrections: LinguisticCorrection[];
  feedbackSummary: string;
}

export interface BuiltReportEmail {
  to: string;
  subject: string;
  body: string;
  htmlBody: string;
  mailtoHref: string;
  plainTextForClipboard: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Extracts a friendly first name from either "Aimar Bejarano Perez" or "Bejarano Perez, Aimar".
 */
function extractStudentFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return '';
  if (trimmed.includes(',')) {
    const afterComma = trimmed.split(',').slice(1).join(' ').trim();
    const firstToken = afterComma.split(/\s+/)[0];
    if (firstToken) return firstToken;
  }
  return trimmed.split(/\s+/)[0] || trimmed;
}

/**
 * Resolves exact teacher signature from the sending account:
 * - parra.ander@ignacioaldekoa.net -> Ander
 * - oguiza.aritz@ignacioaldekoa.net -> Aritz
 */
export function resolveTeacherSignature(senderEmail?: string | null): string {
  const email = (senderEmail || auth.currentUser?.email || '').trim().toLowerCase();
  if (email.includes('oguiza.aritz') || email.startsWith('aritz')) {
    return 'Aritz';
  }
  if (email.includes('parra.ander') || email.startsWith('ander')) {
    return 'Ander';
  }
  return 'Ander';
}

/**
 * Resolves subject display name strictly in the email's language:
 * Euskara, Ingurune, Matematika -> Euskera; Castellano -> Castellano.
 */
function resolveEmailSubjectName(asignatura: SubjectId): string {
  if (asignatura === 'castellano') return 'Castellano';
  if (asignatura === 'ingurune') return 'Ingurune';
  if (asignatura === 'matematika') return 'Matematika';
  return 'Euskara';
}

/**
 * Strips any accidental numeric (0-10) or qualitative (GU/NA/O/OO/BI/Bikain...) grade references
 * so student emails NEVER contain any grade.
 */
function stripAnyGrades(text: string): string {
  return text
    .replace(/\b(?:azken\s+)?nota(?:\s+final|\s+global)?\s*[:=-]?\s*\d+(?:[.,]\d+)?(?:\s*\/\s*10)?/gi, '')
    .replace(/\bkalifikazioa?\s*[:=-]?\s*[a-zA-Z0-9.,/\s]{1,18}/gi, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*\/\s*10\b/g, '')
    .replace(/\(\s*(?:BI|OO|NA|GU|Bikain|Oso ongi|Nahikoa|Gutxiegi)\s*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Generates a warm, motivating, grade-free student feedback email in both:
 * - Gmail-compatible inline-CSS HTML (`htmlBody`) styled with #111A21 charcoal + #00D09C mint + #F4F6F8 surface + rounded white cards
 * - Clean plain-text fallback (`body`) for multipart/alternative & clipboard copy.
 *
 * Language rules:
 * - Euskara, Ingurune, Matematika -> Euskera
 * - Castellano -> Castellano
 *
 * Exact subject format:
 * `[Asignatura] - [Título de la prueba] - [Nombre del alumno]`
 */
export function buildStudentReportEmail(params: BuildReportEmailParams): BuiltReportEmail {
  const isEu = params.asignatura !== 'castellano';
  const subjectLabel = resolveEmailSubjectName(params.asignatura);
  const cleanTitle = params.testTitle.trim() || (isEu ? 'Proba' : 'Prueba');
  const cleanName = params.studentName.trim();
  const firstName = extractStudentFirstName(cleanName) || cleanName;
  const to = (params.studentEmail || '').trim();
  const teacherSignature = resolveTeacherSignature(params.senderEmail);

  // Exact subject format: [Asignatura] - [Título de la prueba] - [Nombre del alumno]
  const subject = `${subjectLabel} - ${cleanTitle} - ${cleanName}`;

  const cleanStrengths = (params.strengths || [])
    .map((s) => stripAnyGrades(s))
    .filter(Boolean)
    .slice(0, 4);

  const rawImprovements = (params.improvements || [])
    .map((s) => stripAnyGrades(s))
    .filter(Boolean)
    .slice(0, 4);

  // If there are concrete spelling fixes and room in the brief improvement list, fold up to 2 short examples in
  const cleanCorrections = (params.linguisticCorrections || [])
    .filter((c) => c.original?.trim() && c.correction?.trim())
    .slice(0, 2);

  const improvementBullets = [...rawImprovements];
  if (cleanCorrections.length > 0 && improvementBullets.length < 4) {
    const pairs = cleanCorrections
      .map((c) => `"${c.original.trim()}" → "${c.correction.trim()}"`)
      .join(', ');
    improvementBullets.push(
      isEu
        ? `Zaindu hitz hauen ortografia: ${pairs}.`
        : `Fíjate en la ortografía de estas palabras: ${pairs}.`
    );
  }

  const finalStrengths =
    cleanStrengths.length > 0
      ? cleanStrengths
      : [
          isEu
            ? 'Lan txukuna egin duzu eta gogoz saiatu zara.'
            : 'Has puesto ganas y has hecho un buen esfuerzo en esta tarea.',
        ];

  const finalImprovements =
    improvementBullets.length > 0
      ? improvementBullets
      : [
          isEu
            ? 'Jarraitu arreta handiz irakurtzen eta pausoz pauso berrikusten.'
            : 'Sigue leyendo con calma y revisando tu trabajo paso a paso.',
        ];

  const sanitizedFeedback = stripAnyGrades(params.feedbackSummary || '');
  const encouragementText =
    sanitizedFeedback ||
    (isEu
      ? 'Animo handia! Oso ondo ari zara lanean, jarraitu horrela eta ikusiko duzu zenbat hobetzen duzun hurrengoan.'
      : '¡Mucho ánimo! Vas por muy buen camino; sigue esforzándote así y verás cuánto mejoras en la próxima prueba.');

  const greetingLine = isEu ? `Kaixo, ${firstName}!` : `¡Hola, ${firstName}!`;
  const introLine = isEu
    ? `Hona hemen "${cleanTitle}" (${subjectLabel}) lanari buruzko iruzkin labur bat, ondo egindakoa ikusteko eta hurrengoan are hobeto egiteko:`
    : `Aquí tienes un pequeño resumen de tu trabajo "${cleanTitle}" (${subjectLabel}) para que veas todo lo que has hecho bien y en qué puedes mejorar la próxima vez:`;

  const strengthsHeading = isEu ? 'Indarguneak' : 'Puntos fuertes';
  const improvementsHeading = isEu ? 'Hobetzekoak' : 'Qué puedes mejorar';
  const signOffPhrase = isEu ? 'Besarkada bat,' : 'Un saludo,';

  // Plain-text version (for multipart/alternative fallback & clipboard)
  const body = [
    greetingLine,
    '',
    introLine,
    '',
    strengthsHeading.toUpperCase(),
    ...finalStrengths.map((item) => `• ${item}`),
    '',
    improvementsHeading.toUpperCase(),
    ...finalImprovements.map((item) => `• ${item}`),
    '',
    encouragementText,
    '',
    signOffPhrase,
    teacherSignature,
  ].join('\n');

  // Visual HTML version (Gmail Web & Mobile compatible — 100% inline CSS + table layout)
  const renderBulletsHtml = (items: string[], bulletColor: string) =>
    items
      .map(
        (item) => `
          <tr>
            <td valign="top" style="width: 18px; padding: 4px 8px 4px 0; font-size: 16px; line-height: 22px; color: ${bulletColor}; font-weight: 700;">&bull;</td>
            <td valign="top" style="padding: 4px 0; font-size: 14px; line-height: 22px; color: #334155;">${escapeHtml(item)}</td>
          </tr>`
      )
      .join('');

  const htmlBody = `<!DOCTYPE html>
<html lang="${isEu ? 'eu' : 'es'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F4F6F8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #111A21;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F4F6F8; width: 100%; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; width: 100%;">
          <!-- Charcoal Header with Mint Accent -->
          <tr>
            <td style="background-color: #111A21; border-radius: 16px; border-bottom: 4px solid #00D09C; padding: 22px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <span style="display: inline-block; background-color: #00D09C; color: #0B1F1A; font-size: 11px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; padding: 4px 12px; border-radius: 999px;">
                      ${escapeHtml(subjectLabel)}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top: 12px; font-size: 20px; line-height: 26px; font-weight: 800; color: #FFFFFF;">
                    ${escapeHtml(cleanTitle)}
                  </td>
                </tr>
                <tr>
                  <td style="padding-top: 4px; font-size: 13px; line-height: 18px; color: #94A3B8; font-weight: 600;">
                    ${escapeHtml(cleanName)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr><td style="height: 14px; font-size: 0; line-height: 0;">&nbsp;</td></tr>

          <!-- Greeting Card -->
          <tr>
            <td style="background-color: #FFFFFF; border: 1px solid #E5E9EF; border-radius: 14px; padding: 20px 22px;">
              <p style="margin: 0 0 8px 0; font-size: 17px; line-height: 24px; font-weight: 800; color: #111A21;">
                ${escapeHtml(greetingLine)}
              </p>
              <p style="margin: 0; font-size: 14px; line-height: 22px; color: #475569;">
                ${escapeHtml(introLine)}
              </p>
            </td>
          </tr>

          <tr><td style="height: 12px; font-size: 0; line-height: 0;">&nbsp;</td></tr>

          <!-- Strengths Card (Indarguneak / Puntos fuertes) -->
          <tr>
            <td style="background-color: #FFFFFF; border: 1px solid #E5E9EF; border-radius: 14px; padding: 18px 22px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding-bottom: 10px;">
                    <span style="display: inline-block; width: 10px; height: 10px; border-radius: 999px; background-color: #00D09C; margin-right: 8px; vertical-align: middle;"></span>
                    <span style="font-size: 14px; font-weight: 800; color: #111A21; vertical-align: middle; text-transform: uppercase; letter-spacing: 0.4px;">
                      ${escapeHtml(strengthsHeading)}
                    </span>
                  </td>
                </tr>
                ${renderBulletsHtml(finalStrengths, '#00A87E')}
              </table>
            </td>
          </tr>

          <tr><td style="height: 12px; font-size: 0; line-height: 0;">&nbsp;</td></tr>

          <!-- Improvements Card (Hobetzekoak / Qué puedes mejorar) -->
          <tr>
            <td style="background-color: #FFFFFF; border: 1px solid #E5E9EF; border-radius: 14px; padding: 18px 22px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding-bottom: 10px;">
                    <span style="display: inline-block; width: 10px; height: 10px; border-radius: 999px; background-color: #111A21; margin-right: 8px; vertical-align: middle;"></span>
                    <span style="font-size: 14px; font-weight: 800; color: #111A21; vertical-align: middle; text-transform: uppercase; letter-spacing: 0.4px;">
                      ${escapeHtml(improvementsHeading)}
                    </span>
                  </td>
                </tr>
                ${renderBulletsHtml(finalImprovements, '#111A21')}
              </table>
            </td>
          </tr>

          <tr><td style="height: 12px; font-size: 0; line-height: 0;">&nbsp;</td></tr>

          <!-- Encouraging Closing & Teacher Signature Card -->
          <tr>
            <td style="background-color: #FFFFFF; border: 1px solid #00D09C; border-left: 5px solid #00D09C; border-radius: 14px; padding: 18px 22px;">
              <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 22px; color: #1E293B;">
                ${escapeHtml(encouragementText)}
              </p>
              <p style="margin: 0; font-size: 14px; line-height: 20px; color: #475569;">
                ${escapeHtml(signOffPhrase)}<br />
                <strong style="color: #111A21; font-size: 15px;">${escapeHtml(teacherSignature)}</strong>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const mailtoHref = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;

  const plainTextForClipboard = [
    to ? `${isEu ? 'Nori' : 'Para'}: ${to}` : '',
    `${isEu ? 'Gaia' : 'Asunto'}: ${subject}`,
    '',
    body,
  ]
    .filter((line, idx) => idx > 0 || Boolean(line))
    .join('\n');

  return {
    to,
    subject,
    body,
    htmlBody,
    mailtoHref,
    plainTextForClipboard,
  };
}
