"""
counterflow_df.py -- diffusion flame in a counterflow (strained mixing layer)
and Linan's canonical diffusion-flame equation.

Part 1.  Thermo-diffusive counterflow diffusion flame (Daou-type scaling)

    theta'' + eta theta'            + (1+S) omega = 0
    Le_F^{-1} y_F'' + eta y_F'      -       omega = 0
    Le_O^{-1} y_O'' + eta y_O'      -     S omega = 0
    omega = Da * y_F * y_O * exp( beta(theta-1)/(1+alpha(theta-1)) )

    eta -> -inf : y_F = 1, y_O = 0, theta = 0       (fuel stream)
    eta -> +inf : y_F = 0, y_O = 1, theta = 0       (oxidiser stream)

  The S-shaped response curve is traced by prescribing theta at the
  Burke-Schumann flame position eta_st and treating ln(Da) as unknown
  ("temperature-controlled continuation"), so turning points pose no problem.

Part 2.  Linan's equation (diffusion-flame regime)

    y'' = (y^2 - z^2) exp( -delta^{-1/3} (y + gamma z) ),  y' -> +-1 (z -> +-inf)

  traced by prescribing y(0) and treating d = delta^{-1/3} as unknown.
"""
import os
import numpy as np
import scipy.sparse as sp
from scipy.special import erfcinv
from fdtools import diff_matrices, newton, arrhenius

OUT = os.path.join(os.path.dirname(__file__), '..', 'figures', 'data')
os.makedirs(OUT, exist_ok=True)


class CounterflowDF:
    def __init__(self, eta, S=1.0, LeF=1.0, LeO=1.0, beta=8.0, alpha=0.8,
                 theta_c=0.5):
        self.eta, self.n = eta, len(eta)
        self.S, self.LeF, self.LeO = S, LeF, LeO
        self.beta, self.alpha, self.theta_c = beta, alpha, theta_c
        self.D1, self.D2 = diff_matrices(eta)
        Zst = 1.0 / (1.0 + S)
        eta_st = np.sqrt(2.0) * erfcinv(2 * Zst)      # Z = erfc(eta/sqrt2)/2
        self.ic = int(np.argmin(abs(eta - eta_st)))
        mask = np.ones(self.n); mask[0] = mask[-1] = 0
        self.M = sp.diags(mask)
        self.E_ = sp.diags(eta)
        self.fixDa = None     # if set: prescribe ln(Da) instead of theta(eta_st)

    def split(self, X):
        n = self.n
        return X[:n], X[n:2*n], X[2*n:3*n], X[-1]

    def F(self, X):
        th, yF, yO, lnDa = self.split(X)
        E, _ = arrhenius(th, self.beta, self.alpha)
        w = np.exp(lnDa) * yF * yO * E
        A = self.D2; B = self.E_ @ self.D1
        Rt = A @ th + B @ th + (1 + self.S) * w
        RF = A @ yF / self.LeF + B @ yF - w
        RO = A @ yO / self.LeO + B @ yO - self.S * w
        Rt[0], Rt[-1] = th[0], th[-1]
        RF[0], RF[-1] = yF[0] - 1, yF[-1]
        RO[0], RO[-1] = yO[0], yO[-1] - 1
        last = th[self.ic] - self.theta_c if self.fixDa is None else lnDa - self.fixDa
        return np.r_[Rt, RF, RO, last]

    def J(self, X):
        n = self.n
        th, yF, yO, lnDa = self.split(X)
        E, dE = arrhenius(th, self.beta, self.alpha)
        Da = np.exp(lnDa)
        w = Da * yF * yO * E
        wt, wF, wO = Da * yF * yO * dE, Da * yO * E, Da * yF * E
        L = self.D2 + self.E_ @ self.D1
        M, S, d = self.M, self.S, sp.diags
        blocks = [[M @ (L + (1+S)*d(wt)), M @ ((1+S)*d(wF)), M @ ((1+S)*d(wO))],
                  [M @ (-d(wt)), M @ (self.D2/self.LeF + self.E_@self.D1 - d(wF)), M @ (-d(wO))],
                  [M @ (-S*d(wt)), M @ (-S*d(wF)), M @ (self.D2/self.LeO + self.E_@self.D1 - S*d(wO))]]
        J = sp.lil_matrix(sp.bmat(blocks))
        J.resize((3*n + 1, 3*n + 1))
        col = np.r_[M @ ((1+S)*w), M @ (-w), M @ (-S*w)]
        J[:3*n, -1] = col.reshape(-1, 1)
        for k in (0, n-1, n, 2*n-1, 2*n, 3*n-1):
            J[k, :] = 0; J[k, k] = 1.0
        if self.fixDa is None:
            J[3*n, self.ic] = 1.0
        else:
            J[3*n, 3*n] = 1.0
        return J.tocsr()

    def frozen(self, lnDa=-20.0):
        from scipy.special import erfc
        Z = 0.5 * erfc(self.eta / np.sqrt(2))
        return np.r_[0*Z + 1e-6, Z, 1 - Z, lnDa]


