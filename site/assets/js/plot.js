/* plot.js — a small, dependency-free, accessible plotting library for the labs.
   Line/scatter plots with linear or log axes, hover read-out, keyboard-free
   data table, CSV/PNG export, theme-aware colours; plus 2D field rendering. */
(function () {
  'use strict';
  const CM = (window.CM = window.CM || {});

  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function niceTicks(min, max, n) {
    if (!isFinite(min) || !isFinite(max) || min === max) { const c = isFinite(min) ? min : 0; return [c - 1, c, c + 1]; }
    const span = max - min, step0 = span / Math.max(1, n);
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const f = step0 / mag;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
    const out = [];
    for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  function logTicks(min, max) {
    const out = [];
    for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
      const v = Math.pow(10, e);
      if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
    }
    return out;
  }
  function fmtTick(v, log) {
    if (log) { const e = Math.round(Math.log10(v)); return e === 0 ? '1' : e === 1 ? '10' : '10^' + e; }
    const a = Math.abs(v);
    if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(0);
    return +v.toPrecision(6) + '';
  }
  const SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function supify(s) { return s.replace(/\^(-?\d+)/g, (m, d) => [...d].map((c) => SUP[c]).join('')); }

  class Plot {
    /* opts: {xlabel, ylabel, xlog, ylog, xlim:[a,b], ylim:[a,b], title, aspect} */
    constructor(container, opts = {}) {
      this.el = typeof container === 'string' ? document.querySelector(container) : container;
      this.opts = opts;
      this.series = [];
      this.marks = [];      // {x?, y?, label, color, dash}
      this.points = [];     // {x, y, label, color}
      this.box = document.createElement('div');
      this.box.className = 'plot' + (opts.cls ? ' ' + opts.cls : '');
      this.canvas = document.createElement('canvas');
      this.canvas.setAttribute('role', 'img');
      this.canvas.setAttribute('aria-label', opts.alt || opts.title || 'Plot');
      this.tip = document.createElement('div');
      this.tip.className = 'plot-tip'; this.tip.hidden = true;
      this.box.append(this.canvas, this.tip);
      this.legend = document.createElement('ul');
      this.legend.className = 'plot-legend';
      this.tools = document.createElement('div');
      this.tools.className = 'plot-tools';
      this.tools.innerHTML = '<button type="button" class="btn btn-sm" data-t="table" aria-expanded="false">Show data</button>' +
        '<button type="button" class="btn btn-sm" data-t="csv">CSV</button><button type="button" class="btn btn-sm" data-t="png">PNG</button>';
      this.table = document.createElement('div');
      this.table.className = 'plot-table'; this.table.hidden = true;
      this.el.append(this.box, this.legend, this.tools, this.table);
      this.tools.addEventListener('click', (e) => this.tool(e.target.closest('[data-t]')));
      this.canvas.addEventListener('mousemove', (e) => this.hover(e));
      this.canvas.addEventListener('mouseleave', () => { this.tip.hidden = true; this.hoverPt = null; this.draw(); });
      this.canvas.addEventListener('click', (e) => { if (this.onclick) { const p = this.invert(e); if (p) this.onclick(p); } });
      new ResizeObserver(() => this.draw()).observe(this.box);
      document.addEventListener('cm:theme', () => this.draw());
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.draw());
    }
    set(series) { this.series = series; this.updateLegend(); this.draw(); if (!this.table.hidden) this.fillTable(); return this; }
    color(c) { return c && c.startsWith('--') ? cssVar(c) : c || cssVar('--plot-1'); }
    updateLegend() {
      const items = this.series.filter((s) => s.name && !s.nolegend);
      this.legend.innerHTML = items.map((s) => `<li><i class="${s.dash ? 'dash' : s.points && !s.line ? 'dot' : ''}" style="--c:${this.color(s.color)}"></i>${s.name}</li>`).join('') +
        this.marks.filter((m) => m.legend).map((m) => `<li><i class="dash" style="--c:${this.color(m.color)}"></i>${m.legend}</li>`).join('');
      const desc = items.map((s) => s.name).join(', ');
      this.canvas.setAttribute('aria-label', (this.opts.alt || this.opts.title || 'Plot') + (desc ? '. Curves: ' + desc + '. Use “Show data” for the values.' : ''));
    }
    limits() {
      const o = this.opts;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const s of this.series) {
        if (s.nolimits) continue;
        for (let i = 0; i < s.x.length; i++) {
          const x = s.x[i], y = s.y[i];
          if (!isFinite(x) || !isFinite(y)) continue;
          if (o.xlog && x <= 0) continue; if (o.ylog && y <= 0) continue;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      if (o.xlim) [x0, x1] = o.xlim;
      if (o.ylim) [y0, y1] = o.ylim;
      if (!isFinite(x0)) { x0 = 0; x1 = 1; } if (!isFinite(y0)) { y0 = 0; y1 = 1; }
      if (!o.ylim && !o.ylog) { const pad = (y1 - y0 || Math.abs(y1) || 1) * 0.06; y0 -= pad; y1 += pad; if (o.yzero && y0 > 0) y0 = 0; }
      if (x0 === x1) { x0 -= 1; x1 += 1; }
      return [x0, x1, y0, y1];
    }
    draw() {
      const c = this.canvas, r = this.box.getBoundingClientRect();
      if (!r.width) return;
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = r.width, H = r.height, o = this.opts;
      const font = getComputedStyle(document.body).fontFamily;
      const L = 58, R = 14, T = 12, B = 44;
      const [x0, x1, y0, y1] = this.limits();
      const lx = (v) => (o.xlog ? Math.log10(v) : v), ly = (v) => (o.ylog ? Math.log10(v) : v);
      const X = (v) => L + ((lx(v) - lx(x0)) / (lx(x1) - lx(x0))) * (W - L - R);
      const Y = (v) => H - B - ((ly(v) - ly(y0)) / (ly(y1) - ly(y0))) * (H - T - B);
      this.map = { X, Y, L, R, T, B, W, H, x0, x1, y0, y1, lx, ly };
      g.clearRect(0, 0, W, H);
      const grid = cssVar('--plot-grid'), axis = cssVar('--plot-axis'), ink = cssVar('--ink');
      g.font = `12px ${font}`; g.lineWidth = 1;
      const xt = o.xlog ? logTicks(x0, x1) : niceTicks(x0, x1, Math.max(3, Math.floor(W / 90)));
      const yt = o.ylog ? logTicks(y0, y1) : niceTicks(y0, y1, Math.max(3, Math.floor(H / 55)));
      g.strokeStyle = grid; g.fillStyle = axis; g.textAlign = 'center'; g.textBaseline = 'top';
      for (const v of xt) { const px = X(v); if (px < L - 1 || px > W - R + 1) continue; g.beginPath(); g.moveTo(px, T); g.lineTo(px, H - B); g.stroke(); g.fillText(supify(fmtTick(v, o.xlog)), px, H - B + 6); }
      g.textAlign = 'right'; g.textBaseline = 'middle';
      for (const v of yt) { const py = Y(v); if (py < T - 1 || py > H - B + 1) continue; g.beginPath(); g.moveTo(L, py); g.lineTo(W - R, py); g.stroke(); g.fillText(supify(fmtTick(v, o.ylog)), L - 6, py); }
      g.strokeStyle = axis; g.strokeRect(L, T, W - L - R, H - T - B);
      g.fillStyle = ink; g.font = `600 13px ${font}`; g.textAlign = 'center'; g.textBaseline = 'bottom';
      if (o.xlabel) g.fillText(o.xlabel, L + (W - L - R) / 2, H - 4);
      if (o.ylabel) { g.save(); g.translate(14, T + (H - T - B) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText(o.ylabel, 0, 0); g.restore(); }
      g.save(); g.beginPath(); g.rect(L, T, W - L - R, H - T - B); g.clip();
      for (const m of this.marks) {
        g.strokeStyle = this.color(m.color || '--muted'); g.setLineDash([5, 4]); g.lineWidth = 1.3; g.beginPath();
        if (m.x !== undefined) { g.moveTo(X(m.x), T); g.lineTo(X(m.x), H - B); }
        if (m.y !== undefined) { g.moveTo(L, Y(m.y)); g.lineTo(W - R, Y(m.y)); }
        g.stroke(); g.setLineDash([]);
        if (m.label) { g.fillStyle = this.color(m.color || '--muted'); g.font = `12px ${font}`; g.textAlign = 'left'; g.textBaseline = 'top';
          g.fillText(m.label, m.x !== undefined ? X(m.x) + 4 : L + 6, m.y !== undefined ? Y(m.y) + 3 : T + 4); }
      }
      if (o.fill) for (const f of o.fill) { /* shaded regions {x0,x1,color} */
        g.fillStyle = this.color(f.color); g.globalAlpha = 0.12; g.fillRect(X(f.x0), T, X(f.x1) - X(f.x0), H - T - B); g.globalAlpha = 1; }
      for (const s of this.series) {
        const col = this.color(s.color);
        g.strokeStyle = col; g.fillStyle = col; g.lineWidth = s.width || 2.2; g.setLineDash(s.dash ? (Array.isArray(s.dash) ? s.dash : [7, 5]) : []);
        if (s.line !== false && !(s.points && !s.line)) {
          g.beginPath(); let pen = false;
          for (let i = 0; i < s.x.length; i++) {
            const ok = isFinite(s.x[i]) && isFinite(s.y[i]) && (!o.xlog || s.x[i] > 0) && (!o.ylog || s.y[i] > 0);
            if (!ok) { pen = false; continue; }
            const px = X(s.x[i]), py = Y(s.y[i]);
            if (pen) g.lineTo(px, py); else { g.moveTo(px, py); pen = true; }
          }
          g.stroke();
        }
        g.setLineDash([]);
        if (s.points) for (let i = 0; i < s.x.length; i++) {
          if (!isFinite(s.y[i])) continue;
          g.beginPath(); g.arc(X(s.x[i]), Y(s.y[i]), s.r || 3.2, 0, 2 * Math.PI);
          if (s.hollow) { g.lineWidth = 1.6; g.stroke(); } else g.fill();
        }
      }
      for (const p of this.points) {
        g.fillStyle = this.color(p.color || '--accent'); g.strokeStyle = cssVar('--surface'); g.lineWidth = 2;
        g.beginPath(); g.arc(X(p.x), Y(p.y), p.r || 6, 0, 2 * Math.PI); g.fill(); g.stroke();
        if (p.label) { g.fillStyle = ink; g.font = `600 12px ${font}`; g.textAlign = p.align || 'left'; g.textBaseline = 'bottom';
          g.fillText(p.label, X(p.x) + (p.align === 'right' ? -9 : 9), Y(p.y) - 6); }
      }
      if (this.hoverPt) { const h = this.hoverPt; g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.arc(X(h.x), Y(h.y), 5, 0, 2 * Math.PI); g.stroke(); }
      g.restore();
    }
    invert(e) {
      const m = this.map; if (!m) return null;
      const r = this.canvas.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      if (px < m.L || px > m.W - m.R || py < m.T || py > m.H - m.B) return null;
      const fx = (px - m.L) / (m.W - m.L - m.R), fy = (m.H - m.B - py) / (m.H - m.T - m.B);
      const ux = m.lx(m.x0) + fx * (m.lx(m.x1) - m.lx(m.x0)), uy = m.ly(m.y0) + fy * (m.ly(m.y1) - m.ly(m.y0));
      return { x: this.opts.xlog ? Math.pow(10, ux) : ux, y: this.opts.ylog ? Math.pow(10, uy) : uy, px, py };
    }
    hover(e) {
      const m = this.map; if (!m) return;
      const r = this.canvas.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      let best = null, bd = 400;
      for (const s of this.series) {
        if (s.nohover) continue;
        for (let i = 0; i < s.x.length; i++) {
          if (!isFinite(s.y[i])) continue;
          const dx = m.X(s.x[i]) - px, dy = m.Y(s.y[i]) - py, d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = { s, i, x: s.x[i], y: s.y[i] }; }
        }
      }
      if (!best) { this.tip.hidden = true; this.hoverPt = null; this.draw(); return; }
      this.hoverPt = best;
      const xl = this.opts.xname || this.opts.xlabel || 'x', yl = this.opts.yname || this.opts.ylabel || 'y';
      this.tip.textContent = `${best.s.name ? best.s.name + '\n' : ''}${xl} = ${(+best.x).toPrecision(4)}\n${yl} = ${(+best.y).toPrecision(4)}`;
      this.tip.hidden = false;
      this.tip.style.left = Math.min(m.X(best.x), m.W - 150) + 'px';
      this.tip.style.top = m.Y(best.y) + 'px';
      this.draw();
    }
    rows() {
      const rows = [];
      for (const s of this.series) { if (s.nodata) continue; for (let i = 0; i < s.x.length; i++) rows.push([s.name || 'series', s.x[i], s.y[i]]); }
      return rows;
    }
    fillTable() {
      const xl = this.opts.xname || this.opts.xlabel || 'x', yl = this.opts.yname || this.opts.ylabel || 'y';
      const rows = this.rows();
      const stride = Math.max(1, Math.floor(rows.length / 400));
      this.table.innerHTML = `<table><caption>${this.opts.title || 'Plot data'} (${stride > 1 ? 'every ' + stride + 'th point' : 'all points'})</caption>` +
        `<thead><tr><th scope="col">Curve</th><th scope="col">${xl}</th><th scope="col">${yl}</th></tr></thead><tbody>` +
        rows.filter((r, i) => i % stride === 0).map((r) => `<tr><td>${r[0]}</td><td>${(+r[1]).toPrecision(5)}</td><td>${(+r[2]).toPrecision(5)}</td></tr>`).join('') + '</tbody></table>';
    }
    tool(b) {
      if (!b) return;
      if (b.dataset.t === 'table') {
        this.table.hidden = !this.table.hidden;
        b.setAttribute('aria-expanded', String(!this.table.hidden));
        b.textContent = this.table.hidden ? 'Show data' : 'Hide data';
        if (!this.table.hidden) this.fillTable();
      } else if (b.dataset.t === 'csv') {
        const xl = this.opts.xname || 'x', yl = this.opts.yname || 'y';
        const csv = 'curve,' + xl + ',' + yl + '\n' + this.rows().map((r) => `"${String(r[0]).replace(/<[^>]+>/g, '')}",${r[1]},${r[2]}`).join('\n');
        download(new Blob([csv], { type: 'text/csv' }), (this.opts.file || 'plot') + '.csv');
      } else if (b.dataset.t === 'png') {
        this.canvas.toBlob((bl) => download(bl, (this.opts.file || 'plot') + '.png'));
      }
    }
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ----------------------------------------------- colour maps for fields */
  // Perceptually ordered maps (approximations of inferno and a diverging map).
  const INFERNO = [[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]];
  const BLUES = [[247, 251, 255], [198, 219, 239], [107, 174, 214], [33, 113, 181], [8, 48, 107]];
  const VIRIDIS = [[68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142], [31, 158, 137], [53, 183, 121], [109, 205, 89], [180, 222, 44], [253, 231, 37]];
  function cmap(t, map) {
    t = Math.max(0, Math.min(1, t));
    const n = map.length - 1, f = t * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
    const a = map[i], b = map[i + 1];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  }
  CM.colormaps = { inferno: INFERNO, viridis: VIRIDIS, blues: BLUES };
  CM.cmapCss = function (name) { const m = CM.colormaps[name]; return 'linear-gradient(90deg,' + m.map((c, i) => `rgb(${c}) ${(100 * i) / (m.length - 1)}%`).join(',') + ')'; };

  /* Render a scalar field given on a (possibly non-uniform) grid xs × ys,
     values f[j*nx+i], onto a canvas covering [xmin,xmax]×[ymin,ymax].
     Optional contour: {level, field, color}. */
  CM.drawField = function (canvas, xs, ys, f, opts) {
    const nx = xs.length, ny = ys.length;
    const xmin = opts.xmin ?? xs[0], xmax = opts.xmax ?? xs[nx - 1], ymin = opts.ymin ?? ys[0], ymax = opts.ymax ?? ys[ny - 1];
    const W = canvas.width, H = canvas.height;
    const g = canvas.getContext('2d');
    const img = g.createImageData(W, H);
    const map = CM.colormaps[opts.map || 'inferno'];
    const vmin = opts.vmin ?? Math.min(...f), vmax = opts.vmax ?? Math.max(...f);
    // index lookup tables for each pixel column/row (linear interpolation)
    const colIdx = new Int32Array(W), colU = new Float32Array(W), rowIdx = new Int32Array(H), rowU = new Float32Array(H);
    const locate = (arr, v) => { let lo = 0, hi = arr.length - 1; if (v <= arr[0]) return [0, 0]; if (v >= arr[hi]) return [hi - 1, 1];
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return [lo, (v - arr[lo]) / (arr[lo + 1] - arr[lo])]; };
    for (let p = 0; p < W; p++) { const [i, u] = locate(xs, xmin + ((p + 0.5) / W) * (xmax - xmin)); colIdx[p] = i; colU[p] = u; }
    for (let q = 0; q < H; q++) { const [j, u] = locate(ys, ymax - ((q + 0.5) / H) * (ymax - ymin)); rowIdx[q] = j; rowU[q] = u; }
    const scale = 1 / (vmax - vmin || 1);
    for (let q = 0; q < H; q++) {
      const j = rowIdx[q], v = rowU[q];
      for (let p = 0; p < W; p++) {
        const i = colIdx[p], u = colU[p];
        const a = f[j * nx + i], b = f[j * nx + i + 1], c = f[(j + 1) * nx + i], d = f[(j + 1) * nx + i + 1];
        const val = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
        const col = cmap((val - vmin) * scale, map);
        const k = 4 * (q * W + p);
        img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    if (opts.contours) for (const ct of opts.contours) {
      // marching squares on the grid, drawn in pixel space
      const fld = ct.field || f, lev = ct.level;
      const px = (x) => ((x - xmin) / (xmax - xmin)) * W, py = (y) => H - ((y - ymin) / (ymax - ymin)) * H;
      g.strokeStyle = ct.color || '#fff'; g.lineWidth = ct.width || 1.5; g.setLineDash(ct.dash || []);
      g.beginPath();
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const v = [fld[j * nx + i], fld[j * nx + i + 1], fld[(j + 1) * nx + i + 1], fld[(j + 1) * nx + i]];
        const P = [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]];
        const pts = [];
        for (let e = 0; e < 4; e++) {
          const a = v[e] - lev, b = v[(e + 1) % 4] - lev;
          if ((a < 0) !== (b < 0)) { const t = a / (a - b); const A = P[e], Bp = P[(e + 1) % 4]; pts.push([A[0] + t * (Bp[0] - A[0]), A[1] + t * (Bp[1] - A[1])]); }
        }
        if (pts.length >= 2) { g.moveTo(px(pts[0][0]), py(pts[0][1])); g.lineTo(px(pts[1][0]), py(pts[1][1])); }
        if (pts.length === 4) { g.moveTo(px(pts[2][0]), py(pts[2][1])); g.lineTo(px(pts[3][0]), py(pts[3][1])); }
      }
      g.stroke(); g.setLineDash([]);
    }
  };

  CM.Plot = Plot;
  CM.download = download;
  CM.cssVar = cssVar;
})();
