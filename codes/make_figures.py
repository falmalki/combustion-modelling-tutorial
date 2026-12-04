"""
make_figures.py -- produce every data figure of the tutorial from the
files written by premixed_1d.py, counterflow_df.py, td2d.py, instability.py.
"""
import os
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

D = os.path.join(os.path.dirname(__file__), '..', 'figures', 'data')
F = os.path.join(os.path.dirname(__file__), '..', 'figures')
plt.rcParams.update({'font.size': 10, 'font.family': 'serif', 'mathtext.fontset': 'cm',
                     'axes.grid': True, 'grid.alpha': 0.3, 'lines.linewidth': 1.6,
                     'savefig.bbox': 'tight'})
C = ['#1f4e9c', '#c0392b', '#1e8449', '#7d3c98', '#d68910']


def load(name):
    return np.loadtxt(os.path.join(D, name), skiprows=1)


def save(fig, name):
    fig.savefig(os.path.join(F, name))
    plt.close(fig)


def fig_premixed():
    d = load('profiles_beta10.dat')
    fig, ax = plt.subplots(1, 3, figsize=(11, 3.1), sharey=False)
    for a, (j, Le) in zip(ax, ((1, 0.5), (4, 1.0), (7, 2.0))):
        a.plot(d[:, 0], d[:, j], c=C[1], label=r'$\theta$')
        a.plot(d[:, 0], d[:, j + 1], c=C[0], label=r'$y_F$')
        a.plot(d[:, 0], d[:, j + 2] / d[:, j + 2].max(), c=C[2], ls='--',
               label=r'$\omega/\omega_{\max}$')
        a.set_title(rf'$Le={Le}$'); a.set_xlabel(r'$x$'); a.set_xlim(-8, 4)
    ax[0].legend(loc='center left')
    save(fig, 'premixed_profiles.pdf')

    fig, ax = plt.subplots(figsize=(4.8, 3.3))
    for c, Le in zip(C, (0.5, 1.0, 2.0)):
        d = load(f'U_vs_beta_Le{Le}.dat')
        ax.plot(d[:, 0], d[:, 1], 'o-', ms=3, c=c, label=rf'$Le={Le}$')
    ax.axhline(1, c='k', ls=':', lw=1)
    ax.set_xlabel(r'$\beta$'); ax.set_ylabel(r'$U$'); ax.legend()
    save(fig, 'premixed_U_beta.pdf')

    fig, ax = plt.subplots(figsize=(4.8, 3.3))
    a = load('heatloss_asym.dat')
    ax.plot(a[:, 1], a[:, 0], 'k-', label=r'$U^2\ln U=-k$ (asymptotic)')
    for c, b in zip(C, (10, 20)):
        d = load(f'heatloss_beta{b}.dat')
        ax.plot(d[:, 1], d[:, 0], 'o', ms=2.5, c=c, label=rf'numerical, $\beta={b}$')
    ax.axvline(1 / (2 * np.e), c='gray', ls=':', lw=1)
    ax.set_xlabel(r'$k=\beta\kappa$'); ax.set_ylabel(r'$U$'); ax.set_xlim(0, 0.2)
    ax.legend(fontsize=8)
    save(fig, 'premixed_heatloss.pdf')


def fig_instability():
    d = load('dispersion.dat')
    fig, ax = plt.subplots(1, 2, figsize=(10, 3.3))
    for c, j, l in zip(C, range(1, 6), (-6, -4, -2, 0, 6)):
        ax[0].plot(d[:, 0], d[:, j], c=c, label=rf'$l={l}$')
    ax[0].axhline(0, c='k', lw=0.8); ax[0].set_ylim(-0.4, 0.25)
    ax[0].set_xlabel(r'$k$'); ax[0].set_ylabel(r'$\mathrm{Re}\,s$'); ax[0].legend()
    ax[0].set_title('cellular instability ($l<-2$)')
    p = load('dispersion_pulsating.dat')
    for c, (j, l) in zip(C, ((1, 8), (3, 10.93), (5, 14))):
        ax[1].plot(p[:, 0], p[:, j], c=c, label=rf'$l={l}$')
    ax[1].axhline(0, c='k', lw=0.8); ax[1].set_ylim(-0.6, 0.3)
    ax[1].set_xlabel(r'$k$'); ax[1].set_ylabel(r'$\mathrm{Re}\,s$'); ax[1].legend()
    ax[1].set_title(r'oscillatory instability ($l>4(1+\sqrt{3})$)')
    save(fig, 'dispersion.pdf')

    k = np.load(os.path.join(D, 'ks.npz'))
    fig, ax = plt.subplots(figsize=(8, 3.2))
    im = ax.pcolormesh(k['x'], k['t'], k['f'], cmap='RdBu_r', shading='auto')
    fig.colorbar(im, ax=ax, label=r'$f-\langle f\rangle$')
    ax.set_xlabel(r'$x$'); ax.set_ylabel(r'$t$'); ax.grid(False)
    save(fig, 'ks.pdf')


