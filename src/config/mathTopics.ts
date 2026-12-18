import type { Language, MathAxisId } from '../types';

export interface MathAxisMeta {
  id: MathAxisId;
  title: Record<Language, string>;
  shortTitle: Record<Language, string>;
  description: Record<Language, string>;
}

export const MATH_AXES: MathAxisMeta[] = [
  {
    id: 'zenbakikuntza',
    title: {
      eu: 'Zenbakikuntza eta eragiketak (ZE)',
      es: 'Numeración y operaciones (ZE)',
    },
    shortTitle: {
      eu: 'ZE',
      es: 'ZE',
    },
    description: {
      eu: 'Kalkulu zehatza, algoritmoak, propietateak, eragiketen hierarkia eta buruzko kalkulua.',
      es: 'Cálculo preciso, algoritmos, propiedades, jerarquía de operaciones y cálculo mental.',
    },
  },
  {
    id: 'ene',
    title: {
      eu: 'ENE (Espazioa, Neurria eta Estokastika)',
      es: 'ENE (Espacio, Medida y Estocástica)',
    },
    shortTitle: {
      eu: 'ENE',
      es: 'ENE',
    },
    description: {
      eu: 'Irudiak eta transformazioak, unitateak eta formulak, taulak, grafikoak, estatistika eta probabilitatea.',
      es: 'Figuras y transformaciones, unidades y fórmulas, tablas, gráficos, estadística y probabilidad.',
    },
  },
  {
    id: 'problemak',
    title: {
      eu: 'Problemen ebazpena (PE)',
      es: 'Resolución de problemas (PE)',
    },
    shortTitle: {
      eu: 'PE',
      es: 'PE',
    },
    description: {
      eu: 'Enuntziatuaren ulermena, estrategia egokia, prozedura zuzena eta erantzuna unitateekin.',
      es: 'Comprensión del enunciado, elección de estrategia, ejecución correcta y respuesta con unidades.',
    },
  },
];

export interface MathTopicItem {
  id: string;
  blockNumber: 1 | 2 | 3;
  number: number;
  title: string;
  subtitle: string;
  fullLabel: string;
  defaultAxis: MathAxisId;
}

export interface MathTopicBlock {
  blockNumber: 1 | 2 | 3;
  label: string;
  topics: MathTopicItem[];
}

