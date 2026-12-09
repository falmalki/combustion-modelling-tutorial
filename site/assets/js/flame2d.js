/* flame2d.js — two-dimensional thermo-diffusive flame solver for the browser.

   Steady travelling waves in the frame of the flame (as codes/td2d.py):
       (U + u(y)) ∂φ_m/∂x + v(y) ∂φ_m/∂y = Le_m⁻¹ ∇²φ_m + c_m ω,
       ω = B ∏ y_k · exp(β(θ−1)/(1+α(θ−1))).
   Instead of one large Newton solve (too big for a browser), we march in
   pseudo-time with a delta-form approximate factorisation
       (I − Δt A_x)(I − Δt A_y) M Δφ = Δt R(φⁿ),   R = Aφ + cω,
   where M is the exact point-implicit (rank-one) reaction Jacobian. Because
   the right-hand side is the full steady residual, the converged state is the
   exact steady solution of the discrete equations, whatever Δt.
   The flame speed U is adjusted by a feedback law that keeps θ = θ_pin at
   (x, y) = (0, y_pin): dU/dt = −k₁ x_f − k₂ dx_f/dt (a damped oscillator).

   Grids are non-uniform (fine near the front); convection uses central
   differences, switching to upwinding where the cell Péclet number exceeds 2. */
