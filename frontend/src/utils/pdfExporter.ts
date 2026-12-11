/**
 * Zero-dependency client-side multi-page binary PDF (%PDF-1.4) typesetter & assembler.
 * Renders crisp Chinese academic documents, National Gaokao exam sheets, and 16:9 AI-illustrated
 * SVG courseware slides directly to real downloadable `.pdf` files — zero `.tex` or `.md` exports.
 */

import type {
  AnalyticsReport,
  BoardBlock,
  CheatsheetData,
  CourseLecture,
  CourseRecord,
  ExamQuestion,
  ExamRecord,
  LessonRecord,
  MindMapGraph,
  MindMapNode,
  StudyPlanRecord,
  TutorSolution,
} from '../types';

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', 'n': 'ⁿ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  'a': 'ₐ', 'e': 'ₑ', 'i': 'ᵢ', 'j': 'ⱼ', 'k': 'ₖ',
  'm': 'ₘ', 'n': 'ₙ', 'o': 'ₒ', 'r': 'ᵣ', 'u': 'ᵤ', 'v': 'ᵥ', 'x': 'ₓ',
};

const LATEX_REPLACEMENTS: ReadonlyArray<[string, string]> = [
  ['\\mathbb{R}', 'R'],
  ['\\mathbb{N}', 'N'],
  ['\\mathbb{Z}', 'Z'],
  ['\\mathbb{Q}', 'Q'],
  ['\\Rightarrow', '⇒'],
  ['\\implies', '⇒'],
  ['\\Leftrightarrow', '⇔'],
  ['\\iff', '⇔'],
  ['\\leqslant', '⩽'],
  ['\\geqslant', '⩾'],
  ['\\leq', '⩽'],
  ['\\geq', '⩾'],
  ['\\le', '⩽'],
  ['\\ge', '⩾'],
  ['\\neq', '≠'],
  ['\\approx', '≈'],
  ['\\equiv', '≡'],
  ['\\notin', '∉'],
  ['\\in', '∈'],
  ['\\subseteq', '⊆'],
  ['\\subset', '⊂'],
  ['\\cup', '∪'],
  ['\\cap', '∩'],
  ['\\varnothing', '∅'],
  ['\\emptyset', '∅'],
  ['\\infty', '∞'],
  ['\\Delta', 'Δ'],
  ['\\delta', 'δ'],
  ['\\alpha', 'α'],
  ['\\beta', 'β'],
  ['\\gamma', 'γ'],
  ['\\theta', 'θ'],
  ['\\lambda', 'λ'],
  ['\\mu', 'μ'],
  ['\\sigma', 'σ'],
  ['\\phi', 'φ'],
  ['\\varphi', 'φ'],
  ['\\omega', 'ω'],
  ['\\rho', 'ρ'],
  ['\\xi', 'ξ'],
  ['\\pi', 'π'],
  ['\\pm', '±'],
  ['\\times', '×'],
  ['\\cdot', '·'],
  ['\\div', '÷'],
  ['\\rightarrow', '→'],
  ['\\to', '→'],
  ['\\mapsto', '↦'],
  ['\\sum', '∑'],
  ['\\int', '∫'],
  ['\\prod', '∏'],
  ['\\partial', '∂'],
  ['\\nabla', '∇'],
  ['\\forall', '∀'],
  ['\\exists', '∃'],
  ['\\ln', 'ln'],
  ['\\log', 'log'],
  ['\\sin', 'sin'],
  ['\\cos', 'cos'],
  ['\\tan', 'tan'],
  ['\\lim', 'lim'],
  ['\\mid', ' | '],
  ['\\,', ' '],
  ['\\;', ' '],
  ['\\quad', '  '],
  ['\\!', ''],
  ['\\left', ''],
  ['\\right', ''],
];

const SORTED_LATEX_REPLACEMENTS: ReadonlyArray<[string, string]> = [...LATEX_REPLACEMENTS].sort(
  (a, b) => b[0].length - a[0].length
);

export function cleanMathForPdf(raw: unknown): string {
  let s = String(raw ?? '');
  if (!s) return '';
  s = s.replace(/\$\$([\s\S]*?)\$\$/g, '$1').replace(/\$([^$\n]+?)\$/g, '$1');
  s = s.replace(/\\(?:text|mathrm|mathbf|boldsymbol|operatorname\*?)\s*\{([^{}]*)\}/g, '$1');
  for (let pass = 0; pass < 3; pass += 1) {
    s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_, a: string, b: string) =>
      a.length <= 2 && b.length <= 2 ? `${a}/${b}` : `(${a})/(${b})`
    );
    s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, (_, a: string) => (a.length <= 2 ? `√${a}` : `√(${a})`));
  }
  for (const [k, v] of SORTED_LATEX_REPLACEMENTS) {
    s = s.split(k).join(v);
  }
  s = s.replace(/\^\{([0-9+\-=()n]+)\}/g, (_, g: string) =>
    g.split('').map((c) => SUPERSCRIPT_MAP[c] || c).join('')
  );
  s = s.replace(/\^([0-9n])/g, (_, c: string) => SUPERSCRIPT_MAP[c] || `^${c}`);
  s = s.replace(/_\{([0-9+\-=()aeijkmno ruvx]+)\}/g, (_, g: string) =>
    g.split('').map((c) => SUBSCRIPT_MAP[c] || c).join('')
  );
  s = s.replace(/\b([a-zA-Z])_([0-9ijkmn])\b/g, (_, base: string, sub: string) =>
    `${base}${SUBSCRIPT_MAP[sub] || sub}`
  );
  s = s.replace(/\\[a-zA-Z]+/g, '');
  return s.replace(/[{}]/g, '').replace(/\$/g, '').replace(/\*\*(.+?)\*\*/g, '$1').trim();
}

export function sanitizePdfFilename(name: string, fallback = '知学导出文档'): string {
  const base = String(name || fallback)
    .replace(/\.(md|markdown|tex|latex|docx|pptx|txt|pdf)$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .trim();
  return `${base || fallback}.pdf`;
}

export interface PdfJpegPage {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  pageWidthPt: number;
  pageHeightPt: number;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Assemble one or more JPEG-encoded canvas pages into an ISO-32000 compliant `%PDF-1.4` binary Blob.
 */
export function assembleJpegPagesToPdf(pages: PdfJpegPage[]): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.byteLength;
  };
  const pushStr = (s: string) => pushBytes(enc.encode(s));

  // Header with 4 high-bit binary bytes per PDF 1.4 spec
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object IDs:
  // 1: Catalog
  // 2: Pages
  // For each page i (0..N-1):
  //   pageObj = 3 + i * 3
  //   contentObj = 4 + i * 3
  //   imageObj = 5 + i * 3
  const totalObjs = 2 + pages.length * 3;
  const offsets = new Array<number>(totalObjs + 1).fill(0);

  const startObj = (id: number) => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => pushStr('endobj\n');

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\n');
  endObj();

  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  startObj(2);
  pushStr(`<< /Type /Pages /Count ${pages.length} /Kids [ ${kids} ] >>\n`);
  endObj();

  pages.forEach((pg, i) => {
    const pageObjId = 3 + i * 3;
    const contentObjId = 4 + i * 3;
    const imgObjId = 5 + i * 3;
    const wPt = pg.pageWidthPt.toFixed(2);
    const hPt = pg.pageHeightPt.toFixed(2);
    const streamCmd = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im${i} Do\nQ\n`;
    const streamBytes = enc.encode(streamCmd);

    startObj(pageObjId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${wPt} ${hPt} ] ` +
        `/Resources << /XObject << /Im${i} ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\n`
    );
    endObj();

    startObj(contentObjId);
    pushStr(`<< /Length ${streamBytes.byteLength} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('endstream\n');
    endObj();

    startObj(imgObjId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${pg.widthPx} /Height ${pg.heightPx} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpegBytes.byteLength} >>\nstream\n`
    );
    pushBytes(pg.jpegBytes);
    pushStr('\nendstream\n');
    endObj();
  });

  const xrefOffset = offset;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjs; id += 1) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return new Blob(chunks, { type: 'application/pdf' });
}

