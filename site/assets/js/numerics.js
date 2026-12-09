/* numerics.js — numerical engine of the interactive labs.
   A faithful JavaScript port of the reference codes in codes/*.py:
     * non-uniform finite differences (three-point, second order);
     * Newton's method with a banded LU solver (partial pivoting);
     * the flame speed / Damköhler number as an extra unknown carried at every
       node (p_{i+1} = p_i) so that the Jacobian stays banded;
     * Jacobians by coloured finite differences (exact sparsity, no hand coding);
     * cubic roots (dispersion relation) and an FFT (Kuramoto–Sivashinsky).
   Works in the browser (window.CMnum) and in node (module.exports) for testing. */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------ grids */
  function stretchedGrid(xl, xr, hmin, ratio, xc = 0) {
    const side = (L) => { const p = [0]; let h = hmin, x = 0; while (x < L - 1e-12) { x += h; p.push(Math.min(x, L)); h *= ratio; } return p; };
    const r = side(xr - xc).map((v) => xc + v), l = side(xc - xl).map((v) => xc - v).reverse();
    return Float64Array.from(l.slice(0, -1).concat(r));
  }
  function linspace(a, b, n) { const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = a + ((b - a) * i) / (n - 1); return o; }

  /* Three-point weights at interior node i of grid x (non-uniform). */
  function fdWeights(x) {
    const n = x.length, w = { a1: new Float64Array(n), b1: new Float64Array(n), c1: new Float64Array(n), a2: new Float64Array(n), b2: new Float64Array(n), c2: new Float64Array(n) };
    for (let i = 1; i < n - 1; i++) {
      const hm = x[i] - x[i - 1], hp = x[i + 1] - x[i];
      w.a1[i] = -hp / (hm * (hm + hp)); w.b1[i] = (hp - hm) / (hm * hp); w.c1[i] = hm / (hp * (hm + hp));
      w.a2[i] = 2 / (hm * (hm + hp)); w.b2[i] = -2 / (hm * hp); w.c2[i] = 2 / (hp * (hm + hp));
    }
    // one-sided second-order first derivative at the right end
    const h1 = x[n - 1] - x[n - 2], h2 = x[n - 1] - x[n - 3];
    const c0 = h1 / (h2 * (h2 - h1)), c1 = -h2 / (h1 * (h2 - h1));
    w.right = [c0, c1, -(c0 + c1)];
    return w;
  }

  /* --------------------------------------------- banded LU (LAPACK gbtf2) */
  class Band {
    constructor(n, kl, ku) {
      this.n = n; this.kl = kl; this.ku = ku; this.kv = kl + ku; this.ld = 2 * kl + ku + 1;
      this.a = new Float64Array(this.ld * n); this.piv = new Int32Array(n);
    }
    idx(r, c) { return c * this.ld + this.kv + r - c; }
    set(r, c, v) { this.a[this.idx(r, c)] = v; }
    get(r, c) { return this.a[this.idx(r, c)]; }
    clear() { this.a.fill(0); }
    factor() {
      const { n, kl, ku, kv, ld, a, piv } = this;
      let ju = 0;
      for (let j = 0; j < n; j++) {
        const km = Math.min(kl, n - 1 - j);
        let jp = 0, big = Math.abs(a[j * ld + kv]);
        for (let p = 1; p <= km; p++) { const v = Math.abs(a[j * ld + kv + p]); if (v > big) { big = v; jp = p; } }
        piv[j] = j + jp;
        if (big === 0) return false;
        ju = Math.max(ju, Math.min(j + ku + jp, n - 1));
        if (jp !== 0) for (let c = j; c <= ju; c++) {
          const i1 = c * ld + kv + j - c, i2 = c * ld + kv + j + jp - c;
          const t = a[i1]; a[i1] = a[i2]; a[i2] = t;
        }
        const d = a[j * ld + kv];
        for (let p = 1; p <= km; p++) a[j * ld + kv + p] /= d;
        for (let c = j + 1; c <= ju; c++) {
          const ajc = a[c * ld + kv + j - c];
          if (ajc === 0) continue;
          const base = c * ld + kv - c;
          for (let p = 1; p <= km; p++) a[base + j + p] -= a[j * ld + kv + p] * ajc;
        }
      }
      return true;
    }
    solve(b) {
      const { n, kl, kv, ld, a, piv } = this;
      for (let j = 0; j < n - 1; j++) {
        const l = piv[j];
        if (l !== j) { const t = b[l]; b[l] = b[j]; b[j] = t; }
        const km = Math.min(kl, n - 1 - j), bj = b[j];
        if (bj !== 0) for (let p = 1; p <= km; p++) b[j + p] -= a[j * ld + kv + p] * bj;
      }
      for (let j = n - 1; j >= 0; j--) {
        b[j] /= a[j * ld + kv];
        const bj = b[j], i0 = Math.max(0, j - kv);
        for (let i = i0; i < j; i++) b[i] -= a[j * ld + kv + i - j] * bj;
      }
      return b;
    }
  }

  /* Jacobian of F (banded, bandwidths kl/ku) by coloured forward differences. */
  function bandJacobian(F, X, F0, kl, ku, band) {
    const n = X.length, w = kl + ku + 1;
    band.clear();
    const Xp = Float64Array.from(X), h = new Float64Array(n);
    for (let g = 0; g < w; g++) {
      for (let j = g; j < n; j += w) { h[j] = 1e-7 * Math.max(1, Math.abs(X[j])); Xp[j] = X[j] + h[j]; }
      const Fp = F(Xp);
      for (let j = g; j < n; j += w) {
        const r0 = Math.max(0, j - ku), r1 = Math.min(n - 1, j + kl);
        for (let r = r0; r <= r1; r++) { const v = (Fp[r] - F0[r]) / h[j]; if (v !== 0) band.set(r, j, v); }
        Xp[j] = X[j];
      }
    }
  }
  function normInf(v) { let m = 0; for (let i = 0; i < v.length; i++) { const a = Math.abs(v[i]); if (!(a <= m)) m = a; } return m; }

  /* Damped Newton for banded problems (as fdtools.newton). */
  function newton(F, X0, kl, ku, opts = {}) {
    const tol = opts.tol ?? 1e-9, maxit = opts.maxit ?? 40;
    let X = Float64Array.from(X0);
    const band = new Band(X.length, kl, ku);
    let R = F(X), nr = normInf(R);
    for (let it = 0; it < maxit; it++) {
      if (!isFinite(nr)) return { X, ok: false, it, res: nr };
      if (nr < tol) return { X, ok: true, it, res: nr };
      bandJacobian(F, X, R, kl, ku, band);
      if (!band.factor()) return { X, ok: false, it, res: nr, singular: true };
      const dX = band.solve(R.map((v) => -v));
      let lam = 1, Xn, Rn, nn;
      while (lam > 1e-4) {
        Xn = X.map((v, i) => v + lam * dX[i]);
        Rn = F(Xn); nn = normInf(Rn);
        if (isFinite(nn) && nn < (1 - 0.25 * lam) * nr + 1e-14) break;
        lam *= 0.5;
      }
      X = Xn; R = Rn; nr = nn;
    }
    return { X, ok: nr < 1e3 * tol, it: maxit, res: nr };
  }

  function arrhenius(th, beta, alpha) { return Math.exp((beta * (th - 1)) / (1 + alpha * (th - 1))); }

  /* --------------------------------------------- planar premixed flame */
  // U θ' = θ'' + ω − κθ ,  U y' = y''/Le − ω ,  ω = β²/(2Le) y exp(β(θ−1)/(1+α(θ−1)))
  // node-major unknowns [θ_i, y_i, p_i];  p = U (mode 'U') or κ (mode 'kappa').
  class PlanarFlame {
    constructor(o = {}) {
      Object.assign(this, { beta: 10, Le: 1, alpha: 0.8, kappa: 0, U: 1, thetaPin: 0.5, mode: 'U' }, o);
      this.x = o.x || stretchedGrid(-25, 40, 0.02 * 10 / Math.max(this.beta, 5), 1.04);
      this.n = this.x.length; this.w = fdWeights(this.x);
      let ip = 0; for (let i = 0; i < this.n; i++) if (Math.abs(this.x[i]) < Math.abs(this.x[ip])) ip = i;
      this.ip = ip;
    }
    F(X) {
      const { n, w, beta, Le, alpha, ip, thetaPin, mode } = this, Lam = (beta * beta) / (2 * Le), R = new Float64Array(3 * n);
      for (let i = 0; i < n; i++) {
        const th = X[3 * i], y = X[3 * i + 1], p = X[3 * i + 2];
        const U = mode === 'U' ? p : this.U, kap = mode === 'U' ? this.kappa : p;
        if (i === 0) { R[0] = th; R[1] = y - 1; }
        else if (i === n - 1) {
          const c = w.right;
          R[3 * i] = c[0] * X[3 * (i - 2)] + c[1] * X[3 * (i - 1)] + c[2] * th;
          R[3 * i + 1] = c[0] * X[3 * (i - 2) + 1] + c[1] * X[3 * (i - 1) + 1] + c[2] * y;
        } else {
          const tm = X[3 * (i - 1)], tp = X[3 * (i + 1)], ym = X[3 * (i - 1) + 1], yp = X[3 * (i + 1) + 1];
          const om = Lam * y * arrhenius(th, beta, alpha);
          const d2t = w.a2[i] * tm + w.b2[i] * th + w.c2[i] * tp, d1t = w.a1[i] * tm + w.b1[i] * th + w.c1[i] * tp;
          const d2y = w.a2[i] * ym + w.b2[i] * y + w.c2[i] * yp, d1y = w.a1[i] * ym + w.b1[i] * y + w.c1[i] * yp;
          R[3 * i] = d2t - U * d1t + om - kap * th;
          R[3 * i + 1] = d2y / Le - U * d1y - om;
        }
        R[3 * i + 2] = i < ip ? X[3 * (i + 1) + 2] - p : i === ip ? th - thetaPin : p - X[3 * (i - 1) + 2];
      }
      return R;
    }
    guess(p) {
      const X = new Float64Array(3 * this.n);
      for (let i = 0; i < this.n; i++) {
        const x = this.x[i], xm = Math.min(x, 0);
        X[3 * i] = (x < 0 ? Math.exp(xm) : 1) * 0.999;
        X[3 * i + 1] = (x < 0 ? 1 - Math.exp(this.Le * xm) : 0) * 0.999 + 1e-3;
        X[3 * i + 2] = p ?? (this.mode === 'U' ? this.U : this.kappa);
      }
      return X;
    }
    solve(X0, opts) { return newton((X) => this.F(X), X0 || this.guess(), 8, 5, opts); }
    param(X) { return X[2]; }
    fields(X) {
      const n = this.n, th = new Float64Array(n), y = new Float64Array(n), om = new Float64Array(n), Lam = (this.beta * this.beta) / (2 * this.Le);
      for (let i = 0; i < n; i++) { th[i] = X[3 * i]; y[i] = X[3 * i + 1]; om[i] = Lam * y[i] * arrhenius(th[i], this.beta, this.alpha); }
      return { x: this.x, th, y, om };
    }
    /* move a converged solution onto another PlanarFlame's grid */
    regrid(X, other) {
      const f = this.fields(X), out = new Float64Array(3 * other.n), p = X[2];
      for (let i = 0; i < other.n; i++) {
        const xv = other.x[i];
        out[3 * i] = interp(this.x, f.th, xv); out[3 * i + 1] = interp(this.x, f.y, xv); out[3 * i + 2] = p;
      }
      return out;
    }
  }
  function interp(xs, ys, v) {
    const n = xs.length;
    if (v <= xs[0]) return ys[0]; if (v >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= v) lo = m; else hi = m; }
    const u = (v - xs[lo]) / (xs[hi] - xs[lo]); return ys[lo] * (1 - u) + ys[hi] * u;
  }

  /* ------------------------------------- counterflow diffusion flame */
  // θ'' + ηθ' + (1+S)ω = 0 , y_F''/Le_F + η y_F' − ω = 0 , y_O''/Le_O + η y_O' − Sω = 0
  // ω = Da y_F y_O exp(β(θ−1)/(1+α(θ−1))) ; unknowns [θ, y_F, y_O, lnDa] per node.
  function erfcinv(y) { // inverse complementary error function (Giles' approximation + Newton)
    let x = erfinvApprox(1 - y);
    for (let k = 0; k < 3; k++) { const e = erfc(x) - y; x += e / ((2 / Math.sqrt(Math.PI)) * Math.exp(-x * x)); }
    return x;
  }
  function erfinvApprox(x) {
    let w = -Math.log((1 - x) * (1 + x)), p;
    if (w < 5) { w -= 2.5; p = 2.81022636e-08; p = 3.43273939e-07 + p * w; p = -3.5233877e-06 + p * w; p = -4.39150654e-06 + p * w; p = 0.00021858087 + p * w; p = -0.00125372503 + p * w; p = -0.00417768164 + p * w; p = 0.246640727 + p * w; p = 1.50140941 + p * w; }
    else { w = Math.sqrt(w) - 3; p = -0.000200214257; p = 0.000100950558 + p * w; p = 0.00134934322 + p * w; p = -0.00367342844 + p * w; p = 0.00573950773 + p * w; p = -0.0076224613 + p * w; p = 0.00943887047 + p * w; p = 1.00167406 + p * w; p = 2.83297682 + p * w; }
    return p * x;
  }
  function erf(x) { // Abramowitz–Stegun 7.1.26 refined by series/continued fraction for accuracy
    const s = Math.sign(x); x = Math.abs(x);
    if (x < 2.5) { let sum = x, term = x; for (let k = 1; k < 60; k++) { term *= (-x * x) / k; const d = term / (2 * k + 1); sum += d; if (Math.abs(d) < 1e-17) break; } return s * (2 / Math.sqrt(Math.PI)) * sum; }
    return s * (1 - erfcLarge(x));
  }
  function erfcLarge(x) { // continued fraction, x >= 2.5
    let f = 0; for (let k = 60; k >= 1; k--) f = (k / 2) / (x + f);
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
  }
  function erfc(x) { return x >= 2.5 ? erfcLarge(x) : 1 - erf(x); }

  class Counterflow {
    constructor(o = {}) {
      Object.assign(this, { S: 1, LeF: 1, LeO: 1, beta: 8, alpha: 0.8, thetaC: 0.5, fixDa: null, L: 10, n: 401 }, o);
      this.eta = o.eta || linspace(-this.L, this.L, this.n); this.n = this.eta.length;
      this.w = fdWeights(this.eta);
      const Zst = 1 / (1 + this.S); this.Zst = Zst;
      this.etaSt = Math.SQRT2 * erfcinv(2 * Zst);
      let ic = 0; for (let i = 0; i < this.n; i++) if (Math.abs(this.eta[i] - this.etaSt) < Math.abs(this.eta[ic] - this.etaSt)) ic = i;
      this.ic = ic;
    }
    F(X) {
      const { n, w, eta, S, LeF, LeO, beta, alpha, ic } = this, R = new Float64Array(4 * n);
      for (let i = 0; i < n; i++) {
        const k = 4 * i, th = X[k], yF = X[k + 1], yO = X[k + 2], p = X[k + 3];
        if (i === 0) { R[k] = th; R[k + 1] = yF - 1; R[k + 2] = yO; }
        else if (i === n - 1) { R[k] = th; R[k + 1] = yF; R[k + 2] = yO - 1; }
        else {
          const om = Math.exp(p) * Math.max(yF, 0) * Math.max(yO, 0) * arrhenius(th, beta, alpha);
          const L = (f, Le) => (w.a2[i] * X[k - 4 + f] + w.b2[i] * X[k + f] + w.c2[i] * X[k + 4 + f]) / Le +
            eta[i] * (w.a1[i] * X[k - 4 + f] + w.b1[i] * X[k + f] + w.c1[i] * X[k + 4 + f]);
          R[k] = L(0, 1) + (1 + S) * om; R[k + 1] = L(1, LeF) - om; R[k + 2] = L(2, LeO) - S * om;
        }
        R[k + 3] = i < ic ? X[k + 7] - p : i === ic ? (this.fixDa === null ? th - this.thetaC : p - this.fixDa) : p - X[k - 1];
      }
      return R;
    }
    frozen(lnDa = 30) {
      const X = new Float64Array(4 * this.n);
      for (let i = 0; i < this.n; i++) { const Z = 0.5 * erfc(this.eta[i] / Math.SQRT2); X[4 * i] = 1e-4 * Math.exp(-(this.eta[i] ** 2) / 2); X[4 * i + 1] = Z; X[4 * i + 2] = 1 - Z; X[4 * i + 3] = lnDa; }
      return X;
    }
    solve(X0, opts) { return newton((X) => this.F(X), X0, 7, 7, opts); }
    thmax(X) { let m = 0; for (let i = 0; i < this.n; i++) m = Math.max(m, X[4 * i]); return m; }
    fields(X) {
      const n = this.n, th = new Float64Array(n), yF = new Float64Array(n), yO = new Float64Array(n), om = new Float64Array(n);
      for (let i = 0; i < n; i++) { th[i] = X[4 * i]; yF[i] = X[4 * i + 1]; yO[i] = X[4 * i + 2]; om[i] = Math.exp(X[4 * i + 3]) * Math.max(yF[i], 0) * Math.max(yO[i], 0) * arrhenius(th[i], this.beta, this.alpha); }
      return { eta: this.eta, th, yF, yO, om, lnDa: X[3] };
    }
    /* Burke–Schumann temperature for Le_F = Le_O = 1 */
    burkeSchumann() {
      const S = this.S, out = new Float64Array(this.n);
      for (let i = 0; i < this.n; i++) { const Z = 0.5 * erfc(this.eta[i] / Math.SQRT2); out[i] = Z <= this.Zst ? (1 + S) * Z : ((1 + S) / S) * (1 - Z); }
      return out;
    }
  }

  /* Liñán's extinction correlation and the corresponding Damköhler number:
     δ = 4 S³ Da / (β³ (1+S)^5 χ_st),  χ_st = exp(−η_st²)/(2π),  γ = 1 − 2 Z_st */
  function linanDeltaE(gamma) { const g = 1 - Math.abs(gamma); return Math.E * (g - g * g + 0.26 * g ** 3 + 0.055 * g ** 4); }
  function linanDaE(S, beta) {
    const Zst = 1 / (1 + S), etaSt = Math.SQRT2 * erfcinv(2 * Zst), chi = Math.exp(-etaSt * etaSt) / (2 * Math.PI), gamma = 1 - 2 * Zst;
    return (linanDeltaE(gamma) * beta ** 3 * (1 + S) ** 5 * chi) / (4 * S ** 3);
  }

  /* ---------------------------------------------------- complex helpers */
  const C = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
    mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
    div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
    abs: (a) => Math.hypot(a[0], a[1]),
  };
  /* roots of a polynomial with real coefficients (highest first), Durand–Kerner */
  function polyRoots(c) {
    const n = c.length - 1, a = c.map((v) => v / c[0]);
    let z = Array.from({ length: n }, (_, k) => { const r = 1 + Math.max(...a.slice(1).map(Math.abs)); const t = (2 * Math.PI * k) / n + 0.4; return [r * Math.cos(t) * 0.9, r * Math.sin(t) * 0.9]; });
    const ev = (x) => { let s = [1, 0]; for (let k = 1; k <= n; k++) s = C.add(C.mul(s, x), [a[k], 0]); return s; };
    for (let it = 0; it < 500; it++) {
      let delta = 0;
      z = z.map((zi, i) => { let den = [1, 0]; z.forEach((zj, j) => { if (j !== i) den = C.mul(den, C.sub(zi, zj)); }); const d = C.div(ev(zi), den); delta = Math.max(delta, C.abs(d)); return C.sub(zi, d); });
      if (delta < 1e-14) break;
    }
    return z;
  }
  /* NEF dispersion relation: 2Γ²(Γ−1) + l(Γ−1−2s) = 0, Γ = √(1+4s+4k²); returns most unstable s = [Re, Im] */
  function growthRate(k, l) {
    const roots = polyRoots([2, -(2 + l / 2), l, l * (2 * k * k - 0.5)]);
    let best = null;
    for (const G of roots) {
      if (G[0] > 1 - 1e-9) {
        const G2 = C.mul(G, G), s = [(G2[0] - 1 - 4 * k * k) / 4, G2[1] / 4];
        if (!best || s[0] > best[0]) best = s;
      }
    }
    return best || [NaN, NaN];
  }
  /* Darrieus–Landau growth rate (hydrodynamic theory), σ = ρ_u/ρ_b, non-dimensional with S_L k */
  function dlGrowth(k, sigma) { return (k / (sigma + 1)) * (Math.sqrt(sigma ** 3 + sigma ** 2 - sigma) - sigma); }

  /* ------------------------------------------------------------- FFT */
  function fft(re, im, inverse) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let j = 0; j < len / 2; j++) {
          const a = i + j, b = a + len / 2;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }

  /* Kuramoto–Sivashinsky: f_t + ½ f_x² = (1 + l/2) f_xx − 4 f_xxxx, periodic, ETDRK4 (Kassam–Trefethen) */
  class KS {
    constructor(o = {}) {
      Object.assign(this, { l: -4, L: 60 * Math.PI, N: 256, dt: 0.1, seed: 1 }, o);
      this.reset();
    }
    reset() {
      const { N, L, dt } = this;
      this.x = Float64Array.from({ length: N }, (_, i) => (L * i) / N);
      this.k = Float64Array.from({ length: N }, (_, i) => ((2 * Math.PI) / L) * (i < N / 2 ? i : i - N));
      this.vr = new Float64Array(N); this.vi = new Float64Array(N);
      let s = this.seed * 9301 + 49297;
      const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
      for (let i = 0; i < N; i++) this.vr[i] = 2e-2 * rnd();
      fft(this.vr, this.vi, false);
      this.t = 0;
      this.coeffs();
    }
    coeffs() {
      const { N, dt } = this, a = 1 + this.l / 2, M = 32;
      this.E = new Float64Array(N); this.E2 = new Float64Array(N); this.Q = new Float64Array(N);
      this.f1 = new Float64Array(N); this.f2 = new Float64Array(N); this.f3 = new Float64Array(N);
      const kmax = Math.max(...this.k.map(Math.abs));
      this.dealias = Float64Array.from(this.k, (k) => (Math.abs(k) < (2 / 3) * kmax ? 1 : 0));
      for (let i = 0; i < N; i++) {
        const k = this.k[i], Lk = -a * k * k - 4 * k ** 4, h = dt * Lk;
        this.E[i] = Math.exp(h); this.E2[i] = Math.exp(h / 2);
        let q = 0, a1 = 0, a2 = 0, a3 = 0;
        for (let m = 1; m <= M; m++) { // contour integral, real part (Kassam & Trefethen)
          const th = (Math.PI * (m - 0.5)) / M, zr = h + Math.cos(th), zi = Math.sin(th);
          const ez = [Math.exp(zr) * Math.cos(zi), Math.exp(zr) * Math.sin(zi)], z = [zr, zi];
          const ez2 = [Math.exp(zr / 2) * Math.cos(zi / 2), Math.exp(zr / 2) * Math.sin(zi / 2)];
          const z2 = C.mul(z, z), z3 = C.mul(z2, z);
          q += C.div(C.sub(ez2, [1, 0]), z)[0];
          a1 += C.div(C.add([-4 - zr, -zi], C.mul(ez, C.add([4 - 3 * zr, -3 * zi], z2))), z3)[0];
          a2 += C.div(C.add([2 + zr, zi], C.mul(ez, [-2 + zr, zi])), z3)[0];
          a3 += C.div(C.add(C.sub([-4 - 3 * zr, -3 * zi], z2), C.mul(ez, [4 - zr, -zi])), z3)[0];
        }
        this.Q[i] = (dt * q) / M; this.f1[i] = (dt * a1) / M; this.f2[i] = (dt * a2) / M; this.f3[i] = (dt * a3) / M;
      }
    }
    Nl(vr, vi) { // −½ f_x² in Fourier space
      const N = this.N, gr = new Float64Array(N), gi = new Float64Array(N);
      for (let i = 0; i < N; i++) { gr[i] = -this.k[i] * vi[i]; gi[i] = this.k[i] * vr[i]; }
      fft(gr, gi, true);
      for (let i = 0; i < N; i++) { gr[i] = -0.5 * gr[i] * gr[i]; gi[i] = 0; }
      fft(gr, gi, false);
      for (let i = 0; i < N; i++) { gr[i] *= this.dealias[i]; gi[i] *= this.dealias[i]; }
      return [gr, gi];
    }
    step(nsteps = 1) {
      const N = this.N;
      for (let s = 0; s < nsteps; s++) {
        const { vr, vi, E, E2, Q, f1, f2, f3 } = this;
        const [Nvr, Nvi] = this.Nl(vr, vi);
        const ar = new Float64Array(N), ai = new Float64Array(N);
        for (let i = 0; i < N; i++) { ar[i] = E2[i] * vr[i] + Q[i] * Nvr[i]; ai[i] = E2[i] * vi[i] + Q[i] * Nvi[i]; }
        const [Nar, Nai] = this.Nl(ar, ai);
        const br = new Float64Array(N), bi = new Float64Array(N);
        for (let i = 0; i < N; i++) { br[i] = E2[i] * vr[i] + Q[i] * Nar[i]; bi[i] = E2[i] * vi[i] + Q[i] * Nai[i]; }
        const [Nbr, Nbi] = this.Nl(br, bi);
        const cr = new Float64Array(N), ci = new Float64Array(N);
        for (let i = 0; i < N; i++) { cr[i] = E2[i] * ar[i] + Q[i] * (2 * Nbr[i] - Nvr[i]); ci[i] = E2[i] * ai[i] + Q[i] * (2 * Nbi[i] - Nvi[i]); }
        const [Ncr, Nci] = this.Nl(cr, ci);
        for (let i = 0; i < N; i++) {
          vr[i] = E[i] * vr[i] + Nvr[i] * f1[i] + 2 * (Nar[i] + Nbr[i]) * f2[i] + Ncr[i] * f3[i];
          vi[i] = E[i] * vi[i] + Nvi[i] * f1[i] + 2 * (Nai[i] + Nbi[i]) * f2[i] + Nci[i] * f3[i];
        }
        this.t += this.dt;
      }
    }
    field() { // f(x) minus its mean, and the mean speed increment <½ f_x²>
      const N = this.N, r = Float64Array.from(this.vr), im = Float64Array.from(this.vi);
      fft(r, im, true);
      let mean = 0; for (let i = 0; i < N; i++) mean += r[i]; mean /= N;
      const [n0r] = this.Nl(this.vr, this.vi);
      return { f: r.map((v) => v - mean), speed: -n0r[0] / N };
    }
  }

  const api = { stretchedGrid, linspace, fdWeights, Band, newton, arrhenius, PlanarFlame, Counterflow, interp,
    erf, erfc, erfcinv, linanDeltaE, linanDaE, polyRoots, growthRate, dlGrowth, fft, KS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.CMnum = api;
})(typeof window !== 'undefined' ? window : globalThis);
