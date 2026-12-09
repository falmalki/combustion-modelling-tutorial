"""Instructional-design layer added around the converted chapters:
learning outcomes, prerequisites, lab links, and the hand-written pages."""
import glob
import html
import json
import os
import re

from layout import CHAPTERS

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)

# ----------------------------------------------------------- per chapter
OUTCOMES = {
    'foundations': [
        'Derive the conservation equations of a reacting mixture and state the low-Mach-number approximations behind them.',
        'Reduce a one-step Arrhenius mechanism to the non-dimensional thermo-diffusive model in Daou’s scaling, identifying \\(\\beta\\), \\(\\alpha\\), \\(\\mathrm{Le}\\) and \\(\\mathrm{Da}\\).',
        'Estimate the Zeldovich number and heat-release parameter of a real mixture and explain why large \\(\\beta\\) makes asymptotics possible.',
        'Construct coupling functions, the excess enthalpy \\(h\\) and the mixture fraction \\(Z\\), and say when they obey source-free equations.',
        'State what the constant-density model captures (diffusive-thermal effects) and what it omits (Darrieus–Landau, baroclinic effects).',
    ],
    'premixed': [
        'Formulate the planar premixed flame as a nonlinear eigenvalue problem and explain why a pinning condition is needed.',
        'Carry out the ZFK large-activation-energy analysis and obtain the flame speed and the reaction-zone structure.',
        'Derive the NEF reaction-sheet model and its jump conditions, with the reduced Lewis number \\(l=\\beta(\\mathrm{Le}-1)\\).',
        'Explain extinction by heat loss through \\(U^2\\ln U=-k\\) and the effect of stretch through the Markstein number.',
        'Derive the diffusive-thermal dispersion relation and identify the cellular (\\(l<-2\\)) and pulsating (\\(l>4(1+\\sqrt3)\\)) thresholds.',
        'Discretise and solve the eigenvalue problem by Newton’s method with continuation, including turning points.',
    ],
    'diffusion': [
        'Model a counterflow diffusion flame as a strained mixing layer and express its frozen solution through \\(Z=\\tfrac12\\operatorname{erfc}(\\eta/\\sqrt2)\\).',
        'Derive the Burke–Schumann solution, including the flame temperature for non-unity Lewis numbers.',
        'Trace the S-shaped response curve and interpret ignition and extinction Damköhler numbers.',
        'Reduce the reaction zone to Liñán’s canonical equation and use the extinction correlation \\(\\delta_E(\\gamma)\\).',
        'Implement temperature-controlled continuation to pass the turning points numerically.',
    ],
    'partially-premixed': [
        'Describe the structure of a triple (edge) flame and the physical origin of each branch.',
        'Formulate the Daou–Liñán edge-flame model in a strained mixing layer and identify \\(\\varepsilon=a\\delta_L/S_L\\) as the key parameter.',
        'Use the scalings \\(\\beta\\sqrt\\varepsilon\\) and \\(S_L(Z)\\) to predict when edge flames advance or retreat.',
        'Explain how thermal expansion raises the edge speed towards \\(S_L\\sqrt{\\rho_u/\\rho_b}\\).',
        'Solve the 2D edge-flame eigenvalue problem numerically and compute \\(U(\\varepsilon)\\) for several Lewis numbers.',
    ],
    'two-dimensional': [
        'Formulate premixed flames in a Poiseuille channel flow and define the effective burning speed \\(S_T=U+\\bar u\\).',
        'Derive the thick-flame limit and its Taylor-dispersion description, including \\(\\mathrm{Le}_{\\mathrm{eff}}\\).',
        'Explain depth-averaged (Hele-Shaw) models and the Burke–Schumann slot burner.',
        'Build 2D finite-difference operators with Kronecker products and verify 2D solutions against 1D and asymptotic limits.',
    ],
    'comsol': [
        'Map each thermo-diffusive model onto COMSOL’s Coefficient Form PDE interface term by term.',
        'Treat the flame speed as a global unknown with a pinning constraint, and run auxiliary sweeps for continuation.',
        'Choose meshes, scalings and solvers (MUMPS/PARDISO) that converge, and diagnose common failures.',
        'Drive COMSOL from MATLAB with LiveLink for parameter studies.',
    ],
    'assessment': [
        'Integrate results from all branches to solve unseen problems.',
        'Check numerical answers against asymptotic predictions and physical reasoning.',
        'Find flaws in plausible but incorrect arguments.',
    ],
}
PREREQ = {
    'foundations': 'Vector calculus, ODE/PDE basics, elementary thermodynamics.',
    'premixed': 'Chapter 1 (thermo-diffusive model, \\(\\beta\\), \\(\\mathrm{Le}\\)); Appendix A for matched asymptotics.',
    'diffusion': 'Chapter 1 (coupling functions, mixture fraction); Chapter 2 sections on ZFK and numerics.',
    'partially-premixed': 'Chapters 2 and 3.',
    'two-dimensional': 'Chapters 2–4; Appendix B.',
    'comsol': 'The model of the chapter you want to implement; access to COMSOL Multiphysics.',
    'assessment': 'All core chapters.',
}
LABS = {
    'premixed': [('premixed', 'Premixed flame lab'), ('stability', 'Stability lab')],
    'diffusion': [('diffusion', 'Diffusion flame lab')],
    'partially-premixed': [('flames2d', 'Edge-flame simulator')],
    'two-dimensional': [('flames2d', 'Channel-flame simulator'), ('stability', 'Kuramoto–Sivashinsky')],
    'foundations': [('premixed', 'See \\(\\beta\\) and \\(\\mathrm{Le}\\) at work')],
}


