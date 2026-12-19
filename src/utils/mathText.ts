import katex from 'katex';

export type MathTextSegment =
  | { type: 'text'; value: string }
  | { type: 'math'; value: string; display: boolean };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
}

/** Dollar delimiters are explicit; escaped dollars and unmatched runs stay literal. */
export function parseMathText(text: string): MathTextSegment[] {
  const segments: MathTextSegment[] = [];
  const delimiters = [...text.matchAll(/(\\*)\$+/g)]
    .filter((match) => match[1].length % 2 === 0)
    .map((match) => ({ index: match.index! + match[1].length, size: match[0].length - match[1].length }));
  let start = 0;
  for (let i = 0; i < delimiters.length; i++) {
    const open = delimiters[i];
    if (open.size > 2) continue;
    const contentStart = open.index + open.size;
    // Inline delimiters must hug content. In particular, "$19.9 and $29.9"
    // must not consume the second price's dollar as a closing delimiter.
    if (open.size === 1 && /\s/.test(text[contentStart] ?? ' ')) continue;
    const close = delimiters[i + 1];
    if (!close || close.size !== open.size) continue;
    const value = text.slice(contentStart, close.index);
    if (!value.trim()) continue;
    if (open.size === 1 && (/\s$|[\r\n]/.test(value) || /\d/.test(text[close.index + 1] ?? ''))) continue;
    if (open.index > start) segments.push({ type: 'text', value: text.slice(start, open.index) });
    segments.push({ type: 'math', value, display: open.size === 2 });
    start = close.index + close.size;
    i++;
  }
  if (start < text.length) segments.push({ type: 'text', value: text.slice(start) });
  return segments;
}

/** Only escaped text and KaTeX's untrusted HTML output reach the DOM. No DOM needed. */
export function renderMathText(text: string): string {
  return parseMathText(text).map((segment) => {
    if (segment.type === 'text') return escapeHtml(segment.value);
    try {
      return katex.renderToString(segment.value, {
        displayMode: segment.display,
        throwOnError: false,
        output: 'html',
        trust: false,
        strict: 'ignore',
        maxExpand: 200,
        maxSize: 20,
        errorColor: '#B91C1C',
      });
    } catch {
      const delimiter = segment.display ? '$$' : '$';
      return escapeHtml(`${delimiter}${segment.value}${delimiter}`);
    }
  }).join('');
}

/** Readable text for clipboard/history; retain formulas instead of stripping math spans. */
export function formatMathPlainText(text: string): string {
  const symbols: Record<string, string> = {
    le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', times: '×', cdot: '·',
    div: '÷', pm: '±', in: '∈', notin: '∉', infinity: '∞', infty: '∞',
    rho: 'ρ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', theta: 'θ',
    pi: 'π', mu: 'μ', lambda: 'λ', sigma: 'σ', omega: 'ω', Omega: 'Ω',
    rightarrow: '→', to: '→', leftarrow: '←', approx: '≈', degree: '°', circ: '°',
    min: 'min', max: 'max', sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln',
    quad: ' ', qquad: ' ', space: ' ', left: '', right: '', displaystyle: '', textstyle: '',
  };
  const superscripts: Record<string, string> = { '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻','+':'⁺','=':'⁼','(':'⁽',')':'⁾','n':'ⁿ','i':'ⁱ' };
  const subscripts: Record<string, string> = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','-':'₋','+':'₊','=':'₌','(':'₍',')':'₎' };
  let index = 0;
  const argument = (): string => {
    while (text[index] === ' ') index++;
    if (text[index] === '{') { index++; return read(true); }
    if (text[index] === '\\') return command();
    return text[index++] ?? '';
  };
  const command = (): string => {
    index++;
    const name = /^[a-zA-Z]+/.exec(text.slice(index))?.[0];
    if (!name) {
      const char = text[index++] ?? '';
      return /[,;:! ]/.test(char) ? ' ' : /[()[\]$\\]/.test(char) ? '' : char;
    }
    index += name.length;
    if (['frac', 'dfrac', 'tfrac'].includes(name)) return `(${argument()})/(${argument()})`;
    if (['text', 'mathrm', 'mathbf', 'mathit', 'operatorname', 'textrm', 'textbf', 'overline'].includes(name)) return argument();
    if (name === 'sqrt') return `√(${argument()})`;
    return symbols[name] ?? name;
  };
  const read = (group = false): string => {
    let out = '';
    while (index < text.length) {
      const char = text[index];
      if (char === '}') { index++; if (group) return out; continue; }
      if (char === '{') { index++; out += read(true); }
      else if (char === '\\') out += command();
      else if (char === '$') index++;
      else if (char === '^' || char === '_') {
        index++;
        const value = argument();
        const map = char === '^' ? superscripts : subscripts;
        out += [...value].every((c) => map[c]) ? [...value].map((c) => map[c]).join('')
          : char === '^' ? `^(${value})` : /[\u3400-\u9fff]/.test(value) ? value : `(${value})`;
      } else { out += char; index++; }
    }
    return out;
  };
  return read().replace(/[ \t]+/g, ' ').trim();
}