export function triggerPdfBlobDownload(blob: Blob, filename: string): void {
  const safeName = sanitizePdfFilename(filename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/* ============================================================================
   A4 MULTI-PAGE ACADEMIC CANVAS TYPESETTER (1339 × 1894 px @ 2.25× A4 DPI)
   ============================================================================ */

const A4_W_PT = 595.28;
const A4_H_PT = 841.89;
const SCALE = 2.15;
const PAGE_W = Math.round(A4_W_PT * SCALE); // 1280 px
const PAGE_H = Math.round(A4_H_PT * SCALE); // 1810 px

const FONT_SANS = '"PingFang SC", "Microsoft YaHei", "Inter", system-ui, sans-serif';
const FONT_SERIF = '"Songti SC", "SimSun", "Source Serif 4", Georgia, serif';
const FONT_KAI = '"KaiTi", "STKaiti", "Songti SC", serif';

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    let current = '';
    for (let i = 0; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      const probe = current + ch;
      if (ctx.measureText(probe).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch.trimStart();
      } else {
        current = probe;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

class A4CanvasComposer {
  private canvases: HTMLCanvasElement[] = [];
  private ctx!: CanvasRenderingContext2D;
  public y = 0;
  private readonly marginLeft: number;
  private readonly marginRight: number;
  private readonly marginTop: number;
  private readonly marginBottom: number;
  private readonly onNewPage?: (ctx: CanvasRenderingContext2D, pageIndex: number) => void;

  constructor(opts?: {
    marginLeftPt?: number;
    marginRightPt?: number;
    marginTopPt?: number;
    marginBottomPt?: number;
    onNewPage?: (ctx: CanvasRenderingContext2D, pageIndex: number) => void;
  }) {
    this.marginLeft = Math.round((opts?.marginLeftPt ?? 48) * SCALE);
    this.marginRight = Math.round((opts?.marginRightPt ?? 44) * SCALE);
    this.marginTop = Math.round((opts?.marginTopPt ?? 46) * SCALE);
    this.marginBottom = Math.round((opts?.marginBottomPt ?? 50) * SCALE);
    this.onNewPage = opts?.onNewPage;
    this.addPage();
  }

  get contentLeft(): number {
    return this.marginLeft;
  }

  get contentWidth(): number {
    return PAGE_W - this.marginLeft - this.marginRight;
  }

  get maxY(): number {
    return PAGE_H - this.marginBottom;
  }

  get context(): CanvasRenderingContext2D {
    return this.ctx;
  }

  addPage(): void {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'top';
    this.canvases.push(canvas);
    this.ctx = ctx;
    this.y = this.marginTop;
    this.onNewPage?.(ctx, this.canvases.length);
  }

  ensureSpace(heightPx: number): void {
    if (this.y + heightPx > this.maxY && this.y > this.marginTop + 20) {
      this.addPage();
    }
  }

  px(pt: number): number {
    return Math.round(pt * SCALE);
  }

  drawRule(color = '#dce2ec', thicknessPt = 1, gapTopPt = 4, gapBottomPt = 8): void {
    this.y += this.px(gapTopPt);
    this.ensureSpace(this.px(thicknessPt + gapBottomPt));
    this.ctx.fillStyle = color;
    this.ctx.fillRect(this.contentLeft, this.y, this.contentWidth, Math.max(1, this.px(thicknessPt)));
    this.y += Math.max(1, this.px(thicknessPt)) + this.px(gapBottomPt);
  }

  drawSectionTitle(title: string, accent = '#3b4f7d'): void {
    const h = this.px(24);
    this.ensureSpace(h + this.px(18));
    this.y += this.px(8);
    this.ctx.fillStyle = accent;
    this.ctx.fillRect(this.contentLeft, this.y + this.px(2), this.px(3.5), this.px(13));
    this.ctx.font = `700 ${this.px(12.5)}px ${FONT_SANS}`;
    this.ctx.fillStyle = '#181a1f';
    this.ctx.fillText(cleanMathForPdf(title), this.contentLeft + this.px(9), this.y);
    this.y += this.px(18);
    this.ctx.fillStyle = '#e5eaf2';
    this.ctx.fillRect(this.contentLeft, this.y, this.contentWidth, Math.max(1, this.px(0.8)));
    this.y += this.px(7);
  }

  drawParagraph(
    text: string,
    opts?: {
      fontPt?: number;
      bold?: boolean;
      serif?: boolean;
      color?: string;
      indentPx?: number;
      lineHeight?: number;
      align?: 'left' | 'center' | 'right';
      gapAfterPt?: number;
    }
  ): void {
    const fontPt = opts?.fontPt ?? 10.2;
    const fontPx = this.px(fontPt);
    const lh = Math.round(fontPx * (opts?.lineHeight ?? 1.62));
    const indent = opts?.indentPx ?? 0;
    const family = opts?.serif ? FONT_SERIF : FONT_SANS;
    this.ctx.font = `${opts?.bold ? 700 : 400} ${fontPx}px ${family}`;
    const lines = wrapTextLines(this.ctx, cleanMathForPdf(text), this.contentWidth - indent);

    for (const ln of lines) {
      this.ensureSpace(lh);
      this.ctx.font = `${opts?.bold ? 700 : 400} ${fontPx}px ${family}`;
      this.ctx.fillStyle = opts?.color ?? '#1f2430';
      if (opts?.align === 'center') {
        const w = this.ctx.measureText(ln).width;
        this.ctx.fillText(ln, this.contentLeft + (this.contentWidth - w) / 2, this.y);
      } else if (opts?.align === 'right') {
        const w = this.ctx.measureText(ln).width;
        this.ctx.fillText(ln, this.contentLeft + this.contentWidth - w, this.y);
      } else {
        this.ctx.fillText(ln, this.contentLeft + indent, this.y);
      }
      this.y += lh;
    }
    this.y += this.px(opts?.gapAfterPt ?? 4);
  }

  drawCallout(
    lines: Array<{ prefix?: string; prefixColor?: string; text: string; muted?: boolean; rightAlign?: boolean }>,
    opts?: { bg?: string; border?: string; accent?: string }
  ): void {
    const padX = this.px(10);
    const padY = this.px(8);
    const innerW = this.contentWidth - padX * 2 - this.px(4);
    const fontPx = this.px(9.6);
    const lh = Math.round(fontPx * 1.58);

    const measured: Array<{ wrapped: string[]; prefix?: string; prefixColor?: string; muted?: boolean; rightAlign?: boolean }> = [];
    let totalH = padY * 2;
    for (const item of lines) {
      this.ctx.font = `${item.muted ? 400 : 500} ${item.muted ? this.px(8.6) : fontPx}px ${FONT_SANS}`;
      const fullTxt = `${item.prefix ? item.prefix + ' ' : ''}${cleanMathForPdf(item.text)}`;
      const wrapped = wrapTextLines(this.ctx, fullTxt, innerW);
      measured.push({ wrapped, prefix: item.prefix, prefixColor: item.prefixColor, muted: item.muted, rightAlign: item.rightAlign });
      totalH += wrapped.length * lh + this.px(2);
    }

    this.ensureSpace(totalH + this.px(6));
    const topY = this.y;
    this.ctx.fillStyle = opts?.bg ?? '#f6f8fc';
    this.ctx.fillRect(this.contentLeft, topY, this.contentWidth, totalH);
    if (opts?.border) {
      this.ctx.strokeStyle = opts.border;
      this.ctx.lineWidth = Math.max(1, this.px(0.75));
      this.ctx.strokeRect(this.contentLeft, topY, this.contentWidth, totalH);
    }
    this.ctx.fillStyle = opts?.accent ?? '#3b4f7d';
    this.ctx.fillRect(this.contentLeft, topY, this.px(3.2), totalH);

    let cy = topY + padY;
    for (const m of measured) {
      const fPx = m.muted ? this.px(8.6) : fontPx;
      for (let li = 0; li < m.wrapped.length; li += 1) {
        const ln = m.wrapped[li];
        const x0 = this.contentLeft + this.px(4) + padX;
        if (m.rightAlign) {
          this.ctx.font = `400 ${fPx}px ${FONT_SANS}`;
          this.ctx.fillStyle = '#64748b';
          const w = this.ctx.measureText(ln).width;
          this.ctx.fillText(ln, this.contentLeft + this.contentWidth - padX - w, cy);
        } else if (li === 0 && m.prefix && ln.startsWith(m.prefix)) {
          this.ctx.font = `700 ${fPx}px ${FONT_SANS}`;
          this.ctx.fillStyle = m.prefixColor ?? opts?.accent ?? '#3b4f7d';
          this.ctx.fillText(m.prefix, x0, cy);
          const pw = this.ctx.measureText(m.prefix + ' ').width;
          this.ctx.font = `400 ${fPx}px ${FONT_SANS}`;
          this.ctx.fillStyle = m.muted ? '#64748b' : '#1f2430';
          this.ctx.fillText(ln.slice(m.prefix.length).trimStart(), x0 + pw, cy);
        } else {
          this.ctx.font = `400 ${fPx}px ${FONT_SANS}`;
          this.ctx.fillStyle = m.muted ? '#64748b' : '#1f2430';
          this.ctx.fillText(ln, x0, cy);
        }
        cy += lh;
      }
      cy += this.px(2);
    }
    this.y = topY + totalH + this.px(7);
  }

  drawTable(headers: string[], rows: string[][], colRatios?: number[]): void {
    const cols = headers.length;
    const ratios = colRatios && colRatios.length === cols ? colRatios : new Array<number>(cols).fill(1 / cols);
    const sumR = ratios.reduce((a, b) => a + b, 0) || 1;
    const colWidths = ratios.map((r) => Math.floor((r / sumR) * this.contentWidth));
    colWidths[cols - 1] = this.contentWidth - colWidths.slice(0, cols - 1).reduce((a, b) => a + b, 0);

    const padX = this.px(6);
    const padY = this.px(5);
    const fontPx = this.px(9.1);
    const lh = Math.round(fontPx * 1.48);

    const drawRow = (cells: string[], isHeader: boolean) => {
      this.ctx.font = `${isHeader ? 700 : 400} ${fontPx}px ${FONT_SANS}`;
      const cellLines = cells.map((c, ci) =>
        wrapTextLines(this.ctx, cleanMathForPdf(c), Math.max(24, colWidths[ci] - padX * 2))
      );
      const maxLines = Math.max(1, ...cellLines.map((cl) => cl.length));
      const rowH = maxLines * lh + padY * 2;
      this.ensureSpace(rowH + this.px(4));

      let cx = this.contentLeft;
      for (let ci = 0; ci < cols; ci += 1) {
        const cw = colWidths[ci];
        this.ctx.fillStyle = isHeader ? '#eef2f8' : '#ffffff';
        this.ctx.fillRect(cx, this.y, cw, rowH);
        this.ctx.strokeStyle = '#cbd5e1';
        this.ctx.lineWidth = Math.max(1, this.px(0.7));
        this.ctx.strokeRect(cx, this.y, cw, rowH);

        this.ctx.font = `${isHeader ? 700 : 400} ${fontPx}px ${FONT_SANS}`;
        this.ctx.fillStyle = isHeader ? '#1e293b' : '#262c38';
        cellLines[ci].forEach((ln, li) => {
          this.ctx.fillText(ln, cx + padX, this.y + padY + li * lh);
        });
        cx += cw;
      }
      this.y += rowH;
    };

    drawRow(headers, true);
    for (const r of rows) {
      drawRow(r, false);
    }
    this.y += this.px(8);
  }

  finalizeToPages(footerPrefix: string, pageOffset = 0, totalOverride?: number): PdfJpegPage[] {
    const total = totalOverride ?? this.canvases.length + pageOffset;
    return this.canvases.map((canvas, idx) => {
      const ctx = canvas.getContext('2d')!;
      const footerTxt = `${cleanMathForPdf(footerPrefix)}    第 ${idx + 1 + pageOffset} 页（共 ${total} 页）`;
      ctx.font = `400 ${this.px(8.8)}px ${FONT_KAI}`;
      ctx.fillStyle = '#64748b';
      const fw = ctx.measureText(footerTxt).width;
      ctx.fillText(footerTxt, this.marginLeft + (this.contentWidth - fw) / 2, PAGE_H - this.px(28));

      const jpegBytes = dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.92));
      return {
        jpegBytes,
        widthPx: PAGE_W,
        heightPx: PAGE_H,
        pageWidthPt: A4_W_PT,
        pageHeightPt: A4_H_PT,
      };
    });
  }

  finalizeToBlob(footerPrefix: string): Blob {
    return assembleJpegPagesToPdf(this.finalizeToPages(footerPrefix));
  }
}

/* ============================================================================
   1. AUTHENTIC NATIONAL GAOKAO EXAM SHEET PDF (shaodongtang/gaokao_exam)
   ============================================================================ */

interface GaokaoSec {
  cn: string;
  kind: 'choice' | 'blank' | 'free';
  score: number;
  volume: string;
  heading: string;
  items: Array<{ globalIdx: number; q: ExamQuestion }>;
}

function groupExamSections(questions: ExamQuestion[]): GaokaoSec[] {
  const cn = ['一', '二', '三', '四', '五'];
  const choices: Array<{ globalIdx: number; q: ExamQuestion }> = [];
  const blanks: Array<{ globalIdx: number; q: ExamQuestion }> = [];
  const frees: Array<{ globalIdx: number; q: ExamQuestion }> = [];

  questions.forEach((q, globalIdx) => {
    const t = String(q.type || '');
    if (t.includes('选') || (q.options && q.options.length >= 2)) {
      choices.push({ globalIdx, q });
    } else if (t.includes('填')) {
      blanks.push({ globalIdx, q });
    } else {
      frees.push({ globalIdx, q });
    }
  });

  const out: GaokaoSec[] = [];
  let si = 0;
  if (choices.length > 0) {
    const sc = choices.reduce((a, x) => a + (x.q.score || 5), 0);
    const c = cn[si++];
    out.push({
      cn: c,
      kind: 'choice',
      score: sc,
      volume: '第Ⅰ卷（选择题）',
      heading: `${c}、选择题：本题共 ${choices.length} 小题，共 ${sc} 分。在每小题给出的选项中，选出符合题目要求的一项。`,
      items: choices,
    });
  }
  let startedPart2 = false;
  if (blanks.length > 0) {
    const sc = blanks.reduce((a, x) => a + (x.q.score || 5), 0);
    const c = cn[si++];
    out.push({
      cn: c,
      kind: 'blank',
      score: sc,
      volume: startedPart2 ? '' : '第Ⅱ卷（非选择题）',
      heading: `${c}、填空题：本题共 ${blanks.length} 小题，共 ${sc} 分。请将答案填在题中横线上。`,
      items: blanks,
    });
    startedPart2 = true;
  }
  if (frees.length > 0) {
    const sc = frees.reduce((a, x) => a + (x.q.score || 12), 0);
    const c = cn[si++];
    out.push({
      cn: c,
      kind: 'free',
      score: sc,
      volume: startedPart2 ? '' : '第Ⅱ卷（非选择题）',
      heading: `${c}、解答题：本题共 ${frees.length} 小题，共 ${sc} 分。解答应写出文字说明、证明过程或演算步骤。`,
      items: frees,
    });
  }
  return out;
}

export function buildGaokaoExamPdfBlob(record: ExamRecord, variant: 'student' | 'teacher'): Blob {
  const subject = cleanMathForPdf(record.subject || '高中数学');
  const grade = cleanMathForPdf(record.grade_level || '高二年级');
  const spacedSubject = subject.length <= 4 ? subject.split('').join('  ') : subject;

  const composer = new A4CanvasComposer({
    marginLeftPt: 60,
    marginRightPt: 40,
    onNewPage: (ctx) => {
      // Authentic left vertical dashed 密封线 spine
      const xLine = Math.round(45 * SCALE);
      ctx.save();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = Math.max(1, Math.round(0.9 * SCALE));
      ctx.setLineDash([Math.round(5 * SCALE), Math.round(3.5 * SCALE)]);
      ctx.beginPath();
      ctx.moveTo(xLine, Math.round(34 * SCALE));
      ctx.lineTo(xLine, PAGE_H - Math.round(34 * SCALE));
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.translate(Math.round(23 * SCALE), Math.round(PAGE_H / 2));
      ctx.rotate(-Math.PI / 2);
      ctx.font = `400 ${Math.round(8.2 * SCALE)}px ${FONT_SANS}`;
      ctx.fillStyle = '#64748b';
      const spine1 =
        variant === 'student'
          ? '学校：__________  班级：________  姓名：________  准考证号：____________'
          : `命题与评分标准核验卷 · ${grade} · 参考答案与采分点细则`;
      const spine2 = '— — 密 — — 封 — — 线 — — 内 — — 不 — — 要 — — 答 — — 题 — —';
      ctx.fillText(spine1, -ctx.measureText(spine1).width / 2, -Math.round(8 * SCALE));
      ctx.fillText(spine2, -ctx.measureText(spine2).width / 2, Math.round(4 * SCALE));
      ctx.restore();
    },
  });

  const ctx = composer.context;
  // Top Juemi row
  ctx.font = `700 ${composer.px(10.5)}px ${FONT_SANS}`;
  ctx.fillStyle = '#181a1f';
  ctx.fillText('绝密 ★ 启用前', composer.contentLeft, composer.y);
  const rightTag =
    variant === 'student'
      ? `${grade} · 标准考试原卷`
      : `教师解析与评分细则卷 · ${record.exam.total_score} 分 / ${record.exam.duration_minutes} 分钟`;
  ctx.font = `600 ${composer.px(8.8)}px ${FONT_SANS}`;
  ctx.fillStyle = '#475569';
  ctx.fillText(rightTag, composer.contentLeft + composer.contentWidth - ctx.measureText(rightTag).width, composer.y + 2);
  composer.y += composer.px(18);

  composer.drawParagraph(record.exam.title, { fontPt: 12.2, bold: true, serif: true, align: 'center', gapAfterPt: 2 });
  composer.drawParagraph(
    variant === 'student' ? spacedSubject : `${spacedSubject}（参考答案与评分标准）`,
    { fontPt: 19.5, bold: true, align: 'center', gapAfterPt: 3 }
  );
  composer.drawParagraph(
    `本试卷共 ${record.exam.questions.length} 题，满分 ${record.exam.total_score} 分。考试用时 ${record.exam.duration_minutes} 分钟。`,
    { fontPt: 9.2, color: '#475569', align: 'center', gapAfterPt: 8 }
  );

  const sections = groupExamSections(record.exam.questions);

  if (variant === 'student') {
    composer.drawCallout(
      [
        { prefix: '注意事项：', text: '' },
        { text: '1. 答卷前，考生务必将自己的姓名、班级和准考证号填写在密封线内及答题卡指定位置上。' },
        { text: '2. 回答选择题时，选出每小题答案后，用铅笔把答题卡上对应题目的答案标号涂黑；回答非选择题时，将答案写在答题区域内。' },
        { text: '3. 考试结束后，将本试卷和答题卡一并交回。' },
      ],
      { bg: '#f8fafc', border: '#cbd5e1', accent: '#3b4f7d' }
    );
    composer.drawTable(
      ['题号', ...sections.map((s) => `${s.cn}（${s.score}分）`), `总分（${record.exam.total_score}分）`, '核分人'],
      [['得分', ...sections.map(() => ' '), ' ', ' ']]
    );
  } else {
    composer.drawTable(
      ['题号', '题型', '考查知识点', '难度与分值'],
      record.exam.questions.map((q, idx) => [
        `第 ${idx + 1} 题`,
        q.type || '综合题',
        q.knowledge_point || '核心考点',
        `${q.difficulty || '中档'} · ${q.score}分`,
      ]),
      [0.14, 0.16, 0.44, 0.26]
    );
  }

  for (const sec of sections) {
    if (sec.volume) {
      composer.ensureSpace(composer.px(36));
      composer.drawRule('#181a1f', 1.3, 4, 4);
      composer.drawParagraph(sec.volume, { fontPt: 11.5, bold: true, align: 'center', gapAfterPt: 2 });
      composer.drawRule('#cbd5e1', 0.8, 0, 6);
    }
    composer.drawParagraph(sec.heading, { fontPt: 10.2, bold: true, gapAfterPt: 5 });

    for (const { globalIdx, q } of sec.items) {
      const scorePrefix = sec.kind === 'free' ? `（本小题满分 ${q.score} 分）` : '';
      const stem = `${globalIdx + 1}. ${scorePrefix}${cleanMathForPdf(q.stem).replace(/____/g, '__________')}`;
      composer.drawParagraph(stem, { fontPt: 10.3, gapAfterPt: 3 });

      if (q.options && q.options.length > 0) {
        const opts = q.options.map((o) => cleanMathForPdf(o));
        const maxLen = Math.max(...opts.map((o) => o.length));
        if (maxLen <= 13 && opts.length === 4) {
          composer.drawParagraph(opts.join('      '), { fontPt: 9.8, indentPx: composer.px(12), gapAfterPt: 4 });
        } else if (maxLen <= 25 && opts.length >= 2) {
          for (let i = 0; i < opts.length; i += 2) {
            const pair = opts[i + 1] ? `${opts[i].padEnd(24, ' ')}    ${opts[i + 1]}` : opts[i];
            composer.drawParagraph(pair, { fontPt: 9.8, indentPx: composer.px(12), gapAfterPt: 2 });
          }
        } else {
          opts.forEach((o) => composer.drawParagraph(o, { fontPt: 9.8, indentPx: composer.px(12), gapAfterPt: 2 }));
        }
      }

      if (variant === 'student') {
        if (sec.kind === 'free') {
          composer.ensureSpace(composer.px(65));
          composer.y += composer.px(58);
        } else {
          composer.y += composer.px(4);
        }
      } else {
        const lines: Array<{ prefix?: string; prefixColor?: string; text: string; muted?: boolean; rightAlign?: boolean }> = [
          { prefix: '【答案】', prefixColor: '#b3002d', text: q.answer || '略' },
          { prefix: '【解】', prefixColor: '#b3002d', text: q.analysis || '' },
          { text: `……………………（${q.score} 分） ◇`, rightAlign: true },
        ];
        if (q.intent) {
          lines.push({ text: `命题说明：${q.intent}`, muted: true });
        }
        composer.drawCallout(lines, { bg: '#fdf5f4', border: '#f1c4be', accent: '#b3002d' });
      }
    }
  }

  return composer.finalizeToBlob(`${subject}试题`);
}

/* ============================================================================
   2. 16:9 WIDESCREEN AI-ILLUSTRATED COURSEWARE SLIDES PDF (1920 × 1080 px)
   ============================================================================ */

function loadSvgImage(svgCode: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    const encoded = encodeURIComponent(svgCode);
    img.src = `data:image/svg+xml;charset=utf-8,${encoded}`;
  });
}

