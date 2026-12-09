"""Common page layout of the website (header, navigation, sidebars, footer)."""
import html

SITE_NAME = 'Combustion Modelling'
SITE_SUB = 'An interactive course on premixed, diffusion and partially premixed flames'
REPO_URL = 'https://github.com/falmalki/combustion-modelling-tutorial'

CHAPTERS = [
    dict(slug='preface', file='ch00_preface', num='', numbered=False, short='Preface',
         title='Preface and how to use this tutorial', part='Front matter', minutes=10),
    dict(slug='how-to-use', file='ch00b_socratic', num='', numbered=False, short='Using the workbook',
         title='Using this tutorial as a Socratic workbook', part='Front matter', minutes=10),
    dict(slug='foundations', file='ch01_foundations', num='1', short='Foundations',
         title='Foundations: from the conservation laws to the thermo-diffusive model',
         part='Core chapters', minutes=150, branch='A'),
    dict(slug='premixed', file='ch02_premixed', num='2', short='Premixed flames',
         title='Premixed flames', part='Core chapters', minutes=300, branch='B'),
    dict(slug='diffusion', file='ch03_diffusion', num='3', short='Diffusion flames',
         title='Diffusion (non-premixed) flames', part='Core chapters', minutes=200, branch='C'),
    dict(slug='partially-premixed', file='ch04_partially', num='4', short='Partially premixed flames',
         title='Partially premixed flames: triple flames and edge flames', part='Core chapters',
         minutes=180, branch='D'),
    dict(slug='two-dimensional', file='ch05_twod', num='5', short='Two-dimensional problems',
         title='Two-dimensional problems', part='Core chapters', minutes=180, branch='E'),
    dict(slug='comsol', file='ch06_comsol', num='6', short='COMSOL Multiphysics',
         title='Solving the models with COMSOL Multiphysics', part='Core chapters', minutes=240,
         branch='F'),
    dict(slug='assessment', file='ch07_assessment', num='7', short='Final assessment',
         title='Final mixed assessment', part='Core chapters', minutes=180),
    dict(slug='asymptotics', file='appA_asymptotics', num='A', short='A. Asymptotics primer',
         title='Appendix A: A primer on matched asymptotic expansions', part='Appendices', minutes=40),
    dict(slug='numerics', file='appB_numerics', num='B', short='B. Numerical methods',
         title='Appendix B: Numerical methods in detail', part='Appendices', minutes=40),
    dict(slug='codes', file='appC_codes', num='C', short='C. Reference codes',
         title='Appendix C: Reference codes', part='Appendices', minutes=30),
    dict(slug='references', file='references', num='', numbered=False, short='References',
         title='References', part='Appendices', minutes=5),
]


def chapter_by_file(f):
    for c in CHAPTERS:
        if c['file'] == f:
            return c


NAV = [
    ('learn', 'Learn', 'learn/index.html'),
    ('labs', 'Labs', 'labs/index.html'),
    ('practice', 'Practice', 'practice/index.html'),
    ('resources', 'Resources', 'resources/index.html'),
    ('progress', 'My progress', 'progress.html'),
]


def esc(s):
    return html.escape(s, quote=True)


def sidebar(root, current):
    out = ['<nav class="sidebar" id="sidebar" aria-label="Course contents">',
           '<p class="sidebar-title">Course contents</p>']
    part = None
    for c in CHAPTERS:
        if c['part'] != part:
            if part is not None:
                out.append('</ol>')
            part = c['part']
            out.append('<p class="sidebar-part">%s</p><ol class="sidebar-list">' % esc(part))
        cur = ' aria-current="page"' if isinstance(current, dict) and current['slug'] == c['slug'] else ''
        num = '<span class="sb-num">%s</span>' % c['num'] if c['num'] else '<span class="sb-num"></span>'
        out.append('<li><a href="%slearn/%s.html"%s data-chapter="%s">%s<span class="sb-title">%s</span>'
                   '<span class="sb-progress" aria-hidden="true"></span></a></li>'
                   % (root, c['slug'], cur, c['slug'], num, esc(c['short'])))
    out.append('</ol>')
    out.append('<p class="sidebar-part">Interactive labs</p><ol class="sidebar-list">')
    for slug, name in (('premixed', 'Premixed flame lab'), ('diffusion', 'Diffusion flame lab'),
                       ('stability', 'Stability lab'), ('flames2d', '2D edge &amp; channel flames')):
        cur = ' aria-current="page"' if current == ('lab', slug) else ''
        out.append('<li><a href="%slabs/%s.html"%s><span class="sb-num">&#9881;</span>'
                   '<span class="sb-title">%s</span></a></li>' % (root, slug, cur, name))
    out.append('</ol></nav>')
    return '\n'.join(out)


