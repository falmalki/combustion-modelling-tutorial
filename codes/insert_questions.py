"""insert_questions.py -- one-off script that inserted the Socratic workbook
questions into the chapter files (kept for reference; idempotent: refuses
to run twice)."""
import os
CH = os.path.join(os.path.dirname(__file__), '..', 'chapters')

Q = {}

# =====================================================================
Q['ch01_foundations.tex'] = [
('after', r'\chaptermark{Foundations}', r'''

\begin{diagq}
A mixture has $T_u=\SI{300}{K}$, $\Tad=\SI{2000}{K}$ and an effective
activation temperature $E/R^0=\SI{20000}{K}$. Compute $\alpha$ and $\beta$.
\tcblower
$\alpha=(\Tad-T_u)/\Tad=1700/2000=0.85$ and
$\beta=E(\Tad-T_u)/(R^0\Tad^2)=20000\times1700/2000^2=8.5$.
\end{diagq}

\begin{diagq}
For the same mixture, by what factor does the Arrhenius factor
$\exp(-E/R^0T)$ change when the flame temperature drops from \SI{2000}{K} to
\SI{1900}{K}? What does this tell you about flames?
\tcblower
$\exp(-20000/1900+20000/2000)=e^{-0.526}=0.59$: a $5\%$ temperature drop
reduces the rate by about $40\%$. Equivalently, with $\theta-1=-100/1700$,
$\beta(\theta-1)/(1+\alpha(\theta-1))=-0.526$. Flames are extremely
sensitive to their temperature; this sensitivity (large $\beta$) is what
makes extinction abrupt and what makes asymptotics possible.
\end{diagq}

\begin{diagq}
Why can the thermo-diffusive (constant-density) model \emph{not} describe the
Darrieus--Landau instability, while it does describe cellular flames?
\tcblower
Darrieus--Landau is a hydrodynamic mechanism: thermal expansion deflects the
streamlines at a curved front, which amplifies the curvature. With constant
density the flow is prescribed and unaffected by the flame, so this
mechanism is absent ($\sigma_{DL}\propto(r-1)\to0$). Cellular flames are due
to the competition between heat and reactant diffusion, which the model
retains.
\end{diagq}

\begin{diagq}
With $\LeF=1$ and adiabatic conditions, $\theta+y_F=1$ everywhere. Which
assumptions does this rely on, and what changes when $\LeF\neq1$?
\tcblower
$H=\theta+y_F-1$ satisfies a source-free convection--diffusion equation when
$\LeF=1$; with $H=0$ upstream and no heat loss or enthalpy flux through the
boundaries (and $H=0$ initially for unsteady problems), $H\equiv0$. For
$\LeF\neq1$, $H$ is forced by $(\LeF^{-1}-1)\lap y_F$, which is non-zero
inside the flame: $H\neq0$ there (the flame temperature differs locally from
the adiabatic value), even though for a planar adiabatic flame $H\to0$ again
in the burnt gas.
\end{diagq}
'''),
('before', r'\subsection{Zeldovich number and heat-release parameter}', r'''\begin{predictq}
Before reading on: with $\beta=10$, roughly by what fraction of the total
temperature rise $\Tad-T_u$ must the temperature fall below $\Tad$ to halve
the reaction rate? $50\%$, $7\%$ or $0.7\%$?
\tcblower
About $7\%$. Near $\theta=1$ the rate behaves like $e^{\beta(\theta-1)}$, so
halving it requires $\beta(1-\theta)=\ln2$, i.e.\ $1-\theta=0.069$.
\end{predictq}

'''),
('after', "  \\label{eq:Lambda}\n\\end{equation}", r'''
\begin{checkq}
Why is $\Lambda$ not a free parameter of the problem, whereas $\beta$, $\alpha$
and $\Le$ are?
\hint{Which quantity was used to make lengths and speeds dimensionless?}
\tcblower
Lengths and speeds are scaled with $\dL=D_T/\SL$ and $\SL$, but $\SL$ is not
known in advance: it is an output of the problem. The scaling is consistent
only if the dimensionless planar flame travels with speed $1$, and this
condition fixes $\Lambda$ (asymptotically $\beta^2/2\Le$). In other words
$\Lambda$ encodes the unknown chemical time in units of $D_T/\SL^2$.
\end{checkq}
'''),
('after', "  \\label{eq:Zst}\n\\end{equation}", r'''
\begin{checkq}
Derive \eqref{eq:Zst} from the definition \eqref{eq:Z-def} and say on which
side of a methane--air mixing layer ($S\approx17.2$) the flame lies.
\tcblower
Stoichiometry means $Sy_F=y_O$; substituting in \eqref{eq:Z-def} gives
$Z=1/(1+S)$ (in the Burke--Schumann limit $y_F=y_O=0$ at the flame, which
gives the same value). For methane--air $Z_{st}=1/18.2=0.055$: the flame lies
very close to the oxidiser stream ($Z=0$), because a large mass of air is
needed to burn a unit mass of fuel.
\end{checkq}
'''),
('append', None, r'''
\section*{Socratic practice}
\addcontentsline{toc}{section}{Socratic practice}

\begin{flawq}
``Since $\alpha\approx0.85$ in real flames, the thermo-diffusive model, which
is the limit $\alpha\to0$, is useless.''
\tcblower
The claim confuses quantitative and qualitative validity. The model isolates
the diffusive-thermal mechanisms (propagation, extinction, stretch,
differential diffusion, cellular and pulsating instabilities, edge flames),
which persist with thermal expansion; with $\alpha$ retained in the Arrhenius
exponent it even gives the right temperature sensitivity. What it misses
are hydrodynamic effects (Darrieus--Landau, flow deflection), and its
numbers (thresholds, speeds) shift when expansion is restored.
\end{flawq}

\begin{flawq}
``For an adiabatic planar flame with $\LeF=2$ the burnt gas is colder than
$\Tad$, because the fuel diffuses slowly to the flame.''
\tcblower
Integrating the planar equations across the flame gives
$U[\theta]=\int\omega\,\dd x=U[1-y]$, so $\theta_b=1$ for \emph{any} $\Le$.
Lewis-number effects change the temperature locally inside the flame (and the
reaction-zone temperature of curved or stretched flames), not the final
adiabatic temperature of a planar flame.
\end{flawq}
'''),
]