export async function buildPptSlidesPdfBlob(
  slides: ReadonlyArray<{ svg_code?: string; title?: string; bullets?: string[] }>,
  deckTitle = '演示课件'
): Promise<Blob> {
  const W_PX = 1920;
  const H_PX = 1080;
  const W_PT = 960;
  const H_PT = 540;
  const pages: PdfJpegPage[] = [];

  for (let i = 0; i < slides.length; i += 1) {
    const s = slides[i];
    const canvas = document.createElement('canvas');
    canvas.width = W_PX;
    canvas.height = H_PX;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, W_PX, H_PX);

    let renderedSvg = false;
    if (s.svg_code && s.svg_code.includes('<svg')) {
      try {
        // Strip external relative file hrefs if any remain so canvas is never tainted
        const safeSvg = s.svg_code.replace(/href="\.\.\/images\/[^"]+"/g, '');
        const img = await loadSvgImage(safeSvg);
        ctx.drawImage(img, 0, 0, W_PX, H_PX);
        renderedSvg = true;
      } catch {
        renderedSvg = false;
      }
    }

    if (!renderedSvg) {
      ctx.fillStyle = '#3b4f7d';
      ctx.fillRect(0, 0, W_PX, 12);
      ctx.font = `700 54px ${FONT_SERIF}`;
      ctx.fillStyle = '#181a1f';
      ctx.fillText(cleanMathForPdf(s.title || `${deckTitle} · 第 ${i + 1} 页`), 110, 140);
      (s.bullets || []).forEach((b, bi) => {
        ctx.font = `400 32px ${FONT_SANS}`;
        ctx.fillStyle = '#334155';
        ctx.fillText(`• ${cleanMathForPdf(b)}`, 130, 260 + bi * 74);
      });
    }

    pages.push({
      jpegBytes: dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.92)),
      widthPx: W_PX,
      heightPx: H_PX,
      pageWidthPt: W_PT,
      pageHeightPt: H_PT,
    });
  }

  if (pages.length === 0) {
    return buildMarkdownDocumentPdfBlob(deckTitle, '知学工作台 · 演示课件讲义', deckTitle);
  }
  return assembleJpegPagesToPdf(pages);
}

