import { PDFDocument, StandardFonts, rgb, PDFPage } from 'pdf-lib';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { extractPdfText } from '../../lib/pdf-renderer';
import { sanitizeWinAnsi, wrapTextToLines } from '../../lib/office-utils';

export type SummaryMode = 'executive' | 'bullets' | 'comprehensive';

export interface AiSummaryOptions {
  mode: SummaryMode;
  userQuestion?: string;
}

export interface QuantitativeMetric {
  metric: string;
  context: string;
  page: number;
}

export interface PageSectionSummary {
  pageNumber: number;
  inferredTitle: string;
  keyPoints: string[];
}

export interface TermDefinition {
  term: string;
  count: number;
  context: string;
  page: number;
}

export interface QaEvidence {
  text: string;
  page: number;
  section?: string;
}

export interface AnsweredQuestionResult {
  question: string;
  answer: string;
  surroundingContext?: string;
  pageReference?: number;
  confidence: 'High Relevance' | 'Medium Relevance' | 'Low Relevance';
  evidence?: QaEvidence[];
}

export interface DocumentAnalysis {
  wordCount: number;
  charCount: number;
  pageCount: number;
  readingTimeMinutes: number;
  complexityScore: string;
  lexicalRichnessPercent: number;

  // Mode 1: Executive Briefing
  executiveThesis: string;
  strategicHighlights: string[];
  recommendations: string[];

  // Mode 2: Key Takeaways & Citations
  citedFindings: { text: string; page: number }[];
  quantitativeMetrics: QuantitativeMetric[];
  actionItems: { action: string; page: number }[];

  // Mode 3: Comprehensive Digest
  pageBreakdown: PageSectionSummary[];
  glossary: TermDefinition[];
  comprehensiveDigest: string;

  // Dynamic suggested questions based on actual document content
  suggestedQuestions: string[];

  // Q&A
  answeredQuestion?: AnsweredQuestionResult;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'has', 'had',
  'are', 'was', 'were', 'will', 'would', 'could', 'should', 'can', 'may',
  'might', 'been', 'being', 'which', 'their', 'there', 'they', 'them',
  'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
  'more', 'most', 'about', 'some', 'such', 'also', 'into', 'than', 'then',
  'these', 'those', 'each', 'other', 'only', 'very', 'just', 'over', 'under',
  'between', 'through', 'during', 'before', 'after', 'above', 'below',
  'does', 'did', 'doing', 'done', 'all', 'any', 'both', 'few', 'many',
  'own', 'same', 'too', 'here', 'not', 'but', 'nor', 'yet', 'its', 'our',
  'you', 'your', 'she', 'her', 'his', 'him', 'one', 'two', 'list', 'give',
  'tell', 'show', 'explain', 'describe', 'find', 'document', 'page', 'pages',
]);

const SYNONYM_GROUPS: string[][] = [
  ['cost', 'price', 'budget', 'expense', 'fee', 'amount', 'spend', 'funding', 'revenue', 'dollar'],
  ['goal', 'objective', 'purpose', 'aim', 'target', 'mission'],
  ['result', 'outcome', 'finding', 'conclusion', 'summary', 'takeaway', 'impact'],
  ['deadline', 'date', 'timeline', 'schedule', 'due', 'milestone', 'quarter', 'year'],
  ['risk', 'issue', 'challenge', 'problem', 'threat', 'limitation', 'concern'],
  ['team', 'author', 'owner', 'lead', 'stakeholder', 'organization', 'company', 'department'],
  ['metric', 'number', 'figure', 'statistic', 'data', 'percent', 'percentage', 'rate', 'kpi'],
  ['action', 'step', 'task', 'requirement', 'obligation', 'recommendation', 'must', 'should'],
  ['security', 'privacy', 'encryption', 'password', 'protect', 'compliance', 'access'],
];

const SYNONYM_MAP: Record<string, string[]> = {};
for (const group of SYNONYM_GROUPS) {
  for (const w of group) {
    SYNONYM_MAP[w] = group.filter((other) => other !== w);
  }
}

function stemToken(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) w = w.slice(0, -3) + 'y';
  else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('tion') && w.length > 6) w = w.slice(0, -4) + 't';
  else if (w.endsWith('ment') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ness') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('es') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) w = w.slice(0, -1);
  return w;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%$]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = new Set(tokenize(a).map(stemToken));
  const setB = new Set(tokenize(b).map(stemToken));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter++;
  }
  return inter / (setA.size + setB.size - inter);
}