def chapter_intro(info, questions):
    slug = info['slug']
    num = info['num']
    label = ('Chapter %s' % num) if num.isdigit() else (('Appendix %s' % num) if num else info['part'])
    hrs = info.get('minutes', 0)
    t = ('about %d h' % round(hrs / 60)) if hrs >= 90 else ('about %d min' % hrs)
    kinds = {}
    for q in questions:
        kinds[q['kind']] = kinds.get(q['kind'], 0) + 1
    meta = ['<li><span class="meta-k">Study time</span> %s</li>' % t]
    if questions:
        meta.append('<li><span class="meta-k">Workbook</span> %d questions</li>' % len(questions))
    if info.get('branch'):
        meta.append('<li><span class="meta-k">Skill branch</span> <a href="../progress.html#branch-%s">%s</a></li>'
                    % (info['branch'], info['branch']))
    out = ['<nav class="breadcrumb" aria-label="Breadcrumb"><ol><li><a href="../index.html">Home</a></li>'
           '<li><a href="index.html">Learn</a></li><li aria-current="page">%s</li></ol></nav>' % html.escape(info['short']),
           '<header class="chapter-head"><p class="eyebrow">%s</p><h1>%s</h1>' % (label, html.escape(info['title'])),
           '<ul class="chapter-meta">%s</ul></header>' % ''.join(meta)]
    if slug in OUTCOMES:
        lis = ''.join('<li>%s</li>' % o for o in OUTCOMES[slug])
        out.append('<section class="outcomes" aria-labelledby="lo-h"><h2 id="lo-h" class="outcomes-h">'
                   'Learning outcomes</h2><p>By the end of this chapter you should be able to:</p><ol>%s</ol>' % lis)
        extra = []
        if slug in PREREQ:
            extra.append('<p><strong>Before you start:</strong> %s</p>' % PREREQ[slug])
        if slug in LABS:
            extra.append('<p><strong>Explore interactively:</strong> %s</p>' % ' · '.join(
                '<a href="../labs/%s.html">%s</a>' % (s, n) for s, n in LABS[slug]))
        if questions and questions[0]['kind'] == 'Diagnostic':
            extra.append('<p class="diag-note"><strong>Start with the diagnostic questions below.</strong> '
                         'Answer them before reading: they tell you which sections you can skim and which need care. '
                         'Write an attempt in each box; the hint unlocks after one attempt and the worked answer after two.</p>')
        out.append(''.join(extra) + '</section>')
    return '\n'.join(out)


def chapter_outro(info):
    idx = [c['slug'] for c in CHAPTERS].index(info['slug'])
    prev = CHAPTERS[idx - 1] if idx > 0 else None
    nxt = CHAPTERS[idx + 1] if idx + 1 < len(CHAPTERS) else None
    parts = ['<nav class="pager" aria-label="Previous and next chapter">']
    if prev:
        parts.append('<a class="pager-prev" href="%s.html"><span>Previous</span>%s</a>' % (prev['slug'], html.escape(prev['short'])))
    else:
        parts.append('<span></span>')
    if nxt:
        parts.append('<a class="pager-next" href="%s.html"><span>Next</span>%s</a>' % (nxt['slug'], html.escape(nxt['short'])))
    parts.append('</nav>')
    return ''.join(parts)


