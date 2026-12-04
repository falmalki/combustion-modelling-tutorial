"""
fdtools.py -- small finite-difference / Newton toolbox used by all the
reference codes of the tutorial "Mathematical Modelling of Combustion".

Everything is written with numpy/scipy only so that the reader can follow
every line.  The discretisations are second-order accurate central
differences on (possibly) non-uniform grids.
"""
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as spla


# ----------------------------------------------------------------------
# 1D grids and difference matrices
# ----------------------------------------------------------------------
def stretched_grid(xl, xr, n, xc=0.0, h_min=None, ratio=1.02):
    """Grid that is fine (spacing h_min) near xc and grows geometrically
    (factor `ratio`) towards both ends.  If h_min is None a uniform grid
    with n points is returned."""
    if h_min is None:
        return np.linspace(xl, xr, n)
    def side(L):
        pts, h, x = [0.0], h_min, 0.0
        while x < L:
            x += h
            pts.append(min(x, L))
            h *= ratio
        return np.array(pts)
    right = xc + side(xr - xc)
    left = xc - side(xc - xl)[::-1]
    return np.concatenate([left[:-1], right])


def diff_matrices(x):
    """Return sparse matrices D1, D2 approximating d/dx and d^2/dx^2 at
    the interior nodes of the (non-uniform) grid x (three-point stencils).
    Boundary rows are left empty (zero) and are filled by the caller."""
    n = len(x)
    h = np.diff(x)
    hm, hp = h[:-1], h[1:]                 # x_i - x_{i-1}, x_{i+1} - x_i
    i = np.arange(1, n - 1)
    # first derivative (second order on non-uniform grids)
    a = -hp / (hm * (hm + hp))
    b = (hp - hm) / (hm * hp)
    c = hm / (hp * (hm + hp))
    D1 = sp.coo_matrix((np.r_[a, b, c], (np.r_[i, i, i], np.r_[i - 1, i, i + 1])),
                       shape=(n, n)).tocsr()
    # second derivative
    a2 = 2.0 / (hm * (hm + hp))
    b2 = -2.0 / (hm * hp)
    c2 = 2.0 / (hp * (hm + hp))
    D2 = sp.coo_matrix((np.r_[a2, b2, c2], (np.r_[i, i, i], np.r_[i - 1, i, i + 1])),
                       shape=(n, n)).tocsr()
    return D1, D2


def neumann_row(x, side):
    """Coefficients (index list, values) of a second-order one-sided
    approximation of du/dx at the left ('L') or right ('R') boundary."""
    if side == 'R':
        h1, h2 = x[-1] - x[-2], x[-1] - x[-3]
        idx = [len(x) - 3, len(x) - 2, len(x) - 1]
        # f'(x_n) ~ c0 f_{n-2} + c1 f_{n-1} + c2 f_n
        c0 = h1 / (h2 * (h2 - h1))
        c1 = -h2 / (h1 * (h2 - h1))
        c2 = -(c0 + c1)
        return idx, [c0, c1, c2]
    else:
        h1, h2 = x[1] - x[0], x[2] - x[0]
        idx = [0, 1, 2]
        c1 = h2 / (h1 * (h2 - h1))
        c2 = -h1 / (h2 * (h2 - h1))
        c0 = -(c1 + c2)
        return idx, [c0, c1, c2]


# ----------------------------------------------------------------------
# Damped Newton method for F(X) = 0 with a sparse Jacobian
# ----------------------------------------------------------------------
def newton(F, J, X0, tol=1e-9, maxit=60, verbose=False, damping=True):
    X = X0.copy()
    for it in range(maxit):
        R = F(X)
        nr = np.linalg.norm(R, np.inf)
        if verbose:
            print(f"   Newton it {it:2d}  |F| = {nr:.3e}")
        if nr < tol:
            return X, True
        dX = spla.spsolve(J(X).tocsc(), -R)
        lam = 1.0
        if damping:
            while lam > 1e-4:
                Xn = X + lam * dX
                if np.all(np.isfinite(F(Xn))) and \
                   np.linalg.norm(F(Xn), np.inf) < (1 - 0.25 * lam) * nr + 1e-14:
                    break
                lam *= 0.5
        X = X + lam * dX
    return X, np.linalg.norm(F(X), np.inf) < 1e3 * tol


# ----------------------------------------------------------------------
# Arrhenius factor in Daou's non-dimensional form
# ----------------------------------------------------------------------
def arrhenius(theta, beta, alpha):
    """E(theta) = exp( beta (theta-1) / (1 + alpha (theta-1)) ) and dE/dtheta."""
    den = 1.0 + alpha * (theta - 1.0)
    E = np.exp(beta * (theta - 1.0) / den)
    dE = E * beta / den**2
    return E, dE
