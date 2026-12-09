/* workbook.js — "earn the answer" behaviour of the workbook questions.
   Rules (from the socratic-tutor design):
     * write an attempt before anything is revealed;
     * the hint unlocks after one attempt, the worked answer after two;
     * after reading the answer, rate your own attempt honestly;
     * questions you rated are scheduled for spaced review (1, 3, 7, 21 days).
   Without JavaScript the questions still read normally (answers stay hidden). */
(function () {
  'use strict';
  const CM = window.CM;
  const LEITNER = [1, 3, 7, 21, 60]; // days

  function fmt(t) {
    const d = new Date(t);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' +
      d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  CM.schedule = function (rec, rating) {
    const now = Date.now();
    rec.review = rec.review || { box: 0, passes: 0 };
    if (rating === 'got') rec.review.box = Math.min(rec.review.box + 1, LEITNER.length - 1);
    else if (rating === 'partial') rec.review.box = Math.max(rec.review.box, 0);
    else rec.review.box = 0;
    rec.review.due = now + LEITNER[rec.review.box] * 864e5 * (rating === 'missed' ? 0.5 : 1);
  };

  function enhance(sec) {
    const qid = sec.dataset.qid;
    const meta = { skill: sec.dataset.skill, kind: sec.dataset.kind, page: sec.dataset.page || (location.pathname.split('/').pop() || '').replace('.html', ''), anchor: sec.id };
    const hint = sec.querySelector('.q-hint');
    const ans = sec.querySelector('.q-answer');
    const head = sec.querySelector('.q-head');

    const status = document.createElement('span');
    status.className = 'q-status';
    head.insertBefore(status, head.querySelector('.q-skill'));

    const work = document.createElement('div');
    work.className = 'q-work';
    const taId = sec.id + '-ta';
    work.innerHTML = `
      <label for="${taId}">Your attempt <span class="q-meta-note">(saved in this browser only)</span></label>
      <textarea id="${taId}" rows="3" placeholder="Reason it out first: write the key step, a formula, or a prediction with its justification."></textarea>
      <div class="q-actions">
        <button type="button" class="btn btn-primary" data-act="submit">Submit attempt</button>
        ${hint ? '<button type="button" class="btn" data-act="hint" disabled>Show hint</button>' : ''}
        ${ans ? '<button type="button" class="btn" data-act="answer" disabled>Show worked answer</button>' : ''}
        <span class="q-meta-note" data-role="gate"></span>
      </div>
      <ol class="q-attempts" aria-label="Your previous attempts"></ol>`;
    sec.querySelector('.q-text').after(work);
    // hint and answer panels go after the work area
    if (hint) work.after(hint);
    if (ans) (hint || work).after(ans);

    const rate = document.createElement('div');
    rate.className = 'q-rate';
    rate.hidden = true;
    rate.innerHTML = `<p id="${sec.id}-rate">Compare with the worked answer. How did your attempt do?</p>
      <div class="btn-row" role="group" aria-labelledby="${sec.id}-rate">
        <button type="button" class="btn btn-ok" data-rate="got">Got it: same key idea</button>
        <button type="button" class="btn btn-warn" data-rate="partial">Partly: right direction, a gap</button>
        <button type="button" class="btn btn-bad" data-rate="missed">Missed it</button>
      </div>
      <p class="q-meta-note" data-role="rated"></p>
      <button type="button" class="btn btn-sm" data-act="reset" style="margin-top:.4rem">Reset this question</button>`;
    sec.appendChild(rate);

    const ta = work.querySelector('textarea');
    const list = work.querySelector('.q-attempts');
    const gate = work.querySelector('[data-role=gate]');
    const bHint = work.querySelector('[data-act=hint]');
    const bAns = work.querySelector('[data-act=answer]');

    function get() { return CM.store.q(qid) || { attempts: [] }; }
    function put(fn) {
      CM.store.update((s) => {
        const r = s.questions[qid] || { attempts: [] };
        r.meta = meta;
        fn(r);
        s.questions[qid] = r;
      });
      render();
    }

    function render() {
      const r = get();
      const n = (r.attempts || []).length;
      list.innerHTML = (r.attempts || []).map((a, i) => `<li><span>Attempt ${i + 1} · ${fmt(a.t)}</span>${escapeHtml(a.text)}</li>`).join('');
      if (bHint) bHint.disabled = n < 1;
      if (bAns) bAns.disabled = n < 2;
      gate.textContent = n === 0 ? (hint ? 'Hint unlocks after 1 attempt.' : 'Answer unlocks after 2 attempts.')
        : n === 1 && ans ? 'Answer unlocks after a second attempt.' : '';
      if (hint) hint.hidden = !r.hintSeen;
      if (ans) ans.hidden = !r.answerSeen;
      rate.hidden = !r.answerSeen;
      rate.querySelectorAll('[data-rate]').forEach((b) => b.setAttribute('aria-pressed', String(r.rating === b.dataset.rate)));
      const rated = rate.querySelector('[data-role=rated]');
      if (r.rating) {
        const due = r.review && r.review.due ? new Date(r.review.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
        rated.textContent = `Recorded. ${due ? 'Scheduled for review on ' + due + '.' : ''} ${r.hintSeen && r.rating === 'got' ? 'Because you used the hint, this counts as prompted recall.' : ''}`;
      } else rated.textContent = '';
      status.className = 'q-status' + (r.rating === 'got' ? ' s-got' : r.rating === 'missed' ? ' s-missed' : n ? ' s-attempted' : '');
      status.textContent = r.rating === 'got' ? 'Got it' : r.rating === 'partial' ? 'Partly' : r.rating === 'missed' ? 'Missed' : n ? `${n} attempt${n > 1 ? 's' : ''}` : 'Not started';
    }

    work.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'submit') {
        const text = ta.value.trim();
        if (text.length < 3) { ta.focus(); CM.announce('Write an attempt first.'); gate.textContent = 'Write something first: even a guess with a reason counts.'; return; }
        put((r) => { r.attempts = r.attempts || []; r.attempts.push({ t: Date.now(), text }); });
        ta.value = '';
        const n = get().attempts.length;
        CM.announce(`Attempt ${n} saved.` + (n === 1 && hint ? ' The hint is now available.' : '') + (n === 2 && ans ? ' The worked answer is now available.' : ''));
      } else if (act.dataset.act === 'hint') {
        put((r) => (r.hintSeen = true));
        hint.focus && hint.setAttribute('tabindex', '-1'); hint.focus();
      } else if (act.dataset.act === 'answer') {
        put((r) => (r.answerSeen = true));
        ans.setAttribute('tabindex', '-1'); ans.focus();
      }
    });
    rate.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rate]');
      if (b) {
        put((r) => {
          r.rating = b.dataset.rate; r.ratedAt = Date.now();
          if (r.rating === 'got' && !r.firstGot) r.firstGot = Date.now();
          CM.schedule(r, r.rating);
        });
        CM.announce('Self-assessment recorded.');
      }
      if (e.target.closest('[data-act=reset]')) {
        if (confirm('Clear your attempts and rating for this question?')) {
          CM.store.update((s) => delete s.questions[qid]);
          render();
        }
      }
    });
    // attempt with Ctrl+Enter
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) work.querySelector('[data-act=submit]').click(); });
    render();
  }

  function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
  CM.enhanceQuestion = enhance;
  document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('section.q[data-qid]').forEach(enhance));
})();
