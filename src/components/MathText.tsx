import katex from 'katex';
import React from 'react';

interface MathTextProps {
  text: string;
  className?: string;
  inline?: boolean;
}

const LATEX_ENV_NAMES =
  'bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|cases|aligned|align\\*|align|equation\\*|equation|gather\\*|gather|array';

const BARE_LATEX_COMMAND_RE =
  /\\(?:d?frac|cfrac|sqrt|sum|int|iint|oint|prod|lim|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|varsigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|cdot|times|div|pm|mp|neq|ne|leq|le|geq|ge|approx|equiv|sim|simeq|propto|infty|to|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|partial|nabla|forall|exists|in|notin|subset|subseteq|cup|cap|perp|parallel|angle|degree|circ|ldots|cdots|dots|dot|ddot|hat|bar|vec|tilde|overline|underline|text|mathrm|mathbf|mathbb|mathcal|left|right|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|exp|det|max|min|sup|inf)\b/;

/**
 * Finds the matching closing delimiter index starting from `openIndex`.
 */
function findMatchingDelim(
  input: string,
  openIndex: number,
  openChar: string,
  closeChar: string,
): number {
  let depth = 0;
  for (let i = openIndex; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Splits a comma-separated argument string at top-level commas (ignoring nested parens/braces/brackets).
 */
function splitTopLevelArgs(input: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '(' || ch === '{' || ch === '[') depth += 1;
    else if (ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      args.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  args.push(input.slice(start).trim());
  return args;
}

/**
 * Restores LaTeX commands corrupted by unescaped JSON control characters (e.g., `\frac` parsed as `\f` + `rac`).
 */
function repairControlCharLatex(raw: string): string {
  return raw
    .replace(/\u000c(rac|lat|orall|rown|box)/g, '\\f$1')
    .replace(/\u000c/g, '')
    .replace(
      /\u0008(eta|egin|ar|ox|inom|old|f|matrix|igl|igr|ig|ackslash|ullet|ot)/g,
      '\\b$1',
    )
    .replace(/\u0008/g, '')
    .replace(/\u0009(ext|heta|imes|au|o|an|anh|ilde|riangle|op|herefore)/g, '\\t$1')
    .replace(/\u000d(ight|ho|angle|floor|ceil|dots|m)/g, '\\r$1')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '');
}

/**
 * Converts pseudo-code / computer-style math like `(frac, a, b)`, `[frac, a, b]`, `frac(a, b)`, and `sqrt(x)`
 * into proper LaTeX `\frac{a}{b}` and `\sqrt{x}` so KaTeX renders textbook-style typography.
 */
function repairComputerMathSyntax(raw: string): string {
  let out = raw;

  // Handle nested (frac, num, den) or [frac, num, den] or frac(num, den) / dfrac(num, den) / cfrac(num, den)
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;

    // 1. (frac, a, b) or [frac, a, b]
    const prefixPatterns: Array<[RegExp, string, string]> = [
      [/\(\s*\\?d?c?frac\s*,/i, '(', ')'],
      [/\[\s*\\?d?c?frac\s*,/i, '[', ']'],
    ];
    for (const [re, openCh, closeCh] of prefixPatterns) {
      let result = '';
      let cursor = 0;
      while (cursor < out.length) {
        const sub = out.slice(cursor);
        const match = re.exec(sub);
        if (!match) {
          result += sub;
          break;
        }
        const absStart = cursor + match.index;
        const absEnd = findMatchingDelim(out, absStart, openCh, closeCh);
        if (absEnd === -1) {
          result += sub;
          break;
        }
        const inner = out.slice(absStart + match[0].length, absEnd);
        const args = splitTopLevelArgs(inner);
        if (args.length === 2 && args[0] && args[1]) {
          result += out.slice(cursor, absStart) + `\\frac{${args[0]}}{${args[1]}}`;
          cursor = absEnd + 1;
          changed = true;
        } else {
          result += out.slice(cursor, absStart + match[0].length);
          cursor = absStart + match[0].length;
        }
      }
      out = result;
    }

    // 2. frac(a, b), dfrac(a, b), cfrac(a, b)
    {
      const funcFracRe = /(?<![a-zA-Z])\\?(?:d|c)?frac\s*\(/i;
      let result = '';
      let cursor = 0;
      while (cursor < out.length) {
        const sub = out.slice(cursor);
        const match = funcFracRe.exec(sub);
        if (!match) {
          result += sub;
          break;
        }
        const absStart = cursor + match.index;
        const openParen = absStart + match[0].length - 1;
        const absEnd = findMatchingDelim(out, openParen, '(', ')');
        if (absEnd === -1) {
          result += sub;
          break;
        }
        const inner = out.slice(openParen + 1, absEnd);
        const args = splitTopLevelArgs(inner);
        if (args.length === 2 && args[0] && args[1]) {
          result += out.slice(cursor, absStart) + `\\frac{${args[0]}}{${args[1]}}`;
          cursor = absEnd + 1;
          changed = true;
        } else {
          result += out.slice(cursor, openParen + 1);
          cursor = openParen + 1;
        }
      }
      out = result;
    }

    // 3. sqrt(x) -> \sqrt{x}
    {
      const funcSqrtRe = /(?<![a-zA-Z])\\?sqrt\s*\(/i;
      let result = '';
      let cursor = 0;
      while (cursor < out.length) {
        const sub = out.slice(cursor);
        const match = funcSqrtRe.exec(sub);
        if (!match) {
          result += sub;
          break;
        }
        const absStart = cursor + match.index;
        const openParen = absStart + match[0].length - 1;
        const absEnd = findMatchingDelim(out, openParen, '(', ')');
        if (absEnd === -1) {
          result += sub;
          break;
        }
        const inner = out.slice(openParen + 1, absEnd).trim();
        if (inner) {
          result += out.slice(cursor, absStart) + `\\sqrt{${inner}}`;
          cursor = absEnd + 1;
          changed = true;
        } else {
          result += out.slice(cursor, openParen + 1);
          cursor = openParen + 1;
        }
      }
      out = result;
    }

    // 4. Bare frac{a}{b} / dfrac{a}{b} / cfrac{a}{b} / sqrt{x} without leading backslash
    const beforeBare = out;
    out = out
      .replace(/(^|[^\\a-zA-Z])(d?c?frac)\s*\{/g, '$1\\$2{')
      .replace(/(^|[^\\a-zA-Z])(sqrt)\s*\{/g, '$1\\$2{')
      .replace(/(^|[^\\a-zA-Z])(sqrt)\s*\[/g, '$1\\$2[');
    if (out !== beforeBare) changed = true;

    if (!changed) break;
  }

  return out;
}

/**
 * Inside a plain-text segment (outside `$...$` and `$$...$$`), wrap bare LaTeX
 * environments and expressions like `\frac{a}{b}`, `\sqrt{x}`, or `\Omega` in `$` delimiters.
 */
function wrapBareLatexInPlainText(segment: string): string {
  // First convert backtick-wrapped math snippets like `\frac{V}{R}` or `I = \frac{V}{R}`
  let out = segment.replace(/`([^`\n]+)`/g, (full, inner: string) => {
    const repaired = repairComputerMathSyntax(inner.trim());
    if (repaired.startsWith('$') && repaired.endsWith('$')) return repaired;
    if (BARE_LATEX_COMMAND_RE.test(repaired)) {
      return `$${repaired}$`;
    }
    return full;
  });

  // Wrap bare \begin{env}...\end{env} blocks in $$...$$
  const envRe = new RegExp(`(\\\\begin\\{(${LATEX_ENV_NAMES})\\}[\\s\\S]*?\\\\end\\{\\2\\})`, 'g');
  out = out.replace(envRe, (m) => `\n$$${m}$$\n`);

  // Skip wrapping if we just created $$...$$ blocks; process only non-math parts
  const parts = out.split(/(\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]*?(?<!\s)\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith('$$') && part.endsWith('$$')) return part;
      if (part.startsWith('$') && part.endsWith('$')) return part;

      let p = repairComputerMathSyntax(part);

      // Wrap bare \left ... \right expressions containing math commands before splitting inner \frac/\sqrt
      p = p.replace(
        /\\left\s*([([{|.]|\\\{)([\s\S]*?)\\right\s*([)\]}|.]|\\\})/g,
        (full, openD: string, inner: string, closeD: string) =>
          BARE_LATEX_COMMAND_RE.test(inner) ? `$\\left${openD}${inner}\\right${closeD}$` : full,
      );

      // Wrap balanced \frac{...}{...} and \dfrac{...}{...}
      p = wrapBalancedCommand(p, /\\(?:d|c)?frac\s*\{/, 2);
      // Wrap balanced \sqrt{...} (and optional [n])
      p = wrapBalancedCommand(p, /\\sqrt(?:\s*\[[^\]]*\])?\s*\{/, 1);
      // Wrap balanced \dot{...}, \ddot{...}, \hat{...}, \bar{...}, \vec{...}, \text{...}
      p = wrapBalancedCommand(
        p,
        /\\(?:dot|ddot|hat|bar|vec|tilde|overline|underline|text|mathrm|mathbf|mathbb|mathcal)\s*\{/,
        1,
      );

      // Re-split so already wrapped $...$ aren't double-wrapped
      return p
        .split(/(\$(?!\s)[^$\n]*?(?<!\s)\$)/g)
        .map((sub) => {
          if (sub.startsWith('$') && sub.endsWith('$')) return sub;
          // Wrap standalone LaTeX commands like \Omega, \alpha, \times, \leq, \geq, \pm, \approx, \cdot
          return sub
            .replace(/\\(?:left|right)(?![a-zA-Z])\s*/g, '')
            .replace(
              /\\(?:alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|varsigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|cdot|times|div|pm|mp|neq|ne|leq|le|geq|ge|approx|equiv|sim|simeq|propto|infty|to|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|partial|nabla|forall|exists|in|notin|subset|subseteq|cup|cap|perp|parallel|angle|circ|ldots|cdots|dots)(?![a-zA-Z])/g,
              (cmd) => `$${cmd}$`,
            );
        })
        .join('');
    })
    .join('');
}

function wrapBalancedCommand(input: string, cmdStartRe: RegExp, braceArgCount: number): string {
  const parts = input.split(/(\$(?!\s)[^$\n]*?(?<!\s)\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith('$') && part.endsWith('$')) return part;
      let result = '';
      let cursor = 0;
      while (cursor < part.length) {
        const sub = part.slice(cursor);
        const match = cmdStartRe.exec(sub);
        if (!match) {
          result += sub;
          break;
        }
        const absStart = cursor + match.index;
        let scan = absStart + match[0].length - 1; // points at first '{'
        let valid = true;
        for (let a = 0; a < braceArgCount; a++) {
          while (scan < part.length && /\s/.test(part[scan])) scan += 1;
          if (part[scan] !== '{') {
            valid = false;
            break;
          }
          const closeIdx = findMatchingDelim(part, scan, '{', '}');
          if (closeIdx === -1) {
            valid = false;
            break;
          }
          scan = closeIdx + 1;
        }
        if (valid) {
          result += part.slice(cursor, absStart) + `$${part.slice(absStart, scan)}$`;
          cursor = scan;
        } else {
          result += part.slice(cursor, absStart + match[0].length);
          cursor = absStart + match[0].length;
        }
      }
      return result;
    })
    .join('');
}

/**
 * Normalizes AI-generated math text into consistent KaTeX delimiters (`$$...$$` / `$...$`)
 * and repairs common computer-language or JSON-escaped LaTeX glitches.
 */
export function normalizeMathText(raw: string): string {
  if (!raw) return '';
  let text = repairControlCharLatex(raw);

  // Convert standard LaTeX delimiters \[ ... \] and \( ... \) into $$ ... $$ and $ ... $
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr: string) => `$$${expr.trim()}$$`);
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr: string) => `$${expr.trim()}$`);

  // Process inside and outside existing math delimiters separately (avoid matching currency like "$5 and $10")
  const tokens = text.split(/(\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]*?(?<!\s)\$)/g);
  return tokens
    .map((tok) => {
      if (tok.startsWith('$$') && tok.endsWith('$$') && tok.length > 4) {
        const inner = repairComputerMathSyntax(tok.slice(2, -2).trim());
        return `$$${inner}$$`;
      }
      if (tok.startsWith('$') && tok.endsWith('$') && tok.length > 2) {
        const inner = repairComputerMathSyntax(tok.slice(1, -1).trim());
        return `$${inner}$`;
      }
      return wrapBareLatexInPlainText(tok);
    })
    .join('');
}

/**
 * Converts LaTeX expressions to clean readable Unicode text for native elements
 * like `<select><option>` where HTML/KaTeX cannot be rendered.
 */
export function toPlainUnicodeMath(raw: string): string {
  let s = normalizeMathText(raw || '');
  s = s.replace(/\$\$/g, '').replace(/\$(?!\s)([^$\n]*?)(?<!\s)\$/g, '$1');
  s = s.replace(/\\text\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\mathrm\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\mathbf\{([^{}]*)\}/g, '$1');
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\\(?:d|c)?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
    s = s.replace(/\\sqrt\{([^{}]*)\}/g, '√($1)');
  }
  const symbolMap: Record<string, string> = {
    '\\alpha': 'α',
    '\\beta': 'β',
    '\\gamma': 'γ',
    '\\delta': 'δ',
    '\\epsilon': 'ε',
    '\\varepsilon': 'ε',
    '\\theta': 'θ',
    '\\lambda': 'λ',
    '\\mu': 'μ',
    '\\pi': 'π',
    '\\rho': 'ρ',
    '\\sigma': 'σ',
    '\\tau': 'τ',
    '\\phi': 'φ',
    '\\omega': 'ω',
    '\\Omega': 'Ω',
    '\\Delta': 'Δ',
    '\\Sigma': 'Σ',
    '\\Phi': 'Φ',
    '\\times': '×',
    '\\cdot': '·',
    '\\div': '÷',
    '\\pm': '±',
    '\\mp': '∓',
    '\\neq': '≠',
    '\\ne': '≠',
    '\\leq': '≤',
    '\\le': '≤',
    '\\geq': '≥',
    '\\ge': '≥',
    '\\approx': '≈',
    '\\equiv': '≡',
    '\\propto': '∝',
    '\\infty': '∞',
    '\\rightarrow': '→',
    '\\to': '→',
    '\\leftarrow': '←',
    '\\Rightarrow': '⇒',
    '\\partial': '∂',
    '\\nabla': '∇',
    '\\int': '∫',
    '\\sum': '∑',
    '\\left': '',
    '\\right': '',
  };
  for (const [cmd, uni] of Object.entries(symbolMap)) {
    const escaped = cmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp(`${escaped}(?![a-zA-Z])`, 'g'), uni);
  }
  return s.replace(/\{|\}/g, '').replace(/\s{2,}/g, ' ').trim();
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '', inline = false }) => {
  const normalized = normalizeMathText(text || '');

  // Split by block math ($$...$$) and inline math ($...$), avoiding currency "$5 and $10"
  const tokens = normalized.split(/(\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]*?(?<!\s)\$)/g);

  const Wrapper = inline ? 'span' : 'div';
  const wrapperClass = inline
    ? `leading-relaxed ${className}`
    : `space-y-2 leading-relaxed ${className}`;

  return (
    <Wrapper className={wrapperClass}>
      {tokens.map((token, idx) => {
        if (token.startsWith('$$') && token.endsWith('$$') && token.length > 4) {
          const expr = token.slice(2, -2).trim();
          try {
            const html = katex.renderToString(expr, {
              displayMode: true,
              throwOnError: false,
              strict: false,
              trust: false,
            });
            return (
              <span
                key={idx}
                className={
                  inline
                    ? 'mx-1 inline-block align-middle'
                    : 'my-3 block overflow-x-auto rounded-2xl border border-[#E8E2D7] bg-[#FBF9F5] px-5 py-4 text-center dark:border-[#343242] dark:bg-[#1C1B24]'
                }
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          } catch {
            return (
              <span key={idx} className="italic text-[#3A423C] dark:text-[#D5D1C8]">
                {toPlainUnicodeMath(expr)}
              </span>
            );
          }
        }

        if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
          const expr = token.slice(1, -1).trim();
          try {
            const html = katex.renderToString(expr, {
              displayMode: false,
              throwOnError: false,
              strict: false,
              trust: false,
            });
            return (
              <span
                key={idx}
                className="inline-block align-middle"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          } catch {
            return (
              <span key={idx} className="italic text-[#3A423C] dark:text-[#D5D1C8]">
                {toPlainUnicodeMath(expr)}
              </span>
            );
          }
        }

        return <InlineFormattedText key={idx} text={token} />;
      })}
    </Wrapper>
  );
};

const InlineFormattedText: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, lineIdx) => {
        const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <React.Fragment key={lineIdx}>
            {parts.map((part, pIdx) => {
              if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                return (
                  <strong key={pIdx} className="font-semibold text-[#2B2733] dark:text-[#F4F1EB]">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
                return (
                  <code
                    key={pIdx}
                    className="rounded-md bg-[#F1EDE4] px-1.5 py-0.5 font-mono text-[0.875em] text-[#2F8F74] dark:bg-[#292834] dark:text-[#5CC9A7]"
                  >
                    {part.slice(1, -1)}
                  </code>
                );
              }
              return <React.Fragment key={pIdx}>{part}</React.Fragment>;
            })}
            {lineIdx < lines.length - 1 && <br />}
          </React.Fragment>
        );
      })}
    </>
  );
};
