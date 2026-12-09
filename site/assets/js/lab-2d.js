/* 2D lab: edge (triple) flames in a strained mixing layer and premixed flames
   in a Poiseuille channel, solved live by pseudo-time marching (flame2d.js). */
(function () {
  'use strict';
  const F = window.CMflame2d, CM = window.CM;
  const $ = (s) => document.querySelector(s);
  let sim = null, running = false, raf = 0, mode = 'triple', hist = { t: [], U: [] }, histPlot, curvePlot;
  const results = { triple: [], channel: [] };
  const REF = window.CM_REF || {};

  function readVals() {
    document.querySelectorAll('.lab-panel input[type=range]').forEach((el) => {
      const o = $('#' + el.id + '-v'); if (o) o.textContent = (+el.value).toFixed(el.step.includes('.') ? (el.step.split('.')[1].length) : 0);
    });
  }

  function build() {
    stop();
    hist = { t: [], U: [] };
    if (mode === 'triple') {
      const eps = +$('#eps').value, Le = +$('#Le2').value;
      sim = F.triple({ eps, LeF: Le, LeO: Le, U: guessU(eps) });
      sim.label = `ε = ${eps}, Le = ${Le}`; sim.key = eps; sim.LeTag = Le;
    } else {
      const A = +$('#A').value, ell = +$('#ell').value, Le = +$('#LeC').value;
      sim = F.poiseuille({ A, ell, Le, U: 0.9 - 0.25 * A });
      sim.label = `A = ${A}, ℓ = ${ell}, Le = ${Le}`; sim.key = A; sim.LeTag = Le; sim.ellv = ell;
    }
    $('#grid-info').textContent = `${sim.nx} × ${sim.ny} grid (${sim.N.toLocaleString()} nodes, ${sim.nf} fields)`;
    draw();
  }
  function guessU(eps) { return Math.max(-1, 0.75 - 4.2 * eps); }

  function draw() {
    const cv = $('#field'), W = cv.width, H = cv.height;
    const fieldName = $('#fieldsel').value;
    let f, map = 'inferno', vmin = 0, vmax = 1, label = '';
    if (fieldName === 'theta') { f = sim.phi[0]; vmax = Math.max(1, ...sim.phi[0]); label = 'θ'; }
    else if (fieldName === 'omega') { f = sim.omega(); vmax = Math.max(...f) || 1; label = 'ω'; }
    else if (fieldName === 'fuel') { f = sim.phi[1]; map = 'viridis'; label = 'y_F'; }
    else { f = sim.phi[sim.nf > 2 ? 2 : 1]; map = 'viridis'; label = sim.nf > 2 ? 'y_O' : 'y'; }
    let xmin = -15, xmax = 20, ymin, ymax;
    if (mode === 'triple') { const Ly = Math.min(sim.y[sim.ny - 1], Math.max(6, 3.2 * Math.sqrt(2 / sim.eps))); ymin = -Ly; ymax = Ly; }
    else { ymin = 0; ymax = sim.y[sim.ny - 1]; xmin = -12; xmax = 12; }
    const om = sim.omega(), omax = Math.max(...om) || 1;
    const contours = [{ level: 0.5, field: sim.phi[0], color: '#ffffff', width: 1.2, dash: [4, 3] }, { level: 0.25 * omax, field: om, color: '#7dd3fc', width: 1.6 }];
    if (mode === 'triple') { const Zf = new Float64Array(sim.N); for (let j = 0; j < sim.ny; j++) for (let i = 0; i < sim.nx; i++) Zf[j * sim.nx + i] = sim.Z[j]; contours.push({ level: 0.5, field: Zf, color: '#a3e635', width: 1, dash: [2, 4] }); }
    // keep the physical aspect ratio
    const aspect = (ymax - ymin) / (xmax - xmin);
    cv.height = Math.round(W * Math.min(Math.max(aspect, 0.25), 1.2));
    CM.drawField(cv, sim.x, sim.y, f, { xmin, xmax, ymin, ymax, vmin, vmax, map, contours });
    $('#cbar').style.background = CM.cmapCss(map);
    $('#cbar-lo').textContent = vmin.toFixed(2); $('#cbar-hi').textContent = vmax.toFixed(2); $('#cbar-name').textContent = label;
    $('#axes-note').textContent = `x from ${xmin} to ${xmax}, y from ${ymin.toFixed(1)} to ${ymax.toFixed(1)} (units of δ_L). Fresh mixture enters from the left.`;
    $('#ro-U2').textContent = sim.U.toFixed(4);
    $('#ro-t').textContent = sim.time.toFixed(1);
    $('#ro-res').textContent = sim.res ? sim.res.toExponential(1) : '–';
    if (mode === 'channel') { $('#ro-ST').textContent = (sim.U + (2 / 3) * sim.A).toFixed(4); }
    else $('#ro-ST').textContent = '–';
  }

  function loop() {
    if (!running) return;
    const t0 = performance.now();
    let n = 0;
    while (performance.now() - t0 < 28) { sim.step(); n++; }
    hist.t.push(sim.time); hist.U.push(sim.U);
    if (hist.t.length > 600) { hist.t.shift(); hist.U.shift(); }
    histPlot.set([{ name: 'U (flame speed)', x: hist.t, y: hist.U, color: '--plot-1' }]);
    draw();
    const done = sim.time > 6 && sim.res < 1e-6 && Math.abs(sim.vel) < 2e-5 && Math.abs(sim.xf) < 0.005;
    if (!isFinite(sim.U) || Math.max(...sim.phi[0]) < 0.3) { stop(); $('#status2').textContent = 'The flame has been extinguished or blown off: no burning solution for these parameters.'; return; }
    if (done) { stop(); record(); return; }
    $('#status2').textContent = `Marching in pseudo-time… residual ${sim.res.toExponential(1)}`;
    raf = requestAnimationFrame(loop);
  }
  function start() { if (running) return; running = true; $('#run2').textContent = 'Pause'; $('#run2').setAttribute('aria-pressed', 'true'); $('#status2').className = 'status busy'; raf = requestAnimationFrame(loop); }
  function stop() { running = false; cancelAnimationFrame(raf); const b = $('#run2'); if (b) { b.textContent = 'Solve'; b.setAttribute('aria-pressed', 'false'); } const s = $('#status2'); if (s) s.className = 'status'; }

  function record() {
    const r = results[mode];
    const val = mode === 'triple' ? sim.U : sim.U + (2 / 3) * sim.A;
    const k = r.findIndex((p) => p[0] === sim.key && p[2] === sim.LeTag);
    if (k >= 0) r[k][1] = val; else r.push([sim.key, val, sim.LeTag]);
    r.sort((a, b) => a[0] - b[0]);
    $('#status2').textContent = `Converged: ${mode === 'triple' ? 'U' : 'S_T'} = ${val.toFixed(4)} (${sim.label}). Added to the curve below.`;
    CM.announce(`Converged. ${mode === 'triple' ? 'Edge-flame speed' : 'Burning speed'} ${val.toFixed(3)}.`);
    drawCurve();
    CM.store.update((s) => (s.labs.flames2d = (s.labs.flames2d || 0) + 1));
  }

  function drawCurve() {
    const series = [];
    if (mode === 'triple') {
      const ref = REF.tripleJS || {};
      const cols = { 1: '--plot-1', 0.5: '--plot-2', 2: '--plot-3' };
      for (const Le of ['0.5', '1', '2']) if (ref[Le]) series.push({ name: `Le = ${Le}: reference (this solver, continuation)`, x: ref[Le].map((p) => p[0]), y: ref[Le].map((p) => p[1]), color: cols[Le], width: 1.6 });
      if (REF.triplePy) series.push({ name: 'Le = 1: Newton reference, codes/td2d.py', x: REF.triplePy.map((p) => p[0]), y: REF.triplePy.map((p) => p[1]), color: '--plot-4', points: true, line: false, hollow: true });
      for (const Le of [0.5, 1, 2]) { const pts = results.triple.filter((p) => p[2] === Le); if (pts.length) series.push({ name: `your runs, Le = ${Le}`, x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), color: cols[Le], points: true, line: false, r: 5 }); }
      curvePlot.opts.xlabel = 'ε = a δ_L / S_L (reduced strain rate)'; curvePlot.opts.ylabel = 'U (edge speed / S_L)'; curvePlot.opts.xname = 'eps'; curvePlot.opts.yname = 'U';
      curvePlot.marks = [{ y: 0, color: '--muted' }];
    } else {
      if (REF.channelPy) series.push({ name: 'ℓ = 5, Le = 1: Newton reference, codes/td2d.py', x: REF.channelPy.map((p) => p[0]), y: REF.channelPy.map((p) => p[2]), color: '--plot-4', width: 1.6 });
      const pts = results.channel;
      if (pts.length) series.push({ name: 'your runs', x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), color: '--plot-1', points: true, line: false, r: 5 });
      curvePlot.opts.xlabel = 'A (centreline flow amplitude, units of S_L)'; curvePlot.opts.ylabel = 'S_T = U + 2A/3'; curvePlot.opts.xname = 'A'; curvePlot.opts.yname = 'S_T';
      curvePlot.marks = [];
    }
    curvePlot.set(series);
  }

  function setMode(m) {
    mode = m;
    document.querySelectorAll('[role=tab]').forEach((t) => { const on = t.dataset.mode === m; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    document.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== m));
    $('#fieldsel').querySelector('[value=oxid]').textContent = m === 'triple' ? 'Oxidiser y_O' : 'Fuel y (deficient reactant)';
    $('#fieldsel').querySelector('[value=fuel]').hidden = m !== 'triple';
    if (m !== 'triple' && $('#fieldsel').value === 'fuel') $('#fieldsel').value = 'theta';
    build(); drawCurve();
  }

  document.addEventListener('DOMContentLoaded', () => {
    histPlot = new CM.Plot('#plot-hist', { xlabel: 'pseudo-time', ylabel: 'U', title: 'Convergence history of the flame speed', file: 'convergence' });
    curvePlot = new CM.Plot('#plot-curve', { xlabel: 'ε', ylabel: 'U', title: 'Speed against the control parameter', file: 'speed-curve' });
    document.querySelectorAll('.lab-panel input[type=range]').forEach((el) => el.addEventListener('input', () => { readVals(); build(); }));
    readVals();
    $('#run2').addEventListener('click', () => (running ? stop() : start()));
    $('#reset2').addEventListener('click', build);
    $('#fieldsel').addEventListener('change', draw);
    const tabs = [...document.querySelectorAll('[role=tab]')];
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => setMode(t.dataset.mode));
      t.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); setMode(n.dataset.mode); } });
    });
    setMode('triple');
    // the solver starts only when the learner presses Solve (learner control)
  });
})();
