/* core.js — shared behaviour of every page:
   theme, navigation, reading progress, table of contents, search,
   glossary pop-ups, copy buttons, and the learner's progress store. */
(function () {
  'use strict';
  const root = document.documentElement.dataset.root || '';
  const CM = (window.CM = window.CM || {});
  CM.root = root;

  /* ------------------------------------------------------------ store */
  // Everything the learner does is kept in localStorage (never sent anywhere).
  const KEY = 'cm-progress-v1';
  const blank = () => ({ v: 1, questions: {}, cards: {}, labs: {}, visited: {}, created: Date.now() });
  CM.store = {
    load() {
      try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); }
      catch (e) { return blank(); }
    },
    save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } },
    update(fn) { const s = this.load(); fn(s); this.save(s); document.dispatchEvent(new CustomEvent('cm:progress')); return s; },
    q(id) { return this.load().questions[id] || null; },
    export() { return JSON.stringify(this.load(), null, 1); },
    import(text) { const s = JSON.parse(text); if (!s || !s.questions) throw new Error('Not a progress file'); this.save(s); },
    reset() { try { localStorage.removeItem(KEY); } catch (e) {} },
  };

  /* ---------------------------------------------- skill-level rules */
  // Mirrors the socratic-tutor levelling rules (see the Progress page):
  //  1 attempted  2 some success  3 correct on >= 2 different questions
  //  4 + an unprompted success (no hint) on a checkpoint / flaw / assessment / review question
  //  5 + a successful spaced review at least one day after the first success
  CM.SKILLS = [
    ['A', 'Foundations', [['A1', 'Non-dimensionalisation; meaning and size of β, α'], ['A2', 'Thermo-diffusive model: derivation and limitations'], ['A3', 'Coupling functions, excess enthalpy, mixture fraction']]],
    ['B', 'Premixed flames', [['B1', 'Planar flame as a nonlinear eigenvalue problem'], ['B2', 'ZFK large-activation-energy asymptotics'], ['B3', 'NEF reaction-sheet model and jump conditions'], ['B4', 'Heat loss, extinction, stretch and Markstein number'], ['B5', 'Diffusive-thermal and hydrodynamic instabilities'], ['B6', 'Numerics: discretisation, Newton, pinning, continuation']]],
    ['C', 'Diffusion flames', [['C1', 'Burke–Schumann limit (unit and non-unity Le)'], ['C2', 'S-shaped curve, ignition and extinction'], ['C3', 'Liñán’s diffusion-flame regime'], ['C4', 'Temperature-controlled continuation']]],
    ['D', 'Partially premixed flames', [['D1', 'Edge-flame model in a strained mixing layer'], ['D2', 'Scalings, S_L(Z), front kinematics'], ['D3', 'Edge speeds: sign, Lewis-number and expansion effects']]],
    ['E', 'Two-dimensional problems', [['E1', 'Flames in channels (formulation, thin-flame limit)'], ['E2', 'Thick-flame limit and Taylor dispersion'], ['E3', '2D numerics and verification']]],
    ['F', 'COMSOL', [['F1', 'Mapping equations to the Coefficient Form PDE'], ['F2', 'Eigenvalues, continuation and turning points in COMSOL'], ['F3', 'Meshing, solver settings, troubleshooting']]],
  ];
  const UNPROMPTED = ['Checkpoint', 'Find the flaw', 'Assessment', 'Review'];
  CM.skillLevels = function (questionsMeta) {
    // questionsMeta: {qid: {skill, kind}}
    const s = CM.store.load();
    const out = {};
    CM.SKILLS.forEach(([, , list]) => list.forEach(([k]) => (out[k] = { level: 0, got: 0, attempted: 0, evidence: [] })));
    for (const [qid, rec] of Object.entries(s.questions)) {
      const meta = questionsMeta[qid] || rec.meta;
      if (!meta || !out[meta.skill]) continue;
      const o = out[meta.skill];
      if (rec.attempts && rec.attempts.length) o.attempted++;
      if (rec.rating === 'got' || rec.rating === 'partial') o.some = true;
      if (rec.rating === 'got') {
        o.got++;
        if (!rec.hintSeen && UNPROMPTED.includes(meta.kind)) o.unprompted = true;
      }
      if (rec.review && rec.review.passes > 0 && rec.firstGot && rec.review.lastPass - rec.firstGot > 864e5) o.spaced = true;
      o.evidence.push(qid);
    }
    for (const o of Object.values(out)) {
      let L = 0;
      if (o.attempted > 0) L = 1;
      if (o.some) L = 2;
      if (o.got >= 2) L = 3;
      if (L === 3 && o.unprompted) L = 4;
      if (L === 4 && o.spaced) L = 5;
      o.level = L;
    }
    return out;
  };

  /* ---------------------------------------------------------- theme */
  function currentTheme() {
    const t = document.documentElement.dataset.theme;
    if (t) return t;
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  CM.theme = currentTheme;
  function initTheme() {
    const b = document.querySelector('.theme-toggle');
    if (!b) return;
    const label = () => b.setAttribute('aria-label', currentTheme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    label();
    b.addEventListener('click', () => {
      const next = currentTheme() === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('cm-theme', next); } catch (e) {}
      label();
      document.dispatchEvent(new CustomEvent('cm:theme'));
    });
  }

  /* ----------------------------------------------------- navigation */
  function initNav() {
    const btn = document.querySelector('.sidebar-toggle');
    const sb = document.getElementById('sidebar');
    if (!btn || !sb) return;
    const set = (open) => {
      sb.classList.toggle('open', open);
      document.body.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Hide course contents' : 'Show course contents');
      if (open) (sb.querySelector('[aria-current]') || sb.querySelector('a')).focus();
    };
    btn.addEventListener('click', () => set(!sb.classList.contains('open')));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sb.classList.contains('open')) { set(false); btn.focus(); } });
    document.addEventListener('click', (e) => {
      if (sb.classList.contains('open') && !sb.contains(e.target) && !btn.contains(e.target)) set(false);
    });
    const cur = sb.querySelector('[aria-current]');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }

  function initReadingProgress() {
    const bar = document.querySelector('.read-progress span');
    if (!bar || !document.body.classList.contains('kind-chapter')) return;
    let ticking = false;
    const upd = () => {
      const h = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (h > 0 ? (100 * scrollY) / h : 0).toFixed(1) + '%';
      ticking = false;
    };
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(upd); } }, { passive: true });
    upd();
  }

  function initToc() {
    const links = [...document.querySelectorAll('.toc a')];
    if (!links.length || !('IntersectionObserver' in window)) return;
    const map = new Map(links.map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
    const visible = new Set();
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id)));
      let best = null;
      for (const id of map.keys()) if (visible.has(id)) { best = id; break; }
      if (best) { links.forEach((a) => a.classList.remove('active')); map.get(best).classList.add('active'); }
    }, { rootMargin: '-60px 0px -70% 0px' });
    map.forEach((a, id) => { const el = document.getElementById(id); if (el) obs.observe(el); });
  }

  function initCopy() {
    document.querySelectorAll('.copy-code').forEach((b) => {
      b.addEventListener('click', async () => {
        const pre = b.closest('p').nextElementSibling;
        try { await navigator.clipboard.writeText(pre.innerText); b.textContent = 'Copied'; }
        catch (e) { b.textContent = 'Select & copy manually'; }
        setTimeout(() => (b.textContent = 'Copy'), 1600);
      });
    });
  }

  /* --------------------------------------------------------- search */
  let index = null;
  async function loadIndex() {
    if (index) return index;
    const r = await fetch(root + 'assets/data/search-index.json');
    index = await r.json();
    index.forEach((d) => { d._t = d.t.toLowerCase(); d._x = d.x.toLowerCase(); });
    return index;
  }
  function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
  function snippet(text, terms) {
    const low = text.toLowerCase();
    let i = -1;
    for (const t of terms) { i = low.indexOf(t); if (i >= 0) break; }
    const start = Math.max(0, i - 60);
    let s = escapeHtml((start > 0 ? '…' : '') + text.slice(start, start + 180) + '…');
    terms.forEach((t) => { if (t.length > 1) s = s.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); });
    return s;
  }
  function initSearch() {
    const dlg = document.querySelector('.search-dialog');
    const input = document.getElementById('search-input');
    const list = document.getElementById('search-results');
    const opener = document.querySelector('.search-open');
    if (!dlg) return;
    let lastFocus = null, sel = -1;
    const open = () => { lastFocus = document.activeElement; dlg.hidden = false; input.focus(); input.select(); loadIndex(); };
    const close = () => { dlg.hidden = true; if (lastFocus) lastFocus.focus(); };
    opener && opener.addEventListener('click', open);
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (e.key === '/' && !['input', 'textarea', 'select'].includes(tag) && !e.target.isContentEditable) { e.preventDefault(); open(); }
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); open(); }
    });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
    const render = async () => {
      const q = input.value.trim().toLowerCase();
      const idx = await loadIndex();
      if (!q) { list.innerHTML = ''; return; }
      const terms = q.split(/\s+/).filter(Boolean);
      const scored = [];
      for (const d of idx) {
        let sc = 0, ok = true;
        for (const t of terms) {
          const inT = d._t.includes(t), inX = d._x.includes(t);
          if (!inT && !inX) { ok = false; break; }
          sc += (inT ? 10 : 0) + (inX ? 1 + Math.min(5, d._x.split(t).length - 1) * 0.3 : 0);
        }
        if (ok) scored.push([sc, d]);
      }
      scored.sort((a, b) => b[0] - a[0]);
      sel = scored.length ? 0 : -1;
      list.innerHTML = scored.slice(0, 25).map(([, d], i) =>
        `<li><a role="option" id="sr-${i}" href="${root}${d.u}" aria-selected="${i === 0}"><span class="r-p">${escapeHtml(d.p)}</span> <span class="r-t">${escapeHtml(d.t)}</span><span class="r-x">${snippet(d.x, terms)}</span></a></li>`
      ).join('') || '<li class="q-meta-note" style="padding:.8rem">No results. Try a symbol name (e.g. “Markstein”, “Burke”, “edge flame”).</li>';
      input.setAttribute('aria-activedescendant', sel >= 0 ? 'sr-0' : '');
    };
    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
      const items = [...list.querySelectorAll('a')];
      if (e.key === 'Escape') { close(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!items.length) return;
        sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach((a, i) => a.setAttribute('aria-selected', String(i === sel)));
        items[sel].scrollIntoView({ block: 'nearest' });
        input.setAttribute('aria-activedescendant', items[sel].id);
      } else if (e.key === 'Enter' && items[sel]) { location.href = items[sel].href; }
    });
    // keep focus inside the dialog
    dlg.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = [input, ...list.querySelectorAll('a')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); input.focus(); }
    });
  }

  /* ------------------------------------------------------- glossary */
  // First occurrence of each glossary term in the prose becomes a focusable
  // term with a definition pop-up (hover, focus, or tap).
  async function initGlossary() {
    const prose = document.querySelector('.prose');
    if (!prose) return;
    let gl;
    try { gl = await (await fetch(root + 'assets/data/glossary.json')).json(); } catch (e) { return; }
    const pop = document.getElementById('glossary-pop');
    const entries = [];
    gl.forEach((g, i) => [g.term, ...(g.aliases || [])].forEach((name) => {
      if (name.length >= 4) entries.push({ name, i });
    }));
    entries.sort((a, b) => b.name.length - a.name.length);
    const done = new Set();
    const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest('.katex, code, pre, a, h1, h2, h3, h4, h5, .q-answer, .q-hint, figcaption, .gl-term, table, .box-title')) return NodeFilter.FILTER_REJECT;
        return n.nodeValue.trim().length > 3 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (done.size === gl.length) break;
      for (const e of entries) {
        if (done.has(e.i)) continue;
        const re = new RegExp('\\b' + e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
        const m = re.exec(node.nodeValue);
        if (!m) continue;
        done.add(e.i);
        const after = node.splitText(m.index);
        after.splitText(m[0].length);
        const span = document.createElement('span');
        span.className = 'gl-term';
        span.tabIndex = 0;
        span.dataset.gi = e.i;
        span.setAttribute('aria-describedby', 'glossary-pop');
        span.textContent = after.nodeValue;
        after.replaceWith(span);
        break; // one term per text node keeps things simple
      }
    }
    let hideT = null;
    const show = (el) => {
      clearTimeout(hideT);
      const g = gl[+el.dataset.gi];
      pop.innerHTML = `<strong>${escapeHtml(g.term)}</strong>${g.def}` + (g.see ? ` <a href="${root}${g.see.replace(/^\.\.\//, '')}">More</a>` : '') +
        ` <a href="${root}resources/glossary.html">Glossary</a>`;
      pop.hidden = false;
      const r = el.getBoundingClientRect();
      const w = Math.min(352, innerWidth - 16);
      pop.style.left = Math.max(8, Math.min(scrollX + r.left, scrollX + innerWidth - w - 8)) + 'px';
      pop.style.top = (scrollY + r.bottom + 6) + 'px';
    };
    const hide = () => { hideT = setTimeout(() => (pop.hidden = true), 250); };
    prose.addEventListener('mouseover', (e) => { const t = e.target.closest('.gl-term'); if (t) show(t); });
    prose.addEventListener('mouseout', (e) => { if (e.target.closest('.gl-term')) hide(); });
    prose.addEventListener('focusin', (e) => { const t = e.target.closest('.gl-term'); if (t) show(t); });
    prose.addEventListener('focusout', (e) => { if (e.target.closest('.gl-term')) hide(); });
    pop.addEventListener('mouseover', () => clearTimeout(hideT));
    pop.addEventListener('mouseout', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pop.hidden = true; });
  }

  /* ------------------------------------- sidebar progress per chapter */
  async function initSidebarProgress() {
    const links = document.querySelectorAll('.sidebar [data-chapter]');
    if (!links.length) return;
    const s = CM.store.load();
    const per = {};
    for (const [qid, rec] of Object.entries(s.questions)) {
      if (!rec.meta) continue;
      const p = rec.meta.page;
      per[p] = per[p] || 0;
      if (rec.rating === 'got' || rec.rating === 'partial') per[p]++;
    }
    let counts;
    try { counts = JSON.parse(sessionStorage.getItem('cm-qcounts') || 'null'); } catch (e) {}
    if (!counts) {
      try {
        const qs = await (await fetch(root + 'assets/data/questions.json')).json();
        counts = {};
        qs.forEach((q) => (counts[q.page] = (counts[q.page] || 0) + 1));
        sessionStorage.setItem('cm-qcounts', JSON.stringify(counts));
      } catch (e) { return; }
    }
    links.forEach((a) => {
      const n = counts[a.dataset.chapter], d = per[a.dataset.chapter] || 0;
      if (!n || !d) return;
      const sp = a.querySelector('.sb-progress');
      sp.style.setProperty('--p', Math.round((100 * d) / n));
      sp.title = `${d} of ${n} workbook questions done`;
    });
  }

  CM.announce = function (msg) {
    let lr = document.getElementById('cm-live');
    if (!lr) {
      lr = document.createElement('div');
      lr.id = 'cm-live'; lr.className = 'visually-hidden';
      lr.setAttribute('aria-live', 'polite'); lr.setAttribute('role', 'status');
      document.body.appendChild(lr);
    }
    lr.textContent = '';
    setTimeout(() => (lr.textContent = msg), 50);
  };

  /* Wide equations and code blocks scroll horizontally: make exactly the ones
     that overflow reachable by keyboard (WCAG 2.1.1), and label them. */
  function initScrollables() {
    const mark = () => document.querySelectorAll('.math-display, pre, .katex-display').forEach((el) => {
      const over = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (over && !el.hasAttribute('tabindex')) {
        el.tabIndex = 0; el.dataset.scrollFocus = '1';
        el.setAttribute('role', 'region');
        el.setAttribute('aria-label', el.tagName === 'PRE' ? 'Code listing, scrollable' : 'Equation, scrolls horizontally');
      } else if (!over && el.dataset.scrollFocus) {
        el.removeAttribute('tabindex'); el.removeAttribute('role'); el.removeAttribute('aria-label'); delete el.dataset.scrollFocus;
      }
    });
    mark();
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(mark, 200); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(mark);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initScrollables();
    initTheme(); initNav(); initReadingProgress(); initToc(); initCopy(); initSearch(); initGlossary(); initSidebarProgress();
    const path = location.pathname.split('/').slice(-2).join('/');
    CM.store.update((s) => { s.visited[path] = Date.now(); s.lastPage = { path: location.pathname, title: document.title, t: Date.now() }; });
  });
})();