# =====================================================================
Q['ch02_premixed.tex'] = [
('after', r'\label{ch:premixed}', r'''

\begin{diagq}
Why does the planar flame problem require an extra condition such as
$\theta(0)=\theta_{\text{pin}}$, and what does this have to do with $U$ being
an eigenvalue?
\tcblower
The equations are autonomous (no explicit $x$), so any translate of a
solution is a solution. The pinning condition selects one translate. It adds
one equation; to keep a well-posed system one more unknown is needed, which
is $U$: solutions exist only for the special value(s) of $U$, which is
therefore a nonlinear eigenvalue.
\end{diagq}

\begin{diagq}
For an overall reaction of order $n=2$, how do $\SL$ and the mass burning
rate $\rho_u\SL$ change when the pressure is doubled?
\tcblower
$\SL\propto p^{(n-2)/2}=p^0$: unchanged; $\rho_u\SL\propto p$: doubled. (Real
hydrocarbon flames have effective orders slightly below 2, so $\SL$
decreases mildly with pressure.)
\end{diagq}

\begin{diagq}
A lean hydrogen flame has $\Le=0.3$ and $\beta=10$. Does NEF theory predict a
planar flame that is stable or cellular?
\tcblower
$l=\beta(\Le-1)=-7<-2$: the planar flame is cellularly unstable.
\end{diagq}

\begin{diagq}
A flame with unit Lewis number suffers a reduced heat loss $k=0.1$. Is it
alive? What if $k=0.2$?
\tcblower
$k=0.1<k_E=1/(2e)=0.184$: it burns, with $U$ solving $U^2\ln U=-0.1$, i.e.\
$U\approx0.878$ on the fast branch. For $k=0.2>k_E$ it is extinguished.
\end{diagq}
'''),
('before', r'\section{Asymptotic analysis for large activation energy (ZFK theory)}', r'''\begin{predictq}
Before reading the ZFK analysis: if the reaction-rate prefactor $\Lambda$ is
multiplied by $4$, by what factor does the flame speed change? Why?
\tcblower
By $2$: $U^2\propto\Lambda$ \eqref{eq:ZFK-general}. Heuristically $\SL\sim
\sqrt{D_T/t_c}$: the flame thickness adjusts so that diffusion and reaction
times balance, which gives a square root.
\end{predictq}

'''),
('after', "  \\label{eq:inner-vars}\n\\end{equation}", r'''
\begin{checkq}
Why is $y=\order{\beta^{-1}}$ in the reaction zone, rather than $\order{1}$
or exponentially small?
\hint{Look at the outer solution for $y_0$ just upstream of $x=0$.}
\tcblower
The outer fuel profile $y_0=1-e^{\Le Ux}$ vanishes \emph{linearly} at the
sheet with an $\order{1}$ slope. Over a layer of thickness $\order{\beta^{-1}}$
the fuel concentration is therefore $\order{\beta^{-1}}$ -- matching demands
it. It cannot be $\order{1}$ (the outer solution would not vanish at the
sheet) nor exponentially small (no fuel would be left to burn).
\end{checkq}
'''),
('after', "  \\label{eq:inner-eqs}\n\\end{equation}", r'''
\begin{checkq}
Show that convection is a factor $\beta$ smaller than diffusion in the
reaction zone, and explain where $\alpha$ went.
\tcblower
$\theta''=-\beta\Phi_{\xi\xi}=\order{\beta}$ whereas $U\theta'=-U\Phi_\xi=\order{1}$.
The exponent is $-\Phi/(1-\alpha\Phi/\beta)=-\Phi+\order{\beta^{-1}}$: $\alpha$
multiplies $1-\theta=\order{\beta^{-1}}$ and only affects the
$\order{\beta^{-1}}$ correction to $U$.
\end{checkq}
'''),
('before', r'\section{Heat loss, flammability limits and extinction}', r'''\begin{predictq}
As heat losses increase, does the flame speed decrease smoothly to zero, or
does something else happen? Sketch your expected $U(k)$ before reading.
\tcblower
It does not reach zero: the curve is C-shaped, with a turning point at
$k_E=1/(2e)$ where $U=e^{-1/2}\approx0.61$. Beyond it no flame exists
(abrupt extinction); below it there are two solutions, the slow one being
unstable.
\end{predictq}

'''),
('after', "  \\label{eq:heatloss-law}\n\\end{equation}", r'''
\begin{checkq}
Derive $k_E$ and $U_E$ from \eqref{eq:heatloss-law}, and give both solutions
for $k=0.15$.
\tcblower
$\dd(-U^2\ln U)/\dd U=-U(2\ln U+1)=0$ gives $U_E=e^{-1/2}$ and
$k_E=-e^{-1}\ln e^{-1/2}=1/(2e)\approx0.184$. For $k=0.15$: $U=0.783$
(stable, fast) and $U=0.410$ (unstable, slow).
\end{checkq}
'''),
('after', "  \\label{eq:longwave}\n\\end{equation}", r'''
\begin{predictq}
For $l=-4$, use \eqref{eq:longwave} to predict the band of unstable
wavenumbers and the fastest-growing wavenumber. Then check against
\cref{fig:dispersion}. Do you trust the long-wave formula here?
\tcblower
\eqref{eq:longwave} gives $s=k^2-4k^4$: unstable for $0<k<1/2$, maximum
at $k=1/(2\sqrt2)=0.354$ with $s=1/16$. The exact relation gives the same
cut-off $k_c=0.5$ but a maximum at $k=0.30$ with $s=0.028$: the long-wave
expansion is only accurate close to threshold ($l\to-2$), and $l=-4$ is not
close.
\end{predictq}
'''),
('append', None, r'''
\section*{Socratic practice}
\addcontentsline{toc}{section}{Socratic practice}

\begin{flawq}
``Increasing the fuel diffusivity (decreasing $\Le$ at fixed $D_T$) brings
fuel faster to the reaction zone, so it increases the planar burning speed.''
\tcblower
In dimensional terms $\SL^2\propto\Le\,D_T$ \eqref{eq:ZFK-dim}: at fixed $D_T$
the planar speed \emph{decreases} with fuel diffusivity. The inner analysis
shows why: $Y=\Le\,\Phi$ -- the fuel concentration in the reaction zone, which
sets the rate, is proportional to $\Le$. Faster fuel diffusion lowers the
fuel level needed to carry the same flux. Low-$\Le$ flames are faster only
where they are curved or stretched (excess enthalpy, $\mathcal M<0$).
\end{flawq}

\begin{flawq}
``A premixed flame with $\Le>1$ is stable.''
\tcblower
In the thermo-diffusive model it is stable against cellular modes but becomes
oscillatory for $l>l_P=4(1+\sqrt3)$. With thermal expansion every premixed
flame is hydrodynamically (Darrieus--Landau) unstable at long wavelengths;
$\Le>1$ only stabilises shorter waves through a positive Markstein number.
\end{flawq}

\begin{checkq}
Explain physically why $\mathcal M=1+l/2<0$ makes a bulge convex towards the
fresh gas grow.
\tcblower
A bulge convex towards the fresh gas is positively stretched. With
$S_f=\SL-\mathcal L\mathbb K$ and $\mathcal L<0$ it propagates faster than
the rest of the front, so it advances further: the perturbation grows. For
$l<-2$ the reactant converges into the bulge faster than heat leaks out of
it, raising its local temperature (excess enthalpy $h_f>0$).
\end{checkq}

\begin{codeq}
\Cref{tab:pm-U} gives $U=0.9173$ at $\beta=10$, $\Le=1$. Assuming
$\beta(1-U)$ is constant, predict $U$ at $\beta=20$. Then run
\texttt{python3 premixed\_1d.py adiabatic\_speed\_vs\_beta} and explain the
difference.
\tcblower
Prediction $U=1-0.83/20=0.9585$; the code gives $0.9535$
($\beta(1-U)=0.93$). The correction is $\order{\beta^{-1}}$ but its
coefficient still drifts: the $\order{\beta^{-2}}$ terms (with $\alpha=0.8$)
are not negligible at $\beta=10$.
\end{codeq}

\begin{codeq}
In \texttt{premixed\_1d.py}, delete the pinning equation (last row of
\texttt{F} and \texttt{J}) and keep $U$ as an unknown. What happens, and why?
Then restore the row but fix $U=1$ (remove the unknown). What happens now?
\tcblower
Without the pinning row the system has $2N$ equations for $2N+1$ unknowns: the
matrix is not square and the solver fails. With $U$ fixed and no pinning, the
discrete problem has (essentially) no solution for an arbitrary $U$, and near
a solution the Jacobian is nearly singular because of the translation mode
$(\theta',y')$: Newton stalls or wanders. Pinning plus unknown $U$ gives the
non-singular bordered system.
\end{codeq}

\begin{reviewq}
(Chapter 1.) Why does keeping $\alpha$ in the exponent help with the
cold-boundary difficulty?
\tcblower
At $\theta=0$ the Arrhenius factor is $e^{-\beta/(1-\alpha)}$ instead of
$e^{-\beta}$: for $\beta=10$, $\alpha=0.8$, $e^{-50}$ versus $e^{-10}$. The
spurious reaction in the fresh gas becomes negligible on any reasonable
domain. (With $\alpha=0$ our heat-loss computations were contaminated by this
reaction over the long domains needed.)
\end{reviewq}
'''),
]