/* ============================================================================
   3. LESSON PLAN, ANALYTICS, REVIEW PLAN, CHEATSHEET & WHITEBOARD PDF BUILDERS
   ============================================================================ */

export function buildLessonPdfBlob(rec: LessonRecord): Blob {
  const c = rec.content;
  const isMathAi = /(人工智能|机器学习|优化|矩阵|信息熵|随机过程|数据)/.test(`${rec.subject} ${c.title || rec.title}`);
  const accent = isMathAi ? '#b3002d' : '#3b4f7d';
  const composer = new A4CanvasComposer();

  composer.drawParagraph(`${rec.subject} · ${rec.grade_level} · ${rec.lesson_type}${c.duration ? ` · ${c.duration}` : ''}`, {
    fontPt: 9.2,
    bold: true,
    color: accent,
    gapAfterPt: 2,
  });
  composer.drawParagraph(c.title || rec.title, { fontPt: 18, bold: true, serif: true, gapAfterPt: 2 });
  composer.drawRule(accent, 1.6, 2, 10);

  if (Array.isArray(c.objectives) && c.objectives.length > 0) {
    composer.drawSectionTitle('一、核心素养与教学目标', accent);
    c.objectives.forEach((obj, idx) => {
      composer.drawParagraph(`${idx + 1}. ${obj}`, { fontPt: 10, indentPx: composer.px(6), gapAfterPt: 3 });
    });
  }

  if (c.learner_analysis) {
    composer.drawSectionTitle('二、学情与认知起点分析', accent);
    composer.drawParagraph(c.learner_analysis, { fontPt: 10, gapAfterPt: 5 });
  }

  if (c.key_points || c.difficult_points) {
    composer.drawSectionTitle('三、教学重难点剖析', accent);
    if (c.key_points) {
      composer.drawCallout([{ prefix: '教学重点：', text: String(c.key_points) }], { accent });
    }
    if (c.difficult_points) {
      composer.drawCallout([{ prefix: '教学难点：', prefixColor: '#b45309', text: String(c.difficult_points) }], {
        bg: '#fef8ec',
        accent: '#b45309',
      });
    }
  }

  if (c.teaching_steps?.length) {
    composer.drawSectionTitle('四、课堂教学推进流程', accent);
    composer.drawTable(
      ['教学环节', '教师引导与设问', '学生活动', '设计意图'],
      c.teaching_steps.map((st) => [
        `${st.phase}${st.duration ? `\n（${st.duration}）` : ''}`,
        st.teacher_activity || '',
        st.student_activity || '',
        st.design_intent || '',
      ]),
      [0.18, 0.34, 0.28, 0.2]
    );
  }

  if (c.blackboard_design) {
    composer.drawSectionTitle('五、结构化板书提纲', accent);
    composer.drawCallout(
      String(c.blackboard_design)
        .split(/\r?\n/)
        .filter((x) => x.trim())
        .map((ln) => ({ text: ln })),
      { bg: '#f8fafc', border: '#e2e8f0', accent }
    );
  }

  if (c.exercises?.length) {
    composer.drawSectionTitle('六、分层随堂巩固练习', accent);
    c.exercises.forEach((ex, idx) => {
      composer.drawParagraph(`${idx + 1}. 【${ex.tier}】${ex.question}`, { fontPt: 10, bold: true, gapAfterPt: 2 });
      if (ex.solution) {
        composer.drawCallout([{ prefix: '解析：', text: ex.solution }], { bg: '#f8fafc', accent });
      }
    });
  }

  return composer.finalizeToBlob(`${rec.subject} · 教学设计方案`);
}

