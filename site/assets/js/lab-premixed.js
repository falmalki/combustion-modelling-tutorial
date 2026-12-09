/* Premixed flame lab: planar flame eigenvalue problem, heat loss, NEF regimes. */
(function () {
  'use strict';
  const N = window.CMnum, CM = window.CM;
  const $ = (s) => document.querySelector(s);
  const state = { beta: 10, Le: 1, alpha: 0.8 };
  let profPlot, sweepPlot, lossPlot, lastX = null, lastKey = null, timer = null;

  function bindSlider(id, key, fmt = (v) => v.toFixed(2)) {
    const el = $('#' + id), out = $('#' + id + '-v');
    const upd = () => { state[key] = +el.value; out.textContent = fmt(+el.value); schedule(); };
    el.addEventListener('input', upd);
    out.textContent = fmt(+el.value);
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(solveProfile, 60); }

  function regimeInfo() {
    const l = state.beta * (state.Le - 1), M = 1 + l / 2, lp = 4 * (1 + Math.sqrt(3));
    let reg, cls;
    if (l < -2) { reg = 'Cellular (diffusive-thermal) instability'; cls = 'bad'; }
    else if (l > lp) { reg = 'Pulsating instability'; cls = 'warn'; }
    else { reg = 'Stable planar flame (in the thermo-diffusive model)'; cls = 'ok'; }
    $('#ro-l').textContent = l.toFixed(2);
    $('#ro-M').textContent = M.toFixed(2);
    $('#ro-regime').innerHTML = `<span class="regime ${cls}">${reg}</span>`;
    $('#ro-regime-note').textContent = l < -2 ? 'l < −2: short waves grow; see the Stability lab.' : l > lp ? `l > 4(1+√3) ≈ ${lp.toFixed(2)}: oscillatory (k = 0) mode grows.` : 'Markstein number M = 1 + l/2 > 0: stretch stabilises.';
  }

  function solveProfile() {
    const t0 = performance.now();
    const pf = new N.PlanarFlame({ beta: state.beta, Le: state.Le, alpha: state.alpha });
    let X0 = null;
    if (lastX && lastKey) { X0 = lastKey.regrid(lastX, pf); }
    let r = pf.solve(X0);
    if (!r.ok) r = pf.solve(null);
    regimeInfo();
    if (!r.ok) { $('#status').textContent = 'Newton did not converge for these parameters; move the sliders back slightly.'; return; }
    lastX = r.X; lastKey = pf;
    const f = pf.fields(r.X), U = r.X[2];
    const omax = Math.max(...f.om);
    const sel = [...f.x].map((v, i) => i).filter((i) => f.x[i] > -10 && f.x[i] < 6);
    const pick = (a) => sel.map((i) => a[i]);
    profPlot.set([
      { name: 'θ (temperature)', x: pick(f.x), y: pick(f.th), color: '--plot-1' },
      { name: 'y (fuel mass fraction)', x: pick(f.x), y: pick(f.y), color: '--plot-2' },
      { name: `ω / ω_max (ω_max = ${omax.toFixed(1)})`, x: pick(f.x), y: pick(f.om).map((v) => v / omax), color: '--plot-3', dash: true },
      { name: 'h = θ + y − 1 (excess enthalpy)', x: pick(f.x), y: sel.map((i) => f.th[i] + f.y[i] - 1), color: '--plot-4', width: 1.6 },
    ]);
    $('#ro-U').textContent = U.toFixed(4);
    $('#ro-U-s').textContent = `ZFK limit (β → ∞): 1; error ${(100 * (1 - U)).toFixed(1)} %`;
    // reaction-zone thickness: width where ω > ω_max/2
    const idx = [...f.om.keys()].filter((i) => f.om[i] > omax / 2);
    const wz = f.x[idx[idx.length - 1]] - f.x[idx[0]];
    $('#ro-dz').textContent = wz.toFixed(3);
    $('#ro-dz-s').textContent = `β·width = ${(state.beta * wz).toFixed(2)} (O(1) ⇒ thickness ∝ 1/β)`;
    const hmin = Math.min(...f.th.map((v, i) => v + f.y[i] - 1)), hb = f.th[f.th.length - 1] - 1;
    $('#ro-h').textContent = (Math.abs(hmin) > Math.abs(hb) ? hmin : hb).toFixed(3);
    $('#status').textContent = `Converged in ${r.it} Newton iterations on ${pf.n} grid points (${(performance.now() - t0).toFixed(0)} ms).`;
    CM.store.update((s) => (s.labs.premixed = (s.labs.premixed || 0) + 1));
  }

  async function sweepBeta() {
    const btn = $('#sweep-btn'); btn.disabled = true;
    const st = $('#sweep-status'); st.className = 'status busy';
    const series = [];
    const colors = ['--plot-2', '--plot-1', '--plot-3'];
    const Les = [0.5, 1, 2];
    for (let k = 0; k < Les.length; k++) {
      const Le = Les[k], xs = [], ys = [];
      let X = null, prev = null;
      for (let b = 5; b <= 20.001; b += 0.5) {
        const pf = new N.PlanarFlame({ beta: b, Le, alpha: state.alpha });
        const r = pf.solve(prev ? prev.regrid(X, pf) : null);
        if (!r.ok) continue;
        X = r.X; prev = pf; xs.push(b); ys.push(r.X[2]);
      }
      series.push({ name: `Le = ${Le} (numerical)`, x: xs, y: ys, color: colors[k] });
      st.textContent = `Computed Le = ${Le}…`;
      sweepPlot.set(series.concat([{ name: 'ZFK asymptote U = 1', x: [5, 20], y: [1, 1], color: '--muted', dash: true }]));
      await new Promise((r) => setTimeout(r, 0));
    }
    st.className = 'status'; st.textContent = `Done: ${series.reduce((a, s) => a + s.x.length, 0)} flames computed with α = ${state.alpha}. Hover a curve to read values.`;
    btn.disabled = false;
  }

  async function heatLoss() {
    const btn = $('#loss-btn'); btn.disabled = true;
    const st = $('#loss-status'); st.className = 'status busy';
    const beta = +$('#loss-beta').value;
    // long domain: downstream decay length ~ U/κ
    const x = N.stretchedGrid(-30, 600, 0.02 * 10 / beta, 1.035);
    const pf = new N.PlanarFlame({ beta, Le: 1, alpha: 0.8, x });
    const r = pf.solve();
    const U0 = r.X[2];
    let X = Float64Array.from(r.X); for (let i = 0; i < pf.n; i++) X[3 * i + 2] = 0;
    const Us = [], ks = [];
    for (let s = 0.995; s >= 0.3; s -= 0.007) {
      const p = new N.PlanarFlame({ beta, Le: 1, alpha: 0.8, x, U: s * U0, mode: 'kappa' });
      const rr = p.solve(X);
      if (!rr.ok) break;
      X = rr.X; Us.push(s); ks.push((beta * X[2]) / U0 ** 2);
      if (Us.length % 15 === 0) { st.textContent = `Following the branch: U/U₀ = ${s.toFixed(2)}`; await new Promise((res) => setTimeout(res, 0)); }
    }
    const Ua = N.linspace(0.05, 1, 200);
    const kmax = Math.max(...ks), iE = ks.indexOf(kmax);
    lossPlot.marks = [{ x: 1 / (2 * Math.E), label: 'k_E = 1/(2e)', color: '--muted' }];
    lossPlot.points = [{ x: kmax, y: Us[iE], label: `numerical k_E = ${kmax.toFixed(3)}`, color: '--accent' },
      { x: 1 / (2 * Math.E), y: Math.exp(-0.5), label: 'U_E = e^-1/2', color: '--muted', align: 'right' }];
    lossPlot.set([
      { name: `numerical, β = ${beta}`, x: ks, y: Us, color: '--plot-1' },
      { name: 'asymptotic  U² ln U = −k', x: Ua.map((u) => -u * u * Math.log(u)), y: [...Ua], color: '--plot-2', dash: true },
    ]);
    st.className = 'status';
    st.textContent = `Turning point at k = ${kmax.toFixed(4)} (asymptotic 1/(2e) = 0.1839), ${Us.length} solutions. The upper branch is the physical one; the lower branch is unstable.`;
    btn.disabled = false;
  }

  document.addEventListener('DOMContentLoaded', () => {
    profPlot = new CM.Plot('#plot-profiles', { xlabel: 'x (flame thicknesses)', ylabel: 'value', ylim: [-0.35, 1.08], title: 'Planar flame structure', alt: 'Temperature, fuel and reaction-rate profiles of the planar flame', file: 'premixed-profiles' });
    sweepPlot = new CM.Plot('#plot-sweep', { xlabel: 'β (Zeldovich number)', ylabel: 'U = S_L / S_L,ZFK', xname: 'beta', yname: 'U', title: 'Flame speed against β', file: 'premixed-U-beta' });
    lossPlot = new CM.Plot('#plot-loss', { xlabel: 'k (reduced heat-loss parameter)', ylabel: 'U / U₀', xname: 'k', yname: 'U', xlim: [0, 0.22], ylim: [0, 1.05], title: 'Extinction by heat loss', file: 'premixed-heatloss' });
    bindSlider('beta', 'beta', (v) => v.toFixed(1));
    bindSlider('Le', 'Le');
    bindSlider('alpha', 'alpha');
    $('#sweep-btn').addEventListener('click', sweepBeta);
    $('#loss-btn').addEventListener('click', heatLoss);
    $('#loss-beta').addEventListener('input', () => ($('#loss-beta-v').textContent = $('#loss-beta').value));
    document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
      const [beta, Le, alpha] = b.dataset.preset.split(',').map(Number);
      Object.assign(state, { beta, Le, alpha });
      for (const [k, v] of Object.entries({ beta, Le, alpha })) { $('#' + k).value = v; $('#' + k + '-v').textContent = k === 'beta' ? v.toFixed(1) : v.toFixed(2); }
      schedule();
    }));
    solveProfile();
  });
})();