interface TextSegment {
  text: string;
  page: number;
  indexOnPage: number;
  sectionTitle: string;
  isHeading: boolean;
}

/**
 * Split text into clean sentences and structural lines without discarding short bullets or headings.
 */
export function extractSentences(text: string): string[] {
  const rawLines = text
    .split(/\r?\n+/)
    .map((l) => l.replace(/^[•●▪*\-\u2022]+\s*/, '').trim())
    .filter((l) => l.length >= 8);

  const sentences: string[] = [];
  for (const line of rawLines) {
    if (line.length <= 160 && !/[.?!]\s+[A-Z0-9]/.test(line)) {
      sentences.push(line);
      continue;
    }
    const parts = line
      .split(/(?<=[.?!])\s+(?=[A-Z0-9"(\[])/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);
    if (parts.length > 0) {
      sentences.push(...parts);
    } else {
      sentences.push(line);
    }
  }
  return sentences;
}

function isLikelyHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 85) return false;
  if (/[.?!]$/.test(trimmed)) return false;
  const words = trimmed.split(/\s+/);
  if (words.length > 10) return false;
  const isAllCaps = trimmed === trimmed.toUpperCase() && /[A-Z]{3,}/.test(trimmed);
  const isNumberedHeading = /^\d+(\.\d+)*\.?\s+[A-Z]/.test(trimmed);
  const isTitleCase =
    words.filter((w) => /^[A-Z]/.test(w)).length >= Math.ceil(words.length * 0.65);
  return isAllCaps || isNumberedHeading || isTitleCase;
}

function extractDocumentSegments(pages: { pageNumber: number; text: string }[]): TextSegment[] {
  const segments: TextSegment[] = [];
  for (const p of pages) {
    const rawLines = p.text
      .split(/\r?\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    let currentSection = `Page ${p.pageNumber}`;
    let idxOnPage = 0;

    for (const rawLine of rawLines) {
      if (isLikelyHeading(rawLine)) {
        currentSection = rawLine.replace(/^[#*\-\d.]+\s*/, '').trim() || rawLine;
        segments.push({
          text: rawLine,
          page: p.pageNumber,
          indexOnPage: idxOnPage++,
          sectionTitle: currentSection,
          isHeading: true,
        });
        continue;
      }

      const lineSentences = extractSentences(rawLine);
      for (const s of lineSentences) {
        segments.push({
          text: s,
          page: p.pageNumber,
          indexOnPage: idxOnPage++,
          sectionTitle: currentSection,
          isHeading: false,
        });
      }
    }
  }
  return segments;
}

function selectDiverseTop<T extends { text: string; score: number }>(
  candidates: T[],
  limit: number,
  maxSimilarity: number = 0.52
): T[] {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const picked: T[] = [];
  for (const cand of sorted) {
    if (picked.length >= limit) break;
    const tooSimilar = picked.some((p) => jaccardSimilarity(p.text, cand.text) >= maxSimilarity);
    if (!tooSimilar) picked.push(cand);
  }
  return picked;
}

/**
 * Intent-aware multi-passage Q&A retrieval over extracted PDF segments.
 */
export function answerDocumentQuestion(
  question: string,
  segments: TextSegment[],
  quantitativeMetrics: QuantitativeMetric[],
  actionItems: { action: string; page: number }[],
  executiveThesis: string,
  pageBreakdown: PageSectionSummary[]
): AnsweredQuestionResult {
  const cleanQ = question.trim();
  const qLower = cleanQ.toLowerCase();

  // Intent detection
  const isOverviewIntent =
    /\b(what is (this|the) (document|pdf|file|report|paper) about|summarize|summary|overview|main topic|tl;?dr|gist|purpose)\b/i.test(
      qLower
    );
  const isMetricsIntent =
    /\b(metrics?|numbers?|figures?|statistics?|percent(age)?s?|revenue|cost|budget|price|amount|how much|how many|kpi)\b/i.test(
      qLower
    );
  const isActionIntent =
    /\b(action items?|next steps?|todo|to-do|obligations?|requirements?|deliverables?|recommendations?|what should)\b/i.test(
      qLower
    );
  const isDateIntent =
    /\b(when|date|dates|deadline|deadlines|due|timeline|schedule|quarter|month|year)\b/i.test(
      qLower
    );

  // Direct high-confidence synthesis for overview questions
  if (isOverviewIntent && executiveThesis) {
    const topTitles = pageBreakdown
      .map((p) => p.inferredTitle)
      .filter((t) => !/^Page \d+ Overview$/i.test(t))
      .slice(0, 4);
    const topicSuffix = topTitles.length > 0 ? ` Key sections cover: ${topTitles.join('; ')}.` : '';
    return {
      question: cleanQ,
      answer: `${executiveThesis}${topicSuffix}`,
      surroundingContext: executiveThesis,
      pageReference: 1,
      confidence: 'High Relevance',
      evidence: segments
        .filter((s) => !s.isHeading)
        .slice(0, 3)
        .map((s) => ({ text: s.text, page: s.page, section: s.sectionTitle })),
    };
  }

  // Direct synthesis for metrics/numbers questions
  if (isMetricsIntent && quantitativeMetrics.length > 0) {
    const topMetrics = quantitativeMetrics.slice(0, 5);
    const formatted = topMetrics
      .map((m) => `${m.metric} (${m.context} [Page ${m.page}])`)
      .join('; ');
    return {
      question: cleanQ,
      answer: `Key metrics found in the document: ${formatted}.`,
      surroundingContext: topMetrics[0].context,
      pageReference: topMetrics[0].page,
      confidence: 'High Relevance',
      evidence: topMetrics.map((m) => ({
        text: `${m.metric}: ${m.context}`,
        page: m.page,
      })),
    };
  }

  // Direct synthesis for action items questions
  if (isActionIntent && actionItems.length > 0) {
    const topActions = actionItems.slice(0, 4);
    return {
      question: cleanQ,
      answer: topActions.map((a) => `${a.action} [Page ${a.page}]`).join(' '),
      surroundingContext: topActions[0].action,
      pageReference: topActions[0].page,
      confidence: 'High Relevance',
      evidence: topActions.map((a) => ({ text: a.action, page: a.page })),
    };
  }

  // Build BM25-style weighted retrieval with stemmer + synonym expansion + bigrams
  const qTokens = tokenize(cleanQ);
  const qStems = qTokens.map(stemToken);
  const expandedTerms = new Set<string>(qStems);
  for (const t of qTokens) {
    const syns = SYNONYM_MAP[t] || SYNONYM_MAP[stemToken(t)] || [];
    for (const s of syns) expandedTerms.add(stemToken(s));
  }

  // Bigrams from raw query tokens
  const bigrams: string[] = [];
  for (let i = 0; i < qTokens.length - 1; i++) {
    bigrams.push(`${qTokens[i]} ${qTokens[i + 1]}`);
  }

  // Document frequency across segments
  const docFreq: Record<string, number> = {};
  const segStemsList = segments.map((seg) => {
    const stems = new Set(tokenize(`${seg.sectionTitle} ${seg.text}`).map(stemToken));
    for (const st of stems) {
      docFreq[st] = (docFreq[st] || 0) + 1;
    }
    return stems;
  });

  const N = Math.max(1, segments.length);
  const scored: { seg: TextSegment; score: number; exactHits: number }[] = [];

  segments.forEach((seg, idx) => {
    if (seg.text.length < 10) return;
    const lower = seg.text.toLowerCase();
    const secLower = seg.sectionTitle.toLowerCase();
    const segStems = segStemsList[idx];

    let score = 0;
    let exactHits = 0;

    // 1. Exact stemmed query token matches (weighted by IDF)
    for (const qs of qStems) {
      if (segStems.has(qs) || lower.includes(qs)) {
        const df = docFreq[qs] || 1;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += 2.2 * Math.max(0.5, idf);
        exactHits++;
      }
      if (secLower.includes(qs)) {
        score += 1.2;
      }
    }

    // 2. Synonym matches (lower weight than exact)
    for (const exp of expandedTerms) {
      if (!qStems.includes(exp) && (segStems.has(exp) || lower.includes(exp))) {
        score += 0.85;
      }
    }

    // 3. Phrase / bigram match boost
    for (const bg of bigrams) {
      if (lower.includes(bg)) score += 3.0;
    }

    // 4. Intent-specific signal boosts
    if (isDateIntent && /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|20\d{2}|q[1-4]|deadline|due|schedule)\b/i.test(lower)) {
      score += 1.5;
    }
    if (isMetricsIntent && /(\$\s*\d|\d+%|\d{2,})/.test(lower)) {
      score += 1.5;
    }
    if (isActionIntent && /\b(must|shall|should|ensure|complete|deliver|responsible|recommend)\b/i.test(lower)) {
      score += 1.5;
    }

    // Slight preference for informative body statements over bare headings
    if (!seg.isHeading) score *= 1.15;

    if (score > 0.5) {
      scored.push({ seg, score, exactHits });
    }
  });

  scored.sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      question: cleanQ,
      answer:
        'No direct passage matching those terms was found in the extracted text. Try rephrasing with keywords from the document, or check if the PDF pages are scanned images (use OCR PDF first).',
      confidence: 'Low Relevance',
      evidence: [],
    };
  }

  // Pick up to 3 diverse top passages
  const chosen: typeof scored = [];
  for (const item of scored) {
    if (chosen.length >= 3) break;
    const dup = chosen.some((c) => jaccardSimilarity(c.seg.text, item.seg.text) >= 0.58);
    if (!dup) chosen.push(item);
  }

  const top = chosen[0];
  const coverage = qStems.length > 0 ? top.exactHits / qStems.length : 0;
  const confidence: AnsweredQuestionResult['confidence'] =
    coverage >= 0.5 || top.score >= 5.0
      ? 'High Relevance'
      : top.score >= 2.0
      ? 'Medium Relevance'
      : 'Low Relevance';

  const synthesizedAnswer =
    chosen.length === 1
      ? `${top.seg.text} [Page ${top.seg.page}]`
      : chosen
          .map((c) => `${c.seg.text}${/[.?!]$/.test(c.seg.text) ? '' : '.'} [Page ${c.seg.page}]`)
          .join(' ');

  return {
    question: cleanQ,
    answer: synthesizedAnswer,
    surroundingContext: top.seg.text,
    pageReference: top.seg.page,
    confidence,
    evidence: chosen.map((c) => ({
      text: c.seg.text,
      page: c.seg.page,
      section: c.seg.sectionTitle,
    })),
  };
}

/**
 * Advanced multi-depth document analysis engine (BM25 + MMR + Intent-Aware Q&A)
 */
export function analyzeDocumentText(
  pages: { pageNumber: number; text: string }[],
  question?: string
): DocumentAnalysis {
  const fullText = pages.map((p) => p.text).join('\n');
  const rawWords = fullText.split(/\s+/).filter((w) => w.length > 0);
  const wordCount = rawWords.length;
  const charCount = fullText.length;
  const pageCount = pages.length;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  if (wordCount < 10) {
    return {
      wordCount,
      charCount,
      pageCount,
      readingTimeMinutes: 1,
      complexityScore: 'Low / Scanned Image',
      lexicalRichnessPercent: 0,
      executiveThesis:
        'This document contains mostly scanned images or non-extractable graphical content without embedded OCR text layers.',
      strategicHighlights: [
        'Document text extraction yielded limited selectable text.',
        'Run the OCR PDF tool first to extract searchable text from scanned pages.',
      ],
      recommendations: ['Use OCR PDF to convert scanned pages into searchable text before summarizing.'],
      citedFindings: [],
      quantitativeMetrics: [],
      actionItems: [],
      pageBreakdown: pages.map((p) => ({
        pageNumber: p.pageNumber,
        inferredTitle: `Page ${p.pageNumber}`,
        keyPoints: ['Scanned or non-textual page content.'],
      })),
      glossary: [],
      comprehensiveDigest: 'Non-textual or scanned document.',
      suggestedQuestions: ['What is this document about?'],
    };
  }

  const cleanTokens = tokenize(fullText).map(stemToken).filter((w) => w.length >= 3);
  const uniqueStems = new Set(cleanTokens);
  const lexicalRichnessPercent = Math.min(
    100,
    Math.round((uniqueStems.size / Math.max(1, cleanTokens.length)) * 100)
  );

  // Extract structured segments preserving headings and line breaks
  const segments = extractDocumentSegments(pages);
  const bodySegments = segments.filter((s) => !s.isHeading && s.text.length >= 16);
  const fallbackSegments = bodySegments.length > 0 ? bodySegments : segments;

  // Compute TF-IDF across segments
  const tf: Record<string, number> = {};
  const df: Record<string, number> = {};
  const segTokens = fallbackSegments.map((seg) => {
    const stems = tokenize(seg.text).map(stemToken);
    const seen = new Set<string>();
    for (const st of stems) {
      tf[st] = (tf[st] || 0) + 1;
      if (!seen.has(st)) {
        df[st] = (df[st] || 0) + 1;
        seen.add(st);
      }
    }
    return stems;
  });

  const totalSegs = Math.max(1, fallbackSegments.length);
  const scoredSegments = fallbackSegments.map((seg, idx) => {
    const stems = segTokens[idx];
    let score = 0;
    for (const st of stems) {
      const idf = Math.log(1 + totalSegs / (df[st] || 1));
      score += (tf[st] || 1) * idf;
    }
    // Normalize by length with mild preference for medium-length informative sentences
    const norm = Math.pow(Math.max(4, stems.length), 0.7);
    score = score / norm;

    // Positional & rhetorical importance signals
    if (seg.page === 1 && seg.indexOnPage <= 3) score *= 1.35;
    if (seg.page === pageCount && /\b(conclu|summar|overall|final|result|recommend)\b/i.test(seg.text)) {
      score *= 1.35;
    }
    if (/\b(abstract|overview|executive|summary|conclusion|results|findings|key)\b/i.test(seg.sectionTitle)) {
      score *= 1.3;
    }
    if (/(\$\s*\d|\d+%|\b\d+(?:\.\d+)?\s*(?:million|billion|ms|gb|mb|users|days|months|years)\b)/i.test(seg.text)) {
      score *= 1.25;
    }
    if (/\b(demonstrat|conclud|achiev|improv|increas|decreas|reduc|propos|implement|deliver|found)\b/i.test(seg.text)) {
      score *= 1.2;
    }
    // Penalize noisy table-of-contents / dotted leader / URL-only lines
    if (/\.{4,}|^https?:\/\/\S+$/i.test(seg.text)) {
      score *= 0.25;
    }

    return { ...seg, score };
  });

  // Readability complexity
  const avgWordsPerSeg = wordCount / Math.max(1, fallbackSegments.length);
  let complexityScore = 'Professional Business (Standard)';
  if (avgWordsPerSeg > 22) {
    complexityScore = 'Advanced Technical / Legal (High Density)';
  } else if (avgWordsPerSeg < 12) {
    complexityScore = 'Concise & Structured (Bullet / Tabular)';
  }

  // 1. Executive Briefing (MMR-deduplicated)
  const topThesisSegs = selectDiverseTop(scoredSegments, 3, 0.45);
  const executiveThesis =
    topThesisSegs.length > 0
      ? topThesisSegs
          .map((s) => `${s.text}${/[.?!]$/.test(s.text) ? '' : '.'}`)
          .join(' ')
      : 'Document analyzed successfully.';

  const strategicHighlights = selectDiverseTop(scoredSegments, 5, 0.5).map(
    (s) => `${s.text} [Page ${s.page}]`
  );

  // Recommendations / Directives grounded in document text
  const recCandidates = scoredSegments.filter((s) =>
    /\b(recommend|recommendation|should|must|shall|suggest|ensure|next steps?|plan to|propose|require)\b/i.test(
      s.text
    )
  );
  const pickedRecs = selectDiverseTop(recCandidates, 4, 0.5);
  const recommendations =
    pickedRecs.length > 0
      ? pickedRecs.map((r) => `${r.text} [Page ${r.page}]`)
      : selectDiverseTop(
          scoredSegments.filter((s) => !topThesisSegs.some((t) => t.text === s.text)),
          3,
          0.45
        ).map((r) => `Review "${r.sectionTitle}": ${r.text} [Page ${r.page}]`);

  // 2. Cited Findings
  const citedFindings = selectDiverseTop(scoredSegments, 6, 0.52).map((r) => ({
    text: r.text,
    page: r.page,
  }));

  // Extract Quantitative Metrics
  const quantitativeMetrics: QuantitativeMetric[] = [];
  const metricRegex =
    /(?:\$\s*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*(?:million|billion|trillion|k|M|B))?|\b\d+(?:\.\d+)?%|\b\d+(?:,\d{3})*(?:\.\d+)?\s*(?:GB|MB|KB|ms|sec|seconds|minutes|hours|days|months|years|users|samples|iterations|accuracy|rate|x)\b)/gi;

  for (const seg of fallbackSegments) {
    const matches = seg.text.match(metricRegex);
    if (matches) {
      for (const m of matches) {
        const normM = m.trim();
        if (!quantitativeMetrics.some((q) => q.metric === normM && q.page === seg.page)) {
          quantitativeMetrics.push({
            metric: normM,
            context: seg.text,
            page: seg.page,
          });
        }
      }
    }
    if (quantitativeMetrics.length >= 8) break;
  }

  // Action Items
  const actionItems: { action: string; page: number }[] = [];
  const actionRegex =
    /\b(must|shall|will require|ensure|responsible for|deadline|due by|action item|to be completed|mandated|deliverable|should)\b/i;
  for (const seg of fallbackSegments) {
    if (actionRegex.test(seg.text) && !actionItems.some((a) => jaccardSimilarity(a.action, seg.text) > 0.6)) {
      actionItems.push({ action: seg.text, page: seg.page });
      if (actionItems.length >= 6) break;
    }
  }

  // 3. Page-by-Page Breakdown (using preserved line breaks!)
  const pageBreakdown: PageSectionSummary[] = pages.map((p) => {
    const pageSegs = scoredSegments.filter((s) => s.page === p.pageNumber);
    const headings = segments.filter((s) => s.page === p.pageNumber && s.isHeading);
    const lines = p.text
      .split(/\r?\n+/)
      .map((l) => l.trim())
      .filter((l) => l.length > 3 && l.length < 90);
    const inferredTitle = headings[0]?.text || lines[0] || `Page ${p.pageNumber} Overview`;
    const keyPoints = selectDiverseTop(pageSegs, 3, 0.5).map((s) => s.text);

    return {
      pageNumber: p.pageNumber,
      inferredTitle,
      keyPoints,
    };
  });

  // Glossary of Acronyms
  const acronymRegex = /\b[A-Z]{2,6}\b/g;
  const acronymCounts: Record<string, { count: number; context: string; page: number }> = {};
  const ignoredAcronyms = new Set(['PDF', 'AND', 'FOR', 'NOT', 'THE', 'PAGE', 'WITH', 'FROM', 'THIS', 'THAT']);
  for (const seg of fallbackSegments) {
    const matches = seg.text.match(acronymRegex);
    if (matches) {
      for (const acr of matches) {
        if (!ignoredAcronyms.has(acr)) {
          if (!acronymCounts[acr]) {
            acronymCounts[acr] = { count: 1, context: seg.text, page: seg.page };
          } else {
            acronymCounts[acr].count += 1;
          }
        }
      }
    }
  }

  const glossary: TermDefinition[] = Object.entries(acronymCounts)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 6)
    .map(([term, data]) => ({
      term,
      count: data.count,
      context: data.context,
      page: data.page,
    }));

  const comprehensiveDigest = pageBreakdown
    .map((pb) => `Section [Page ${pb.pageNumber} — ${pb.inferredTitle}]: ${pb.keyPoints.join(' ')}`)
    .join('\n\n');

  // Dynamic Suggested Questions tailored to this specific document
  const suggestedQuestions: string[] = ['What is this document about?'];
  if (quantitativeMetrics.length > 0) suggestedQuestions.push('What are the key metrics & numbers?');
  if (actionItems.length > 0) suggestedQuestions.push('What are the action items & requirements?');
  const firstHeading = pageBreakdown.find((p) => !/^Page \d+ Overview$/i.test(p.inferredTitle))?.inferredTitle;
  if (firstHeading && firstHeading.length < 48) {
    suggestedQuestions.push(`What does "${firstHeading}" cover?`);
  }

  // 4. Intent-Aware Q&A
  let answeredQuestion: AnsweredQuestionResult | undefined;
  if (question && question.trim().length > 0) {
    answeredQuestion = answerDocumentQuestion(
      question,
      segments,
      quantitativeMetrics,
      actionItems,
      executiveThesis,
      pageBreakdown
    );
  }

  return {
    wordCount,
    charCount,
    pageCount,
    readingTimeMinutes,
    complexityScore,
    lexicalRichnessPercent,
    executiveThesis,
    strategicHighlights,
    recommendations,
    citedFindings,
    quantitativeMetrics,
    actionItems,
    pageBreakdown,
    glossary,
    comprehensiveDigest,
    suggestedQuestions,
    answeredQuestion,
  };
}

