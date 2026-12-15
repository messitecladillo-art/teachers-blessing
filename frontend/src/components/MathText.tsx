import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
  inline?: boolean;
  highlightQuery?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightEscapedLine(line: string, highlightRe: RegExp | null): string {
  if (!highlightRe || !line) return escapeHtml(line);
  highlightRe.lastIndex = 0;
  const parts: string[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = highlightRe.exec(line)) !== null) {
    if (m[0].length === 0) {
      highlightRe.lastIndex += 1;
      continue;
    }
    if (m.index > last) {
      parts.push(escapeHtml(line.slice(last, m.index)));
    }
    parts.push(`<mark class="hk-search-mark">${escapeHtml(m[0])}</mark>`);
    last = m.index + m[0].length;
  }
  if (last < line.length) {
    parts.push(escapeHtml(line.slice(last)));
  }
  return parts.join('');
}

function formatTextWithLinesAndMarks(raw: string, highlightRe: RegExp | null): string {
  return raw
    .split('\n')
    .map((ln) => highlightEscapedLine(ln, highlightRe))
    .join('<br/>');
}

function formatPlainSegment(raw: string, highlightRe: RegExp | null = null): string {
  const unescaped = raw.replace(/\\\$/g, '$');
  const boldRe = /\*\*([^*\n]+?)\*\*/g;
  const out: string[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = boldRe.exec(unescaped)) !== null) {
    if (m.index > lastIdx) {
      out.push(formatTextWithLinesAndMarks(unescaped.slice(lastIdx, m.index), highlightRe));
    }
    out.push(`<strong>${highlightEscapedLine(m[1], highlightRe)}</strong>`);
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < unescaped.length) {
    out.push(formatTextWithLinesAndMarks(unescaped.slice(lastIdx), highlightRe));
  }
  return out.join('');
}

/**
 * Normalizes mathematical formulas according to scholarly typesetting habits
 * (upright differential operator d, slanted Chinese inequalities ⩽/⩾, varnothing ∅,
 * and upright multi-letter probability / linear-algebra operators).
 */
export function normalizeMathTypography(rawTex: string): string {
  if (!rawTex) return rawTex;
  let s = rawTex;
  // Slanted inequality convention & varnothing
  s = s
    .replace(/\\leq(?![a-zA-Z])/g, '\\leqslant')
    .replace(/\\geq(?![a-zA-Z])/g, '\\geqslant')
    .replace(/\\le(?![a-zA-Z])/g, '\\leqslant')
    .replace(/\\ge(?![a-zA-Z])/g, '\\geqslant')
    .replace(/\\emptyset(?![a-zA-Z])/g, '\\varnothing');
  // Upright differential operator in Leibniz derivatives \frac{d}{dx}, \frac{d^2 y}{dx^2}
  s = s.replace(
    /\\frac\{\s*d(\^[0-9]+)?(\s*[a-zA-Z])?\s*\}\{\s*d([a-zA-Z])(\^[0-9]+)?\s*\}/g,
    (_m, p1, fn, v, p2) => `\\frac{\\mathrm{d}${p1 || ''}${fn || ''}}{\\mathrm{d}${v}${p2 || ''}}`
  );
  // Upright differential in integrals \int ... dx
  if (/\\(?:i{1,3}|o)?int\b/.test(s)) {
    s = s.replace(/(\\(?:i{1,3}|o)?int[\s\S]*?)(?<![\\a-zA-Z])(?:\s*|\\,)d([xyztuvsrθφω])\b/g, '$1\\,\\mathrm{d}$2');
  }
  // Upright multi-letter statistical & matrix operators when written bare before ( or {
  s = s.replace(
    /(?<![\\a-zA-Z])(Var|Cov|Corr|Bias|MSE|KL|rank|diag|supp)\s*(?=\(|\{|\[)/g,
    '\\operatorname{$1}'
  );
  s = s.replace(/(?<![\\a-zA-Z])(argmax|argmin)(?![a-zA-Z])/g, '\\operatorname*{$1}');
  return s;
}

/**
 * Splits text into math tokens ($$...$$, \[...\], \(...\), and unescaped $...$) and plain text tokens
 * so HTML line breaks, bold rules, and search highlights never corrupt KaTeX inline <svg><path d="..."/></svg> geometry.
 */
const renderCache = new Map<string, string>();

function cacheHtml(key: string, value: string) {
  if (renderCache.size >= 500) renderCache.delete(renderCache.keys().next().value!);
  renderCache.set(key, value);
  return value;
}

export const MathText = React.memo(function MathText({
  text,
  className = '',
  inline = false,
  highlightQuery = '',
}: MathTextProps) {
  const html = useMemo(() => {
    if (!text) return '';
    const input = String(text);
    const trimmedQuery = highlightQuery.trim();
    const key = JSON.stringify([input, inline, trimmedQuery]);
    const cached = renderCache.get(key);
    if (cached !== undefined) return cached;
    const highlightRe = trimmedQuery ? new RegExp(escapeRegExp(trimmedQuery), 'gi') : null;
    const tokenRe =
      /((?<!\\)\$\$[\s\S]+?(?<!\\)\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?:\\.|[^\\\n$])+?(?<!\\)\$)/g;
    const out: string[] = [];
    let lastIdx = 0;
    let m: RegExpExecArray | null;

    while ((m = tokenRe.exec(input)) !== null) {
      if (m.index > lastIdx) {
        out.push(formatPlainSegment(input.slice(lastIdx, m.index), highlightRe));
      }
      const rawTok = m[0];
      const isDisplay = rawTok.startsWith('$$') || rawTok.startsWith('\\[');
      const isParenOrBracket =
        rawTok.startsWith('$$') || rawTok.startsWith('\\[') || rawTok.startsWith('\\(');
      const formulaKey = (inline ? 'inline:' : 'block:') + rawTok;
      const tex = isParenOrBracket ? rawTok.slice(2, -2) : rawTok.slice(1, -1);
      let punctuation = 0;
      try {
        // Reuse complete formulas when only the trailing streamed text changes.
        const rendered = renderCache.get(formulaKey) ?? cacheHtml(formulaKey,
          katex.renderToString(normalizeMathTypography(tex), {
            displayMode: isDisplay && !inline,
            throwOnError: false,
          }));
        out.push(
          isDisplay && !inline
            ? `<div class="katex-block-wrap" style="margin:6px 0;overflow-x:auto;">${rendered}</div>`
            : (() => {
                const next = input[m!.index + rawTok.length] || '';
                if (/^[，。、；：！？）】》”’,.;:)\]]$/.test(next)) {
                  punctuation = 1;
                  return '<span class="math-punctuation" style="white-space:nowrap">' + rendered + escapeHtml(next) + '</span>';
                }
                return rendered;
              })()
        );
      } catch {
        out.push(`<code>${formatPlainSegment(tex, highlightRe)}</code>`);
      }
      lastIdx = m.index + rawTok.length + punctuation;
      tokenRe.lastIndex = lastIdx;
    }

    if (lastIdx < input.length) {
      out.push(formatPlainSegment(input.slice(lastIdx), highlightRe));
    }
    return cacheHtml(key, out.join(''));
  }, [text, inline, highlightQuery]);

  const Tag = inline ? 'span' : 'div';
  return (
    <Tag
      className={`math-text ${className}`.trim()}
      style={inline ? { color: 'inherit' } : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