# =====================================================================
Q['ch03_diffusion.tex'] = [
('after', r'\label{ch:diffusion}', r'''

\begin{diagq}
In a methane--air counterflow ($S\approx17.2$), what is $Z_{st}$, and is the
flame closer to the fuel or to the air stream?
\tcblower
$Z_{st}=1/(1+S)\approx0.055$; the flame is close to the air stream.
\end{diagq}

\begin{diagq}
In the Burke--Schumann limit, how does the fuel consumption rate per unit
flame area scale with the strain rate $a$?
\tcblower
As $\sqrt a$: the rate equals the diffusive flux $\rho D|\grad Z|/(1-Z_{st})$
and $|\grad Z|\propto1/L=\sqrt{a/D}$.
\end{diagq}

\begin{diagq}
Why does a diffusion flame have no intrinsic propagation speed, unlike a
premixed flame?
\tcblower
It sits where reactants meet in stoichiometric proportion; that position is
set by the flow and diffusion of the separate streams, not by a balance
between propagation and flow. There is no fresh combustible mixture to
propagate into (its \emph{edges} can propagate, \cref{ch:partial}).
\end{diagq}
'''),
('before', r'\subsection{Non-unity Lewis numbers}', r'''\begin{predictq}
Before reading: with $\LeF=0.5$, $\LeO=1$, will the Burke--Schumann flame be
hotter or colder than $\theta=1$? And with $\LeF=2$?
\tcblower
Hotter for $\LeF=0.5$ ($\theta_f=1.204$ for $S=1$) and colder for $\LeF=2$
($\theta_f=0.855$): a light fuel brings chemical enthalpy to the flame faster
than heat is conducted away.
\end{predictq}

'''),
('before', r'\subsection{Extinction}', r'''\begin{checkq}
Why does only the product $\varepsilon m$ appear in the inner equation, and
what does $\gamma$ measure physically?
\tcblower
$\varepsilon$ (size of the temperature decrement) and $m$ (normalisation of
$y,\zeta$) enter the inner variables only as $\varepsilon m$: one scale is
arbitrary, and fixing the prefactor to $1$ uses up the freedom, leaving
$\delta$ as the single parameter. $\gamma=1-2Z_{st}$ measures the asymmetry
of heat conduction from the reaction zone towards the two sides; $\gamma=0$
is symmetric.
\end{checkq}

'''),
('append', None, r'''
\section*{Socratic practice}
\addcontentsline{toc}{section}{Socratic practice}

\begin{checkq}
Why must $y_Fy_O\to0$ as $\Da\to\infty$? Could both reactants be present at
small concentrations in the limit?
\tcblower
The reaction rate equals diffusive fluxes, which are bounded; since
$\omega=\Da\,y_Fy_O\,e^{\dots}$, a bounded $\omega$ with $\Da\to\infty$
requires $y_Fy_O\to0$. Both can be present only at concentrations that vanish
as $\Da\to\infty$ (they are $\order{\beta^{-1}\delta^{-1/3}}$ in Liñán's
diffusion-flame regime) -- the reactant leakage.
\end{checkq}

\begin{codeq}
Use \eqref{eq:linan-delta} with $\delta_E=0.849$ to predict $\Da_E$ for $S=1$
and $\beta=16$. Compare with the full numerical value $6427$ and comment.
\tcblower
$\Da_E=\delta_E\beta^3(1+S)^5\chi_{st}/(4S^3)=0.849\times4096\times32/(2\pi\times4)
\approx4430$; ratio $6427/4430=1.45$ (it was $1.91$ at $\beta=8$). The
asymptotic theory is approached, slowly, with relative errors of order
$\beta^{-1}$.
\end{codeq}

\begin{checkq}
Why does prescribing $\theta(\eta_{st})$ and solving for $\Da$ avoid the
turning points of the S-curve?
\tcblower
Along the S-curve $\theta(\eta_{st})$ varies monotonically, so the curve is
the graph of a function $\Da(\theta_c)$: there is no fold in this
parametrisation, the bordered Jacobian stays non-singular, and simple
continuation works. In $\Da$-parametrisation two folds exist.
\end{checkq}

\begin{flawq}
``A diffusion flame with $\LeF=0.5$ is extinguished at a larger $\Da$ (smaller
strain) than one with $\LeF=1$, because fuel leaks through it more easily.''
\tcblower
The opposite holds (\cref{fig:scurve}): $\log_{10}\Da_E=2.42$ for
$\LeF=0.5$ versus $3.02$ for $\LeF=1$. The light fuel makes the flame
hotter ($\theta_f>1$), hence more resistant to strain.
\end{flawq}

\begin{reviewq}
(Chapter 2.) Compare the extinction of a premixed flame by heat loss with
that of a diffusion flame by strain: what plays the role of $k$, and why is
there a turning point in both cases?
\tcblower
In both, extinction occurs when the reaction-zone temperature falls by
$\order{\beta^{-1}}$ and the exponential sensitivity can no longer
compensate. For the premixed flame, losses lower $h_f$ and $U=e^{h_f/2}$
gives the fold $U^2\ln U=-k$. For the diffusion flame, a shorter residence
time ($1/\Da$, through $\delta$) increases leakage and lowers the
temperature; Liñán's equation has a fold at $\delta_E$. $1/\delta$ plays the
role of $k$.
\end{reviewq}
'''),
]

