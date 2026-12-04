"""
td2d.py -- generic two-dimensional thermo-diffusive flame solver
(steady travelling waves, flame speed U as nonlinear eigenvalue).

In the frame of the flame, for fields phi_m = (theta, y_1, ..., y_K):

   (U + u(y)) d(phi_m)/dx = Le_m^{-1} Lap(phi_m) + c_m * omega
   omega = B * prod_k y_k * exp( beta(theta-1)/(1+alpha(theta-1)) )

   x = x_min : phi_m = inlet profile (Dirichlet)
   x = x_max : d(phi_m)/dx = 0
   y = y_min, y_max : d(phi_m)/dy = 0  (symmetry / adiabatic walls)
   pinning   : theta(0, y_pin) = theta_pin

Used for
   * triple (edge) flames in a mixing layer   -> triple_flame()
   * premixed flames in a Poiseuille flow       -> poiseuille()
"""
import os
import numpy as np
import scipy.sparse as sp
from scipy.special import erf
from fdtools import stretched_grid, newton, arrhenius

OUT = os.path.join(os.path.dirname(__file__), '..', 'figures', 'data')
os.makedirs(OUT, exist_ok=True)


def lap1d(x, left='dirichlet', right='neumann'):
    """Second- and first-derivative matrices on a non-uniform grid with
    ghost-node treatment of homogeneous Neumann boundaries."""
    n = len(x); h = np.diff(x)
    D2 = sp.lil_matrix((n, n)); D1 = sp.lil_matrix((n, n))
    for i in range(1, n - 1):
        hm, hp = h[i - 1], h[i]
        D2[i, i - 1] = 2 / (hm * (hm + hp)); D2[i, i] = -2 / (hm * hp)
        D2[i, i + 1] = 2 / (hp * (hm + hp))
        D1[i, i - 1] = -hp / (hm * (hm + hp)); D1[i, i] = (hp - hm) / (hm * hp)
        D1[i, i + 1] = hm / (hp * (hm + hp))
    if left == 'neumann':
        D2[0, 0], D2[0, 1] = -2 / h[0]**2, 2 / h[0]**2
    if right == 'neumann':
        D2[-1, -1], D2[-1, -2] = -2 / h[-1]**2, 2 / h[-1]**2
    return D1.tocsr(), D2.tocsr()


