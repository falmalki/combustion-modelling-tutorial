# Mathematical Modelling of Combustion: a Socratic workbook

A self-contained LaTeX tutorial on premixed, diffusion and partially premixed flames, written in the thermo-diffusive notation used by Daou and co-workers. For each flame type it covers how the model is derived, its asymptotic and numerical solution, its physical and chemical properties, two-dimensional extensions, and how to solve it in COMSOL Multiphysics.

| Path | Contents |
|---|---|
| `main.pdf` | Student workbook (questions and hints, no answers) |
| `main_instructor.pdf` | Instructor edition (answers collected in an appendix) |
| `main.tex`, `chapters/` | LaTeX source |
| `codes/` | Python solvers (FD/Newton, continuation, S-curves, Liñán, 2D triple and Poiseuille flames, Kuramoto–Sivashinsky) |
| `comsol/` | LiveLink for MATLAB script |
| `figures/` | Figures produced by `python3 codes/run_all.py` |
| `site/` | Interactive website: the full tutorial, live simulators, Socratic workbook with spaced review, and resources (see `site/README.md`) |

Build both editions with `./build.sh`. It needs a standard TeX Live install. The `solutions/` directory must exist, because the answer boxes are written there during compilation.
