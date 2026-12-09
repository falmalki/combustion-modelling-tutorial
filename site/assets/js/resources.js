/* Resources pages: glossary filter, COMSOL checklists and troubleshooter. */
(function () {
  'use strict';
  // ---------------------------------------------------------------- glossary
  const filter = document.getElementById('gl-filter');
  if (filter) {
    const items = Array.from(document.querySelectorAll('.gl-item'));
    const cat = document.getElementById('gl-cat');
    const count = document.getElementById('gl-count');
    const cats = Array.from(new Set(items.map((it) => it.dataset.cat).filter(Boolean))).sort();
    cats.forEach((c) => { const o = document.createElement('option'); o.value = c; o.textContent = c; cat.appendChild(o); });
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const apply = () => {
      const q = norm(filter.value.trim()); const c = cat.value; let n = 0;
      items.forEach((it) => {
        const term = norm(it.querySelector('dt').textContent);
        const def = norm(it.querySelector('dd').textContent);
        const show = (!q || term.includes(q) || def.includes(q)) && (!c || it.dataset.cat === c);
        it.hidden = !show; if (show) n++;
      });
      count.textContent = n === items.length ? items.length + ' terms' : n + ' of ' + items.length + ' terms shown';
    };
    filter.addEventListener('input', apply); cat.addEventListener('change', apply);
    const params = new URLSearchParams(location.search);
    if (params.get('q')) filter.value = params.get('q');
    apply();
  }
  // -------------------------------------------------------------- checklists
  const KEY = 'cm-checklists-v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { saved = {}; }
  document.querySelectorAll('.checklist[data-list]').forEach((list) => {
    const id = list.dataset.list;
    const boxes = Array.from(list.querySelectorAll('input[type=checkbox]'));
    const status = document.querySelector('.checklist-status[data-for="' + id + '"]');
    const state = saved[id] || [];
    boxes.forEach((b, i) => { b.checked = !!state[i]; });
    const update = () => {
      const done = boxes.filter((b) => b.checked).length;
      if (status) status.textContent = done === boxes.length ? 'All ' + done + ' steps done.' : done + ' of ' + boxes.length + ' steps done.';
      saved[id] = boxes.map((b) => b.checked);
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* storage full or disabled */ }
    };
    boxes.forEach((b) => b.addEventListener('change', update));
    update();
  });
  // ------------------------------------------------------------ troubleshooter
  const pick = document.getElementById('trouble-pick');
  if (pick) {
    const out = document.getElementById('trouble-out');
    pick.addEventListener('change', () => {
      const t = pick.value && document.getElementById(pick.value);
      out.innerHTML = '';
      if (t) out.appendChild(t.content.cloneNode(true));
      else out.innerHTML = '<p>No symptom selected.</p>';
    });
  }
})();