def page(title, body, depth=0, active='', toc=None, chapter=None, scripts=(),
         kind='page', description=None, styles=(), wide=False, katex_js=False):
    root = '../' * depth
    desc = description or SITE_SUB
    nav = []
    for key, name, href in NAV:
        cur = ' aria-current="page"' if key == active else ''
        nav.append('<li><a href="%s%s"%s>%s</a></li>' % (root, href, cur, name))
    toc_html = ''
    if toc:
        items = ''.join('<li class="toc-l%d"><a href="#%s">%s</a></li>' % (lvl, hid, esc(txt))
                        for lvl, hid, txt in toc)
        toc_html = ('<aside class="toc" aria-label="On this page"><p class="toc-title">On this page</p>'
                    '<ol>%s</ol></aside>' % items)
    current = chapter if chapter else (('lab', active.split(':')[1]) if active.startswith('labs:') else None)
    if active.startswith('labs:'):
        active_nav = 'labs'
    else:
        active_nav = active
    nav = []
    for key, name, href in NAV:
        cur = ' aria-current="page"' if key == active_nav else ''
        nav.append('<li><a href="%s%s"%s>%s</a></li>' % (root, href, cur, name))
    js = ''.join('<script src="%sassets/js/%s" defer></script>' % (root, s) for s in scripts)
    css = ''.join('<link rel="stylesheet" href="%sassets/css/%s">' % (root, s) for s in styles)
    katex = ('<script src="%sassets/vendor/katex/katex.min.js" defer></script>' % root) if katex_js else ''
    layout_cls = 'layout' + (' layout-wide' if wide else '') + (' has-toc' if toc_html else '')
    return f'''<!DOCTYPE html>
<html lang="en" data-root="{root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} · {SITE_NAME}</title>
<meta name="description" content="{esc(desc)}">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="{root}assets/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="{root}assets/vendor/katex/katex.min.css">
<link rel="stylesheet" href="{root}assets/css/site.css">
{css}
<script>/* apply saved theme before first paint (avoids a flash) */
try{{var t=localStorage.getItem('cm-theme');if(t)document.documentElement.dataset.theme=t;}}catch(e){{}}</script>
<script src="{root}assets/js/core.js" defer></script>
{katex}{js}
</head>
<body class="kind-{kind}">
<a class="skip-link" href="#main">Skip to main content</a>
<header class="topbar">
  <button class="icon-btn sidebar-toggle" type="button" aria-controls="sidebar" aria-expanded="false" aria-label="Show course contents">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
  <a class="brand" href="{root}index.html"><svg class="brand-logo" viewBox="0 0 32 32" aria-hidden="true"><use href="{root}assets/img/icons.svg#flame"/></svg>
    <span class="brand-name">{SITE_NAME}</span></a>
  <nav class="mainnav" aria-label="Main"><ul>{''.join(nav)}</ul></nav>
  <div class="topbar-tools">
    <button class="icon-btn search-open" type="button" aria-label="Search the course (press /)" title="Search (/)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
    <button class="icon-btn theme-toggle" type="button" aria-label="Switch colour theme" title="Light / dark theme">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></button>
  </div>
  <div class="read-progress" aria-hidden="true"><span></span></div>
</header>
<div class="{layout_cls}">
{sidebar(root, current)}
<main id="main" tabindex="-1">
{body}
</main>
{toc_html}
</div>
<footer class="sitefoot">
  <div class="foot-inner">
    <p><strong>{SITE_NAME}</strong> — {SITE_SUB}. Written in the notation of the thermo-diffusive literature
    (Zeldovich, Liñán, Sivashinsky, Matalon, Daou and co-workers).</p>
    <p><a href="{root}about.html">About &amp; accessibility</a> · <a href="{root}resources/downloads.html">PDF &amp; code downloads</a> ·
    <a href="{REPO_URL}">Source on GitHub</a> · <a href="{root}resources/cite.html">How to cite</a></p>
  </div>
</footer>
<div class="search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-label" hidden>
  <div class="search-panel">
    <label id="search-label" for="search-input" class="visually-hidden">Search the course</label>
    <input id="search-input" type="search" placeholder="Search chapters, labs, glossary…" autocomplete="off" aria-describedby="search-help" aria-controls="search-results">
    <p id="search-help" class="visually-hidden">Results update as you type. Use the arrow keys to move through results and Enter to open one.</p>
    <ul id="search-results" role="listbox" aria-label="Search results"></ul>
    <p class="search-foot"><kbd>Esc</kbd> to close · <kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>Enter</kbd> to open</p>
  </div>
</div>
<div class="glossary-pop" role="tooltip" id="glossary-pop" hidden></div>
</body>
</html>
'''
