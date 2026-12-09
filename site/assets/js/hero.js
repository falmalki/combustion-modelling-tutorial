/* hero.js — landing page: a live cellular flame front (Kuramoto–Sivashinsky)
   drawn as a glowing flame sheet, and "continue where you left off". */
(function () {
  'use strict';
  const N = window.CMnum, CM = window.CM;
  document.addEventListener('DOMContentLoaded', () => {
    // continue banner
    const s = CM.store.load();
    const cont = document.getElementById('continue');
    if (cont && s.lastPage && s.lastPage.path && !/\/index\.html$|\/$/.test(s.lastPage.path)) {
      cont.hidden = false;
      const a = cont.querySelector('a');
      a.href = s.lastPage.path;
      a.textContent = s.lastPage.title.replace(/ · Combustion Modelling$/, '');
      const n = Object.values(s.questions).filter((r) => r.attempts && r.attempts.length).length;
      cont.querySelector('[data-n]').textContent = n ? `${n} workbook question${n > 1 ? 's' : ''} attempted.` : '';
    }
    const cv = document.getElementById('hero-canvas');
    if (!cv) return;
    const ks = new N.KS({ l: -4.5, L: 40 * Math.PI, N: 128, dt: 0.15, seed: 7 });
    ks.step(400); // skip the linear phase so cells are visible at once
    const g = cv.getContext('2d');
    let W, H;
    const resize = () => { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = cv.width = Math.round(r.width * d); H = cv.height = Math.round(r.height * d); };
    resize(); addEventListener('resize', resize);
    let t = 0, raf;
    let reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; // true = paused
    const btn = document.getElementById('hero-pause');
    const label = () => { if (btn) { btn.textContent = reduce ? 'Play animation' : 'Pause animation'; btn.setAttribute('aria-pressed', String(reduce)); } };
    if (btn) btn.addEventListener('click', () => { reduce = !reduce; label(); cancelAnimationFrame(raf); if (!reduce) raf = requestAnimationFrame(frame); });
    label();
    function frame() {
      if (!reduce) ks.step(1);
      const { f } = ks.field();
      const m = Math.max(3, ...f.map(Math.abs));
      g.fillStyle = '#0b0c10'; g.fillRect(0, 0, W, H);
      const yAt = (i) => H * 0.52 - (f[i % f.length] / m) * H * 0.2;
      // burnt gas glow above the front
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, 'rgba(255,170,60,0.05)'); grad.addColorStop(0.45, 'rgba(255,120,30,0.35)'); grad.addColorStop(0.55, 'rgba(255,90,20,0.0)');
      g.beginPath(); g.moveTo(0, 0);
      for (let i = 0; i <= f.length; i++) g.lineTo((i / f.length) * W, yAt(i));
      g.lineTo(W, 0); g.closePath(); g.fillStyle = grad; g.fill();
      // reaction sheet: several strokes for a soft glow
      for (const [w, a, c] of [[14, 0.08, '255,140,40'], [7, 0.22, '255,170,60'], [3, 0.8, '255,215,120'], [1.2, 1, '255,250,220']]) {
        g.beginPath();
        for (let i = 0; i <= f.length; i++) { const x = (i / f.length) * W, y = yAt(i); i ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.strokeStyle = `rgba(${c},${a})`; g.lineWidth = w * (W / 900); g.stroke();
      }
      // fresh mixture streamlines (incoming flow)
      g.strokeStyle = 'rgba(140,190,255,0.18)'; g.lineWidth = 1 * (W / 900);
      t += reduce ? 0 : 0.6;
      for (let k = 0; k < 14; k++) { const x = ((k + 0.5) / 14) * W, y0 = H, y1 = H * 0.78; const off = ((t + k * 13) % 40) / 40 * (y0 - y1);
        g.setLineDash([6, 10]); g.lineDashOffset = -off; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); }
      g.setLineDash([]);
      if (!reduce) raf = requestAnimationFrame(frame);
    }
    frame();
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else if (!reduce) raf = requestAnimationFrame(frame); });
  });
})();
