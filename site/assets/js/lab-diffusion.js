/* Diffusion flame lab: counterflow S-curve by temperature-controlled continuation,
   Burke–Schumann limit, Liñán's extinction correlation. */
(function () {
  'use strict';
  const N = window.CMnum, CM = window.CM;
  const $ = (s) => document.querySelector(s);
  let sPlot, pPlot, lPlot, running = false, solutions = [], cancel = false;

  function params() { return { S: +$('#S').value, LeF: +$('#LeF').value, LeO: +$('#LeO').value, beta: +$('#beta').value, alpha: 0.8 }; }
  function showVals() { for (const id of ['S', 'LeF', 'LeO', 'beta']) $('#' + id + '-v').textContent = (+$('#' + id).value).toFixed(id === 'beta' ? 1 : 2); }

  async function trace() {
    if (running) { cancel = true; return; }
    running = true; cancel = false;
    const btn = $('#trace-btn'); btn.textContent = 'Stop'; btn.setAttribute('aria-pressed', 'true');
    const st = $('#status'); st.className = 'status busy';
    const p = params();
    const cf = new N.Counterflow({ ...p, n: 401 });
    let X = cf.frozen(30);
    const pts = []; solutions = [];
    const ths = [];
    for (let k = 0; k < 40; k++) ths.push(1e-4 * Math.pow(0.02 / 1e-4, k / 39));
    const thTop = (p.LeF < 1 || p.LeO < 1) ? 1.6 : 1.3;
    for (let k = 1; k < 300; k++) ths.push(0.02 + ((thTop - 0.02) * k) / 299);
    const daE = N.linanDaE(p.S, p.beta);
    sPlot.marks = [{ x: Math.log10(daE), label: 'Liñán Da_E', color: '--plot-4' }];
    let count = 0;
    // (i) temperature-controlled continuation
    for (const thc of ths) {
      if (cancel) break;
      cf.thetaC = thc;
      const r = cf.solve(X);
      if (!r.ok) break;
      X = r.X; pts.push([X[3] / Math.LN10, cf.thmax(X)]); solutions.push({ X: Float64Array.from(X), cf });
      if (++count % 12 === 0) { draw(pts, p); st.textContent = `θ at the stoichiometric point = ${thc.toFixed(3)}…`; await new Promise((res) => setTimeout(res, 0)); }
    }
    // (ii) Damköhler-controlled along the upper branch
    const cf2 = new N.Counterflow({ ...p, n: 401 });
    const l0 = X[3];
    for (let k = 1; k <= 50 && !cancel; k++) {
      cf2.fixDa = l0 + Math.LN10 * (0.05 + ((7 - 0.05) * (k - 1)) / 49);
      const r = cf2.solve(X);
      if (!r.ok) break;
      X = r.X; pts.push([X[3] / Math.LN10, cf2.thmax(X)]); solutions.push({ X: Float64Array.from(X), cf: Object.assign(Object.create(Object.getPrototypeOf(cf2)), cf2) });
      if (k % 10 === 0) { draw(pts, p); await new Promise((res) => setTimeout(res, 0)); }
    }
    draw(pts, p);
    const burning = pts.filter((q) => q[1] > 0.5), frozen = pts.filter((q) => q[1] <= 0.5);
    if (burning.length && frozen.length) {
      const DaE = Math.min(...burning.map((q) => q[0])), DaI = Math.max(...frozen.map((q) => q[0]));
      $('#ro-DaE').textContent = DaE.toFixed(3);
      $('#ro-DaI').textContent = DaI.toFixed(2);
      $('#ro-linan').textContent = Math.log10(daE).toFixed(3);
      $('#ro-ratio').textContent = Math.pow(10, DaE - Math.log10(daE)).toFixed(2);
      $('#ro-thinf').textContent = pts[pts.length - 1][1].toFixed(3);
      const iE = pts.findIndex((q) => q[0] === DaE);
      sPlot.points = [{ x: DaE, y: pts[iE][1], label: 'extinction', color: '--plot-1' }, { x: DaI, y: pts.find((q) => q[0] === DaI)[1], label: 'ignition', color: '--plot-2', align: 'right' }];
      draw(pts, p);
    }
    st.className = 'status';
    st.textContent = `${pts.length} steady flames computed. Click a point on the S-curve to see its profiles.`;
    btn.textContent = 'Trace the S-curve'; btn.setAttribute('aria-pressed', 'false');
    running = false;
    if (solutions.length) showProfile(solutions.length - 1);
    CM.store.update((s) => (s.labs.diffusion = (s.labs.diffusion || 0) + 1));
  }

  function draw(pts, p) {
    const branches = { x: pts.map((q) => q[0]), y: pts.map((q) => q[1]) };
    sPlot.set([{ name: `Le_F = ${p.LeF}, Le_O = ${p.LeO}, S = ${p.S}, β = ${p.beta}`, x: branches.x, y: branches.y, color: '--plot-1' }]);
  }

  function showProfile(i) {
    const { X, cf } = solutions[i];
    const f = cf.fields(X);
    const om = Math.max(...f.om) || 1;
    const sel = [...f.eta].map((v, k) => k).filter((k) => Math.abs(f.eta[k]) < 5);
    const pick = (a) => sel.map((k) => a[k]);
    const series = [
      { name: 'θ', x: pick(f.eta), y: pick(f.th), color: '--plot-1' },
      { name: 'y_F', x: pick(f.eta), y: pick(f.yF), color: '--plot-2' },
      { name: 'y_O', x: pick(f.eta), y: pick(f.yO), color: '--plot-3' },
      { name: 'ω / ω_max', x: pick(f.eta), y: pick(f.om).map((v) => v / om), color: '--plot-5', dash: [3, 3] },
    ];
    if (cf.LeF === 1 && cf.LeO === 1) series.push({ name: 'Burke–Schumann θ', x: pick(f.eta), y: pick(cf.burkeSchumann()), color: '--muted', dash: true, width: 1.5 });
    pPlot.marks = [{ x: cf.etaSt, label: 'η_st', color: '--muted' }];
    pPlot.set(series);
    $('#prof-cap').textContent = `log₁₀ Da = ${(f.lnDa / Math.LN10).toFixed(3)}, θ_max = ${Math.max(...f.th).toFixed(3)}`;
    sPlot.hoverSel = i;
  }

  function linanPlot() {
    const g = N.linspace(-0.95, 0.95, 191);
    // numerical minima of δ along Liñán's equation, figures/data/linan_deltaE.dat
    const data = [[-0.6, 0.70462], [-0.4, 0.82801], [-0.2, 0.85546], [0, 0.84937], [0.2, 0.85546], [0.4, 0.82801], [0.6, 0.70462], [0.8, 0.44695]];
    lPlot.set([
      { name: 'Liñán correlation δ_E(γ)', x: [...g], y: [...g].map((v) => N.linanDeltaE(v)), color: '--plot-2' },
      { name: 'Liñán equation, numerical (codes/counterflow_df.py)', x: data.map((d) => d[0]), y: data.map((d) => d[1]), color: '--plot-1', points: true, line: false },
    ]);
  }

  document.addEventListener('DOMContentLoaded', () => {
    sPlot = new CM.Plot('#plot-s', { xlabel: 'log₁₀ Da', ylabel: 'θ_max', xname: 'log10 Da', yname: 'theta_max', title: 'S-shaped response curve', file: 'scurve', yzero: true });
    pPlot = new CM.Plot('#plot-prof', { xlabel: 'η (strain-based coordinate)', ylabel: 'value', title: 'Flame structure', file: 'counterflow-profiles', ylim: [-0.03, 1.25] });
    lPlot = new CM.Plot('#plot-linan', { xlabel: 'γ = 1 − 2 Z_st (flame position)', ylabel: 'δ_E', title: 'Liñán extinction Damköhler number', file: 'linan-deltaE', yzero: true });
    sPlot.onclick = (p) => {
      if (!solutions.length) return;
      let best = 0, bd = Infinity;
      solutions.forEach((s, i) => { const d = Math.hypot(s.X[3] / Math.LN10 - p.x, (s.cf.thmax(s.X) - p.y) * 4); if (d < bd) { bd = d; best = i; } });
      showProfile(best);
    };
    ['S', 'LeF', 'LeO', 'beta'].forEach((id) => $('#' + id).addEventListener('input', showVals));
    showVals();
    $('#trace-btn').addEventListener('click', trace);
    linanPlot();
    trace();
  });
})();