# =====================================================================
Q['ch04_partially.tex'] = [
('after', r'\chaptermark{Partially premixed flames}', r'''

\begin{diagq}
Name the three branches of a triple flame and say where the triple point
lies and why.
\tcblower
Lean premixed, rich premixed, trailing diffusion flame. The triple point lies
on (near) the stoichiometric line, where the local premixed flame speed is
largest, so that it leads the structure.
\end{diagq}

\begin{diagq}
What does a negative edge-flame speed $U<0$ mean physically?
\tcblower
The frozen (extinguished) state invades the burning one: an extinction front
or failure wave. A hole in a diffusion flame grows rather than heals.
\end{diagq}

\begin{diagq}
Why is the edge-flame problem posed in a \emph{strained} mixing layer rather
than an unstrained one?
\tcblower
In a strained layer the frozen profiles \eqref{eq:pp-frozen} are an exact,
steady solution; in an unstrained layer they thicken with distance, so the
mixture ahead of the edge depends on the distance from the inlet and the
speed is not a well-defined property of the flame.
\end{diagq}
'''),
('before', r'\subsection{Local premixed flame speed in a stratified mixture}', r'''\begin{predictq}
For $\epsilon=0.01$ the mixing layer is $10\dL$ thick. With $\beta=8$ and unit
Lewis numbers, guess the edge speed: $U\approx0.99$, $0.9$ or $0.7$?
\tcblower
$U=0.705$ (\cref{fig:edge-U}). The relevant parameter is not $\sqrt\epsilon=0.1$
but $\beta\sqrt\epsilon=0.8$, because the flame speed drops by a factor $e$
when $Z$ departs from $Z_{st}$ by only $\order{\beta^{-1}}$.
\end{predictq}

'''),
('after', r'gives $(1-r)U^2=-r(r-1)\SL^2$, i.e.\ \eqref{eq:ruetsch}.', r'''

\begin{checkq}
Evaluate \eqref{eq:ruetsch} for methane--air ($r=7.4$). Which assumptions of
the derivation are violated in a real triple flame?
\tcblower
$U/\SL^{st}=\sqrt{7.4}=2.72$. The derivation assumes inviscid, steady flow
along the central streamline, a thin flame, uniform burnt gas far downstream
and a weak mixture-fraction gradient; diffusion, the finite curvature of the
tip and the trailing diffusion flame all reduce the speed below this limit.
\end{checkq}
'''),
('append', None, r'''
\section*{Socratic practice}
\addcontentsline{toc}{section}{Socratic practice}

\begin{flawq}
``To compute triple flames it suffices to impose
$Z=\frac12(1+\tanh y)$ at the inlet of a long domain without strain; the
inlet position does not matter.''
\tcblower
Without strain the frozen profile is not a solution of the reaction-free
equations: it thickens by diffusion between the inlet and the flame (over a
length of order $U L_y^2$). Our first computation did exactly this and the
mixture was almost uniform by the time it reached the flame, producing a
nearly planar flame across the whole domain. Use the strained layer (or
accept a domain-dependent speed).
\end{flawq}

\begin{checkq}
For $\LeF=\LeO=0.5$, $\beta=8$, the edge speed exceeds $1$ and increases
with strain. Relate this to the Markstein number.
\tcblower
$l=\beta(\Le-1)=-4$, so $\mathcal M=1+l/2=-1<0$: positively stretched flame
elements (the curved, strained edge) burn faster than the planar flame.
Reactants diffuse into the edge faster than heat leaves it: $h_f>0$.
\end{checkq}

\begin{checkq}
How is $\epsilon_E\approx0.40$ obtained from the one-dimensional S-curve,
and why must the edge-flame branch end at or before it?
\tcblower
Far downstream the edge-flame problem reduces to the counterflow diffusion
flame with $\Da=B/\epsilon$; $\epsilon_E=B/\Da_E=422/1058=0.40$. An edge
connects the frozen state to a burning diffusion flame, which ceases to exist
for $\epsilon>\epsilon_E$.
\end{checkq}

\begin{reviewq}
(Chapter 2.) Compute $l$ for $\Le=0.5$, $\beta=8$ and state whether the
planar premixed flame is cellularly unstable in NEF theory.
\tcblower
$l=-4<-2$: unstable.
\end{reviewq}
'''),
]

