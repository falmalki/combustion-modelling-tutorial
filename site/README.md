# Interactive website

A static website built from the same LaTeX source as the PDFs. It contains the full tutorial, four browser-based simulators, an "earn the answer" Socratic workbook with spaced review, flashcards, a skill map, and reference material. It needs no server: open `index.html` or serve the folder.

## Structure

| Path | Contents |
|---|---|
| `index.html`, `about.html`, `progress.html` | Home, design and accessibility statement, skill map |
| `learn/` | The 13 chapters and appendices, generated from `chapters/*.tex` |
| `labs/` | Premixed, diffusion, stability and 2D edge/channel flame simulators |
| `practice/` | Diagnostic, spaced review, flashcards |
| `resources/` | Glossary, notation, formula sheet, reading list, COMSOL walkthroughs, downloads, citation |
| `assets/js/` | `numerics.js` and `flame2d.js` (solvers), `plot.js`, the labs, the workbook and `core.js` |
| `assets/css/site.css` | Design system: light and dark themes, print styles |
| `build/` | Build scripts, hand-written page fragments (`build/pages/`) and data (`build/data/`) |

## Rebuilding

The generated HTML is committed, so the site can be published as is. After changing the LaTeX source, a page fragment or the data files, rebuild:

```sh
cd site/build
npm install               # KaTeX and axe-core, once
python3 build_site.py     # needs pandoc >= 3, pdflatex (TeX Live) and pdftocairo (poppler)
```

The script compiles the tutorial once to get the equation, section and figure numbers from `main.aux`, converts every chapter with pandoc, prerenders all mathematics with KaTeX (HTML and MathML), converts the figures to SVG, and wraps the pages in the layout of `build/layout.py`. Formulas on the formula sheet are quoted from the LaTeX source with `{{EQ:label}}`, and `{{REF:label}}` produces a numbered link, so hand-written pages cannot drift from the chapters.

## Publishing

`.github/workflows/pages.yml` publishes the `site/` folder with GitHub Pages on every push to `main` (or on demand), after copying the PDFs and codes into `site/downloads/`. Enable it once under **Settings > Pages > Build and deployment > Source: GitHub Actions**.

## Verification

Each lab states how its results compare with the Python reference codes in `codes/`. One discrepancy is open: for triple flames with strain rate between 0.26 and 0.30 the browser solver and `codes/td2d.py` disagree (see the verification note on the 2D lab page).