# -------------------------------------------------------- page fragments
def build_pages(page, render_math):
    """Wrap every fragment in pages/ in the layout. A fragment starts with
    <!--{json meta}-->. Returns search-index entries."""
    search = []
    data_tex = load_data_files(render_math)
    write_ref2d()
    import copy_downloads
    copy_downloads.main()
    for path in sorted(glob.glob(os.path.join(HERE, 'pages', '**', '*.html'), recursive=True)):
        raw = open(path, encoding='utf8').read()
        m = re.match(r'\s*<!--(\{.*?\})-->', raw, re.S)
        meta = json.loads(m.group(1))
        body = raw[m.end():]
        for key, val in data_tex.items():
            body = body.replace('{{%s}}' % key, val)
        body = re.sub(r'\{\{EQ:([^}]+)\}\}', lambda m: equation_block(m.group(1)), body)
        body = re.sub(r'\{\{REF:([^}]+)\}\}', lambda m: label_link(m.group(1)), body)
        body = render_math(body)
        rel = os.path.relpath(path, os.path.join(HERE, 'pages'))
        depth = rel.count(os.sep)
        toc = None
        if meta.get('toc'):
            def _plain(t):
                t = re.sub(r'<span class="katex-mathml">.*?</math></span>', '', t, flags=re.S)
                return html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', t))).strip()
            toc = [(int(l), i, _plain(t))
                   for l, i, t in re.findall(r'<h([23])[^>]*id="([^"]+)"[^>]*>(.*?)</h[23]>', body, re.S)]
        out = page(title=meta['title'], body=body, depth=depth, active=meta.get('active', ''),
                   toc=toc, scripts=meta.get('scripts', []), kind=meta.get('kind', 'page'),
                   description=meta.get('description'), wide=meta.get('wide', False),
                   katex_js=meta.get('katex', False))
        dest = os.path.join(SITE, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        open(dest, 'w', encoding='utf8').write(out)
        text = re.sub(r'<span class="katex-mathml">.*?</span>', ' ', body, flags=re.S)
        text = re.sub(r'<script.*?</script>', ' ', text, flags=re.S)
        text = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', text))).strip()
        search.append({'t': meta['title'], 'p': meta.get('section', 'Page'),
                       'u': rel.replace(os.sep, '/'), 'x': text[:3000]})
    return search


_EQ_CACHE = {}


def _sources():
    if not _EQ_CACHE:
        chdir = os.path.join(os.path.dirname(SITE), 'chapters')
        for c in CHAPTERS:
            _EQ_CACHE[c['slug']] = open(os.path.join(chdir, c['file'] + '.tex'), encoding='utf8').read()
        aux = open(os.path.join(HERE, '.cache', 'main.aux'), encoding='utf8').read()
        _EQ_CACHE['__aux'] = dict(re.findall(r'\\newlabel\{([^}@]+)\}\{\{([^}]*)\}', aux))
    return _EQ_CACHE


def label_link(label):
    """{{REF:label}}: a link 'Eq. (2.2.6)' / 'Figure 4.3' / 'Section 2.4' to the chapter page."""
    src = _sources()
    num = src['__aux'].get(label)
    slug = next((k for k, v in src.items() if not k.startswith('__') and '\\label{%s}' % label in v), None)
    if num is None or slug is None:
        raise SystemExit('unknown label in fragment: ' + label)
    kind = {'eq': 'Eq.', 'fig': 'Figure', 'tab': 'Table', 'sec': 'Section', 'ch': 'Chapter'}.get(label.split(':')[0], '')
    text = '%s (%s)' % (kind, num) if kind == 'Eq.' else '%s %s' % (kind, num)
    return '<a href="../learn/%s.html#%s">%s</a>' % (slug, label, text)


def equation_block(label):
    """{{EQ:label}}: the equation with this label, quoted verbatim from the LaTeX
    source (so the formula sheet cannot drift from the tutorial), with its number
    linking back to the derivation."""
    src = _sources()
    for slug, tex in src.items():
        if slug.startswith('__') or '\\label{%s}' % label not in tex:
            continue
        for m in re.finditer(r'\\begin\{(equation|align)\*?\}(.*?)\\end\{\1\*?\}', tex, re.S):
            body = m.group(2)
            if '\\label{%s}' % label not in body:
                continue
            if m.group(1) == 'align':
                rows = re.split(r'\\\\(?:\[[^\]]*\])?', body)
                body = next(r for r in rows if '\\label{%s}' % label in r).replace('&', '')
            body = re.sub(r'\\label\{[^}]*\}', '', body).strip().rstrip(',.')
            return ('<div class="fs-eq">\\[%s\\]<span class="fs-ref">%s</span></div>'
                    % (body, label_link(label)))
    raise SystemExit('equation not found: ' + label)


def load_data_files(render_math):
    """Glossary, notation, flashcards and formulas are kept as JSON with TeX;
    they are rendered here and written to assets/data, and also offered to the
    fragments as {{placeholders}}."""
    out = {}
    ddir = os.path.join(HERE, 'data')
    adir = os.path.join(SITE, 'assets', 'data')
    os.makedirs(adir, exist_ok=True)
    # glossary ------------------------------------------------------------
    gl = json.load(open(os.path.join(ddir, 'glossary.json'), encoding='utf8'))
    blob = render_math('\n'.join('<div data-i="%d">%s</div>' % (i, g['def']) for i, g in enumerate(gl)))
    defs = dict((int(i), d) for i, d in re.findall(r'<div data-i="(\d+)">(.*?)</div>(?=\n<div data-i=|$)', blob, re.S))
    items = []
    for i, g in enumerate(gl):
        items.append({'term': g['term'], 'aliases': g.get('aliases', []), 'def': defs.get(i, g['def']),
                      'see': g.get('see', ''), 'cat': g.get('cat', '')})
    json.dump(items, open(os.path.join(adir, 'glossary.json'), 'w'), ensure_ascii=False)
    rows = []
    for g in sorted(items, key=lambda g: g['term'].lower()):
        gid = 'g-' + re.sub(r'[^a-z0-9]+', '-', g['term'].lower()).strip('-')
        see = (' <a class="gl-see" href="%s">Read more</a>' % g['see']) if g['see'] else ''
        al = (' <span class="gl-alias">(%s)</span>' % ', '.join(g['aliases'])) if g['aliases'] else ''
        rows.append('<div class="gl-item" id="%s" data-cat="%s"><dt>%s%s</dt><dd>%s%s</dd></div>'
                    % (gid, g['cat'], html.escape(g['term']), al, g['def'], see))
    out['GLOSSARY'] = '<dl class="glossary">%s</dl>' % ''.join(rows)
    # flashcards -----------------------------------------------------------
    fc = json.load(open(os.path.join(ddir, 'flashcards.json'), encoding='utf8'))
    blob = render_math('\n'.join('<div data-i="%d" data-s="f">%s</div>\n<div data-i="%d" data-s="b">%s</div>'
                                 % (i, c['front'], i, c['back']) for i, c in enumerate(fc)))
    sides = {}
    for i, s, d in re.findall(r'<div data-i="(\d+)" data-s="([fb])">(.*?)</div>(?=\n<div data-i=|$)', blob, re.S):
        sides[(int(i), s)] = d
    cards = [{'id': c['id'], 'deck': c['deck'], 'front': sides[(i, 'f')], 'back': sides[(i, 'b')]}
             for i, c in enumerate(fc)]
    json.dump(cards, open(os.path.join(adir, 'flashcards.json'), 'w'), ensure_ascii=False)
    return out


def write_ref2d():
    """Reference curves for the 2D lab, written to assets/data/ref2d.js."""
    import numpy as np
    repo = os.path.dirname(SITE)
    py = np.loadtxt(os.path.join(repo, 'figures', 'data', 'edge_U_vs_eps_Le1.dat'), skiprows=1)
    ch = np.loadtxt(os.path.join(repo, 'figures', 'data', 'poiseuille_ell5.dat'), skiprows=1)
    js = json.load(open(os.path.join(HERE, 'data', 'triple_js_reference.json')))
    ref = {'triplePy': [[round(a, 4), round(b, 4)] for a, b in py],
           'channelPy': [[round(a, 3), round(b, 4), round(c, 4)] for a, b, c in ch],
           'tripleJS': js}
    open(os.path.join(SITE, 'assets', 'data', 'ref2d.js'), 'w').write(
        '/* generated by build/content.py: reference curves for the 2D lab */\nwindow.CM_REF = ' + json.dumps(ref) + ';\n')
