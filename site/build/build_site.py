#!/usr/bin/env python3
"""
build_site.py -- builds the interactive website in ../ (the `site/` folder)
from the LaTeX tutorial in ../../chapters and the hand-written page
fragments in ./pages.

    cd site/build && npm install && python3 build_site.py

Requirements: pandoc (>= 3), node (>= 18), pdflatex, pdftocairo (poppler).
The generated HTML is committed to the repository, so GitHub Pages only has
to serve the folder; rebuild after editing the LaTeX source.

Pipeline for each chapter
  1. LaTeX is compiled once (in a temporary folder) to obtain main.aux: the
     authoritative numbers of equations, sections, figures and citations.
  2. The chapter source is pre-processed: workbook question boxes and coloured
     boxes are cut out and replaced by placeholders, cross-references become
     links with the printed numbers, TikZ pictures become SVG files.
  3. pandoc converts the body and every box piece to HTML (one call).
  4. All mathematics is rendered by KaTeX at build time (HTML + MathML, so
     equations are readable by screen readers and need no client-side JS).
  5. The page is wrapped in the common layout (layout.py).
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

from layout import page, CHAPTERS, chapter_by_file
import content as C

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
REPO = os.path.dirname(SITE)
CHDIR = os.path.join(REPO, 'chapters')
CACHE = os.path.join(HERE, '.cache')
os.makedirs(CACHE, exist_ok=True)


def log(*a):
    print(*a, file=sys.stderr)


# ---------------------------------------------------------------- LaTeX aux
def compile_latex():
    """Compile the LaTeX source in a temporary directory, return main.aux text.
    Cached in .cache/main.aux; delete it to force recompilation."""
    cached = os.path.join(CACHE, 'main.aux')
    if os.path.exists(cached):
        return open(cached, encoding='utf8').read()
    tmp = tempfile.mkdtemp()
    for name in ('main.tex', 'chapters', 'codes', 'comsol', 'figures', 'solutions'):
        src = os.path.join(REPO, name)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(tmp, name))
        elif os.path.exists(src):
            shutil.copy(src, tmp)
    os.makedirs(os.path.join(tmp, 'solutions'), exist_ok=True)
    for _ in range(2):
        subprocess.run(['pdflatex', '-interaction=batchmode', 'main'], cwd=tmp,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    shutil.copy(os.path.join(tmp, 'main.aux'), cached)
    shutil.rmtree(tmp)
    return open(cached, encoding='utf8').read()


def parse_aux(aux):
    labels, cites = {}, {}
    for m in re.finditer(r'\\newlabel\{([^}]*)\}\{\{([^}]*)\}\{([^}]*)\}', aux):
        key, num = m.group(1), m.group(2)
        if key.endswith('@cref'):
            continue
        labels[key] = {'num': num}
    for m in re.finditer(r'\\newlabel\{([^}]*)@cref\}\{\{\[([^\]]*)\]', aux):
        if m.group(1) in labels:
            labels[m.group(1)]['type'] = m.group(2)
    for m in re.finditer(r'\\bibcite\{([^}]*)\}\{([^}]*)\}', aux):
        cites[m.group(1)] = m.group(2)
    return labels, cites


# ------------------------------------------------------------ TeX utilities
def strip_comments(tex):
    out = []
    for line in tex.split('\n'):
        m = re.search(r'(?<!\\)%', line)
        if m:
            line = line[:m.start()]
            if not line.strip():
                continue          # a pure comment line must not create a paragraph
        out.append(line)
    return '\n'.join(out)


def braced(s, i):
    """s[i] == '{' : return (content, index after the closing brace)."""
    assert s[i] == '{', s[i:i + 20]
    depth, j = 0, i
    while j < len(s):
        c = s[j]
        if c == '\\':
            j += 2
            continue
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
        j += 1
    raise ValueError('unbalanced braces near: ' + s[i:i + 60])


def bracketed(s, i):
    """Optional argument [..] starting at s[i] (nested braces allowed)."""
    if i < len(s) and s[i] == '[':
        depth, j = 0, i
        while j < len(s):
            c = s[j]
            if c == '{':
                depth += 1
            elif c == '}':
                depth -= 1
            elif c == ']' and depth == 0:
                return s[i + 1:j], j + 1
            j += 1
    return None, i


def replace_command(tex, name, fn, nargs=1, optional=False):
    """Replace \\name[opt]{a}{b}... by fn(opt, a, b, ...)."""
    pat = re.compile(r'\\' + name + r'(?![A-Za-z])')
    out, pos = [], 0
    while True:
        m = pat.search(tex, pos)
        if not m:
            break
        j = m.end()
        opt = None
        if optional:
            while j < len(tex) and tex[j] == ' ':
                j += 1
            opt, j = bracketed(tex, j)
        args = []
        ok = True
        for _ in range(nargs):
            while j < len(tex) and tex[j] in ' \n':
                j += 1
            if j >= len(tex) or tex[j] != '{':
                ok = False
                break
            a, j = braced(tex, j)
            args.append(a)
        if not ok:
            out.append(tex[pos:m.end()])
            pos = m.end()
            continue
        out.append(tex[pos:m.start()])
        out.append(fn(opt, *args) if optional else fn(*args))
        pos = j
    out.append(tex[pos:])
    return ''.join(out)


# ----------------------------------------------------------------- macros
def preamble_macros():
    """\\newcommand / \\newtheorem lines of main.tex, prepended to every pandoc
    input so that pandoc expands the macros (math included)."""
    main = open(os.path.join(REPO, 'main.tex'), encoding='utf8').read()
    keep = []
    for line in main.split('\n'):
        s = line.strip()
        if s.startswith(r'\newcommand') and not any(k in s for k in
                (r'\hint', r'\answerentry', r'\menu', r'\comsol', r'\lv')):
            keep.append(s)
        if s.startswith(r'\newtheorem'):
            keep.append(re.sub(r'\[chapter\]', '', s))
    return '\n'.join(keep) + '\n'


SI_UNITS = [(r'\\micro', 'µ'), (r'\\milli', 'm'), (r'\\kilo', 'k'), (r'\\mega', 'M'),
            (r'\\metre', 'm'), (r'\\second', 's'), (r'\\kelvin', 'K'),
            (r'\\joule', 'J'), (r'\\mole', 'mol'), (r'\\pascal', 'Pa'),
            (r'\\per', '/'), (r'\\atm', 'atm')]


def si(num, unit):
    num = num.strip()
    m = re.match(r'^([-\d.]+)e([-+]?\d+)$', num)
    if m:
        num = r'%s\times10^{%d}' % (m.group(1), int(m.group(2)))
    for a, b in SI_UNITS:
        unit = re.sub(a, b, unit)
    unit = unit.strip()
    if not unit:
        return r'\ensuremath{%s}' % num
    unit = unit.replace('^', '^').replace('~', '')
    return r'\ensuremath{%s\,\mathrm{%s}}' % (num, unit)


# ------------------------------------------------------------ TikZ to SVG
TIKZ_PREAMBLE = r'''\documentclass[border=4pt]{standalone}
\usepackage[T1]{fontenc}\usepackage[utf8]{inputenc}\usepackage{lmodern}
\usepackage{amsmath,amssymb,bm,xcolor,tikz,pgfplots}
\usetikzlibrary{arrows.meta,decorations.pathmorphing,calc,positioning,patterns,shapes.geometric}
\pgfplotsset{compat=1.17}
'''


def tikz_to_svg(code, name):
    """Compile a tikzpicture to assets/fig/<name>.svg (cached by content)."""
    out = os.path.join(SITE, 'assets', 'fig', name + '.svg')
    stamp = os.path.join(CACHE, name + '.tikz')
    if os.path.exists(out) and os.path.exists(stamp) and open(stamp).read() == code:
        return
    tmp = tempfile.mkdtemp()
    doc = TIKZ_PREAMBLE + preamble_macros() + '\\begin{document}\n' + code + '\n\\end{document}\n'
    open(os.path.join(tmp, 't.tex'), 'w').write(doc)
    r = subprocess.run(['pdflatex', '-interaction=nonstopmode', 't'], cwd=tmp,
                       capture_output=True, text=True)
    if not os.path.exists(os.path.join(tmp, 't.pdf')):
        log('TikZ compile failed for', name, r.stdout[-1500:])
        return
    subprocess.run(['pdftocairo', '-svg', 't.pdf', out], cwd=tmp, check=True)
    open(stamp, 'w').write(code)
    shutil.rmtree(tmp)


def figure_pdf_to_svg(base):
    """Convert a figure PDF to SVG; figures whose SVG would be heavy (dense
    raster-like plots such as the KS space-time diagram) become PNG instead.
    Returns the file name used."""
    src = os.path.join(REPO, 'figures', base + '.pdf')
    fdir = os.path.join(SITE, 'assets', 'fig')
    svg, png = os.path.join(fdir, base + '.svg'), os.path.join(fdir, base + '.png')
    if os.path.exists(png) and os.path.getmtime(png) >= os.path.getmtime(src):
        return base + '.png'
    if not os.path.exists(svg) or os.path.getmtime(svg) < os.path.getmtime(src):
        subprocess.run(['pdftocairo', '-svg', src, svg], check=True)
    if os.path.getsize(svg) > 1500000:
        subprocess.run(['pdftocairo', '-png', '-r', '220', '-singlefile', src, png[:-4]], check=True)
        os.remove(svg)
        return base + '.png'
    return base + '.svg'


# --------------------------------------------------------- skill tagging
SECTION_SKILL = {
    'sec:chem-background': 'A2', 'sec:conservation': 'A2', 'sec:lowmach': 'A2',
    'sec:onestep': 'A1', 'sec:nondim': 'A1', 'sec:thermodiffusive': 'A2',
    'sec:coupling': 'A3', 'sec:properties': 'A1', 'sec:symbols': 'A1',
    'sec:pm-physics': 'B1', 'sec:pm-planar-model': 'B1', 'sec:zfk': 'B2',
    'sec:nef': 'B3', 'sec:heatloss': 'B4', 'sec:stretch': 'B4',
    'sec:instab': 'B5', 'sec:dl': 'B5', 'sec:pm-numerics': 'B6', 'sec:pm-newton': 'B6',
    'sec:df-physics': 'C1', 'sec:df-model': 'C1', 'sec:burke-schumann': 'C1',
    'sec:df-counterflow': 'C2', 'sec:linan': 'C3', 'sec:df-numerics': 'C4',
    'sec:pp-physics': 'D1', 'sec:pp-model': 'D1', 'sec:pp-asym': 'D2',
    'sec:SL-Z': 'D2', 'sec:pp-kinematic': 'D2', 'sec:pp-expansion': 'D3',
    'sec:poiseuille': 'E1', 'sec:taylor': 'E2', 'sec:heleshaw': 'E1',
    'sec:bs-slot': 'E1', 'sec:2d-unsteady': 'E3',
}
SKILL_KEYWORDS = {
    'A1': r'non-?dimension|Zeldovich number|activation (temperature|energy)|\\alpha|heat release',
    'A2': r'thermo-diffusive|constant[- ]density|low[- ]Mach|conservation|Fick',
    'A3': r'coupling function|mixture fraction|excess enthalpy|\bh\s*=',
    'B1': r'eigenvalue|pinning|translat|planar flame|cold[- ]boundary',
    'B2': r'ZFK|large activation|reaction zone|inner (layer|zone)|matching',
    'B3': r'NEF|jump condition|reaction sheet|reduced Lewis|l\s*=\s*\\beta',
    'B4': r'heat loss|Markstein|stretch|k_E|\\ln U|flammability|burner',
    'B5': r'instabilit|cellular|pulsating|Darrieus|Sivashinsky|dispersion relation|Kuramoto',
    'B6': r'Newton|grid|discreti|Jacobian|arc-?length|finite[- ]difference',
    'C1': r'Burke|Schumann|stoichiometric (surface|mixture fraction)|flame sheet',
    'C2': r'S-(shaped|curve)|ignition|Damk',
    'C3': r'Li(ñ|\\~n)án|Linan|\\delta|diffusion-flame regime|premixed-flame regime',
    'C4': r'temperature-controlled|\\theta_c|Nishioka|turning point',
    'D1': r'edge flame|triple flame|mixing layer|tribrachial',
    'D2': r'S_L\(Z\)|kinematic|curvature|\\beta\\sqrt|scaling',
    'D3': r'edge speed|negative (speed|U)|retreat|expansion|Bernoulli|Ruetsch',
    'E1': r'Poiseuille|channel|Hele-Shaw|slot burner|tulip',
    'E2': r'Taylor|dispersion|thick[- ]flame|Pe\^2',
    'E3': r'Kronecker|verification|grid (convergence|independence)|2D numer|ETDRK',
    'F1': r'Coefficient Form|coefficient form|PDE interface|e_a|d_a',
    'F2': r'Global (ODE|Equations)|intop|auxiliary sweep|continuation|turning|eigenvalue',
    'F3': r'mesh|MUMPS|PARDISO|solver|scal(e|ing)|converge|LiveLink',
}
CODE_SKILL = {'2': 'B6', '3': 'C4', '5': 'E3', '6': 'F2'}
CHAPTER_SKILLS = {'1': 'A', '2': 'B', '3': 'C', '4': 'D', '5': 'E', '6': 'F'}


def classify(chnum, section, text):
    letters = CHAPTER_SKILLS.get(chnum)
    if section in SECTION_SKILL and (letters is None or SECTION_SKILL[section][0] == letters):
        return SECTION_SKILL[section]
    cands = [k for k in SKILL_KEYWORDS if letters is None or k[0] == letters]
    best, score = None, 0
    for k in cands:
        n = len(re.findall(SKILL_KEYWORDS[k], text, flags=re.I))
        if n > score:
            best, score = k, n
    if best:
        return best
    return (letters or 'B') + '1'


# -------------------------------------------------------- box extraction
QBOXES = {'diagq': 'Diagnostic', 'predictq': 'Predict first', 'checkq': 'Checkpoint',
          'flawq': 'Find the flaw', 'codeq': 'Run it', 'reviewq': 'Review',
          'finalq': 'Assessment'}
CBOXES = {'keybox': ('key', 'Key result'), 'physbox': ('phys', 'Physical insight'),
          'comsolbox': ('comsol', 'COMSOL'), 'daoubox': ('daou', 'In the literature'),
          'algobox': ('algo', 'Algorithm')}


class Chapter:
    def __init__(self, info, labels, cites, label_page):
        self.info, self.labels, self.cites, self.label_page = info, labels, cites, label_page
        self.pieces = []          # (kind, tex) converted by pandoc in one call
        self.boxes = []           # descriptors with piece indices
        self.questions = []
        self.qcount = 0

    # ---- references --------------------------------------------------
    def href(self, key):
        page_ = self.label_page.get(key)
        if page_ is None:
            return '#' + key
        if key.startswith(('ch:', 'app:')):
            return '' if page_ == self.info['slug'] else page_ + '.html'
        return ('' if page_ == self.info['slug'] else page_ + '.html') + '#' + key

    def ref_text(self, key, style):
        lab = self.labels.get(key)
        if lab is None:
            log('  unresolved label', key)
            return '??'
        num, typ = lab['num'], lab.get('type', '')
        if style == 'eqref':
            return '(%s)' % num
        if style == 'ref':
            return num
        names = {'equation': 'Eq.', 'section': 'Section', 'subsection': 'Section',
                 'subsubsection': 'Section', 'chapter': 'Chapter', 'figure': 'Figure',
                 'table': 'Table', 'appendix': 'Appendix', 'exercise': 'Exercise',
                 'example': 'Example', 'remark': 'Remark', 'tcb@cnt@diagq': 'Q',
                 'subappendix': 'Section', 'align': 'Eq.', 'lstlisting': 'Listing', 'listing': 'Listing'}
        name = names.get(typ, '')
        if typ == 'equation' or typ == 'align':
            return 'Eq.\u00a0(%s)' % num
        if typ == 'chapter' and re.match(r'^[A-Z]$', num):
            name = 'Appendix'
        return (name + '\u00a0' + num).strip()

    def refs(self, tex):
        def link(key, txt):
            return r'\href{%s}{%s}' % (self.href(key).replace('#', r'\#'), txt)

        def multi(style):
            def f(keys):
                ks = [k.strip() for k in keys.split(',') if k.strip()]
                parts = [link(k, self.ref_text(k, style)) for k in ks]
                return ', '.join(parts[:-1]) + (' and ' if len(parts) > 1 else '') + parts[-1]
            return f
        tex = replace_command(tex, 'eqref', multi('eqref'))
        tex = replace_command(tex, 'cref', multi('cref'))
        tex = replace_command(tex, 'Cref', multi('cref'))
        tex = replace_command(tex, 'ref', multi('ref'))
        tex = replace_command(tex, 'pageref', lambda k: '')

        def cite(opt, keys):
            ks = [k.strip() for k in keys.split(',')]
            parts = [r'\href{references.html\#ref-%s}{%s}' % (k, self.cites.get(k, '?'))
                     for k in ks]
            return '[' + ', '.join(parts) + ((', ' + opt) if opt else '') + ']'
        tex = replace_command(tex, 'cite', cite, optional=True)
        return tex

    # ---- general clean-up -------------------------------------------
    def clean(self, tex):
        tex = replace_command(tex, 'chaptermark', lambda a: '')
        tex = replace_command(tex, 'addcontentsline', lambda a, b, c: '', nargs=3)
        tex = re.sub(r'\\(clearpage|newpage|FloatBarrier|noindent|smallskip|medskip|bigskip|small|footnotesize|centering|par)(?![A-Za-z])', ' ', tex)
        tex = re.sub(r'\\begin\{(itemize|enumerate|description)\}\s*\[[^\]]*\]', r'\\begin{\1}', tex)
        tex = re.sub(r'\\begin\{(figure|table)\}\s*\[[^\]]*\]', r'\\begin{\1}', tex)
        tex = replace_command(tex, 'SI', si, nargs=2)
        tex = replace_command(tex, 'menu', lambda a: r'\textsf{%s}' % a)
        tex = re.sub(r'\\comsol(?![A-Za-z])', 'COMSOL Multiphysics®', tex)
        tex = re.sub(r'\\lv(?![A-Za-z])', r'$\\square$', tex)
        tex = re.sub(r'\\thetcbcounter(?![A-Za-z])', '', tex)

        def lst(opt, path):
            src = os.path.join(REPO, path)
            code = open(src, encoding='utf8').read() if os.path.exists(src) else ''
            lm = re.search(r'label=\{?([^,}\]]+)', opt or '')
            tag = ('|' + lm.group(1)) if lm else ''
            return ('\n\nLISTINGFILE{%s%s}\n\n\\begin{verbatim}\n' % (path, tag)) + code + '\n\\end{verbatim}\n'
        tex = replace_command(tex, 'lstinputlisting', lst, optional=True)

        def graphics(opt, path):
            base = os.path.splitext(os.path.basename(path))[0]
            if path.startswith('tikz/'):
                return r'\includegraphics{../assets/fig/%s.svg}' % base
            return r'\includegraphics{../assets/fig/%s}' % figure_pdf_to_svg(base)
        tex = replace_command(tex, 'includegraphics', graphics, optional=True)
        return tex

    def tikz(self, tex):
        n = [0]

        def repl(m):
            n[0] += 1
            name = '%s-tikz%d' % (self.info['slug'], n[0])
            tikz_to_svg(m.group(0), name)
            return r'\includegraphics{tikz/%s}' % name
        return re.sub(r'\\begin\{tikzpicture\}.*?\\end\{tikzpicture\}', repl, tex, flags=re.S)

    def add_piece(self, tex):
        self.pieces.append(tex)
        return len(self.pieces) - 1

    def boxes_out(self, tex):
        names = '|'.join(list(QBOXES) + list(CBOXES))
        pat = re.compile(r'\\begin\{(' + names + r')\}')
        out, pos = [], 0
        current_section = None
        sec_pat = re.compile(r'\\(section|subsection)\*?\{.*?\}\s*\\label\{([^}]*)\}|\\section\*\{Socratic practice\}', re.S)
        while True:
            m = pat.search(tex, pos)
            if not m:
                break
            env = m.group(1)
            # section in which the box sits (for skill tagging)
            for sm in sec_pat.finditer(tex, 0, m.start()):
                current_section = sm.group(2) if sm.group(2) else 'practice'
            end = tex.index(r'\end{' + env + '}', m.end())
            body = tex[m.end():end]
            opt, k = bracketed(body.lstrip(), 0)
            if opt is not None:
                body = body.lstrip()[k:]
            out.append(tex[pos:m.start()])
            idx = len(self.boxes)
            if env in QBOXES:
                self.qcount += 1
                qtxt, _, ans = body.partition(r'\tcblower')
                hints = []

                def grab(h):
                    hints.append(h)
                    return ''
                qtxt = replace_command(qtxt, 'hint', grab)
                num = '%s.%d' % (self.info['num'], self.qcount)
                skill = classify(self.info['num'], current_section, qtxt + ' ' + ans)
                if env == 'codeq' and self.info['num'] in CODE_SKILL:
                    skill = CODE_SKILL[self.info['num']]
                self.boxes.append({'type': 'q', 'env': env, 'num': num, 'skill': skill,
                                   'q': self.add_piece(qtxt),
                                   'hint': self.add_piece(hints[0]) if hints else None,
                                   'a': self.add_piece(ans) if ans.strip() else None})
            else:
                cls, default = CBOXES[env]
                self.boxes.append({'type': 'c', 'cls': cls,
                                   'title': self.add_piece(opt) if opt else None,
                                   'default': default, 'body': self.add_piece(body)})
            out.append('\n\nBOXPLACEHOLDER%d\n\n' % idx)
            pos = end + len(r'\end{' + env + '}')
        out.append(tex[pos:])
        return ''.join(out)

    # ---- driver ---------------------------------------------------------
    def convert(self):
        src = open(os.path.join(CHDIR, self.info['file'] + '.tex'), encoding='utf8').read()
        tex = strip_comments(src)
        tex = self.tikz(tex)
        tex = self.clean(tex)
        tex = self.refs(tex)
        tex = self.boxes_out(tex)
        doc = [preamble_macros(), tex]
        for i, p in enumerate(self.pieces):
            doc.append('\n\nPIECESEPARATOR%d\n\n' % i)
            doc.append(p)
        full = '\n'.join(doc)
        open(os.path.join(CACHE, self.info['slug'] + '.tex'), 'w').write(full)
        r = subprocess.run(['pandoc', '-f', 'latex', '-t', 'html5', '--mathjax',
                            '--wrap=none'], input=full, capture_output=True, text=True)
        if r.returncode:
            log(r.stderr)
            raise SystemExit('pandoc failed on ' + self.info['file'])
        if r.stderr.strip():
            log('  pandoc:', r.stderr.strip()[:400])
        parts = re.split(r'<p>PIECESEPARATOR(\d+)</p>', r.stdout)
        body = parts[0]
        pieces = {}
        for j in range(1, len(parts), 2):
            pieces[int(parts[j])] = parts[j + 1].strip()
        return body, pieces


# --------------------------------------------------------------- KaTeX pass
MATH_RE = re.compile(r'<span class="math (inline|display)">\\[\(\[](.*?)\\[\)\]]</span>', re.S)


def render_math_all(htmls, labels):
    """Render every math span of every page in a single node call."""
    items, where = [], []
    for pi, h in enumerate(htmls):
        for m in MATH_RE.finditer(h):
            tex = html.unescape(m.group(2))
            display = m.group(1) == 'display'
            ids = re.findall(r'\\label\{([^}]*)\}', tex)
            if ids:
                def tag(mm):
                    lab = labels.get(mm.group(1))
                    return r'\tag{%s}' % lab['num'] if lab else ''
                tex = re.sub(r'\\label\{([^}]*)\}', tag, tex)
                if display and r'\begin{aligned}' in tex:
                    tex = tex.replace(r'\begin{aligned}', r'\begin{align*}') \
                             .replace(r'\end{aligned}', r'\end{align*}')
            tex = tex.replace(r'\nonumber', '').replace(r'\notag', '')
            tex = re.sub(r'\\(bar|hat|tilde|dot)\\bm\{([^{}]*)\}', r'\\\1{\\bm{\2}}', tex)
            items.append({'tex': tex, 'display': display})
            where.append((pi, m.start(), m.end(), ids, display))
    r = subprocess.run(['node', os.path.join(HERE, 'katex_render.js')],
                       input=json.dumps(items), capture_output=True, text=True, cwd=HERE)
    if r.returncode:
        raise SystemExit(r.stderr)
    res = json.loads(r.stdout)
    nerr = 0
    out = list(htmls)
    # replace from the end so that offsets stay valid
    for (pi, s, e, ids, display), rr, it in sorted(zip(where, res, items),
                                                    key=lambda t: (t[0][0], -t[0][1])):
        if rr.get('error'):
            nerr += 1
            log('  KaTeX:', rr['error'][:120], '| in:', it['tex'][:80])
        if display:
            anchors = ''.join('<span id="%s" class="anchor"></span>' % i for i in ids[1:])
            idattr = ' id="%s"' % ids[0] if ids else ''
            rep = '<div class="math-display" %s>%s%s</div>' % (idattr, anchors, rr['html'])
        else:
            rep = rr['html']
        h = out[pi]
        out[pi] = h[:s] + rep + h[e:]
    log('  math snippets:', len(items), ' errors:', nerr)
    return out


# ------------------------------------------------------------ assembling
def esc(s):
    return html.escape(s, quote=True)


def assemble(ch, body, pieces):
    info = ch.info
    # unwrap paragraphs that only hold a placeholder
    def box_html(m):
        b = ch.boxes[int(m.group(1))]
        if b['type'] == 'c':
            title = pieces.get(b['title'], '') if b['title'] is not None else b['default']
            title = re.sub(r'^<p>|</p>$', '', title)
            return ('<aside class="box box-%s" role="note"><div class="box-title">%s</div>'
                    '<div class="box-body">%s</div></aside>') % (b['cls'], title, pieces[b['body']])
        kind = QBOXES[b['env']]
        qid = b['num']
        anchor = 'q-' + qid.replace('.', '-')
        hint = pieces.get(b['hint']) if b['hint'] is not None else ''
        ans = pieces.get(b['a']) if b['a'] is not None else ''
        ch.questions.append({'id': qid, 'kind': kind, 'skill': b['skill'], 'page': info['slug'],
                             'anchor': anchor, 'q': pieces[b['q']], 'hint': hint, 'a': ans})
        return ('<section class="q q-{env}" id="{anchor}" data-qid="{qid}" data-kind="{kind}" '
                'data-skill="{skill}" aria-labelledby="{anchor}-h">'
                '<h3 class="q-head" id="{anchor}-h"><span class="q-kind">{kind}</span> '
                '<span class="q-num">Q{qid}</span>'
                '<a class="q-skill" href="../progress.html#skill-{skill}" title="Subskill {skill} on the skill map">{skill}</a></h3>'
                '<div class="q-text">{q}</div>'
                '{hint}{ans}</section>').format(
            env=b['env'], anchor=anchor, qid=qid, kind=kind, skill=b['skill'], q=pieces[b['q']],
            hint=('<div class="q-hint" hidden><p class="q-label">Hint</p>%s</div>' % hint) if hint else '',
            ans=('<div class="q-answer" hidden><p class="q-label">Worked answer</p>%s</div>' % ans) if ans else '')
    body = re.sub(r'<p>BOXPLACEHOLDER(\d+)</p>', box_html, body)
    return body


def number_figures(body, labels):
    def fig(m):
        attrs, inner = m.group(1), m.group(2)
        idm = re.search(r'id="([^"]+)"', attrs)
        num = labels.get(idm.group(1), {}).get('num') if idm else None
        cm = re.search(r'<figcaption>(.*?)</figcaption>', inner, re.S)
        if cm and '<img' in inner:
            cap = re.sub(r'<span class="katex">.*?<annotation encoding="application/x-tex">(.*?)</annotation>.*?</span></span></span>(?:</span>)*',
                         lambda a: html.unescape(a.group(1)), cm.group(1), flags=re.S)
            cap = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', cap))).strip()
            first = re.split(r'(?<=[a-z0-9)])\.\s', cap, maxsplit=1)[0].rstrip('.')
            alt = ('Figure %s: ' % num if num else '') + first + '. Details in the caption.'
            inner = re.sub(r'<img (?![^>]*\balt=)', lambda _: '<img alt="%s" ' % html.escape(alt), inner)
        if num:
            inner = inner.replace('<figcaption>', '<figcaption><span class="fig-num">Figure %s.</span> ' % num, 1)
        return '<figure%s>%s</figure>' % (attrs, inner)
    body = re.sub(r'<figure([^>]*)>(.*?)</figure>', fig, body, flags=re.S)
    # images: lazy loading, alt text from caption
    def img(m):
        tag = m.group(0)
        if 'loading=' not in tag:
            tag = tag.replace('<img ', '<img loading="lazy" ', 1)
        return tag
    body = re.sub(r'<img [^>]*>', img, body)
    return body


def number_sections(body, chnum, labels):
    """Prefix h2/h3 with the printed section numbers; build the page TOC."""
    toc = []
    counters = [0, 0]

    def h(m):
        level, attrs, text = int(m.group(1)), m.group(2), m.group(3)
        idm = re.search(r'id="([^"]+)"', attrs)
        hid = idm.group(1) if idm else None
        if 'q-head' in attrs:   # workbook questions: neither numbered nor in the TOC
            return m.group(0)
        unnumbered = 'unnumbered' in attrs
        num = ''
        if not unnumbered and chnum:
            if level == 2:
                counters[0] += 1
                counters[1] = 0
                num = '%s.%d' % (chnum, counters[0])
            elif level == 3:
                counters[1] += 1
                num = '%s.%d.%d' % (chnum, counters[0], counters[1])
        if hid and level in (2, 3):
            plain = re.sub(r'<[^>]+>', '', text)
            toc.append((level, hid, (num + ' ' if num else '') + plain))
        if num:
            text = '<span class="secnum">%s</span> %s' % (num, text)
        if hid:
            text += '<a class="permalink" href="#%s" aria-label="Link to this section">#</a>' % hid
        return '<h%d%s>%s</h%d>' % (level, attrs, text, level)
    body = re.sub(r'<h([23])([^>]*)>(.*?)</h\1>', h, body, flags=re.S)
    return body, toc


def listing_blocks(body, labels=None):
    def f(m):
        path, _, lab = m.group(1).partition('|')
        num = (labels or {}).get(lab, {}).get('num') if lab else None
        ida = ' id="%s"' % lab if lab else ''
        cap = '<span class="fig-num">Listing %s.</span> ' % num if num else ''
        return ('<p class="listing-file"%s>%s<a href="../downloads/%s" download>'
                '<code>%s</code></a> <button class="copy-code" type="button">Copy</button></p>') % (ida, cap, path, path)
    body = re.sub(r'<p>LISTINGFILE(?:<span>|\{)?([^<}]*)(?:</span>|\})?</p>', f, body)
    return body


def bib_list(body):
    """pandoc drops the bibitem keys: rebuild the bibliography as an ordered
    list with id="ref-KEY", in the order of references.tex."""
    src = open(os.path.join(CHDIR, 'references.tex'), encoding='utf8').read()
    keys = re.findall(r'\\bibitem(?:\[[^\]]*\])?\{([^}]*)\}', src)
    m = re.search(r'<div class="thebibliography">(.*?)</div>', body, re.S)
    if not m:
        return body
    paras = re.findall(r'<p>(.*?)</p>', m.group(1), re.S)
    paras = [p for p in paras if not re.fullmatch(r'\s*<span>\d+</span>\s*', p)]
    if len(paras) != len(keys):
        raise SystemExit('bibliography: %d entries but %d keys' % (len(paras), len(keys)))
    items = ''.join('<li id="ref-%s">%s</li>' % (k, p) for k, p in zip(keys, paras))
    return body[:m.start()] + '<ol class="bibliography">%s</ol>' % items + body[m.end():]


def tables_scroll(body):
    return re.sub(r'(<table.*?</table>)', r'<div class="table-wrap" tabindex="0">\1</div>', body, flags=re.S)


# ------------------------------------------------------------------ main
def main():
    aux = compile_latex()
    labels, cites = parse_aux(aux)
    # which page defines each label
    label_page = {}
    for info in CHAPTERS:
        src = open(os.path.join(CHDIR, info['file'] + '.tex'), encoding='utf8').read()
        for k in re.findall(r'\\label\{([^}]*)\}', src):
            label_page[k] = info['slug']
        for k in re.findall(r'\\bibitem(?:\[[^\]]*\])?\{([^}]*)\}', src):
            label_page['ref-' + k] = info['slug']
    os.makedirs(os.path.join(SITE, 'assets', 'fig'), exist_ok=True)
    os.makedirs(os.path.join(SITE, 'learn'), exist_ok=True)

    chapters, bodies = [], []
    for info in CHAPTERS:
        log('converting', info['file'])
        ch = Chapter(info, labels, cites, label_page)
        body, pieces = ch.convert()
        # pieces need math too: render together by embedding them in the list
        chapters.append((ch, body, pieces))
    # math rendering, all pages and pieces in one go
    flat, index = [], []
    for ci, (ch, body, pieces) in enumerate(chapters):
        flat.append(body); index.append((ci, None))
        for k, v in pieces.items():
            flat.append(v); index.append((ci, k))
    rendered = render_math_all(flat, labels)
    for (ci, k), h in zip(index, rendered):
        ch, body, pieces = chapters[ci]
        if k is None:
            chapters[ci] = (ch, h, pieces)
        else:
            pieces[k] = h

    all_questions, search = [], []
    for ch, body, pieces in chapters:
        info = ch.info
        body = assemble(ch, body, pieces)
        body = re.sub(r'<h1[^>]*>.*?</h1>', '', body, count=1, flags=re.S)
        if info['slug'] == 'references':
            body = re.sub(r'<h2[^>]*>References</h2>', '', body)
            body = bib_list(body)
        body = number_figures(body, labels)
        body, toc = number_sections(body, info.get('num') if info.get('numbered', True) else None, labels)
        body = listing_blocks(body, labels)
        body = tables_scroll(body)
        body = body.replace('src="tikz/', 'src="../assets/fig/').replace('.svg"', '.svg"')
        body = re.sub(r'(<img [^>]*src="tikz/)([^"]+)"', r'\1\2.svg"', body)
        all_questions += ch.questions
        intro = render_fragment_math(C.chapter_intro(info, ch.questions))
        html_out = page(title=info['title'], body=intro + '<div class="prose">' + body + '</div>' +
                        C.chapter_outro(info),
                        depth=1, active='learn', toc=toc, chapter=info,
                        scripts=['workbook.js'], kind='chapter')
        open(os.path.join(SITE, 'learn', info['slug'] + '.html'), 'w', encoding='utf8').write(html_out)
        # search index: one entry per section
        for sec in re.split(r'(?=<h[23][^>]*id=")', body):
            hm = re.match(r'<h[23][^>]*id="([^"]+)"[^>]*>(.*?)</h[23]>', sec, re.S)
            text = re.sub(r'<span class="katex-mathml">.*?</span>', ' ', sec, flags=re.S)
            text = re.sub(r'<[^>]+>', ' ', text)
            text = html.unescape(re.sub(r'\s+', ' ', text)).strip()
            if hm:
                title = html.unescape(re.sub(r'<[^>]+>', '', hm.group(2))).replace('#', '').strip()
                url = 'learn/%s.html#%s' % (info['slug'], hm.group(1))
            else:
                title, url = info['title'], 'learn/%s.html' % info['slug']
            search.append({'t': title, 'p': info['short'], 'u': url, 'x': text[:3000]})
        log('  questions:', len(ch.questions), ' toc entries:', len(toc))

    # strip MathML/HTML of questions for the review page? keep full HTML.
    json.dump(all_questions, open(os.path.join(SITE, 'assets', 'data', 'questions.json'), 'w'),
              ensure_ascii=False)
    # hand-written pages
    search += C.build_pages(page, render_fragment_math)
    json.dump(search, open(os.path.join(SITE, 'assets', 'data', 'search-index.json'), 'w'),
              ensure_ascii=False)
    log('questions total:', len(all_questions))
    by_skill = {}
    for q in all_questions:
        by_skill[q['skill']] = by_skill.get(q['skill'], 0) + 1
    log('questions per skill:', dict(sorted(by_skill.items())))


def render_fragment_math(h):
    """Render \\( \\) and \\[ \\] delimited math in a hand-written fragment."""
    h = re.sub(r'\\\[(.*?)\\\]', lambda m: '<span class="math display">\\[%s\\]</span>' % html.escape(html.unescape(m.group(1)), quote=False), h, flags=re.S)
    h = re.sub(r'\\\((.*?)\\\)', lambda m: '<span class="math inline">\\(%s\\)</span>' % html.escape(html.unescape(m.group(1)), quote=False), h, flags=re.S)
    return render_math_all([h], {})[0]


if __name__ == '__main__':
    os.makedirs(os.path.join(SITE, 'assets', 'data'), exist_ok=True)
    main()