export const MATH_TOPIC_BLOCKS: MathTopicBlock[] = [
  {
    blockNumber: 1,
    label: '1. Blokea — Zenbakizko zentzua',
    topics: [
      {
        id: 'b1-t1',
        blockNumber: 1,
        number: 1,
        title: '1. Zure aisialdia',
        subtitle: '7 zifra edo gehiago, eragiketa konbinatuak',
        fullLabel: '1. Zure aisialdia (7 zifra edo gehiago, eragiketa konbinatuak)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t2',
        blockNumber: 1,
        number: 2,
        title: '2. Ongi etorri familiara!',
        subtitle: 'Zenbaki positiboak eta negatiboak, osoak',
        fullLabel: '2. Ongi etorri familiara! (Zenbaki positiboak eta negatiboak, osoak)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t3',
        blockNumber: 1,
        number: 3,
        title: '3. Ziztu bizian!',
        subtitle: 'Berreketak, multiploak, zatitzaileak, zkh/mkt',
        fullLabel: '3. Ziztu bizian! (Berreketak, multiploak, zatitzaileak, zkh/mkt)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t4',
        blockNumber: 1,
        number: 4,
        title: '4. Hauteskunde-prozesua',
        subtitle: 'Zatiki baliokideak, laburtezinak, ordenazioa',
        fullLabel: '4. Hauteskunde-prozesua (Zatiki baliokideak, laburtezinak, ordenazioa)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t5',
        blockNumber: 1,
        number: 5,
        title: '5. Bat gara',
        subtitle: 'Zatikiekin eragiketak',
        fullLabel: '5. Bat gara (Zatikiekin eragiketak)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t6',
        blockNumber: 1,
        number: 6,
        title: '6. Hemengo biztanleria',
        subtitle: 'Zenbaki hamartarrak',
        fullLabel: '6. Hemengo biztanleria (Zenbaki hamartarrak)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t7',
        blockNumber: 1,
        number: 7,
        title: '7. Eco-friendly',
        subtitle: 'Zatiketak hamartarrekin, eragiketa konbinatuak',
        fullLabel: '7. Eco-friendly (Zatiketak hamartarrekin, eragiketa konbinatuak)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t8',
        blockNumber: 1,
        number: 8,
        title: '8. Energia berriztaezinak',
        subtitle: 'Zatikia, hamartarra eta ehunekoa',
        fullLabel: '8. Energia berriztaezinak (Zatikia, hamartarra eta ehunekoa)',
        defaultAxis: 'zenbakikuntza',
      },
      {
        id: 'b1-t9',
        blockNumber: 1,
        number: 9,
        title: '9. Itzali eta aurreztu',
        subtitle: 'Proportzionaltasuna',
        fullLabel: '9. Itzali eta aurreztu (Proportzionaltasuna)',
        defaultAxis: 'zenbakikuntza',
      },
    ],
  },
  {
    blockNumber: 2,
    label: '2. Blokea — Neurriaren eta espazioaren zentzua',
    topics: [
      {
        id: 'b2-t1',
        blockNumber: 2,
        number: 1,
        title: '1. Aisialdi digitala',
        subtitle: 'Poliedroak, gorputz biribilak',
        fullLabel: '1. Aisialdi digitala (Poliedroak, gorputz biribilak)',
        defaultAxis: 'ene',
      },
      {
        id: 'b2-t2',
        blockNumber: 2,
        number: 2,
        title: '2. Irudikatzen',
        subtitle: 'Koordenatuak, simetriak, translazioak, biraketak',
        fullLabel: '2. Irudikatzen (Koordenatuak, simetriak, translazioak, biraketak)',
        defaultAxis: 'ene',
      },
      {
        id: 'b2-t3',
        blockNumber: 2,
        number: 3,
        title: '3. Landakoa ala hirikoa zara?',
        subtitle: 'Luzera, azalera eta bolumena',
        fullLabel: '3. Landakoa ala hirikoa zara? (Luzera, azalera eta bolumena)',
        defaultAxis: 'ene',
      },
      {
        id: 'b2-t4',
        blockNumber: 2,
        number: 4,
        title: '4. Zaintzeko, birziklatu',
        subtitle: 'Perimetroa, azalera, zirkunferentzia, zirkulua',
        fullLabel: '4. Zaintzeko, birziklatu (Perimetroa, azalera, zirkunferentzia, zirkulua)',
        defaultAxis: 'ene',
      },
      {
        id: 'b2-t5',
        blockNumber: 2,
        number: 5,
        title: '5. Energia-jauziak',
        subtitle: 'Masa, edukiera, bolumena',
        fullLabel: '5. Energia-jauziak (Masa, edukiera, bolumena)',
        defaultAxis: 'ene',
      },
      {
        id: 'b2-t6',
        blockNumber: 2,
        number: 6,
        title: '6. Arkitekto arduratsuak',
        subtitle: 'Eskalak',
        fullLabel: '6. Arkitekto arduratsuak (Eskalak)',
        defaultAxis: 'ene',
      },
    ],
  },
  {
    blockNumber: 3,
    label: '3. Blokea — Zentzu estokastikoa eta problemen ebazpena',
    topics: [
      {
        id: 'b3-t1',
        blockNumber: 3,
        number: 1,
        title: '1. Aisia eta ongizatea',
        subtitle: 'Hurbilketa, barra-grafikoak',
        fullLabel: '1. Aisia eta ongizatea (Hurbilketa, barra-grafikoak)',
        defaultAxis: 'ene',
      },
      {
        id: 'b3-t2',
        blockNumber: 3,
        number: 2,
        title: '2. Emozioekin haztea',
        subtitle: 'Zenbaki osoak eta koordenatuak',
        fullLabel: '2. Emozioekin haztea (Zenbaki osoak eta koordenatuak)',
        defaultAxis: 'ene',
      },
      {
        id: 'b3-t3',
        blockNumber: 3,
        number: 3,
        title: '3. Sekulako aurrerapena!',
        subtitle: 'Multiplo eta zatitzaileen problemak',
        fullLabel: '3. Sekulako aurrerapena! (Multiplo eta zatitzaileen problemak)',
        defaultAxis: 'problemak',
      },
      {
        id: 'b3-t4',
        blockNumber: 3,
        number: 4,
        title: '4. Botazioa aukeratua',
        subtitle: 'Zatikien problemak',
        fullLabel: '4. Botazioa aukeratua (Zatikien problemak)',
        defaultAxis: 'problemak',
      },
      {
        id: 'b3-t5',
        blockNumber: 3,
        number: 5,
        title: '5. EB kopurutan',
        subtitle: 'Estatistika: maiztasun-taula, heina, moda, mediana, batezbestekoa',
        fullLabel:
          '5. EB kopurutan (Estatistika: maiztasun-taula, heina, moda, mediana, batezbestekoa)',
        defaultAxis: 'ene',
      },
      {
        id: 'b3-t6',
        blockNumber: 3,
        number: 6,
        title: '6. Kultura-aberastasuna',
        subtitle: 'Hamartar eta zatikien problemak',
        fullLabel: '6. Kultura-aberastasuna (Hamartar eta zatikien problemak)',
        defaultAxis: 'problemak',
      },
      {
        id: 'b3-t7',
        blockNumber: 3,
        number: 7,
        title: '7. Garapen jasangarria',
        subtitle: 'Grafikoak, perimetroa eta azalera',
        fullLabel: '7. Garapen jasangarria (Grafikoak, perimetroa eta azalera)',
        defaultAxis: 'ene',
      },
      {
        id: 'b3-t8',
        blockNumber: 3,
        number: 8,
        title: '8. Berriztagarria? Berriztaezina?',
        subtitle: 'Ehunekoak, probabilitatea',
        fullLabel: '8. Berriztagarria? Berriztaezina? (Ehunekoak, probabilitatea)',
        defaultAxis: 'ene',
      },
      {
        id: 'b3-t9',
        blockNumber: 3,
        number: 9,
        title: '9. Zenbat zirkuitu!',
        subtitle: 'Proportzionaltasun-problemak',
        fullLabel: '9. Zenbat zirkuitu! (Proportzionaltasun-problemak)',
        defaultAxis: 'problemak',
      },
    ],
  },
];