# =====================================================================
Q['ch05_twod.tex'] = [
('after', r'\label{ch:twod}', r'''

\begin{diagq}
A premixed flame propagates in a channel against a Poiseuille flow. Give
the global relation between the burning speed $S_T$, the propagation speed $U$
relative to the walls and the mean flow speed $\bar u$.
\tcblower
$S_T=U+\bar u$; integrating the fuel equation, $S_T$ also equals the mean
consumption rate per unit cross-section (see \eqref{eq:ST}).
\end{diagq}

\begin{diagq}
What is Taylor dispersion, and when does it apply?
\tcblower
The enhancement of axial mixing in a sheared flow: transverse diffusion
samples the velocity profile, giving an effective axial diffusivity
$D(1+\gamma\Pe^2)$. It applies when the transverse diffusion time $h^2/D$ is
short compared with the time for the flow to change the axial profile, i.e.\
when the axial scale is much larger than $h$ (and than $h\Pe$).
\end{diagq}

\begin{diagq}
In the thin-flame limit $\ell\to\infty$, what is the burning speed of a
flame in a Poiseuille flow with $A>0$, and why is it larger than $1$?
\tcblower
$S_T=1+\frac23A$: the flame is stretched out by the flow, its area per unit
cross-section increases, and each element still burns at $\SL$.
\end{diagq}
'''),
('before', r'\subsection{The effective burning speed}', r'''\begin{predictq}
For $\Le=2$, does the burning speed in a narrow channel increase with
$\Pe$? Write down your answer before reading on.
\tcblower
Not at first. It decreases to about $0.94$ near $\Pe\approx6$ and only then
increases (\cref{fig:poiseuille-thick}): from \eqref{eq:taylor-ST}
$S_T\approx1+\gamma\Pe^2(1-\Le^2/2)$ for small $\Pe$, which is negative for
$\Le>\sqrt2$.
\end{predictq}

'''),
('append', None, r'''
\section*{Socratic practice}
\addcontentsline{toc}{section}{Socratic practice}

\begin{flawq}
``Nothing varies much across a channel of half-width $0.1\dL$, so 9 grid
points across it are plenty for the thick-flame computation.''
\tcblower
The fields are nearly uniform, but the small transverse deviation multiplied
by the large velocity $\order{\Pe/\ell}$ produces the $\order{1}$ dispersion.
The transverse cell problem must be resolved: with 9 points the effective
diffusivity at $\Pe=10$ came out $2.55$ instead of $1.85$ (a $40\%$ error);
with 41 points the 2D results agree with Taylor's formula within $1\%$.
\end{flawq}

\begin{checkq}
Show that $\Le_{\text{eff}}\to1/\Le$ as $\Pe\to\infty$ and explain the
physical reason.
\tcblower
$\Le_{\text{eff}}=\Le(1+\gamma\Pe^2)/(1+\gamma\Le^2\Pe^2)\to\Le/\Le^2=1/\Le$.
The dispersive part of the diffusivity is $\propto\Pe_i^2\propto1/D_i$: the
\emph{less} diffusive quantity is dispersed \emph{more}, which inverts the
ratio of effective diffusivities.
\end{checkq}

\begin{codeq}
Predict $S_T/S_T(0)$ for $\Le=1$, $\Pe=10$, $\ell=0.1$ from Taylor's formula,
then run \texttt{python3 td2d.py poiseuille\_thick}. What do the 2D results
show for $\Le=2$ that the large-$\beta$ formula misses?
\tcblower
$\sqrt{1+800/945}=1.359$; the code gives $1.368$. For $\Le=2$ the
large-$\beta$ formula underestimates $S_T$ by up to $12\%$; the finite-$\beta$
version \eqref{eq:taylor-exact}, which uses the planar speed at
$\Le_{\text{eff}}$, accounts for most of the difference: $\Le_{\text{eff}}$ falls
from $2$ towards $0.5$, and at $\beta=10$ the planar speed depends on $\Le$.
\end{codeq}

\begin{reviewq}
(Chapter 2.) Which general formula from the ZFK analysis gives the
thick-flame burning speed directly, and with which values of $a$, $b$?
\tcblower
$U^2=2\Lambda a^2/(\beta^2b)$ \eqref{eq:ZFK-general} with
$a=1+\gamma\Pe^2$, $b=\Le^{-1}(1+\gamma\Le^2\Pe^2)$, $\Lambda=\beta^2/2\Le$.
\end{reviewq}
'''),
]

