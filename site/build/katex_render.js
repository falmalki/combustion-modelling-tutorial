// Batch-render LaTeX snippets with KaTeX (HTML + MathML for screen readers).
// stdin : JSON array of {tex, display}
// stdout: JSON array of {html, error}
const katex = require('katex');
let buf = '';
process.stdin.on('data', d => (buf += d));
process.stdin.on('end', () => {
  const items = JSON.parse(buf);
  const macros = {
    '\\Le': '\\mathrm{Le}', '\\Da': '\\mathrm{Da}', '\\Pe': '\\mathrm{Pe}',
    '\\SL': 'S_L', '\\dL': '\\delta_L', '\\erf': '\\operatorname{erf}',
    '\\erfc': '\\operatorname{erfc}', '\\dd': '\\mathrm{d}', '\\ensuremath': '#1',
    // the rest of the main.tex preamble, for hand-written fragments
    '\\pd': '\\frac{\\partial #1}{\\partial #2}', '\\od': '\\frac{\\mathrm{d} #1}{\\mathrm{d} #2}',
    '\\vect': '\\bm{#1}', '\\vu': '\\bm{u}', '\\vx': '\\bm{x}', '\\vn': '\\bm{n}',
    '\\grad': '\\nabla', '\\divg': '\\nabla\\cdot', '\\lap': '\\nabla^2',
    '\\LeF': '\\mathrm{Le}_F', '\\LeO': '\\mathrm{Le}_O', '\\Ze': '\\mathrm{Ze}', '\\Ma': '\\mathcal{M}',
    '\\Tad': 'T_{\\mathrm{ad}}', '\\Tu': 'T_u', '\\order': '\\mathcal{O}\\!\\left(#1\\right)',
    '\\jump': '\\left[\\!\\left[#1\\right]\\!\\right]', '\\sech': '\\operatorname{sech}',
  };
  const out = items.map(({ tex, display }) => {
    try {
      return { html: katex.renderToString(tex, {
        displayMode: display, throwOnError: true, strict: 'ignore',
        trust: false, macros: { ...macros }, output: 'htmlAndMathml' }) };
    } catch (e) {
      return { html: katex.renderToString(tex, { displayMode: display,
        throwOnError: false, strict: 'ignore', macros: { ...macros } }),
        error: e.message };
    }
  });
  process.stdout.write(JSON.stringify(out));
});