def fig_diffusion():
    fig, ax = plt.subplots(figsize=(5, 3.4))
    for c, (tag, Le) in zip(C, (('05', 0.5), ('1', 1.0), ('2', 2.0))):
        d = load(f'scurve_LeF{tag}.dat')
        ax.plot(d[:, 0], d[:, 1], c=c, label=rf'$Le_F={Le}$')
    ax.set_xlabel(r'$\log_{10}Da$'); ax.set_ylabel(r'$\theta_{\max}$'); ax.legend()
    save(fig, 'scurve.pdf')

    fig, ax = plt.subplots(1, 2, figsize=(10, 3.3))
    b = load('linan_branch_g0.dat')
    ax[0].plot(b[:, 1], b[:, 0], c=C[0])
    ax[0].set_xscale('log'); ax[0].set_xlabel(r'$\delta$'); ax[0].set_ylabel(r'$y(0)$')
    ax[0].set_title(r'Li\~n\'an equation, $\gamma=0$')
    e = load('linan_deltaE.dat'); e = e[e[:, 0] >= 0]
    g = np.linspace(0, 0.9, 100); gg = 1 - g
    ax[1].plot(g, np.e * (gg - gg**2 + 0.26 * gg**3 + 0.055 * gg**4), 'k-',
               label='Li\\~n\\\'an correlation')
    ax[1].plot(e[:, 0], e[:, 1], 'o', c=C[1], label='numerical (this work)')
    ax[1].set_xlabel(r'$|\gamma|$'); ax[1].set_ylabel(r'$\delta_E$'); ax[1].legend()
    save(fig, 'linan.pdf')


def fig_edge():
    fig, ax = plt.subplots(figsize=(5, 3.4))
    for c, (tag, lab) in zip(C, (('Le1', r'$Le_F=Le_O=1$'), ('Le05', r'$Le_F=Le_O=0.5$'))):
        if os.path.exists(os.path.join(D, f'edge_U_vs_eps_{tag}.dat')):
            d = load(f'edge_U_vs_eps_{tag}.dat')
            if d.ndim == 2 and len(d):
                ax.plot(d[:, 0], d[:, 1], 'o-', ms=3, c=c, label=lab)
    ax.axhline(0, c='k', lw=0.8)
    ax.set_xlabel(r'$\epsilon$ (reduced strain rate)'); ax.set_ylabel(r'$U$'); ax.legend()
    save(fig, 'edge_U_eps.pdf')

    fig, ax = plt.subplots(1, 3, figsize=(12, 3.6))
    for a, e in zip(ax, ('0.02', '0.1', '0.3')):
        f = np.load(os.path.join(D, f'triple_eps{e}.npz'))
        w = f['w']
        a.contourf(f['x'], f['y'], np.log10(np.maximum(w / w.max(), 1e-6)),
                   levels=np.linspace(-3, 0, 25), cmap='inferno_r')
        a.contour(f['x'], f['y'], f['theta'], levels=[0.1, 0.3, 0.5, 0.7, 0.9],
                  colors='steelblue', linewidths=0.7)
        Z = f['Z']; ys = f['y'][np.argmin(abs(Z - 0.5))]
        a.axhline(ys, c='g', ls='--', lw=0.8)
        ext = 3 * np.sqrt(2 / float(e))
        a.set_xlim(-6, 14 if float(e) > 0.05 else 30); a.set_ylim(-min(ext, 25), min(ext, 25))
        a.set_title(rf'$\epsilon={e}$, $U={float(f["U"]):.3f}$'); a.set_xlabel('$x$')
        a.grid(False)
    ax[0].set_ylabel('$y$')
    save(fig, 'triple_fields.pdf')


def fig_poiseuille():
    fig, ax = plt.subplots(figsize=(5.2, 3.5))
    for c, Le in zip(C, (0.5, 1.0, 2.0)):
        d = load(f'poiseuille_thick_Le{Le}.dat')
        ax.plot(d[:, 0], d[:, 1], 'o', ms=4, c=c, label=rf'2D numerics, $Le={Le}$')
        ax.plot(d[:, 0], d[:, 2], '-', c=c, lw=1)
        ax.plot(d[:, 0], d[:, 3], '--', c=c, lw=1)
    ax.set_xlabel(r'$Pe$'); ax.set_ylabel(r'$S_T/S_T(0)$'); ax.legend(fontsize=8)
    save(fig, 'poiseuille_thick.pdf')

    fig, ax = plt.subplots(1, 2, figsize=(10, 3.3))
    d = load('poiseuille_ell5.dat')
    ax[0].plot(d[:, 0], d[:, 1], 'o-', ms=3, c=C[0], label=r'$U$ (rel. to wall)')
    ax[0].plot(d[:, 0], d[:, 2], 's-', ms=3, c=C[1], label=r'$S_T=U+\bar u$')
    ax[0].set_xlabel(r'$A$'); ax[0].legend(); ax[0].set_title(r'$\ell=5$, $Le=1$')
    for A, ls in ((5, '-'), (0, ':'), (-3, '--')):
        fn = os.path.join(D, f'poiseuille_ell5_A{A}.npz')
        if os.path.exists(fn):
            f = np.load(fn)
            cs = ax[1].contour(f['x'], f['y'], f['w'] / f['w'].max(), levels=[0.5],
                               linestyles=ls, colors='k')
            ax[1].contour(f['x'], -f['y'], f['w'] / f['w'].max(), levels=[0.5],
                          linestyles=ls, colors='k')
            ax[1].plot([], [], 'k', ls=ls, label=rf'$A={A}$')
    ax[1].set_xlim(-12, 6); ax[1].set_xlabel('$x$'); ax[1].set_ylabel('$y$')
    ax[1].legend(fontsize=8); ax[1].set_title(r'reaction zones ($\omega=\omega_{\max}/2$)')
    save(fig, 'poiseuille_wide.pdf')


if __name__ == '__main__':
    for f in (fig_premixed, fig_instability, fig_diffusion, fig_edge, fig_poiseuille):
        try:
            f()
            print('ok', f.__name__)
        except Exception as e:
            print('FAILED', f.__name__, e)
