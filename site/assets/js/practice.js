/* practice.js — review queue (spaced repetition), placement diagnostic,
   flashcards and the progress / skill-map page. Loaded on those pages only. */
(function () {
  'use strict';
  const CM = window.CM;
  const $ = (s) => document.querySelector(s);
  const root = CM.root;
  let QS = null;
  async function questions() {
    if (QS) return QS;
    QS = await (await fetch(root + 'assets/data/questions.json')).json();
    return QS;
  }
  const meta = (qs) => Object.fromEntries(qs.map((q) => [q.id, { skill: q.skill, kind: q.kind, page: q.page }]));
  const day = 864e5;
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

  /* Render a question from questions.json as a live workbook question. */
  function questionCard(q, extra = '') {
    const sec = document.createElement('section');
    sec.className = 'q q-' + ({ Diagnostic: 'diagq', 'Predict first': 'predictq', Checkpoint: 'checkq', 'Find the flaw': 'flawq', 'Run it': 'codeq', Review: 'reviewq', Assessment: 'finalq' }[q.kind] || 'diagq');
    sec.id = 'rv-' + q.anchor;
    sec.dataset.qid = q.id; sec.dataset.kind = q.kind; sec.dataset.skill = q.skill; sec.dataset.page = q.page;
    sec.innerHTML = `<h3 class="q-head"><span class="q-kind">${esc(q.kind)}</span> <span class="q-num">Q${esc(q.id)}</span>` +
      `<a class="q-skill" href="${root}progress.html#skill-${q.skill}">${q.skill}</a></h3>` +
      `<div class="q-text">${q.q}</div>` +
      (q.hint ? `<div class="q-hint" hidden><p class="q-label">Hint</p>${q.hint}</div>` : '') +
      (q.a ? `<div class="q-answer" hidden><p class="q-label">Worked answer</p>${q.a}</div>` : '') +
      `<p class="q-meta-note">From <a href="${root}learn/${q.page}.html#${q.anchor}">${esc(q.page.replace(/-/g, ' '))}</a>. ${extra}</p>`;
    return sec;
  }

  /* --------------------------------------------------- review queue */
  async function initReview() {
    const box = $('#review-queue');
    if (!box) return;
    const qs = await questions();
    const byId = Object.fromEntries(qs.map((q) => [q.id, q]));
    const s = CM.store.load(), now = Date.now();
    const due = Object.entries(s.questions).filter(([id, r]) => r.review && r.review.due <= now && byId[id])
      .sort((a, b) => a[1].review.due - b[1].review.due);
    const upcoming = Object.entries(s.questions).filter(([id, r]) => r.review && r.review.due > now && byId[id]).sort((a, b) => a[1].review.due - b[1].review.due);
    $('#review-count').textContent = due.length;
    $('#review-next').textContent = upcoming.length ? new Date(upcoming[0][1].review.due).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '–';
    if (!due.length) {
      box.innerHTML = '<p class="notice">Nothing is due. Questions you rate in the chapters are scheduled here after 1, 3, 7, 21 and 60 days, and missed ones come back sooner. Meanwhile, try the <a href="diagnostic.html">placement diagnostic</a> or the <a href="flashcards.html">flashcards</a>.</p>';
      return;
    }
    box.innerHTML = '';
    // review = answer again from scratch: previous attempts are kept but the answer is hidden again
    due.slice(0, 10).forEach(([id]) => {
      const q = byId[id];
      const card = questionCard(q, 'This is a spaced review: answer from memory before opening anything.');
      const rate = document.createElement('div');
      rate.className = 'q-rate';
      rate.innerHTML = `<p>After answering from memory, check the worked answer and rate your recall:</p>
        <div class="btn-row"><button type="button" class="btn" data-show>Show worked answer</button>
        <button type="button" class="btn btn-ok" data-r="got">Recalled it</button><button type="button" class="btn btn-warn" data-r="partial">Partly</button><button type="button" class="btn btn-bad" data-r="missed">Forgot</button></div><p class="q-meta-note" data-out></p>`;
      card.appendChild(rate);
      rate.addEventListener('click', (e) => {
        if (e.target.closest('[data-show]')) { const a = card.querySelector('.q-answer'); if (a) a.hidden = false; const h = card.querySelector('.q-hint'); if (h) h.hidden = false; }
        const b = e.target.closest('[data-r]');
        if (!b) return;
        CM.store.update((st) => {
          const r = st.questions[id];
          r.review.passes = (r.review.passes || 0) + (b.dataset.r === 'got' ? 1 : 0);
          if (b.dataset.r === 'got') r.review.lastPass = Date.now();
          r.review.history = (r.review.history || []).concat([{ t: Date.now(), r: b.dataset.r }]);
          CM.schedule(r, b.dataset.r);
        });
        const r = CM.store.q(id);
        rate.querySelector('[data-out]').textContent = 'Next review: ' + new Date(r.review.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + '.';
        rate.querySelectorAll('[data-r]').forEach((x) => (x.disabled = true));
        CM.announce('Review recorded.');
      });
      box.appendChild(card);
    });
  }

  /* ---------------------------------------------- placement diagnostic */
  async function initDiagnostic() {
    const box = $('#diag-box');
    if (!box) return;
    const qs = await questions();
    const branches = ['A', 'B', 'C', 'D', 'E', 'F'];
    const pick = branches.map((b) => qs.find((q) => q.skill[0] === b && q.kind === 'Diagnostic') || qs.find((q) => q.skill[0] === b)).filter(Boolean);
    let i = 0;
    const results = {};
    const render = () => {
      box.innerHTML = '';
      if (i >= pick.length) {
        const order = branches.filter((b) => results[b] !== 'got');
        box.innerHTML = `<div class="callout"><h3>Your suggested path</h3><p>Branches you answered confidently: <strong>${branches.filter((b) => results[b] === 'got').join(', ') || 'none yet'}</strong>.</p>
          <p>Recommended order: ${order.length ? order.map((b) => `<a href="${root}progress.html#branch-${b}">${b}</a>`).join(' → ') : 'everything looks solid: go to the <a href="' + root + 'learn/assessment.html">final assessment</a>'}.
          Branch B (premixed flames) underpins the rest; start there if it is on the list.</p>
          <p><a class="btn btn-primary" href="${root}progress.html">Open the skill map</a></p></div>`;
        return;
      }
      const q = pick[i];
      const prog = document.createElement('p');
      prog.className = 'q-meta-note';
      prog.textContent = `Question ${i + 1} of ${pick.length}: branch ${q.skill[0]}. Answer in your own words; there is no penalty for being wrong.`;
      box.appendChild(prog);
      const card = questionCard(q);
      box.appendChild(card);
      CM.enhanceQuestion(card);
      const next = document.createElement('div');
      next.className = 'btn-row';
      next.style.marginTop = '.5rem';
      next.innerHTML = '<button type="button" class="btn btn-primary" data-next>Next question</button>';
      box.appendChild(next);
      next.addEventListener('click', () => {
        const r = CM.store.q(q.id);
        results[q.skill[0]] = r && r.rating;
        i++; render(); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const h = box.querySelector('.q-head, h3'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
      });
    };
    render();
  }

  /* ------------------------------------------------------- flashcards */
  async function initFlashcards() {
    const el = $('#fc');
    if (!el) return;
    const cards = await (await fetch(root + 'assets/data/flashcards.json')).json();
    const decks = ['All', ...new Set(cards.map((c) => c.deck))];
    const sel = $('#fc-deck');
    sel.innerHTML = decks.map((d) => `<option>${d}</option>`).join('');
    let queue = [], cur = null;
    const build = () => {
      const s = CM.store.load(), now = Date.now();
      queue = cards.filter((c) => sel.value === 'All' || c.deck === sel.value)
        .map((c) => ({ c, st: s.cards[c.id] || { box: 0, due: 0 } }))
        .sort((a, b) => a.st.due - b.st.due);
      const dueN = queue.filter((x) => x.st.due <= now).length;
      $('#fc-due').textContent = `${dueN} due · ${queue.length} in deck`;
      const known = queue.filter((x) => x.st.box >= 2).length;
      $('#fc-meter').style.width = (100 * known / Math.max(1, queue.length)).toFixed(0) + '%';
      $('#fc-known').textContent = `${known} of ${queue.length} well known (box ≥ 3)`;
      show(queue[0]);
    };
    const show = (x) => {
      cur = x;
      el.classList.remove('flipped');
      if (!x) return;
      el.querySelector('.fc-front .fc-body').innerHTML = x.c.front;
      el.querySelector('.fc-back .fc-body').innerHTML = x.c.back;
      el.querySelectorAll('.fc-deck').forEach((d) => (d.textContent = x.c.deck));
      $('#fc-flip').focus({ preventScroll: true });
      $('#fc-grade').hidden = true;
      el.querySelector('.fc-back').setAttribute('aria-hidden', 'true');
    };
    const flip = () => { el.classList.toggle('flipped'); const f = el.classList.contains('flipped'); $('#fc-grade').hidden = !f; el.querySelector('.fc-back').setAttribute('aria-hidden', String(!f)); el.querySelector('.fc-front').setAttribute('aria-hidden', String(f)); if (f) CM.announce('Answer: ' + el.querySelector('.fc-back').innerText.slice(0, 200)); };
    $('#fc-flip').addEventListener('click', flip);
    el.addEventListener('click', flip);
    document.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === ' ' && e.target === document.body) { e.preventDefault(); flip(); }
      if (el.classList.contains('flipped') && ['1', '2', '3'].includes(e.key)) grade(['again', 'hard', 'good'][+e.key - 1]);
    });
    const grade = (g) => {
      if (!cur) return;
      CM.store.update((s) => {
        const st = s.cards[cur.c.id] || { box: 0 };
        st.box = g === 'good' ? Math.min(st.box + 1, 5) : g === 'hard' ? Math.max(st.box, 0) : 0;
        st.due = Date.now() + (g === 'again' ? 60e3 : [0.5, 1, 3, 7, 21, 60][st.box] * day);
        s.cards[cur.c.id] = st;
      });
      build();
    };
    $('#fc-grade').addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (b) grade(b.dataset.g); });
    sel.addEventListener('change', build);
    build();
  }

  /* -------------------------------------------------- progress page */
  async function initProgress() {
    const tbl = $('#skillmap');
    if (!tbl) return;
    const qs = await questions();
    const M = meta(qs);
    const L = CM.skillLevels(M);
    const counts = {};
    qs.forEach((q) => (counts[q.skill] = (counts[q.skill] || 0) + 1));
    let rows = '', asc = 'Skill map (target: 4 in every subskill)\n\n';
    const bar = (n) => '[' + '█'.repeat(n) + '·'.repeat(5 - n) + ']';
    for (const [b, name, list] of CM.SKILLS) {
      rows += `<tr class="branch" id="branch-${b}"><th colspan="4" scope="colgroup">${b}. ${name}</th></tr>`;
      asc += `${b}. ${name}\n`;
      for (const [k, desc] of list) {
        const o = L[k];
        const cells = [1, 2, 3, 4, 5].map((n) => `<i class="${n <= o.level ? 'on' : ''}${n === 4 ? ' target' : ''}"></i>`).join('');
        const qlinks = qs.filter((q) => q.skill === k).slice(0, 6).map((q) => `<a href="${root}learn/${q.page}.html#${q.anchor}">Q${q.id}</a>`).join(' ');
        rows += `<tr id="skill-${k}"><th scope="row">${k}</th><td>${esc(desc)}<br><span class="q-meta-note">${counts[k] || 0} questions: ${qlinks}</span></td>` +
          `<td><span class="lvl" role="img" aria-label="Level ${o.level} of 5">${cells}</span></td><td>${o.level}/5</td></tr>`;
        asc += `  ${k} ${bar(o.level)} ${o.level}  ${desc}\n`;
      }
    }
    tbl.querySelector('tbody').innerHTML = rows;
    $('#ascii').textContent = asc;
    const s = CM.store.load();
    const recs = Object.values(s.questions);
    $('#st-att').textContent = recs.filter((r) => r.attempts && r.attempts.length).length;
    $('#st-got').textContent = recs.filter((r) => r.rating === 'got').length;
    $('#st-due').textContent = recs.filter((r) => r.review && r.review.due <= Date.now()).length;
    const lv = Object.values(L).map((o) => o.level);
    $('#st-avg').textContent = (lv.reduce((a, b) => a + b, 0) / lv.length).toFixed(1);
    // weakest skills -> recommendation
    const weakest = Object.entries(L).sort((a, b) => a[1].level - b[1].level || a[0].localeCompare(b[0])).slice(0, 3);
    $('#next-steps').innerHTML = weakest.map(([k, o]) => {
      const q = qs.find((q) => q.skill === k && !(s.questions[q.id] && s.questions[q.id].rating === 'got'));
      return `<li><strong>${k}</strong> (level ${o.level}): ${q ? `try <a href="${root}learn/${q.page}.html#${q.anchor}">Q${q.id}</a> (${q.kind})` : 'all questions done; schedule a review'}</li>`;
    }).join('');
    // save / resume (the tutor's "save state" / "resume from:")
    $('#export').addEventListener('click', () => CM.download(new Blob([CM.store.export()], { type: 'application/json' }), 'combustion-progress.json'));
    $('#copy-state').addEventListener('click', async () => {
      const lines = Object.entries(L).map(([k, o]) => `${k}:${o.level}`).join(' ');
      const text = `resume from: combustion-modelling skill map ${lines}`;
      try { await navigator.clipboard.writeText(text); $('#copy-out').textContent = 'Copied. Paste it into a socratic-tutor session to continue there.'; }
      catch (e) { $('#copy-out').textContent = text; }
    });
    $('#import').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { CM.store.import(await f.text()); location.reload(); } catch (err) { alert('Could not read that file: ' + err.message); }
    });
    $('#reset').addEventListener('click', () => { if (confirm('Delete all your progress in this browser? This cannot be undone.')) { CM.store.reset(); location.reload(); } });
  }

  document.addEventListener('DOMContentLoaded', () => { initReview(); initDiagnostic(); initFlashcards(); initProgress(); });
})();