export type MathBlockNumber = 1 | 2 | 3;

export const ALL_MATH_TOPICS: MathTopicItem[] = MATH_TOPIC_BLOCKS.flatMap((b) => b.topics);

export function getMathTopicById(id?: string | null): MathTopicItem | undefined {
  if (!id) return undefined;
  return ALL_MATH_TOPICS.find((item) => item.id === id);
}

export function getMathBlockByNumber(blockNumber: MathBlockNumber): MathTopicBlock {
  return MATH_TOPIC_BLOCKS.find((b) => b.blockNumber === blockNumber) || MATH_TOPIC_BLOCKS[0];
}

export function getMathBlockShortLabel(blockNumber: MathBlockNumber): string {
  return `${blockNumber}. Blokea`;
}

/**
 * Resolves which of the 3 textbook blocks a Matematika evaluation/test belongs to:
 * - Primary: exact block of `mathTopicId` (or matching `mathTopicTitle`)
 * - Fallback: `zenbakikuntza` -> 1, `ene` -> 2, `problemak` -> 3
 */
export function resolveMathBlockNumber(record: {
  mathTopicId?: string | null;
  mathTopicTitle?: string | null;
  mathAxis?: MathAxisId | null;
}): MathBlockNumber {
  if (record.mathTopicId) {
    const topic = getMathTopicById(record.mathTopicId);
    if (topic) return topic.blockNumber;
  }
  if (record.mathTopicTitle) {
    const clean = record.mathTopicTitle.trim().toLowerCase();
    const byTitle = ALL_MATH_TOPICS.find(
      (t) =>
        t.title.toLowerCase() === clean ||
        t.fullLabel.toLowerCase() === clean ||
        clean.includes(t.title.toLowerCase()),
    );
    if (byTitle) return byTitle.blockNumber;
  }
  if (record.mathAxis === 'ene') return 2;
  if (record.mathAxis === 'problemak') return 3;
  return 1;
}

export function getMathAxisMeta(axis?: MathAxisId | null): MathAxisMeta {
  return MATH_AXES.find((a) => a.id === axis) || MATH_AXES[0];
}

export function getMathAxisLabel(axis: MathAxisId | undefined, lang: Language, short = false): string {
  const meta = getMathAxisMeta(axis);
  return short ? meta.shortTitle[lang] : meta.title[lang];
}