export function buildAnalyticsPdfBlob(rec: AnalyticsReport): Blob {
  const composer = new A4CanvasComposer();
  const st = rec.stats;
  const sum = st.summary;

  composer.drawParagraph(`成绩隐私脱敏分析报告 · 样本容量 ${st.student_count} 人 · 满分 ${st.full_score} 分`, {
    fontPt: 9.2,
    bold: true,
    color: '#3b4f7d',
    gapAfterPt: 2,
  });
  composer.drawParagraph(rec.title, { fontPt: 17.5, bold: true, serif: true, gapAfterPt: 2 });
  composer.drawRule('#3b4f7d', 1.5, 2, 10);

  composer.drawSectionTitle('一、核心统计指标总览');
  const passPct = sum.pass_rate <= 1 ? Math.round(sum.pass_rate * 1000) / 10 : sum.pass_rate;
  const excPct = sum.excellent_rate <= 1 ? Math.round(sum.excellent_rate * 1000) / 10 : sum.excellent_rate;
  composer.drawTable(
    ['班级平均分', '得分中位数', '离散标准差', '总体及格率', '高分优秀率'],
    [[String(sum.mean), String(sum.median), String(sum.std), `${passPct}%`, `${excPct}%`]]
  );

  if (st.distribution?.length) {
    composer.drawSectionTitle('二、分数段人数与占比分布');
    composer.drawTable(
      ['分数区间', '人数', '班级占比'],
      st.distribution.map((b) => {
        const pct = Math.round((b.count * 100) / Math.max(1, st.student_count));
        return [b.bucket, `${b.count} 人`, `${pct}%`];
      }),
      [0.4, 0.3, 0.3]
    );
  }

  if (st.item_metrics?.length) {
    composer.drawSectionTitle('三、各题知识点掌握率与区分度');
    composer.drawTable(
      ['题目与考查知识点', '平均分 / 满分', '掌握率', '区分度 D', '教学诊断'],
      st.item_metrics.map((it) => [
        String(it.item || '').replace(/_/g, ' · '),
        `${it.mean_score} / ${it.full_score}`,
        `${it.mastery_pct}%`,
        String(it.discrimination ?? ''),
        it.mastery_pct < 75 ? '需重点讲评与分层巩固' : '整体掌握良好',
      ]),
      [0.34, 0.16, 0.14, 0.14, 0.22]
    );
  }

  if (rec.ai_narrative) {
    composer.drawSectionTitle('四、学情归因与分层干预建议');
    if (rec.ai_narrative.overall_diagnosis) {
      composer.drawCallout([{ prefix: '整体学情判断：', text: rec.ai_narrative.overall_diagnosis }]);
    }
    if (rec.ai_narrative.weakness_attribution) {
      composer.drawCallout(
        [{ prefix: '薄弱环节归因：', prefixColor: '#b45309', text: rec.ai_narrative.weakness_attribution }],
        { bg: '#fef8ec', accent: '#b45309' }
      );
    }
    (rec.ai_narrative.teaching_interventions || []).forEach((tip, idx) => {
      composer.drawParagraph(`${idx + 1}. ${tip}`, { fontPt: 9.8, indentPx: composer.px(6), gapAfterPt: 3 });
    });
  }

  if (st.cohorts?.attention_aliases?.length) {
    composer.drawParagraph(
      `重点跟进脱敏代号（${st.cohorts.attention_aliases.length} 人）：${st.cohorts.attention_aliases.join('、')}`,
      { fontPt: 8.8, color: '#64748b', gapAfterPt: 6 }
    );
  }

  if (rec.teacher_note) {
    composer.drawCallout([{ prefix: '教师复核批注：', text: rec.teacher_note }]);
  }

  return composer.finalizeToBlob('知学工作台 · 学情脱敏诊断报告');
}

export function buildReviewPlanPdfBlob(plan: StudyPlanRecord): Blob {
  const composer = new A4CanvasComposer();
  composer.drawParagraph('个性化靶向复习与巩固计划表', { fontPt: 9.2, bold: true, color: '#3b4f7d', gapAfterPt: 2 });
  composer.drawParagraph(plan.title, { fontPt: 17.5, bold: true, serif: true, gapAfterPt: 2 });
  composer.drawRule('#3b4f7d', 1.5, 2, 10);

  if (plan.goal) {
    composer.drawCallout([{ prefix: '复习目标：', text: plan.goal }]);
  }

  composer.drawSectionTitle('每日复习推进日程');
  composer.drawTable(
    ['日程', '核心专题', '关键复习任务', '达标自检标准', '建议时长'],
    (plan.days || []).map((d, idx) => [
      d.day || `第 ${idx + 1} 天`,
      d.focus || '',
      d.task || '',
      d.checkpoint || '完成变式自测',
      `${d.minutes || 30} 分钟`,
    ]),
    [0.14, 0.22, 0.34, 0.18, 0.12]
  );

  return composer.finalizeToBlob('知学工作台 · 复习巩固计划表');
}

export function buildCheatsheetPdfBlob(cs: CheatsheetData): Blob {
  const composer = new A4CanvasComposer();
  composer.drawParagraph('学科核心公式、定理与反例避坑速查表', { fontPt: 9.2, bold: true, color: '#3b4f7d', gapAfterPt: 2 });
  composer.drawParagraph(cs.title || '学科重点速查表', { fontPt: 18, bold: true, serif: true, gapAfterPt: 2 });
  if (cs.subtitle) {
    composer.drawParagraph(cs.subtitle, { fontPt: 9.8, color: '#475569', gapAfterPt: 4 });
  }
  composer.drawRule('#3b4f7d', 1.5, 2, 8);

  for (const sec of cs.sections || []) {
    composer.drawSectionTitle(`${sec.title}${sec.badge ? `  [${sec.badge}]` : ''}`);
    for (const it of sec.items || []) {
      const lines: Array<{ prefix?: string; prefixColor?: string; text: string; muted?: boolean }> = [
        { prefix: `${it.term}：`, text: it.formula_or_rule },
      ];
      if (it.trap_note) {
        lines.push({ prefix: '易错警示：', prefixColor: '#b3002d', text: it.trap_note });
      }
      composer.drawCallout(lines, { bg: '#f8fafc', border: '#e2e8f0', accent: '#3b4f7d' });
    }
  }

  return composer.finalizeToBlob(cs.title || '学科重点速查表');
}

