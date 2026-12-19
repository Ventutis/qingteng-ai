import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const bundled = await build({
  entryPoints: ['src/utils/mathText.ts'], bundle: true, write: false,
  platform: 'node', format: 'esm',
});
const { parseMathText, renderMathText, escapeHtml, formatMathPlainText } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
);

test('parses and renders inline formulas while retaining surrounding text', () => {
  assert.deepEqual(parseMathText('已知 $y = x^2$，求 $x$。'), [
    { type: 'text', value: '已知 ' },
    { type: 'math', value: 'y = x^2', display: false },
    { type: 'text', value: '，求 ' },
    { type: 'math', value: 'x', display: false },
    { type: 'text', value: '。' },
  ]);
  const html = renderMathText('已知 $y = x^2$。');
  assert.match(html, /^已知 <span class="katex">/);
  assert.match(html, /<span class="katex-html"/);
  assert.doesNotMatch(html, /<math|katex-display/);
  assert.ok(html.endsWith('。'));
});

test('display formulas accept newlines and coexist with inline formulas', () => {
  const text = '解：$$\n\\frac{1}{2} + x^2\n$$所以 $x=1$。';
  const math = parseMathText(text).filter((part) => part.type === 'math');
  assert.deepEqual(math.map((part) => part.display), [true, false]);
  assert.match(renderMathText(text), /class="katex-display"/);
  assert.doesNotMatch(renderMathText(text), /katex-error/);
});

test('escapes every plain-text HTML metacharacter and XSS payload', () => {
  const attack = '<img src=x onerror="alert(1)"> & <script>bad()</script> \'quoted\'';
  assert.equal(renderMathText(attack), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &lt;script&gt;bad()&lt;/script&gt; &#39;quoted&#39;');
  const mixed = renderMathText(`${attack} $x^2$ ${attack}`);
  assert.ok(mixed.startsWith(escapeHtml(attack)));
  assert.ok(mixed.endsWith(escapeHtml(attack)));
  assert.doesNotMatch(mixed, /<img|<script/);
});

test('untrusted LaTeX cannot create links, images or arbitrary HTML attributes', () => {
  for (const source of [
    String.raw`$\href{javascript:alert(1)}{click}$`,
    String.raw`$\includegraphics{https://example.com/tracker.png}$`,
    String.raw`$\htmlStyle{background:url(https://example.com/tracker)}{x}$`,
    String.raw`$\htmlData{onclick=alert(1)}{x}$`,
  ]) {
    assert.doesNotMatch(renderMathText(source), /<a\b|<img\b|<script\b|\s(?:href|src|onclick|data-onclick)=|style="[^"]*url\(/i);
  }
});

test('malformed LaTeX renders a safe error instead of throwing', () => {
  const html = renderMathText('$\\frac{<img src=x onerror=alert(1)>$');
  assert.match(html, /katex-error/);
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(html, /&lt;img/);
});

test('unmatched dollars, currency, escaped dollars and empty delimiters remain literal', () => {
  for (const input of [
    '$', '$$', '$$$', '$$$x$$$', '求 $x + 1', '求 $$x + 1', '价格 ¥19.9',
    '$19.9', '$19.9 and $29.9', '费用 $ 19.9', '空 $ $ 和 $$ $$',
    String.raw`价格 \$19.9 与 \$20`, '跨行 $x\n+1$',
  ]) assert.equal(renderMathText(input), escapeHtml(input), input);
  const parts = parseMathText('价格 $19.9，公式 $x^2$，剩余 $');
  assert.equal(parts.filter((part) => part.type === 'math').length, 1);
  assert.equal(parts.find((part) => part.type === 'math').value, 'x^2');
});

test('empty strings and whitespace are safe and unchanged', () => {
  assert.deepEqual(parseMathText(''), []);
  assert.equal(renderMathText(''), '');
  assert.equal(renderMathText(' \n\t '), ' \n\t ');
});

test('all STEM presets contain valid LaTeX in each requested field', async () => {
  const presetsBundle = await build({
    entryPoints: ['src/data/presets.ts'], bundle: true, write: false,
    platform: 'node', format: 'esm',
  });
  const { DEMO_PRESETS } = await import(
    `data:text/javascript;base64,${Buffer.from(presetsBundle.outputFiles[0].text).toString('base64')}`
  );
  for (const key of ['math', 'physics']) {
    const preset = DEMO_PRESETS[key];
    const fields = [preset.originalQuestion, preset.errorCause, ...preset.solutionSteps,
      ...preset.variants.flatMap((variant) => [variant.content, variant.hint, variant.answer])];
    for (const field of fields) {
      const html = renderMathText(field);
      assert.match(html, /class="katex"/, field);
      assert.doesNotMatch(html, /katex-error/, field);
    }
  }
});

test('plain math retains equations, nested fractions, Chinese subscripts and units', () => {
  assert.equal(formatMathPlainText(String.raw`$x^2$，$0 \le x \ge -1$`), 'x²，0 ≤ x ≥ -1');
  assert.equal(formatMathPlainText(String.raw`$F_{\text{浮}}=\rho_{\text{水}}gV_{\text{排}}$`), 'F浮=ρ水gV排');
  assert.equal(formatMathPlainText(String.raw`$8\times10^{-4}\,\mathrm{m^3}$`), '8×10⁻⁴ m³');
  assert.equal(formatMathPlainText(String.raw`$\frac{a}{b}$`), '(a)/(b)');
  assert.equal(formatMathPlainText(String.raw`$\frac{1+\frac{x}{2}}{\text{总量}}$`), '(1+(x)/(2))/(总量)');
  assert.equal(formatMathPlainText(String.raw`{\text{浮}}$`), '浮');
  assert.equal(formatMathPlainText('化学 H₂O 和中文点评'), '化学 H₂O 和中文点评');
  for (const text of [String.raw`$\sqrt{x^2+1}$`, String.raw`x^2$ \unknown{内容}`, '', 'a\nb']) {
    assert.doesNotMatch(formatMathPlainText(text), /[$\\{}]/);
  }
});
