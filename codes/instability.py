"""
instability.py -- diffusive-thermal instability of the planar premixed flame.

1) NEF dispersion relation (Sivashinsky 1977), reduced Lewis number l = beta(Le-1):
       2 G^2 (G - 1) + l (G - 1 - 2 s) = 0 ,   G = sqrt(1 + 4 s + 4 k^2)
   written as a cubic for G:
       2 G^3 - (2 + l/2) G^2 + l G + l (2 k^2 - 1/2) = 0 ,  s = (G^2 - 1 - 4k^2)/4
   Admissible roots: Re G > 1 (perturbations decay on both sides of the front).

2) Kuramoto-Sivashinsky (Sivashinsky) equation for the front y = f(x,t),
   valid near the cellular threshold l = -2:
       f_t + 1/2 f_x^2 = (1 + l/2) f_xx - 4 f_xxxx      (periodic in x)
   whose linearisation gives s = -(1+l/2) k^2 - 4 k^4 (unstable for l < -2).
   integrated with the ETDRK4 scheme of Cox & Matthews / Kassam & Trefethen.
"""
import os
import numpy as np

OUT = os.path.join(os.path.dirname(__file__), '..', 'figures', 'data')
os.makedirs(OUT, exist_ok=True)


def growth_rate(k, l):
    """Largest Re(s) and the corresponding Im(s) for wavenumber k."""
    roots = np.roots([2.0, -(2.0 + l / 2.0), l, l * (2 * k**2 - 0.5)])
    best = None
    for G in roots:
        if G.real > 1.0 - 1e-9:
            s = (G**2 - 1 - 4 * k**2) / 4
            if best is None or s.real > best.real:
                best = s
    return best if best is not None else np.nan


def dispersion_curves():
    k = np.linspace(0, 1.0, 401)
    cols = [k]
    for l in (-6.0, -4.0, -2.0, 0.0, 6.0):
        cols.append(np.array([growth_rate(kk, l).real for kk in k]))
    np.savetxt(os.path.join(OUT, 'dispersion.dat'), np.column_stack(cols),
               header='k lm6 lm4 lm2 l0 l6', comments='')
    # pulsating branch (k = 0): l_p = 4(1+sqrt3)
    for l in (10.0, 4 * (1 + np.sqrt(3)), 12.0):
        print(f"l = {l:6.3f}: s(k=0+) = {growth_rate(1e-6, l)}")
    kk = np.linspace(0, 1.2, 401)
    cols = [kk]
    for l in (8.0, 10.93, 14.0):
        g = np.array([growth_rate(q, l) for q in kk])
        cols += [g.real, np.abs(g.imag)]
    np.savetxt(os.path.join(OUT, 'dispersion_pulsating.dat'), np.column_stack(cols),
               header='k re8 im8 re1093 im1093 re14 im14', comments='')


def kuramoto_sivashinsky(l=-4.0, L=60 * np.pi, N=512, dt=0.1, T=600.0, nsave=200):
    a = 1.0 + l / 2.0                       # coefficient of f_xx
    x = L * np.arange(N) / N
    k = 2 * np.pi / L * np.fft.fftfreq(N, 1.0 / N)
    rng = np.random.default_rng(1)
    f = 1e-2 * rng.standard_normal(N)
    v = np.fft.fft(f)
    Lin = -a * k**2 - 4 * k**4               # linear operator (Fourier)
    E, E2 = np.exp(dt * Lin), np.exp(dt * Lin / 2)
    M = 32
    r = np.exp(1j * np.pi * (np.arange(1, M + 1) - 0.5) / M)
    LR = dt * Lin[:, None] + r[None, :]
    Q = dt * np.real(np.mean((np.exp(LR / 2) - 1) / LR, axis=1))
    f1 = dt * np.real(np.mean((-4 - LR + np.exp(LR) * (4 - 3 * LR + LR**2)) / LR**3, axis=1))
    f2 = dt * np.real(np.mean((2 + LR + np.exp(LR) * (-2 + LR)) / LR**3, axis=1))
    f3 = dt * np.real(np.mean((-4 - 3 * LR - LR**2 + np.exp(LR) * (4 - LR)) / LR**3, axis=1))
    dealias = np.abs(k) < (2.0 / 3.0) * np.abs(k).max()

    def Nl(v):  # -1/2 f_x^2
        fx = np.real(np.fft.ifft(1j * k * v))
        return -0.5 * np.fft.fft(fx**2) * dealias

    nsteps = int(T / dt); every = nsteps // nsave
    hist, times, speed = [], [], []
    for n in range(nsteps + 1):
        if n % every == 0:
            fr = np.real(np.fft.ifft(v))
            hist.append(fr - fr.mean()); times.append(n * dt)
            speed.append(-np.real(Nl(v)[0]) / N)          # mean of -1/2 f_x^2
        Nv = Nl(v)
        a_ = E2 * v + Q * Nv; Na = Nl(a_)
        b_ = E2 * v + Q * Na; Nb = Nl(b_)
        c_ = E2 * a_ + Q * (2 * Nb - Nv); Nc = Nl(c_)
        v = E * v + Nv * f1 + 2 * (Na + Nb) * f2 + Nc * f3
    np.savez_compressed(os.path.join(OUT, 'ks.npz'), x=x, t=np.array(times),
                        f=np.array(hist), speed=np.array(speed), l=l)
    print('KS: final mean speed increment <f_x^2>/2 =', speed[-1])


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1:
        for f in sys.argv[1:]: globals()[f]()
        raise SystemExit
    dispersion_curves()
    kuramoto_sivashinsky()