export function buildWhiteboardLecturePdfBlob(
  courseTitle: string,
  subject: string,
  lecture: CourseLecture
): Blob {
  const composer = new A4CanvasComposer();
  composer.drawParagraph(`${courseTitle} · ${subject} · 课堂互动板书讲义`, {
    fontPt: 9.2,
    bold: true,
    color: '#3b4f7d',
    gapAfterPt: 2,
  });
  composer.drawParagraph(lecture.title, { fontPt: 18, bold: true, serif: true, gapAfterPt: 2 });
  if (lecture.summary) {
    composer.drawParagraph(lecture.summary, { fontPt: 9.8, color: '#475569', gapAfterPt: 4 });
  }
  composer.drawRule('#3b4f7d', 1.5, 2, 8);

  const pages = lecture.board_pages || [];
  pages.forEach((pg, pi) => {
    if (pages.length > 1) {
      composer.drawSectionTitle(`第 ${pi + 1} 幕：${pg.roadmap_title || '核心推演'}`);
    }
    (pg.blocks || []).forEach((blk: BoardBlock) => {
      const lines: Array<{ prefix?: string; prefixColor?: string; text: string; muted?: boolean }> = [
        { prefix: `【${blk.heading}】`, text: '' },
        ...(blk.lines || []).map((ln) => ({ text: `• ${ln}` })),
      ];
      if (blk.highlight_note) {
        lines.push({ prefix: '课堂点拨：', prefixColor: '#b45309', text: blk.highlight_note });
      }
      composer.drawCallout(lines, {
        bg: blk.block_type === 'trap' ? '#fdf5f4' : '#f8fafc',
        border: '#e2e8f0',
        accent: blk.block_type === 'trap' ? '#b3002d' : '#3b4f7d',
      });
    });
  });

  if (lecture.quiz_items?.length) {
    composer.drawSectionTitle('随堂巩固检验');
    lecture.quiz_items.forEach((q, qi) => {
      composer.drawParagraph(`${qi + 1}. ${q.question}`, { fontPt: 10.1, bold: true, gapAfterPt: 2 });
      (q.options || []).forEach((opt) =>
        composer.drawParagraph(opt, { fontPt: 9.6, indentPx: composer.px(10), gapAfterPt: 1.5 })
      );
      composer.drawCallout(
        [
          { prefix: '参考答案：', prefixColor: '#166534', text: q.answer },
          { prefix: '解析：', prefixColor: '#3b4f7d', text: q.explanation },
        ],
        { bg: '#f2fbf6', accent: '#166534' }
      );
    });
  }

  return composer.finalizeToBlob(`${courseTitle} · 板书讲义`);
}

export function buildCoursePackagePdfBlob(course: CourseRecord): Blob {
  const composer = new A4CanvasComposer();
  composer.drawParagraph(`${course.subject} · ${course.grade_level} · 整课教学大纲、板书与速查讲义`, {
    fontPt: 9.2,
    bold: true,
    color: '#3b4f7d',
    gapAfterPt: 2,
  });
  composer.drawParagraph(course.title, { fontPt: 18.5, bold: true, serif: true, gapAfterPt: 3 });
  if (course.description) {
    composer.drawParagraph(course.description, { fontPt: 9.8, color: '#475569', gapAfterPt: 4 });
  }
  composer.drawRule('#3b4f7d', 1.6, 2, 10);

  for (const u of course.units || []) {
    composer.drawSectionTitle(`第 ${u.unit_index} 单元：${u.title}`);
    if (u.summary) {
      composer.drawParagraph(u.summary, { fontPt: 9.6, color: '#475569', gapAfterPt: 4 });
    }
    for (const lec of u.lectures || []) {
      composer.drawParagraph(`讲次：${lec.title}（${lec.duration_min || 15} 分钟）`, {
        fontPt: 11,
        bold: true,
        gapAfterPt: 3,
      });
      for (const pg of lec.board_pages || []) {
        for (const blk of pg.blocks || []) {
          const items: Array<{ prefix?: string; prefixColor?: string; text: string }> = [
            { prefix: `${blk.heading}：`, text: (blk.lines || []).join(' ； ') },
          ];
          if (blk.highlight_note) {
            items.push({ prefix: '提示：', prefixColor: '#b45309', text: blk.highlight_note });
          }
          composer.drawCallout(items, { bg: '#f8fafc', border: '#e2e8f0', accent: '#3b4f7d' });
        }
      }
    }
  }

  if (course.cheatsheet?.sections?.length) {
    composer.addPage();
    composer.drawParagraph(`${course.title} · 配套核心速查表`, { fontPt: 15.5, bold: true, serif: true, gapAfterPt: 4 });
    composer.drawRule('#3b4f7d', 1.3, 2, 8);
    for (const sec of course.cheatsheet.sections) {
      composer.drawSectionTitle(sec.title);
      for (const it of sec.items || []) {
        const rows: Array<{ prefix?: string; prefixColor?: string; text: string }> = [
          { prefix: `${it.term}：`, text: it.formula_or_rule },
        ];
        if (it.trap_note) rows.push({ prefix: '易错提醒：', prefixColor: '#b3002d', text: it.trap_note });
        composer.drawCallout(rows, { bg: '#f8fafc', border: '#e2e8f0', accent: '#3b4f7d' });
      }
    }
  }

  return composer.finalizeToBlob(course.title);
}