class TD2D:
    def __init__(self, x, y, Le, c, inlet, u, B, beta=8., alpha=0.8,
                 y_pin=0.0, theta_pin=0.5, v=None):
        self.x, self.y = x, y
        self.nx, self.ny = len(x), len(y)
        self.N = self.nx * self.ny
        self.Le, self.c = np.asarray(Le, float), np.asarray(c, float)
        self.nf = len(Le)
        self.inlet = inlet                     # list of arrays (ny,)
        self.B, self.beta, self.alpha = B, beta, alpha
        D1x, D2x = lap1d(x, 'dirichlet', 'neumann')
        D1y, D2y = lap1d(y, 'neumann', 'neumann')
        Ix, Iy = sp.identity(self.nx), sp.identity(self.ny)
        self.Lap = (sp.kron(Iy, D2x) + sp.kron(D2y, Ix)).tocsr()
        self.Dx = sp.kron(Iy, D1x).tocsr()
        vv = np.zeros(self.ny) if v is None else np.asarray(v, float)
        # transverse convection term  v(y) d/dy  (strained mixing layer)
        self.Vy = (sp.diags(np.kron(vv, np.ones(self.nx))) @ sp.kron(D1y, Ix)).tocsr()
        self.uvec = np.kron(u, np.ones(self.nx))          # u(y) on all nodes
        self.inl = np.arange(self.ny) * self.nx           # x = x_min nodes
        mask = np.ones(self.N); mask[self.inl] = 0
        self.M = sp.diags(mask)
        jp = int(np.argmin(abs(y - y_pin))); ip = int(np.argmin(abs(x)))
        self.ipin = jp * self.nx + ip
        self.theta_pin = theta_pin

    def fields(self, X):
        N = self.N
        return [X[m * N:(m + 1) * N] for m in range(self.nf)], X[-1]

    def rate(self, phi):
        E, dE = arrhenius(phi[0], self.beta, self.alpha)
        prod = self.B * np.ones(self.N)
        for k in range(1, self.nf):
            prod = prod * phi[k]
        w = prod * E
        dw = [prod * dE]
        for k in range(1, self.nf):
            others = self.B * E * np.ones(self.N)
            for l in range(1, self.nf):
                if l != k:
                    others = others * phi[l]
            dw.append(others)
        return w, dw

    def F(self, X):
        phi, U = self.fields(X)
        w, _ = self.rate(phi)
        R = []
        for m in range(self.nf):
            r = self.Lap @ phi[m] / self.Le[m] - (U + self.uvec) * (self.Dx @ phi[m]) \
                - self.Vy @ phi[m] + self.c[m] * w
            r[self.inl] = phi[m][self.inl] - self.inlet[m]
            R.append(r)
        R.append([phi[0][self.ipin] - self.theta_pin])
        return np.concatenate(R)

    def J(self, X):
        phi, U = self.fields(X)
        w, dw = self.rate(phi)
        M, d = self.M, sp.diags
        conv = d(U + self.uvec) @ self.Dx + self.Vy
        rows = []
        for m in range(self.nf):
            row = []
            for l in range(self.nf):
                blk = self.c[m] * d(dw[l])
                if l == m:
                    blk = blk + self.Lap / self.Le[m] - conv
                blk = M @ blk
                if l == m:
                    blk = blk + d(1.0 - M.diagonal())
                row.append(blk)
            colU = (M @ (-(self.Dx @ phi[m]))).reshape(-1, 1)
            row.append(sp.csr_matrix(colU))
            rows.append(row)
        last = [sp.csr_matrix(([1.0], ([0], [self.ipin])), shape=(1, self.N))] + \
               [sp.csr_matrix((1, self.N))] * (self.nf - 1) + [sp.csr_matrix((1, 1))]
        rows.append(last)
        return sp.bmat(rows).tocsr()

    def guess(self, burnt, U=1.0, xf=0.0):
        """tanh-shaped initial guess: inlet values upstream, `burnt` downstream."""
        X = np.kron(np.ones(self.ny), self.x)
        s = 0.5 * (1 + np.tanh((X - xf) / 1.0))
        out = []
        for m in range(self.nf):
            inl = np.kron(self.inlet[m], np.ones(self.nx))
            b = np.kron(burnt[m], np.ones(self.nx))
            out.append(inl * (1 - s) + b * s)
        return np.r_[np.concatenate(out), U]

    def solve(self, X0, **kw):
        return newton(self.F, self.J, X0, **kw)


# ----------------------------------------------------------------------
# Triple flames: theta, y_F, y_O ; S = 1 ; Z(y) = (1+erf(eps*y))/2
# ----------------------------------------------------------------------
def make_triple(eps, beta=8.0, alpha=0.8, B=1.0, LeF=1.0, LeO=1.0):
    """Edge flame in a strained mixing layer (Daou & Linan): flow
    v = -eps*y (with stretching in the third direction), the edge moving
    along x.  eps = a*delta_L/S_L is the reduced strain rate (~ 1/Da).
    Frozen mixture fraction Z = [1 + erf(y sqrt(eps/2))]/2 (fuel on y>0)."""
    x = stretched_grid(-25, 40, None, h_min=0.05, ratio=1.04)
    Ly = max(5.0 * np.sqrt(2.0 / eps), 6.0)
    yr = stretched_grid(0, Ly, None, h_min=0.05, ratio=1.04, xc=0.0)
    y = np.r_[-yr[:0:-1], yr]
    Z = 0.5 * (1 + erf(y * np.sqrt(eps / 2)))
    # frozen profiles with unequal Lewis numbers: erf(y sqrt(Le eps/2))
    ZF = 0.5 * (1 + erf(y * np.sqrt(LeF * eps / 2)))
    ZO = 0.5 * (1 + erf(y * np.sqrt(LeO * eps / 2)))
    inlet = [0 * y, ZF, 1 - ZO]
    return TD2D(x, y, [1.0, LeF, LeO], [2.0, -1.0, -1.0], inlet, 0 * y, B,
                beta, alpha, y_pin=0.0, theta_pin=0.5, v=-eps * y)


def burnt_triple(Z):
    """Burke-Schumann (complete combustion) downstream state, Le = 1."""
    th = np.where(Z < 0.5, 2 * Z, 2 * (1 - Z))
    yF = np.maximum(2 * Z - 1, 0) / 1.0 * 0.5 * 2 * 0.5
    yF = np.maximum(Z - (1 - Z), 0)
    yO = np.maximum((1 - Z) - Z, 0)
    return [th, yF, yO]


