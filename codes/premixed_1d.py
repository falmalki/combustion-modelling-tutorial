"""
premixed_1d.py -- planar premixed flame (thermo-diffusive model)

Solves the travelling-wave (eigenvalue) problem, in the frame of the flame,

      U theta' = theta''            + omega - kappa*theta
      U y'     = Le^{-1} y''        - omega
      omega    = beta^2/(2 Le) * y * exp( beta(theta-1)/(1+alpha(theta-1)) )

      x -> -inf : theta = 0, y = 1 ;   x -> +inf : theta' = y' = 0
      pinning   : theta(0) = theta_pin   (removes translational invariance)

Two modes
  mode='U'     : kappa given, U is the unknown eigenvalue (adiabatic flames)
  mode='kappa' : U given, kappa is the unknown (lets us go round the
                 turning point of the non-adiabatic flame-speed curve)

The output files in ../figures/data are used by the LaTeX tutorial.
"""
import os
import numpy as np
import scipy.sparse as sp
from fdtools import stretched_grid, diff_matrices, neumann_row, newton, arrhenius

OUT = os.path.join(os.path.dirname(__file__), '..', 'figures', 'data')
os.makedirs(OUT, exist_ok=True)


class PlanarFlame:
    def __init__(self, x, beta=10., Le=1., alpha=0.8, kappa=0., U=1.,
                 theta_pin=0.5, mode='U'):
        self.x, self.n = x, len(x)
        self.beta, self.Le, self.alpha = beta, Le, alpha
        self.kappa, self.U, self.mode = kappa, U, mode
        self.theta_pin = theta_pin
        self.ip = int(np.argmin(abs(x)))                 # pinning node
        D1, D2 = diff_matrices(x)
        self.D1, self.D2 = D1, D2
        self.nr_idx, self.nr_val = neumann_row(x, 'R')
        self.I = sp.identity(self.n, format='csr')
        mask = np.ones(self.n); mask[0] = mask[-1] = 0
        self.M = sp.diags(mask)                          # interior mask

    # -- unpack ---------------------------------------------------------
    def split(self, X):
        n = self.n
        th, y, p = X[:n], X[n:2 * n], X[-1]
        U, kap = (p, self.kappa) if self.mode == 'U' else (self.U, p)
        return th, y, U, kap

    def F(self, X):
        th, y, U, kap = self.split(X)
        Lam = self.beta**2 / (2 * self.Le)
        E, _ = arrhenius(th, self.beta, self.alpha)
        w = Lam * y * E
        Rt = self.D2 @ th - U * (self.D1 @ th) + w - kap * th
        Ry = self.D2 @ y / self.Le - U * (self.D1 @ y) - w
        # boundary conditions
        Rt[0], Ry[0] = th[0], y[0] - 1.0
        Rt[-1] = np.dot(self.nr_val, th[self.nr_idx])
        Ry[-1] = np.dot(self.nr_val, y[self.nr_idx])
        return np.r_[Rt, Ry, th[self.ip] - self.theta_pin]

    def J(self, X):
        n = self.n
        th, y, U, kap = self.split(X)
        Lam = self.beta**2 / (2 * self.Le)
        E, dE = arrhenius(th, self.beta, self.alpha)
        M = self.M
        Jtt = M @ (self.D2 - U * self.D1 + sp.diags(Lam * y * dE) - kap * self.I)
        Jty = M @ sp.diags(Lam * E)
        Jyt = M @ sp.diags(-Lam * y * dE)
        Jyy = M @ (self.D2 / self.Le - U * self.D1 - sp.diags(Lam * E))
        if self.mode == 'U':
            colp = np.r_[M @ (-(self.D1 @ th)), M @ (-(self.D1 @ y))]
        else:
            colp = np.r_[M @ (-th), np.zeros(n)]
        J = sp.lil_matrix((2 * n + 1, 2 * n + 1))
        J[:n, :n] = Jtt; J[:n, n:2 * n] = Jty
        J[n:2 * n, :n] = Jyt; J[n:2 * n, n:2 * n] = Jyy
        J[:2 * n, -1] = colp.reshape(-1, 1)
        # boundary rows
        J[0, 0] = 1.0; J[n, n] = 1.0
        for k, v in zip(self.nr_idx, self.nr_val):
            J[n - 1, k] = v; J[2 * n - 1, n + k] = v
        J[2 * n, self.ip] = 1.0
        return J.tocsr()

    def initial_guess(self):
        x = self.x
        xm = np.minimum(x, 0)
        th = np.where(x < 0, np.exp(xm), 1.0) * 0.999
        y = np.where(x < 0, 1.0 - np.exp(self.Le * xm), 0.0) * 0.999 + 1e-3
        p = self.U if self.mode == 'U' else self.kappa
        return np.r_[th, y, p]

    def solve(self, X0=None, **kw):
        X0 = self.initial_guess() if X0 is None else X0
        return newton(self.F, self.J, X0, **kw)


