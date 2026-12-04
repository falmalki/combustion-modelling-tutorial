"""run_all.py -- regenerate all data and figures of the tutorial (about 30 min)."""
import os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
for script in ['premixed_1d.py', 'counterflow_df.py', 'instability.py', 'td2d.py',
               'make_figures.py']:
    print('==>', script, flush=True)
    subprocess.run([sys.executable, os.path.join(here, script)], check=True, cwd=here)