export function buildMarkdownDocumentPdfBlob(title: string, subtitle: string, markdownText: string): Blob {
  const composer = new A4CanvasComposer();
  composer.drawParagraph(subtitle || '知学工作台 · 标准排版文档', {
    fontPt: 9.2,
    bold: true,
    color: '#3b4f7d',
    gapAfterPt: 2,
  });
  composer.drawParagraph(title, { fontPt: 18, bold: true, serif: true, gapAfterPt: 3 });
  composer.drawRule('#3b4f7d', 1.5, 2, 10);

  for (const rawLine of String(markdownText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('# ')) continue;
    if (line.startsWith('## ')) {
      composer.drawSectionTitle(line.slice(3));
    } else if (line.startsWith('### ') || line.startsWith('#### ')) {
      composer.drawParagraph(line.replace(/^#+\s*/, ''), { fontPt: 11, bold: true, gapAfterPt: 3 });
    } else if (line.startsWith('> ')) {
      composer.drawCallout([{ text: line.slice(2) }], { bg: '#fef8ec', accent: '#b45309' });
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      composer.drawParagraph(`• ${line.slice(2)}`, { fontPt: 9.9, indentPx: composer.px(8), gapAfterPt: 2.5 });
    } else {
      composer.drawParagraph(line, { fontPt: 10.1, gapAfterPt: 4 });
    }
  }

  return composer.finalizeToBlob(title);
}

/* ============================================================================
   4. KNOWLEDGE MINDMAP DIAGRAM + STRUCTURED OUTLINE PDF & TUTOR SOLUTION PDF
   ============================================================================ */

const MINDMAP_PDF_PALETTE: Record<string, { fill: string; stroke: string; text: string; label: string }> = {
  root: { fill: '#3B4F7D', stroke: '#2E3F66', text: '#FFFFFF', label: '中心命题' },
  principle: { fill: '#E8EEF9', stroke: '#3B4F7D', text: '#181A1F', label: '核心原理' },
  intuition: { fill: '#FFFFFF', stroke: '#3B4F7D', text: '#181A1F', label: '直观模型' },
  socratic: { fill: '#F1F3F6', stroke: '#4B5563', text: '#181A1F', label: '推演阶梯' },
  pitfall: { fill: '#FAECE9', stroke: '#B43B2A', text: '#7F1D1D', label: '反例警示' },
  interdisciplinary: { fill: '#FEF5E7', stroke: '#9A5B13', text: '#7C2D12', label: '跨学科关联' },
};

function drawFallbackMindMapCanvas(
  ctx: CanvasRenderingContext2D,
  wPx: number,
  hPx: number,
  title: string,
  subject: string,
  graph: MindMapGraph
): void {
  ctx.fillStyle = '#FDFCF9';
  ctx.fillRect(0, 0, wPx, hPx);

  // Header strip
  ctx.fillStyle = '#3B4F7D';
  ctx.fillRect(0, 0, wPx, 10);
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillStyle = '#3B4F7D';
  ctx.fillText(`${cleanMathForPdf(subject || '学科专题')} · 知识结构与跨分支导图`, 72, 62);
  ctx.font = `700 38px ${FONT_SERIF}`;
  ctx.fillStyle = '#181A1F';
  ctx.fillText(cleanMathForPdf(title || graph.title || '知识结构导图'), 72, 112);

  const nodes = (graph.nodes || []).map((n) => ({ ...n }));
  if (nodes.length === 0) return;

  const byId = new Map<string, MindMapNode>();
  nodes.forEach((n) => byId.set(n.id, n));
  const root = nodes.find((n) => !n.parent_id || !byId.has(n.parent_id)) || nodes[0];
  const children = new Map<string, MindMapNode[]>();
  nodes.forEach((n) => children.set(n.id, []));
  nodes.forEach((n) => {
    if (n.parent_id && n.id !== root.id) children.get(n.parent_id)?.push(n);
  });

  const weight = (nid: string, d = 0): number => {
    if (d > 5) return 1;
    const ch = children.get(nid) || [];
    return ch.length ? ch.reduce((a, c) => a + weight(c.id, d + 1), 0) : 1;
  };

  const hasCoords = nodes.every((n) => typeof n.x === 'number' && typeof n.y === 'number');
  if (!hasCoords) {
    const topCh = children.get(root.id) || [];
    const leftBr = topCh.filter((_, i) => i % 2 === 1);
    const rightBr = topCh.filter((_, i) => i % 2 === 0);
    const rowGap = 74;
    const xStep = 250;
    const centerY = 520;
    root.x = 960;
    root.y = centerY;
    const place = (brs: MindMapNode[], dir: number) => {
      const sumW = Math.max(1, brs.reduce((a, b) => a + weight(b.id), 0));
      let cur = centerY - (sumW * rowGap) / 2 + rowGap / 2;
      const walk = (nd: MindMapNode, lvl: number, topY: number): number => {
        const sp = weight(nd.id) * rowGap;
        nd.x = 960 + dir * lvl * xStep;
        nd.y = topY + sp / 2 - rowGap / 2;
        let cy = topY;
        for (const c of children.get(nd.id) || []) cy = walk(c, lvl + 1, cy);
        return topY + sp;
      };
      for (const b of brs) cur = walk(b, 1, cur);
    };
    place(rightBr, 1);
    place(leftBr, -1);
  }

  // Fit bounding box into [80..1840] x [150..1010]
  const xs = nodes.map((n) => n.x ?? 540);
  const ys = nodes.map((n) => n.y ?? 300);
  const minX = Math.min(...xs) - 130;
  const maxX = Math.max(...xs) + 130;
  const minY = Math.min(...ys) - 60;
  const maxY = Math.max(...ys) + 60;
  const spanX = Math.max(400, maxX - minX);
  const spanY = Math.max(300, maxY - minY);
  const scale = Math.min(1720 / spanX, 830 / spanY, 1.35);
  const tx = (x: number) => 960 + (x - (minX + maxX) / 2) * scale;
  const ty = (y: number) => 585 + (y - (minY + maxY) / 2) * scale;

  // Draw parent-child Bezier edges
  ctx.lineWidth = 2.4;
  for (const n of nodes) {
    if (!n.parent_id) continue;
    const p = byId.get(n.parent_id);
    if (!p) continue;
    const x1 = tx(p.x ?? 540);
    const y1 = ty(p.y ?? 300);
    const x2 = tx(n.x ?? 540);
    const y2 = ty(n.y ?? 300);
    const mx = (x1 + x2) / 2;
    const pal = MINDMAP_PDF_PALETTE[n.category] || MINDMAP_PDF_PALETTE.principle;
    ctx.strokeStyle = pal.stroke;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(mx, y1, mx, y2, x2, y2);
    ctx.stroke();
  }

  // Draw cross-links
  if (graph.cross_links?.length) {
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = '#B43B2A';
    ctx.lineWidth = 2;
    for (const lk of graph.cross_links) {
      const s = byId.get(lk.source);
      const t = byId.get(lk.target);
      if (!s || !t) continue;
      const x1 = tx(s.x ?? 540);
      const y1 = ty(s.y ?? 300);
      const x2 = tx(t.x ?? 540);
      const y2 = ty(t.y ?? 300);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 48, x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw node cards
  for (const n of nodes) {
    const cx = tx(n.x ?? 540);
    const cy = ty(n.y ?? 300);
    const pal = MINDMAP_PDF_PALETTE[n.category] || MINDMAP_PDF_PALETTE.principle;
    const label = cleanMathForPdf(n.label || '').slice(0, 22);
    const isRoot = n.id === root.id || n.category === 'root';
    ctx.font = `${isRoot ? 700 : 600} ${isRoot ? 21 : 17}px ${FONT_SANS}`;
    const boxW = Math.max(isRoot ? 180 : 140, Math.min(310, ctx.measureText(label).width + 36));
    const boxH = isRoot ? 54 : 42;
    const rx = cx - boxW / 2;
    const ry = cy - boxH / 2;

    ctx.fillStyle = pal.fill;
    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = isRoot ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.roundRect(rx, ry, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.text;
    const tw = ctx.measureText(label).width;
    ctx.fillText(label, cx - tw / 2, cy + (isRoot ? 7 : 6));
  }
}

export async function buildMindMapPdfBlob(
  mapTitle: string,
  subject: string,
  graph: MindMapGraph,
  liveSvgXml?: string
): Promise<Blob> {
  const cleanTitle = mapTitle || graph.title || '知识结构导图';
  const W_PX = 1920;
  const H_PX = 1080;
  const diagCanvas = document.createElement('canvas');
  diagCanvas.width = W_PX;
  diagCanvas.height = H_PX;
  const dctx = diagCanvas.getContext('2d')!;
  dctx.fillStyle = '#FDFCF9';
  dctx.fillRect(0, 0, W_PX, H_PX);

  let renderedLive = false;
  if (liveSvgXml && liveSvgXml.includes('<svg')) {
    try {
      let normalizedSvg = liveSvgXml
        .replace(/var\(--border-strong\)/g, '#D5CEC0')
        .replace(/var\(--border-hairline\)/g, '#E5E0D5')
        .replace(/var\(--bg-elevated\)/g, '#FDFCF9')
        .replace(/var\(--bg-paper\)/g, '#FFFFFF')
        .replace(/var\(--ink-primary\)/g, '#181A1F')
        .replace(/var\(--ink-secondary\)/g, '#475569');
      if (!normalizedSvg.includes('xmlns=')) {
        normalizedSvg = normalizedSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      const img = await loadSvgImage(normalizedSvg);
      dctx.fillStyle = '#3B4F7D';
      dctx.fillRect(0, 0, W_PX, 10);
      dctx.font = `700 22px ${FONT_SANS}`;
      dctx.fillStyle = '#3B4F7D';
      dctx.fillText(`${cleanMathForPdf(subject || '学科专题')} · 知识结构全景导图`, 64, 52);
      dctx.font = `700 34px ${FONT_SERIF}`;
      dctx.fillStyle = '#181A1F';
      dctx.fillText(cleanMathForPdf(cleanTitle), 64, 96);
      dctx.drawImage(img, 48, 118, W_PX - 96, H_PX - 156);
      renderedLive = true;
    } catch {
      renderedLive = false;
    }
  }

  if (!renderedLive) {
    drawFallbackMindMapCanvas(dctx, W_PX, H_PX, cleanTitle, subject, graph);
  }

  // Page 2+: A4 structured academic outline & cross-branch connections
  const composer = new A4CanvasComposer();
  composer.drawParagraph(`${subject || '综合学科'} · 知识结构导图与分层脉络大纲`, {
    fontPt: 9.2,
    bold: true,
    color: '#3b4f7d',
    gapAfterPt: 2,
  });
  composer.drawParagraph(cleanTitle, { fontPt: 18, bold: true, serif: true, gapAfterPt: 2 });
  composer.drawRule('#3b4f7d', 1.5, 2, 10);

  const nodes = graph.nodes || [];
  const root = nodes.find((n) => n.level === 0 || !n.parent_id) || nodes[0];
  const byParent = new Map<string, MindMapNode[]>();
  const byId = new Map<string, MindMapNode>();
  for (const n of nodes) {
    byId.set(n.id, n);
    if (!n.parent_id || (root && n.id === root.id)) continue;
    const arr = byParent.get(n.parent_id) || [];
    arr.push(n);
    byParent.set(n.parent_id, arr);
  }

  if (root) {
    composer.drawCallout(
      [
        { prefix: '中心命题：', text: root.label },
        ...(root.note ? [{ prefix: '核心主旨：', text: root.note }] : []),
      ],
      { bg: '#f8fafc', border: '#cbd5e1', accent: '#3b4f7d' }
    );

    const topBranches = byParent.get(root.id) || [];
    if (topBranches.length > 0) {
      composer.drawSectionTitle('一、核心分支脉络总览');
      composer.drawTable(
        ['序号', '维度类别', '一级分支主题', '下辖细分节点数'],
        topBranches.map((br, idx) => [
          `分支 ${idx + 1}`,
          MINDMAP_PDF_PALETTE[br.category]?.label || '核心分支',
          `${br.label}${br.note ? `（${br.note}）` : ''}`,
          `${(byParent.get(br.id) || []).length} 项`,
        ]),
        [0.14, 0.18, 0.52, 0.16]
      );

      composer.drawSectionTitle('二、分层知识要点详解');
      topBranches.forEach((br, idx) => {
        const catLabel = MINDMAP_PDF_PALETTE[br.category]?.label || '核心分支';
        composer.drawParagraph(`${idx + 1}. 【${catLabel}】${br.label}${br.note ? ` —— ${br.note}` : ''}`, {
          fontPt: 10.6,
          bold: true,
          gapAfterPt: 3,
        });
        const walk = (pid: string, depth: number) => {
          for (const ch of byParent.get(pid) || []) {
            const prefix = depth === 0 ? '• ' : '◦ ';
            composer.drawParagraph(`${prefix}${ch.label}${ch.note ? `：${ch.note}` : ''}`, {
              fontPt: 9.8,
              indentPx: composer.px(10 + depth * 12),
              gapAfterPt: 2.2,
            });
            if (depth < 4) walk(ch.id, depth + 1);
          }
        };
        walk(br.id, 0);
      });
    }
  }

  if (graph.cross_links?.length) {
    composer.drawSectionTitle('三、跨分支逻辑关联与知识迁移');
    composer.drawTable(
      ['起点概念', '关联目标概念', '逻辑桥接说明'],
      graph.cross_links.map((lk) => [
        byId.get(lk.source)?.label || lk.source,
        byId.get(lk.target)?.label || lk.target,
        lk.label || '跨分支深层印证',
      ]),
      [0.3, 0.3, 0.4]
    );
  }

  const outlinePages = composer.finalizeToPages(`${cleanTitle} · 知识结构导图`, 1);
  const totalPages = 1 + outlinePages.length;
  // Stamp page 1 footer
  dctx.font = `400 18px ${FONT_KAI}`;
  dctx.fillStyle = '#64748b';
  const p1Footer = `${cleanMathForPdf(cleanTitle)} · 知识结构全景图    第 1 页（共 ${totalPages} 页）`;
  dctx.fillText(p1Footer, (W_PX - dctx.measureText(p1Footer).width) / 2, H_PX - 20);

  const page1: PdfJpegPage = {
    jpegBytes: dataUrlToUint8Array(diagCanvas.toDataURL('image/jpeg', 0.93)),
    widthPx: W_PX,
    heightPx: H_PX,
    pageWidthPt: 960,
    pageHeightPt: 540,
  };
  return assembleJpegPagesToPdf([page1, ...outlinePages]);
}

export function buildTutorSolutionPdfBlob(
  question: string,
  subject: string,
  gradeLevel: string,
  solution: TutorSolution
): Blob {
  const composer = new A4CanvasComposer();
  const title = solution.topic_tag || '错题诊断与分步推导讲义';

  composer.drawParagraph(`${subject || '高中数学'} · ${gradeLevel || '高二年级'} · 启发式分步解析与变式巩固讲义`, {
    fontPt: 9.2,
    bold: true,
    color: '#3b4f7d',
    gapAfterPt: 2,
  });
  composer.drawParagraph(title, { fontPt: 18, bold: true, serif: true, gapAfterPt: 2 });
  composer.drawRule('#3b4f7d', 1.6, 2, 10);

  const stemLines: Array<{ prefix?: string; prefixColor?: string; text: string }> = [
    { prefix: '【原题题干】', text: question || title },
  ];
  if (solution.known_conditions?.length) {
    stemLines.push({
      prefix: '【已知条件拆解】',
      text: solution.known_conditions.join(' ； '),
    });
  }
  if (solution.missing_condition_check?.prompt) {
    stemLines.push({
      prefix: '【隐含边界核查】',
      prefixColor: '#b45309',
      text: solution.missing_condition_check.prompt,
    });
  }
  composer.drawCallout(stemLines, { bg: '#f8fafc', border: '#cbd5e1', accent: '#3b4f7d' });

  if (solution.draft_diagnosis?.has_attempt) {
    const diagLines: Array<{ prefix?: string; prefixColor?: string; text: string }> = [];
    if (solution.draft_diagnosis.preserved_steps) {
      diagLines.push({
        prefix: '已做对步骤：',
        prefixColor: '#166534',
        text: solution.draft_diagnosis.preserved_steps,
      });
    }
    if (solution.draft_diagnosis.first_error) {
      diagLines.push({
        prefix: '首错定位：',
        prefixColor: '#b3002d',
        text: solution.draft_diagnosis.first_error,
      });
    }
    if (solution.draft_diagnosis.summary) {
      diagLines.push({
        prefix: '纠偏建议：',
        text: solution.draft_diagnosis.summary,
      });
    }
    if (diagLines.length > 0) {
      composer.drawSectionTitle('草稿批改与首错诊断', '#b3002d');
      composer.drawCallout(diagLines, { bg: '#fdf5f4', border: '#f1c4be', accent: '#b3002d' });
    }
  }

  if (solution.hints?.length) {
    composer.drawSectionTitle('一、三级渐进式启发提示');
    solution.hints.forEach((h, idx) => {
      composer.drawParagraph(`提示 ${h.level || idx + 1}（${h.title}）：${h.content}`, {
        fontPt: 9.9,
        indentPx: composer.px(6),
        gapAfterPt: 3,
      });
    });
  }

  if (solution.steps?.length) {
    composer.drawSectionTitle('二、严谨分步推导与定理依据');
    composer.drawTable(
      ['步骤', '关键环节与推导过程', '定理与性质依据'],
      solution.steps.map((s) => [
        `第 ${s.step} 步`,
        `${s.title}\n${s.derivation}`,
        s.theorem_basis || '等价代数变形',
      ]),
      [0.12, 0.62, 0.26]
    );
  }

  if (solution.final_answer) {
    composer.drawCallout([{ prefix: '【最终结论】', prefixColor: '#166534', text: solution.final_answer }], {
      bg: '#f2fbf6',
      border: '#bbf7d0',
      accent: '#166534',
    });
  }

  if (solution.knowledge_graph) {
    composer.drawSectionTitle('三、知识脉络与高频易错警示');
    const kg = solution.knowledge_graph;
    const kgLines: Array<{ prefix?: string; prefixColor?: string; text: string }> = [];
    if (kg.core_concept) kgLines.push({ prefix: '核心原理：', text: kg.core_concept });
    if (kg.prerequisites?.length) kgLines.push({ prefix: '前置基础：', text: kg.prerequisites.join('、') });
    if (kg.common_traps?.length) {
      kgLines.push({ prefix: '高频易错陷阱：', prefixColor: '#b3002d', text: kg.common_traps.join(' ； ') });
    }
    if (kg.extensions?.length) kgLines.push({ prefix: '拓展迁移：', text: kg.extensions.join(' ； ') });
    if (kgLines.length) {
      composer.drawCallout(kgLines, { bg: '#f8fafc', border: '#e2e8f0', accent: '#3b4f7d' });
    }
  }

  if (solution.variants?.length) {
    composer.drawSectionTitle('四、分层变式巩固练习（附答案与解析）');
    solution.variants.forEach((v, idx) => {
      composer.drawParagraph(`${idx + 1}. 【${v.tier}】${v.question}`, { fontPt: 10.1, bold: true, gapAfterPt: 2.5 });
      (v.options || []).forEach((opt) =>
        composer.drawParagraph(opt, { fontPt: 9.6, indentPx: composer.px(10), gapAfterPt: 1.5 })
      );
      composer.drawCallout(
        [
          { prefix: '参考答案：', prefixColor: '#b3002d', text: v.answer },
          { prefix: '变式解析：', text: v.explanation },
        ],
        { bg: '#fdf5f4', border: '#f1c4be', accent: '#b3002d' }
      );
    });
  }

  return composer.finalizeToBlob(`${subject || '学科'} · 分步答疑解析讲义`);
}