def adiabatic_speed_vs_beta():
    x = stretched_grid(-25, 40, None, h_min=0.004, ratio=1.03)
    rows = []
    for Le in (0.5, 1.0, 2.0):
        X = None
        for beta in np.arange(5, 20.01, 1.0):
            pf = PlanarFlame(x, beta=beta, Le=Le, alpha=0.8, mode='U')
            X, ok = pf.solve(X)
            rows.append((Le, beta, X[-1]))
            print(f"Le={Le:4.2f} beta={beta:5.1f}  U={X[-1]:.5f} ok={ok}")
    rows = np.array(rows)
    for Le in (0.5, 1.0, 2.0):
        r = rows[rows[:, 0] == Le]
        np.savetxt(os.path.join(OUT, f'U_vs_beta_Le{Le}.dat'), r[:, 1:],
                   header='beta U', comments='')


def profiles():
    x = stretched_grid(-25, 40, None, h_min=0.004, ratio=1.03)
    cols, names = [], []
    for Le in (0.5, 1.0, 2.0):
        pf = PlanarFlame(x, beta=10, Le=Le, alpha=0.8)
        X, ok = pf.solve()
        th, y, U, _ = pf.split(X)
        E, _ = arrhenius(th, 10, 0.8)
        w = 100 / (2 * Le) * y * E
        cols += [th, y, w]
        print('profile Le', Le, 'U =', U, 'max theta', th.max())
    sel = (x > -8) & (x < 6)
    data = np.column_stack([x] + cols)[sel][::3]
    np.savetxt(os.path.join(OUT, 'profiles_beta10.dat'), data,
               header='x th05 y05 w05 th1 y1 w1 th2 y2 w2', comments='')


def heat_loss_curve():
    for beta in (10.0, 20.0):
        x = stretched_grid(-30, 600, None, h_min=0.004 * 10 / beta, ratio=1.02)
        # adiabatic start
        pf = PlanarFlame(x, beta=beta, Le=1.0, alpha=0.8, mode='U')
        X, ok = pf.solve()
        U0 = X[-1]
        X[-1] = 0.0                                   # now kappa is unknown
        rows = []
        for U in np.linspace(0.995, 0.30, 80) * U0:
            pf = PlanarFlame(x, beta=beta, Le=1.0, alpha=0.8, U=U, mode='kappa')
            X, ok = pf.solve(X)
            if not ok:
                print('fail at U', U); break
            rows.append((U / U0, beta * X[-1] / U0**2))   # k = beta*kappa/U0^2
        rows = np.array(rows)
        print('beta', beta, 'max k =', rows[:, 1].max(), ' (asymptotic 1/(2e)=0.1839)')
        np.savetxt(os.path.join(OUT, f'heatloss_beta{int(beta)}.dat'), rows,
                   header='U k', comments='')
    U = np.linspace(0.02, 1, 200)
    np.savetxt(os.path.join(OUT, 'heatloss_asym.dat'),
               np.c_[U, -U**2 * np.log(U)], header='U k', comments='')


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1:
        for f in sys.argv[1:]: globals()[f]()
        raise SystemExit
    adiabatic_speed_vs_beta()
    profiles()
    heat_loss_curve()
