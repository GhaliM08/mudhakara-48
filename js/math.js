// Lightweight Unicode/ASCII math -> LaTeX converter + KaTeX renderer.
// Safely renders inline ($...$) and display (math blocks) equations in LTR.

const SUP_MAP = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', 'ⁿ': 'n', 'ˣ': 'x'
};
const SUB_MAP = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9'
};

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Find matching closing delimiter starting from openIdx. */
function findClose(str, openIdx, openCh = '(', closeCh = ')') {
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === openCh) depth++;
    else if (str[i] === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Find matching opening delimiter scanning backward from closeIdx. */
function findOpen(str, closeIdx, openCh = '(', closeCh = ')') {
  let depth = 0;
  for (let i = closeIdx; i >= 0; i--) {
    if (str[i] === closeCh) depth++;
    else if (str[i] === openCh) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Convert top-level / parenthesized fractions `A / B` into `\frac{A}{B}`. */
function convertFractions(s) {
  let str = s;
  for (let guard = 0; guard < 24; guard++) {
    // Find a '/' that is NOT inside ^{...} or _{...} (so x^{2/3} and \pi/6 in bounds stay compact)
    let slash = -1;
    let braceDepth = 0;
    let inScriptBrace = 0;
    const stack = [];
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '{') {
        const isScript = i > 0 && (str[i - 1] === '^' || str[i - 1] === '_');
        stack.push(isScript);
        if (isScript) inScriptBrace++;
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        if (stack.pop()) inScriptBrace = Math.max(0, inScriptBrace - 1);
      } else if (ch === '/' && inScriptBrace === 0) {
        // Skip units like ft/s or m/s
        const around = str.slice(Math.max(0, i - 3), i + 4);
        if (/\b(?:ft|km|mi|cm)\/s\b/i.test(around)) continue;
        slash = i;
        break;
      }
    }
    if (slash === -1) break;

    // Extract numerator (left of slash)
    let lEnd = slash - 1;
    while (lEnd >= 0 && str[lEnd] === ' ') lEnd--;
    let lStart = lEnd;
    let numRaw = '';
    if (lEnd >= 0 && str[lEnd] === ')') {
      lStart = findOpen(str, lEnd, '(', ')');
      if (lStart === -1) break;
      numRaw = str.slice(lStart + 1, lEnd);
    } else if (lEnd >= 0 && str[lEnd] === ']') {
      lStart = findOpen(str, lEnd, '[', ']');
      if (lStart === -1) break;
      numRaw = str.slice(lStart + 1, lEnd);
    } else {
      // Scan backward over a single algebraic term (letters, digits, ^, _, {}, \, sqrt, trig, etc.)
      let i = lEnd;
      while (i >= 0) {
        if (str[i] === '}') {
          const op = findOpen(str, i, '{', '}');
          if (op === -1) break;
          i = op - 1;
          continue;
        }
        if (str[i] === ')') {
          const op = findOpen(str, i, '(', ')');
          if (op === -1) break;
          i = op - 1;
          continue;
        }
        if (/[A-Za-z0-9._^\\']/.test(str[i])) {
          i--;
          continue;
        }
        break;
      }
      lStart = i + 1;
      // Include a leading unary minus only if at start or after = , ( [
      if (lStart > 0 && str[lStart - 1] === '-' && (lStart === 1 || /[=,([+\s]/.test(str[lStart - 2]))) {
        // Keep minus outside \frac if preceded by space/operator; include only if tight
      }
      numRaw = str.slice(lStart, lEnd + 1);
    }

    // Extract denominator (right of slash)
    let rStart = slash + 1;
    while (rStart < str.length && str[rStart] === ' ') rStart++;
    let rEnd = rStart;
    let denRaw = '';
    if (rStart < str.length && str[rStart] === '(') {
      rEnd = findClose(str, rStart, '(', ')');
      if (rEnd === -1) break;
      denRaw = str.slice(rStart + 1, rEnd);
      // Check if followed by exponent like (x-3)^2
      let after = rEnd + 1;
      if (str[after] === '^') {
        after++;
        if (str[after] === '{') {
          const c = findClose(str, after, '{', '}');
          if (c !== -1) {
            denRaw = `(${denRaw})${str.slice(rEnd + 1, c + 1)}`;
            rEnd = c;
          }
        } else if (after < str.length) {
          denRaw = `(${denRaw})^${str[after]}`;
          rEnd = after;
        }
      }
    } else {
      let i = rStart;
      while (i < str.length) {
        if (str[i] === '{') {
          const cl = findClose(str, i, '{', '}');
          if (cl === -1) break;
          i = cl + 1;
          continue;
        }
        if (str[i] === '(') {
          const cl = findClose(str, i, '(', ')');
          if (cl === -1) break;
          i = cl + 1;
          continue;
        }
        if (/[A-Za-z0-9._^\\']/.test(str[i])) {
          i++;
          continue;
        }
        // Allow `\sin^2 x` or `\cos x` as denominator
        if (str[i] === ' ' && /\\(?:sin|cos|tan|cot|sec|csc)(?:\^\{?[^}\s]+\}?)?$/.test(str.slice(rStart, i))) {
          i++;
          continue;
        }
        break;
      }
      rEnd = i - 1;
      denRaw = str.slice(rStart, rEnd + 1);
    }

    if (!numRaw.trim() || !denRaw.trim()) break;
    str = str.slice(0, lStart) + `\\frac{${numRaw.trim()}}{${denRaw.trim()}}` + str.slice(rEnd + 1);
  }
  return str;
}

/** Convert our Unicode/ASCII math string into clean LaTeX. */
export function toLatex(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';

  // Normalize unicode minus
  s = s.replace(/−/g, '-');

  // Piecewise braces: `{ expr1 for cond1 ; expr2 for cond2 }` -> `\begin{cases} ... \end{cases}`
  s = s.replace(/\{\s*([^;؛{}]+(?:[;؛]\s*[^;؛{}]+)+)\s*\}/g, (match, body) => {
    if (!/\b(?:for|if|when)\b|عندما|[<>≤≥≠=]/.test(body)) return match;
    const rows = body.split(/[;؛]/).map((part) => {
      const p = part.trim();
      const m = p.match(/^(.+?)\s*(?:,\s*)?(?:\b(?:for|if|when)\b|عندما)\s+(.+)$/i);
      if (m) return `${m[1].trim()}, & ${m[2].trim()}`;
      return p;
    });
    return `\\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
  });

  // Greatest integer function [[x]] or ⟦x⟧
  s = s.replace(/\[\[([^\]]+)\]\]/g, '[\\![$1]\\!]');
  s = s.replace(/⟦([^⟧]+)⟧/g, '[\\![$1]\\!]');

  // nth roots: ⁵√(expr), ³√(expr), ∛(expr)
  s = s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)√\(([^)]+)\)/g, (_, n, inner) => {
    const deg = [...n].map((c) => SUP_MAP[c] || c).join('');
    return `\\sqrt[${deg}]{${inner}}`;
  });
  s = s.replace(/∛\(([^)]+)\)/g, '\\sqrt[3]{$1}');
  s = s.replace(/∛([A-Za-z0-9]+)/g, '\\sqrt[3]{$1}');

  // Square roots with balanced parens: √(...)
  for (let guard = 0; guard < 12; guard++) {
    const idx = s.indexOf('√(');
    if (idx === -1) break;
    const cl = findClose(s, idx + 1, '(', ')');
    if (cl === -1) break;
    s = s.slice(0, idx) + `\\sqrt{${s.slice(idx + 2, cl)}}` + s.slice(cl + 1);
  }
  // Simple square roots: √x, √4
  s = s.replace(/√([A-Za-z0-9]+)/g, '\\sqrt{$1}');

  // Fractional Unicode superscripts like x⁻²/³ or x⁻¹/³ or x⁻⁴/⁵
  s = s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)\/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, a, b) => {
    const na = [...a].map((c) => SUP_MAP[c] || c).join('');
    const nb = [...b].map((c) => SUP_MAP[c] || c).join('');
    return `^{${na}/${nb}}`;
  });

  // Remaining Unicode superscript runs -> ^{...}
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿˣ]+/g, (run) => {
    const conv = [...run].map((c) => SUP_MAP[c] || c).join('');
    return `^{${conv}}`;
  });

  // Remaining Unicode subscript runs -> _{...}
  s = s.replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, (run) => {
    const conv = [...run].map((c) => SUB_MAP[c] || c).join('');
    return `_{${conv}}`;
  });

  // Set difference ` \ ` -> \setminus (must run BEFORE inserting LaTeX commands!)
  s = s.replace(/ \\ /g, ' \\setminus ');

  // Limits: lim(x→a) -> \lim_{x \to a}
  s = s.replace(/(?<!\\)\blim\(([^)]+)\)/g, (_, sub) => `\\lim_{${sub}} `);
  s = s.replace(/(?<!\\)\blim_\{([^}]+)\}/g, (_, sub) => `\\lim_{${sub}} `);
  s = s.replace(/(?<!\\)\blim\b(?!_)/g, '\\lim');

  // Integrals: ∫_{a}^{b} or ∫
  s = s.replace(/∫/g, '\\int ');

  // Symbols & operators
  s = s
    .replace(/⇒/g, '\\Rightarrow ')
    .replace(/→/g, '\\to ')
    .replace(/∞/g, '\\infty ')
    .replace(/π/g, '\\pi ')
    .replace(/±/g, '\\pm ')
    .replace(/·/g, '\\cdot ')
    .replace(/×/g, '\\times ')
    .replace(/≤/g, '\\le ')
    .replace(/≥/g, '\\ge ')
    .replace(/≠/g, '\\ne ')
    .replace(/ℝ/g, '\\mathbb{R}')
    .replace(/θ/g, '\\theta ')
    .replace(/Δ/g, '\\Delta ')
    .replace(/∘/g, '\\circ ');

  // Trig & log functions (avoid double backslash)
  s = s.replace(/(?<!\\)\b(sin|cos|tan|cot|sec|csc|ln|log)\b/g, '\\$1');

  // Convert fractions into stacked \frac{...}{...}
  s = convertFractions(s);

  return s;
}

/** Render math expression with KaTeX (falls back gracefully to styled span). */
export function renderMath(expr, displayMode = false) {
  const raw = String(expr ?? '').trim();
  if (!raw) return '';
  const katex = typeof window !== 'undefined' ? window.katex : null;
  if (katex && typeof katex.renderToString === 'function') {
    try {
      const latex = toLatex(raw);
      const html = katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false
      });
      return displayMode
        ? `<div class="katex-line" dir="ltr">${html}</div>`
        : `<span class="m m-katex" dir="ltr">${html}</span>`;
    } catch {
      // Fallback below
    }
  }
  return displayMode
    ? `<div dir="ltr">${escHtml(raw)}</div>`
    : `<span class="m" dir="ltr">${escHtml(raw)}</span>`;
}