/**
 * Creates multi-page formatted intelligence PDF report tailored to the selected depth
 */
export async function createSummaryPdf(
  fileName: string,
  analysis: DocumentAnalysis,
  mode: SummaryMode = 'executive'
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  const primaryColor = rgb(0.85, 0.22, 0.21);
  const slateDark = rgb(0.09, 0.11, 0.15);
  const slateMuted = rgb(0.39, 0.45, 0.55);

  let currentPage: PDFPage = doc.addPage([595, 842]);
  let y = 780;

  const checkPageBreak = (neededSpace: number): PDFPage => {
    if (y - neededSpace < 50) {
      currentPage = doc.addPage([595, 842]);
      y = 780;
    }
    return currentPage;
  };

  const drawWrappedText = (
    text: string,
    x: number,
    fontSize: number,
    isBold: boolean = false,
    color = slateDark,
    maxWidth = 499
  ) => {
    const targetFont = isBold ? boldFont : font;
    const lines = wrapTextToLines(text, targetFont, fontSize, maxWidth);
    const lineHeight = fontSize + 4;
    for (const ln of lines) {
      checkPageBreak(lineHeight);
      currentPage.drawText(ln, { x, y, size: fontSize, font: targetFont, color });
      y -= lineHeight;
    }
  };

  const modeLabels: Record<SummaryMode, string> = {
    executive: 'EXECUTIVE BRIEFING REPORT',
    bullets: 'KEY FINDINGS & CITATIONS REPORT',
    comprehensive: 'COMPREHENSIVE DIGEST REPORT',
  };

  currentPage.drawText(`PDF-Doc - ${modeLabels[mode]}`, {
    x: 48,
    y,
    size: 16,
    font: boldFont,
    color: primaryColor,
  });
  y -= 20;

  currentPage.drawText(
    sanitizeWinAnsi(`Document: ${fileName}  |  Generated by PDF Intelligence Engine`),
    { x: 48, y, size: 9.5, font, color: slateMuted }
  );
  y -= 26;

  checkPageBreak(50);
  currentPage.drawRectangle({
    x: 48,
    y: y - 44,
    width: 499,
    height: 48,
    color: rgb(0.97, 0.98, 0.99),
    borderColor: rgb(0.88, 0.91, 0.94),
    borderWidth: 1,
  });

  currentPage.drawText(
    sanitizeWinAnsi(
      `Pages: ${analysis.pageCount}   |   Words: ${analysis.wordCount.toLocaleString()}   |   Reading Time: ~${analysis.readingTimeMinutes} min`
    ),
    { x: 58, y: y - 28, size: 9, font: boldFont, color: slateDark }
  );
  y -= 64;

  if (mode === 'executive') {
    currentPage.drawText('EXECUTIVE THESIS & STRATEGIC OVERVIEW', {
      x: 48,
      y,
      size: 11,
      font: boldFont,
      color: primaryColor,
    });
    y -= 16;
    drawWrappedText(analysis.executiveThesis, 48, 9.5, false, slateDark);
    y -= 14;

    checkPageBreak(40);
    currentPage.drawText('KEY STRATEGIC HIGHLIGHTS', {
      x: 48,
      y,
      size: 11,
      font: boldFont,
      color: primaryColor,
    });
    y -= 16;
    for (const h of analysis.strategicHighlights) {
      drawWrappedText(`- ${h}`, 54, 9, false, slateDark, 490);
      y -= 4;
    }
    y -= 10;

    checkPageBreak(40);
    currentPage.drawText('RECOMMENDED ACTIONS & FOCUS AREAS', {
      x: 48,
      y,
      size: 11,
      font: boldFont,
      color: primaryColor,
    });
    y -= 16;
    for (const r of analysis.recommendations) {
      drawWrappedText(`* ${r}`, 54, 9, false, slateDark, 490);
      y -= 4;
    }
  } else if (mode === 'bullets') {
    currentPage.drawText('VERIFIED FINDINGS WITH PAGE CITATIONS', {
      x: 48,
      y,
      size: 11,
      font: boldFont,
      color: primaryColor,
    });
    y -= 16;
    for (const f of analysis.citedFindings) {
      drawWrappedText(`[Page ${f.page}]  ${f.text}`, 52, 9, false, slateDark);
      y -= 5;
    }
    y -= 12;

    if (analysis.quantitativeMetrics.length > 0) {
      checkPageBreak(50);
      currentPage.drawText('EXTRACTED QUANTITATIVE METRICS & DATA POINTS', {
        x: 48,
        y,
        size: 11,
        font: boldFont,
        color: primaryColor,
      });
      y -= 16;
      for (const m of analysis.quantitativeMetrics) {
        drawWrappedText(`- ${m.metric} : ${m.context} [Page ${m.page}]`, 54, 9, false, slateDark);
        y -= 4;
      }
      y -= 10;
    }

    if (analysis.actionItems.length > 0) {
      checkPageBreak(50);
      currentPage.drawText('DETECTED OBLIGATIONS & ACTION ITEMS', {
        x: 48,
        y,
        size: 11,
        font: boldFont,
        color: primaryColor,
      });
      y -= 16;
      for (const a of analysis.actionItems) {
        drawWrappedText(`> ${a.action} [Page ${a.page}]`, 54, 9, false, slateDark);
        y -= 4;
      }
    }
  } else {
    currentPage.drawText('DOCUMENT SECTION & PAGE BREAKDOWN', {
      x: 48,
      y,
      size: 11,
      font: boldFont,
      color: primaryColor,
    });
    y -= 16;

    for (const pb of analysis.pageBreakdown) {
      checkPageBreak(30);
      drawWrappedText(`Page ${pb.pageNumber}: ${pb.inferredTitle}`, 52, 9.5, true, slateDark, 490);
      if (pb.keyPoints.length > 0) {
        drawWrappedText(pb.keyPoints.join(' '), 60, 8.5, false, slateMuted, 480);
        y -= 4;
      }
    }
    y -= 12;

    if (analysis.glossary.length > 0) {
      checkPageBreak(50);
      currentPage.drawText('KEY TERMINOLOGY & ACRONYMS', {
        x: 48,
        y,
        size: 11,
        font: boldFont,
        color: primaryColor,
      });
      y -= 16;
      for (const g of analysis.glossary) {
        drawWrappedText(
          `- ${g.term} (${g.count} occurrences): ${g.context} [Page ${g.page}]`,
          54,
          8.5,
          false,
          slateDark
        );
        y -= 4;
      }
    }
  }

  if (analysis.answeredQuestion) {
    checkPageBreak(90);
    y -= 12;
    currentPage.drawText(
      sanitizeWinAnsi(`QUERY: "${analysis.answeredQuestion.question}" (${analysis.answeredQuestion.confidence})`),
      { x: 48, y, size: 10, font: boldFont, color: rgb(0.1, 0.35, 0.75) }
    );
    y -= 15;
    drawWrappedText(analysis.answeredQuestion.answer, 48, 9, false, slateDark, 499);
  }

  return await doc.save();
}

export async function executeAiSummary(
  files: File[],
  options: AiSummaryOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select a PDF file to analyze');
  }

  const file = files[0];
  onProgress({ percentage: 15, message: 'Extracting document text...' });

  const buffer = await readFileAsArrayBuffer(file);
  const pages = await extractPdfText(buffer, (cur, tot) => {
    onProgress({
      percentage: 15 + Math.round((cur / tot) * 45),
      message: `Scanning page ${cur} of ${tot}...`,
    });
  });

  onProgress({
    percentage: 70,
    message: `Synthesizing ${options.mode || 'executive'} intelligence digest...`,
  });
  const analysis = analyzeDocumentText(pages, options.userQuestion);

  onProgress({ percentage: 85, message: 'Rendering custom intelligence PDF report...' });
  const summaryPdfBytes = await createSummaryPdf(file.name, analysis, options.mode || 'executive');

  const blob = new Blob([summaryPdfBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Document analysis complete!' });

  const modeSlug = options.mode || 'executive';
  return {
    blob,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}_${modeSlug}_report.pdf`,
    mimeType: 'application/pdf',
    stats: {
      originalSize: file.size,
      outputSize: blob.size,
    },
  };
}