def calibrate_B(beta=8.0, alpha=0.8):
    """Choose B so that the planar stoichiometric flame (y_F=y_O=1/2
    upstream) has U = 1 (U^2 is proportional to B)."""
    x = stretched_grid(-30, 40, None, h_min=0.02, ratio=1.03)
    y = np.array([-1.0, 0.0, 1.0])
    half = 0.5 * np.ones(3)
    B = 1.0e3
    for _ in range(3):
        td = TD2D(x, y, [1, 1, 1], [2, -1, -1], [0 * half, half, half], 0 * y, B,
                  beta, alpha)
        X0 = td.guess([np.ones(3), 0 * half, 0 * half], U=1.0)
        X, ok = td.solve(X0)
        U = X[-1]
        B = B / U**2
    print(f"calibrated B = {B:.4f} (planar stoichiometric U = 1)")
    return B


def triple_flame():
    beta, alpha = 8.0, 0.8
    B = calibrate_B(beta, alpha)
    for LeF, LeO, tag in ((1.0, 1.0, 'Le1'), (0.5, 0.5, 'Le05'), (2.0, 2.0, 'Le2')):
        rows, prev = [], None
        eps_list = np.r_[0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1,
                         0.12, 0.14, 0.16, 0.18, 0.2, 0.22, 0.24, 0.26, 0.28, 0.3,
                         0.32, 0.34, 0.36, 0.38, 0.4]
        for eps in eps_list:
            td = make_triple(eps, beta, alpha, B, LeF, LeO)
            Z = 0.5 * (1 + erf(td.y * np.sqrt(eps / 2)))
            X0 = td.guess(burnt_triple(Z), U=0.9) if prev is None else regrid(prev, td)
            X, ok = td.solve(X0)
            if not ok or X[:td.N].max() < 0.6:
                print(f"  {tag}: no edge-flame solution at eps = {eps}")
                break
            print(f"{tag} eps = {eps:5.3f}   U = {X[-1]: .5f}")
            rows.append((eps, X[-1]))
            prev = (td, X)
            if tag == 'Le1' and eps in (0.02, 0.1, 0.3):
                dump_field(td, X, f'triple_eps{eps}')
        np.savetxt(os.path.join(OUT, f'edge_U_vs_eps_{tag}.dat'), np.array(rows),
                   header='eps U', comments='')


def regrid(prev, td):
    from scipy.interpolate import RegularGridInterpolator
    tdo, Xo = prev
    phi, U = tdo.fields(Xo)
    XX, YY = np.meshgrid(td.x, td.y)
    pts = np.c_[YY.ravel(), XX.ravel()]
    out = []
    for m in range(td.nf):
        f = RegularGridInterpolator((tdo.y, tdo.x), phi[m].reshape(tdo.ny, tdo.nx),
                                    bounds_error=False, fill_value=None)
        v = f(np.clip(pts, [tdo.y[0], tdo.x[0]], [tdo.y[-1], tdo.x[-1]]))
        out.append(v)
    # far-field rows: re-impose new inlet
    X = np.r_[np.concatenate(out), U]
    return X


def dump_field(td, X, name):
    phi, U = td.fields(X)
    w, _ = td.rate(phi)
    np.savez_compressed(os.path.join(OUT, name + '.npz'), x=td.x, y=td.y,
                        theta=phi[0].reshape(td.ny, td.nx),
                        w=w.reshape(td.ny, td.nx), U=U,
                        Z=td.inlet[1])


# ----------------------------------------------------------------------
# Premixed flame in a plane Poiseuille flow (half channel 0<y<ell)
# ----------------------------------------------------------------------
def make_poiseuille(ell, A, Le=1.0, beta=10.0, alpha=0.8, ny=None, xl=-40, xr=60,
                    h_min=0.04, ratio=1.03):
    # NB: the local axial velocity U+u(y) is O(A); the axial grid must keep
    # the cell Peclet number (U+u) h moderate, hence h_min ~ 1/A in narrow channels.
    x = stretched_grid(xl, xr, None, h_min=h_min, ratio=ratio)
    ny = ny or max(int(ell / 0.05) + 1, 11)
    y = np.linspace(0, ell, ny)
    u = A * (1 - (y / ell)**2)
    one = np.ones(ny)
    B = beta**2 / (2 * Le)
    return TD2D(x, y, [1.0, Le], [1.0, -1.0], [0 * one, one], u, B, beta, alpha,
                y_pin=0.0, theta_pin=0.5)


