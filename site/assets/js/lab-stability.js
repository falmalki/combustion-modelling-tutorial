/* Stability lab: NEF dispersion relation, regime map, Darrieus–Landau, and a live
   Kuramoto–Sivashinsky simulation of a cellular front. */
(function () {
  'use strict';
  const N = window.CMnum, CM = window.CM;
  const $ = (s) => document.querySelector(s);
  let dPlot, dlPlot, ks = null, playing = false, raf = 0, st = [];

  function dispersion() {
    const l = +$('#l').value;
    $('#l-v').textContent = l.toFixed(2);
    const k = N.linspace(0, 1.2, 241);
    const re = [], im = [];
    for (const q of k) { const s = N.growthRate(q, l); re.push(s[0]); im.push(Math.abs(s[1])); }
    const lp = 4 * (1 + Math.sqrt(3));
    const series = [{ name: 'Re s (growth rate)', x: [...k], y: re, color: '--plot-1' },
      { name: '|Im s| (frequency)', x: [...k], y: im, color: '--plot-2', dash: true }];
    if (l > -2.5 && l < -1.5 || true) {
      const a = 1 + l / 2;
      series.push({ name: 'KS approximation −(1 + l/2)k² − 4k⁴', x: [...k], y: [...k].map((q) => -a * q * q - 4 * q ** 4), color: '--plot-3', width: 1.4, dash: [2, 3] });
    }
    dPlot.marks = [{ y: 0, color: '--muted' }];
    dPlot.set(series);
    // readouts
    let kmax = 0, smax = -Infinity, kc = null;
    re.forEach((v, i) => { if (v > smax) { smax = v; kmax = k[i]; } if (i > 0 && re[i - 1] > 0 && v <= 0 && kc === null) kc = k[i]; });
    $('#ro-smax').textContent = smax > 1e-6 ? smax.toFixed(4) : 'none';
    $('#ro-kmax').textContent = smax > 1e-6 ? kmax.toFixed(3) : '–';
    $('#ro-lambda').textContent = smax > 1e-6 && kmax > 0 ? (2 * Math.PI / kmax).toFixed(1) : '–';
    let reg = 'Stable', cls = 'ok';
    if (l < -2) { reg = 'Cellular instability (l < −2)'; cls = 'bad'; }
    else if (l > lp) { reg = 'Pulsating instability (l > 4(1+√3) ≈ 10.93)'; cls = 'warn'; }
    else if (smax > 1e-6) { reg = 'Oscillatory instability at finite k'; cls = 'warn'; }
    $('#ro-reg').innerHTML = `<span class="regime ${cls}">${reg}</span>`;
    $('#ro-Le').textContent = (1 + l / +$('#beta-conv').value).toFixed(3);
  }

  function dl() {
    const sig = +$('#sigma').value;
    $('#sigma-v').textContent = sig.toFixed(1);
    const k = N.linspace(0, 1, 101);
    const sdl = [...k].map((q) => N.dlGrowth(q, sig));
    dlPlot.set([{ name: `Darrieus–Landau, σ = ρ_u/ρ_b = ${sig}`, x: [...k], y: sdl, color: '--plot-4' }]);
    const coef = (Math.sqrt(sig ** 3 + sig ** 2 - sig) - sig) / (sig + 1);
    $('#ro-dl').textContent = coef.toFixed(3);
  }

  /* ------------------------------------------- Kuramoto–Sivashinsky */
  function ksReset() {
    const l = +$('#ks-l').value, Lfac = +$('#ks-L').value;
    ks = new N.KS({ l, L: Lfac * Math.PI, N: 256, dt: 0.1, seed: 1 + Math.floor(Math.random() * 1000) });
    st = [];
    drawKS();
  }
  function drawKS() {
    const cv = $('#ks-front'), g = cv.getContext('2d');
    const W = cv.width, H = cv.height, { f, speed } = ks.field();
    g.fillStyle = CM.cssVar('--surface'); g.fillRect(0, 0, W, H);
    const amp = Math.max(1e-6, ...f.map(Math.abs));
    const scale = Math.max(amp, 2) * 1.15;
    // burnt (above the front, flame propagates downwards into fresh gas below)
    g.beginPath(); g.moveTo(0, 0);
    for (let i = 0; i <= f.length; i++) { const x = (i / f.length) * W, y = H / 2 - (f[i % f.length] / scale) * (H / 2.2); g.lineTo(x, y); }
    g.lineTo(W, 0); g.closePath();
    const grd = g.createLinearGradient(0, 0, 0, H / 2); grd.addColorStop(0, '#f59e0b'); grd.addColorStop(1, '#b91c1c');
    g.fillStyle = grd; g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = CM.cssVar('--ink'); g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= f.length; i++) { const x = (i / f.length) * W, y = H / 2 - (f[i % f.length] / scale) * (H / 2.2); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.fillStyle = CM.cssVar('--muted'); g.font = '12px system-ui';
    g.fillText('burnt gas', 8, 16); g.fillText('fresh mixture', 8, H - 8);
    // space-time diagram
    const sv = $('#ks-st'), h = sv.getContext('2d');
    st.push(f);
    if (st.length > sv.height) st.shift();
    const img = h.createImageData(sv.width, sv.height);
    const map = CM.colormaps.viridis;
    for (let r = 0; r < st.length; r++) {
      const row = st[st.length - 1 - r], m = Math.max(1e-9, ...row.map(Math.abs));
      for (let c = 0; c < sv.width; c++) {
        const v = row[Math.floor((c / sv.width) * row.length)] / m;
        const t = Math.max(0, Math.min(1, 0.5 + 0.5 * v)), nn = map.length - 1, ff = t * nn, ii = Math.min(nn - 1, Math.floor(ff)), u = ff - ii;
        const k = 4 * (r * sv.width + c);
        for (let q = 0; q < 3; q++) img.data[k + q] = map[ii][q] + (map[ii + 1][q] - map[ii][q]) * u;
        img.data[k + 3] = 255;
      }
    }
    h.putImageData(img, 0, 0);
    $('#ks-t').textContent = ks.t.toFixed(1);
    $('#ks-speed').textContent = speed.toFixed(4);
    $('#ks-amp').textContent = amp.toFixed(3);
  }
  function loop() {
    if (!playing) return;
    ks.step(+$('#ks-spd').value);
    drawKS();
    raf = requestAnimationFrame(loop);
  }
  function play(on) {
    playing = on;
    const b = $('#ks-play');
    b.textContent = on ? 'Pause' : 'Run';
    b.setAttribute('aria-pressed', String(on));
    if (on) { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }
  }

  document.addEventListener('DOMContentLoaded', () => {
    dPlot = new CM.Plot('#plot-disp', { xlabel: 'k (wavenumber, units of 1/δ_L)', ylabel: 's', xname: 'k', yname: 's', title: 'NEF dispersion relation', file: 'dispersion' });
    dlPlot = new CM.Plot('#plot-dl', { xlabel: 'k', ylabel: 's / (S_L/δ_L)', title: 'Darrieus–Landau growth rate', file: 'darrieus-landau' });
    $('#l').addEventListener('input', dispersion);
    $('#beta-conv').addEventListener('input', () => { $('#beta-conv-v').textContent = $('#beta-conv').value; dispersion(); });
    $('#sigma').addEventListener('input', dl);
    document.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => { $('#l').value = b.dataset.l; dispersion(); }));
    dispersion(); dl();
    ['ks-l', 'ks-L'].forEach((id) => $('#' + id).addEventListener('input', () => { $('#' + id + '-v').textContent = (+$('#' + id).value).toFixed(id === 'ks-l' ? 1 : 0); ksReset(); }));
    $('#ks-l-v').textContent = (+$('#ks-l').value).toFixed(1); $('#ks-L-v').textContent = $('#ks-L').value;
    $('#ks-play').addEventListener('click', () => play(!playing));
    $('#ks-reset').addEventListener('click', ksReset);
    ksReset();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) play(true);
    document.addEventListener('visibilitychange', () => { if (document.hidden && playing) play(false); });
  });
})();