(function (global) {
  'use strict';
  const num = typeof module !== 'undefined' && module.exports ? require('./numerics.js') : global.CMnum;

  function lineCoeffs(x) {
    const n = x.length, c = { a1: new Float64Array(n), b1: new Float64Array(n), c1: new Float64Array(n),
      a2: new Float64Array(n), b2: new Float64Array(n), c2: new Float64Array(n), hm: new Float64Array(n), hp: new Float64Array(n) };
    for (let i = 1; i < n - 1; i++) {
      const hm = x[i] - x[i - 1], hp = x[i + 1] - x[i];
      c.hm[i] = hm; c.hp[i] = hp;
      c.a1[i] = -hp / (hm * (hm + hp)); c.b1[i] = (hp - hm) / (hm * hp); c.c1[i] = hm / (hp * (hm + hp));
      c.a2[i] = 2 / (hm * (hm + hp)); c.b2[i] = -2 / (hm * hp); c.c2[i] = 2 / (hp * (hm + hp));
    }
    // Neumann ends by reflection (ghost node): φ'' ≈ 2(φ_1 − φ_0)/h²
    c.e0 = 2 / (x[1] - x[0]) ** 2; c.e1 = 2 / (x[n - 1] - x[n - 2]) ** 2;
    return c;
  }
  /* coefficients (lo, di, up) of  D⁻¹ φ'' − a φ'  at interior node i, hybrid convection */
  function op(c, i, a, invLe) {
    const hm = c.hm[i], hp = c.hp[i];
    let lo = invLe * c.a2[i], di = invLe * c.b2[i], up = invLe * c.c2[i];
    const pe = (Math.abs(a) * Math.max(hm, hp)) / (2 * invLe);
    if (pe <= 1) { lo -= a * c.a1[i]; di -= a * c.b1[i]; up -= a * c.c1[i]; }
    else if (a > 0) { lo += a / hm; di -= a / hm; }
    else { di += a / hp; up -= a / hp; }
    return [lo, di, up];
  }
  function thomas(lo, di, up, rhs, n) { // in place
    for (let i = 1; i < n; i++) { const m = lo[i] / di[i - 1]; di[i] -= m * up[i - 1]; rhs[i] -= m * rhs[i - 1]; }
    rhs[n - 1] /= di[n - 1];
    for (let i = n - 2; i >= 0; i--) rhs[i] = (rhs[i] - up[i] * rhs[i + 1]) / di[i];
  }

  class Flame2D {
    /* o: {x, y, Le[], c[], inlet[][], u[], v[], B, beta, alpha, yPin, thetaPin, U, burnt[][]} */
    constructor(o) {
      Object.assign(this, { beta: 8, alpha: 0.8, thetaPin: 0.5, yPin: 0, U: 1, k1: 0.3, k2: 1.1, dt: 0.05 }, o);
      this.nx = this.x.length; this.ny = this.y.length; this.N = this.nx * this.ny; this.nf = this.Le.length;
      this.cx = lineCoeffs(this.x); this.cy = lineCoeffs(this.y);
      this.u = this.u || new Float64Array(this.ny); this.v = this.v || new Float64Array(this.ny);
      let jp = 0; for (let j = 0; j < this.ny; j++) if (Math.abs(this.y[j] - this.yPin) < Math.abs(this.y[jp] - this.yPin)) jp = j;
      this.jp = jp;
      this.phi = []; for (let m = 0; m < this.nf; m++) this.phi.push(new Float64Array(this.N));
      this.R = []; for (let m = 0; m < this.nf; m++) this.R.push(new Float64Array(this.N));
      this.time = 0; this.xf = 0; this.xfPrev = null; this.history = [];
      if (o.burnt) this.initialGuess(o.burnt, o.xf0 ?? 0);
    }
    initialGuess(burnt, xf0) {
      const { nx, ny, x } = this;
      for (let m = 0; m < this.nf; m++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const s = 0.5 * (1 + Math.tanh((x[i] - xf0) / 1.0));
        this.phi[m][j * nx + i] = this.inlet[m][j] * (1 - s) + burnt[m][j] * s;
      }
    }
    rate(k) { // ω and its gradient at node k
      let prod = this.B;
      for (let m = 1; m < this.nf; m++) prod *= Math.max(this.phi[m][k], 0);
      const th = this.phi[0][k], den = 1 + this.alpha * (th - 1), E = Math.exp((this.beta * (th - 1)) / den);
      return [prod * E, prod * E * this.beta / (den * den)];
    }
    residual() {
      const { nx, ny, cx, cy, u, v, U, Le, c, phi, R } = this;
      let rmax = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (i === 0) { for (let m = 0; m < this.nf; m++) R[m][k] = 0; continue; }
        const w = this.rate(k)[0];
        for (let m = 0; m < this.nf; m++) {
          const f = phi[m], iL = 1 / Le[m];
          let rx, ry;
          if (i === nx - 1) rx = iL * cx.e1 * (f[k - 1] - f[k]);
          else { const [lo, di, up] = op(cx, i, U + u[j], iL); rx = lo * f[k - 1] + di * f[k] + up * f[k + 1]; }
          if (j === 0) ry = iL * cy.e0 * (f[k + nx] - f[k]);
          else if (j === ny - 1) ry = iL * cy.e1 * (f[k - nx] - f[k]);
          else { const [lo, di, up] = op(cy, j, v[j], iL); ry = lo * f[k - nx] + di * f[k] + up * f[k + nx]; }
          const r = rx + ry + c[m] * w;
          R[m][k] = r;
          if (m === 0 && Math.abs(r) > rmax) rmax = Math.abs(r);
        }
      }
      return rmax;
    }
    frontPosition() { // θ = θ_pin crossing on the pinning line, scanning downstream
      const { nx, x, jp } = this, th = this.phi[0];
      for (let i = 0; i < nx - 1; i++) {
        const a = th[jp * nx + i] - this.thetaPin, b = th[jp * nx + i + 1] - this.thetaPin;
        if (a < 0 && b >= 0) return x[i] + (a / (a - b)) * (x[i + 1] - x[i]);
      }
      return th[jp * nx] > this.thetaPin ? x[0] : x[nx - 1];
    }
    step() {
      const { nx, ny, cx, cy, u, v, Le, c, phi, R, dt } = this, nf = this.nf;
      const res = this.residual();
      // 1) point-implicit reaction: M = I − Δt c ∇ωᵀ (Sherman–Morrison), damped if unstable
      const D = R.map((r) => r.map((val) => val * dt));
      for (let k = 0; k < this.N; k++) {
        if (k % nx === 0) continue;
        let prod = this.B;
        const th = phi[0][k], den = 1 + this.alpha * (th - 1), E = Math.exp((this.beta * (th - 1)) / den);
        const g = new Array(nf);
        g[0] = (this.beta / (den * den));
        for (let m = 1; m < nf; m++) prod *= Math.max(phi[m][k], 0);
        const w = prod * E;
        if (w < 1e-12) continue;
        g[0] *= w;
        for (let m = 1; m < nf; m++) { const ym = Math.max(phi[m][k], 1e-300); g[m] = phi[m][k] > 0 ? w / ym : 0; }
        let lam = 0, gb = 0;
        for (let m = 0; m < nf; m++) { lam += g[m] * c[m]; gb += g[m] * D[m][k]; }
        const s = (dt * gb) / (1 + dt * Math.abs(lam));
        for (let m = 0; m < nf; m++) D[m][k] += c[m] * s;
      }
      // 2) implicit sweeps along y then x (Thomas algorithm)
      const lo = new Float64Array(Math.max(nx, ny)), di = new Float64Array(Math.max(nx, ny)), up = new Float64Array(Math.max(nx, ny)), rhs = new Float64Array(Math.max(nx, ny));
      for (let m = 0; m < nf; m++) {
        const iL = 1 / Le[m], Dm = D[m];
        for (let i = 1; i < nx; i++) {
          for (let j = 0; j < ny; j++) {
            if (j === 0) { lo[j] = 0; di[j] = 1 + dt * iL * cy.e0; up[j] = -dt * iL * cy.e0; }
            else if (j === ny - 1) { lo[j] = -dt * iL * cy.e1; di[j] = 1 + dt * iL * cy.e1; up[j] = 0; }
            else { const [a, b, cc] = op(cy, j, v[j], iL); lo[j] = -dt * a; di[j] = 1 - dt * b; up[j] = -dt * cc; }
            rhs[j] = Dm[j * nx + i];
          }
          thomas(lo, di, up, rhs, ny);
          for (let j = 0; j < ny; j++) Dm[j * nx + i] = rhs[j];
        }
        for (let j = 0; j < ny; j++) {
          const a0 = this.U + u[j];
          lo[0] = 0; di[0] = 1; up[0] = 0; rhs[0] = 0; // Dirichlet inlet: no change
          for (let i = 1; i < nx; i++) {
            if (i === nx - 1) { lo[i] = -dt * iL * cx.e1; di[i] = 1 + dt * iL * cx.e1; up[i] = 0; }
            else { const [a, b, cc] = op(cx, i, a0, iL); lo[i] = -dt * a; di[i] = 1 - dt * b; up[i] = -dt * cc; }
            rhs[i] = Dm[j * nx + i];
          }
          thomas(lo, di, up, rhs, nx);
          for (let i = 1; i < nx; i++) Dm[j * nx + i] = rhs[i];
        }
        const f = phi[m];
        for (let k = 0; k < this.N; k++) { f[k] += Dm[k]; if (m > 0 && f[k] < 0) f[k] = 0; }
      }
      // 3) flame-speed feedback
      const xf = this.frontPosition();
      const vel = this.xfPrev === null ? 0 : (xf - this.xfPrev) / dt;
      this.xfPrev = xf; this.xf = xf;
      this.U += dt * (-this.k1 * xf - this.k2 * vel);
      this.time += dt;
      this.res = res; this.vel = vel;
      return res;
    }
    run(n) { for (let s = 0; s < n; s++) this.step(); return this; }
    converged(tol = 2e-4) { return Math.abs(this.vel) < tol && Math.abs(this.xf) < 0.02 && this.time > 5; }
    omega() { const w = new Float64Array(this.N); for (let k = 0; k < this.N; k++) w[k] = this.rate(k)[0]; return w; }
  }

  /* ------------------------------------------------------ set-ups */
  const B_TRIPLE = 422.03; // planar stoichiometric flame (y_F = y_O = 1/2) has U = 1 for β = 8, α = 0.8 (codes/td2d.py)

  /* Edge (triple) flame in a strained mixing layer (Daou & Liñán): v = −εy,
     Z = [1 + erf(y √(ε/2))]/2, fuel on y > 0, S = 1. */
  function triple(o = {}) {
    const eps = o.eps ?? 0.1, LeF = o.LeF ?? 1, LeO = o.LeO ?? 1, beta = o.beta ?? 8, alpha = o.alpha ?? 0.8;
    const hmin = o.hmin ?? 0.1;
    const x = num.stretchedGrid(o.xl ?? -20, o.xr ?? 30, hmin, 1.06);
    const Ly = Math.max(5 * Math.sqrt(2 / eps), 6);
    const yr = num.stretchedGrid(0, Ly, hmin, 1.06).filter((v) => v >= 0);
    const y = Float64Array.from([...yr.slice(1).map((v) => -v).reverse(), ...yr]);
    const ny = y.length;
    const erfp = (s) => Float64Array.from(y, (yy) => 0.5 * (1 + num.erf(yy * Math.sqrt((s * eps) / 2))));
    const ZF = erfp(LeF), ZO = erfp(LeO), Z = erfp(1);
    const inlet = [new Float64Array(ny), ZF, Float64Array.from(ZO, (z) => 1 - z)];
    const burnt = [Float64Array.from(Z, (z) => (z < 0.5 ? 2 * z : 2 * (1 - z))), Float64Array.from(Z, (z) => Math.max(2 * z - 1, 0)), Float64Array.from(Z, (z) => Math.max(1 - 2 * z, 0))];
    return new Flame2D({ x, y, Le: [1, LeF, LeO], c: [2, -1, -1], inlet, u: new Float64Array(ny), v: Float64Array.from(y, (yy) => -eps * yy),
      B: o.B ?? B_TRIPLE, beta, alpha, yPin: 0, U: o.U ?? 0.9, burnt, Z, eps, dt: o.dt ?? 0.08 });
  }

  /* Premixed flame in a plane Poiseuille flow, half channel 0 < y < ℓ,
     u = A(1 − (y/ℓ)²) (mean flow 2A/3), adiabatic walls; S_T = U + 2A/3. */
  function poiseuille(o = {}) {
    const ell = o.ell ?? 5, A = o.A ?? 0, Le = o.Le ?? 1, beta = o.beta ?? 10, alpha = o.alpha ?? 0.8;
    const span = o.span ?? 1;
    const x = num.stretchedGrid(-30 * span, 45 * span, o.hmin ?? Math.min(0.1, 0.6 / (1 + Math.abs(A))), 1.05);
    const ny = o.ny ?? Math.max(Math.round(ell / 0.1) + 1, 11);
    const y = num.linspace(0, ell, ny);
    const one = new Float64Array(ny).fill(1);
    return new Flame2D({ x, y, Le: [1, Le], c: [1, -1], inlet: [new Float64Array(ny), one], u: Float64Array.from(y, (yy) => A * (1 - (yy / ell) ** 2)),
      B: (beta * beta) / (2 * Le), beta, alpha, yPin: 0, U: o.U ?? 1, burnt: [one, new Float64Array(ny)], A, ell, dt: o.dt ?? 0.05 });
  }

  const api = { Flame2D, triple, poiseuille, B_TRIPLE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.CMflame2d = api;
})(typeof window !== 'undefined' ? window : globalThis);