def s_curves():
    eta = np.linspace(-10, 10, 1201)
    for (LeF, tag) in ((1.0, '1'), (0.5, '05'), (2.0, '2')):
        cf = CounterflowDF(eta, S=1.0, LeF=LeF, LeO=1.0, beta=8.0, alpha=0.8)
        X = cf.frozen(); X[-1] = 30.0
        X[:len(eta)] = 1e-4 * np.exp(-eta**2 / 2)
        rows = []
        # (i) temperature-controlled continuation: lower, middle, start of upper branch
        for thc in np.r_[np.geomspace(1e-4, 0.02, 40), np.linspace(0.02, 1.3, 300)[1:]]:
            cf.theta_c = thc
            Xn, ok = newton(cf.F, cf.J, X, tol=1e-9)
            if not ok:
                break
            X = Xn
            rows.append((X[-1] / np.log(10), cf.split(X)[0].max()))
        # (ii) Damkohler-controlled continuation along the upper branch
        cf.fixDa = X[-1]
        for lnDa in X[-1] + np.log(10) * np.linspace(0.05, 8, 60):
            cf.fixDa = lnDa
            Xn, ok = newton(cf.F, cf.J, X, tol=1e-9)
            if not ok:
                break
            X = Xn
            rows.append((X[-1] / np.log(10), cf.split(X)[0].max()))
        rows = np.array(rows)
        burning = rows[:, 1] > 0.5
        print(f"LeF={LeF}: log10 Da_I={rows[~burning][:,0].max():.3f}, "
              f"log10 Da_E={rows[burning][:,0].min():.3f}, "
              f"theta_max(Da->inf)={rows[-1,1]:.3f}")
        np.savetxt(os.path.join(OUT, f'scurve_LeF{tag}.dat'), rows,
                   header='log10Da thmax', comments='')


class Linan:
    def __init__(self, z, gamma=0.0, y0=1.0):
        self.z, self.n, self.gamma, self.y0 = z, len(z), gamma, y0
        self.D1, self.D2 = diff_matrices(z)
        self.i0 = int(np.argmin(abs(z)))
        h = z[1] - z[0]
        self.h = h

    def F(self, X):
        y, d = X[:-1], X[-1]
        z, g = self.z, self.gamma
        R = self.D2 @ y - (y**2 - z**2) * np.exp(-d * (y + g * z))
        h = self.h
        R[0] = (-3*y[0] + 4*y[1] - y[2]) / (2*h) + 1.0     # y'(-L) = -1
        R[-1] = (3*y[-1] - 4*y[-2] + y[-3]) / (2*h) - 1.0  # y'(+L) = +1
        return np.r_[R, y[self.i0] - self.y0]

    def J(self, X):
        y, d = X[:-1], X[-1]
        z, g, n, h = self.z, self.gamma, self.n, self.h
        ex = np.exp(-d * (y + g * z))
        dfdy = 2*y*ex - d*(y**2 - z**2)*ex
        dfdd = -(y + g*z) * (y**2 - z**2) * ex
        J = sp.lil_matrix((n+1, n+1))
        J[:n, :n] = self.D2 - sp.diags(dfdy)
        J[:n, n] = -dfdd.reshape(-1, 1)
        J[0, :] = 0; J[0, 0], J[0, 1], J[0, 2] = -3/(2*h), 4/(2*h), -1/(2*h)
        J[n-1, :] = 0; J[n-1, n-1], J[n-1, n-2], J[n-1, n-3] = 3/(2*h), -4/(2*h), 1/(2*h)
        J[n, self.i0] = 1.0
        return J.tocsr()


def linan_extinction():
    z = np.linspace(-14, 14, 1401)
    out = []
    for gamma in (-0.6, -0.4, -0.2, 0.0, 0.2, 0.4, 0.6, 0.8):
        lin = Linan(z, gamma)
        X = np.r_[np.sqrt(z**2 + 0.5), 0.05]
        best, rows = np.inf, []
        for y0 in np.linspace(0.3, 6.0, 300):
            lin.y0 = y0
            Xn, ok = newton(lin.F, lin.J, X, tol=1e-10)
            if not ok:
                if rows: break
                continue
            X = Xn
            if X[-1] <= 0:          # still on the (unphysical) d<0 part
                continue
            delta = X[-1]**-3
            rows.append((y0, delta))
            best = min(best, delta)
        g = 1 - gamma
        formula = np.e * (g - g**2 + 0.26*g**3 + 0.055*g**4)
        print(f"gamma={gamma:5.2f}  delta_E num={best:.4f}  Linan fit={formula:.4f}")
        out.append((gamma, best, formula))
        if gamma == 0.0:
            np.savetxt(os.path.join(OUT, 'linan_branch_g0.dat'), np.array(rows),
                       header='y0 delta', comments='')
    np.savetxt(os.path.join(OUT, 'linan_deltaE.dat'), np.array(out),
               header='gamma num fit', comments='')


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1:
        for f in sys.argv[1:]: globals()[f]()
        raise SystemExit
    s_curves()
    linan_extinction()