# =====================================================================
Q['ch06_comsol.tex'] = [
('after', r'\label{ch:comsol}', r'''

\begin{diagq}
Give the Coefficient Form PDE coefficients $c$, $\beta$ and $f$ for
$U\theta'=\theta''+\omega$.
\tcblower
Rewrite as $-\theta''+U\theta'=\omega$: $c=1$, $\beta=U$, $f=\omega$ (all
others zero).
\end{diagq}

\begin{diagq}
What exactly does the Global Equation \texttt{intop1(th)-thpin} add to the
discrete system?
\tcblower
One unknown ($U$) and one equation (the pinning condition): it turns the
Jacobian into the bordered matrix of \cref{sec:pm-newton}.
\end{diagq}

\begin{diagq}
Why is a direct linear solver recommended for these models?
\tcblower
The global-equation row has a zero diagonal entry (it does not contain $U$);
the system is not diagonally dominant. Direct solvers with pivoting
(MUMPS, PARDISO) handle it, whereas standard iterative solvers and
preconditioners fail.
\end{diagq}
'''),
('append', None, r'''
\section*{Socratic practice}
\addcontentsline{toc}{section}{Socratic practice}

\begin{predictq}
You disable the Global Equation and set \texttt{U = 1} as a parameter in
Model~1. Predict what COMSOL does.
\tcblower
For generic $U$ no solution exists, and the Jacobian is (nearly) singular
because of the translation mode: Newton fails to converge or COMSOL reports a
singular matrix. If it does converge, the ``solution'' is a spurious one
(e.g.\ a flame pressed against a boundary).
\end{predictq}

\begin{checkq}
In the COMSOL version of Liñán's equation, why is the flux coefficient
$g=1$ at \emph{both} ends, although $y'=-1$ at the left end and $+1$ at the
right end?
\tcblower
The flux condition is $-\vn\cdot(-c\grad y)=g$, i.e.\ $\vn\cdot\grad y=g$. At
the right end $\vn=+1$: $y'=g=1$. At the left end $\vn=-1$: $-y'=g$, so
$y'=-1$ also requires $g=1$.
\end{checkq}

\begin{flawq}
``The reaction zone is very thin, so it occupies a negligible part of the
domain; a uniform mesh with element size $0.2$ is fine.''
\tcblower
The reaction zone has thickness $\sim1/\beta=0.1$; an element of size $0.2$
cannot resolve it, and the computed speed (which depends on the integral of
$\omega$ over that zone) will be wrong or Newton will fail. Use about ten
quadratic elements across the reaction zone ($h\lesssim0.02$ for $\beta=10$)
and coarsen away from it.
\end{flawq}

\begin{codeq}
Build Model~1 in COMSOL (GUI or \cref{lst:livelink}) and reproduce $U=0.9173$
for $\beta=10$, $\Le=1$, $\alpha=0.8$. Then halve the maximum element size in
the middle domain. By how much should $U$ change?
\tcblower
With adequate resolution $U=0.9173$ (Python reference). Refining further
should change at most the fourth or fifth digit; a larger change means the
first mesh did not resolve the reaction zone or the domain is too short.
\end{codeq}

\begin{reviewq}
(Chapter 3.) How do you implement temperature-controlled continuation in
COMSOL?
\tcblower
Global Equation with unknown \texttt{lnDa} and equation
\texttt{intop1(th)-thc} (\texttt{intop1} at $\eta_{st}$); sweep the parameter
\texttt{thc} with an auxiliary sweep; on the upper branch switch to a study in
which \texttt{lnDa} is a swept parameter.
\end{reviewq}
'''),
]


def main():
    for fn, items in Q.items():
        p = os.path.join(CH, fn)
        s = open(p).read()
        if r'\begin{diagq}' in s:
            raise SystemExit(f'{fn}: questions already inserted')
        for where, anchor, text in items:
            if where == 'append':
                s = s.rstrip() + '\n' + text
                continue
            if s.count(anchor) != 1:
                raise SystemExit(f'{fn}: anchor not unique/found: {anchor!r}')
            i = s.index(anchor)
            if where == 'after':
                j = i + len(anchor)
                s = s[:j] + text + s[j:]
            else:
                s = s[:i] + text + s[i:]
        open(p, 'w').write(s)
        print('inserted', len(items), 'items into', fn)


if __name__ == '__main__':
    main()