def U1D(beta, Le, alpha=0.8):
    """Planar adiabatic flame speed (1D eigenvalue problem, premixed_1d.py)."""
    from premixed_1d import PlanarFlame
    x = stretched_grid(-25, 40, None, h_min=0.004, ratio=1.03)
    X, ok = PlanarFlame(x, beta=beta, Le=Le, alpha=alpha).solve()
    return X[-1]


def poiseuille():
    poiseuille_thick()
    poiseuille_wide()


def poiseuille_thick():
    """Thick-flame (narrow channel) limit: compare with Taylor dispersion.
    Exact consequence of the averaged equations:
       S_T = a/sqrt(Le b) * U_1D(beta, Le_eff),  a = 1+g Pe^2,
       b = (1+g Le^2 Pe^2)/Le,  Le_eff = a/b."""
    gam = 8.0 / 945.0
    rows = []
    for Le in (1.0, 0.5, 2.0):
        ell = 0.1
        td0 = None; X = None; S0 = None
        for Pe in np.r_[0, 2, 4, 6, 8, 10, 12, 15, 18, 20]:
            A = Pe / ell
            Deff = 1 + gam * Pe**2
            span = 40 * np.sqrt(Deff)
            td = make_poiseuille(ell, A, Le=Le, ny=41, xl=-span, xr=1.5 * span,
                                 h_min=0.02, ratio=1.02)
            if X is None:
                X0 = td.guess([np.ones(td.ny), 0 * np.ones(td.ny)], U=1.0)
            else:
                X0 = regrid((td0, X), td)
            X, ok = td.solve(X0)
            ST = X[-1] + 2.0 / 3.0 * A          # burning speed rel. to mean flow
            S0 = U1D(10.0, Le) if S0 is None else S0
            b = (1 + gam * Le**2 * Pe**2) / Le
            pred = Deff / np.sqrt(Le * b)                       # beta -> infinity
            Le_eff = Deff / b
            pred_fb = pred * U1D(10.0, Le_eff) / S0              # finite beta
            print(f"Le={Le} Pe={Pe:5.1f}  S_T/S_T(0)={ST/S0:.4f}  Taylor={pred:.4f}"
                  f"  Taylor(finite beta)={pred_fb:.4f} ok={ok}")
            rows.append((Le, Pe, ST / S0, pred, pred_fb))
            td0 = td
    rows = np.array(rows)
    for Le in (1.0, 0.5, 2.0):
        r = rows[rows[:, 0] == Le]
        np.savetxt(os.path.join(OUT, f'poiseuille_thick_Le{Le}.dat'), r[:, 1:],
                   header='Pe ST pred predfb', comments='')


def poiseuille_wide():
    # channel of half-width ell = 5 flame thicknesses: curved flames
    rows = []
    for branch in (np.arange(0, 8.01, 0.5), np.arange(0, -4.01, -0.5)):
        td0, X = None, None
        for A in branch:
            td = make_poiseuille(5.0, A, Le=1.0, ny=101, xl=-40, xr=60)
            X0 = td.guess([np.ones(td.ny), 0 * np.ones(td.ny)], U=1.0) if X is None \
                else regrid((td0, X), td)
            Xn, ok = td.solve(X0)
            if not ok:
                print('  no convergence at A =', A); break
            X, td0 = Xn, td
            ST = X[-1] + 2.0 / 3.0 * A
            print(f"ell=5 A={A:5.1f}  U={X[-1]:.4f} S_T={ST:.4f}")
            rows.append((A, X[-1], ST))
            if A in (5.0, -3.0, 0.0):
                dump_field(td, X, f'poiseuille_ell5_A{int(A)}')
    rows = np.array(sorted(set(rows)))
    np.savetxt(os.path.join(OUT, 'poiseuille_ell5.dat'), rows,
               header='A U ST', comments='')


if __name__ == '__main__':
    import sys
    for f in (sys.argv[1:] or ['triple_flame', 'poiseuille']):
        globals()[f]()
