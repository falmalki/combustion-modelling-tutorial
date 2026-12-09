"""Copy the PDFs, the Python codes and the COMSOL script into site/downloads.

Run by build_site.py and by the GitHub Pages workflow; site/downloads is not
committed because the files already live at the top of the repository."""
import os
import shutil
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
REPO = os.path.dirname(SITE)
CODES = ['fdtools.py', 'premixed_1d.py', 'instability.py', 'counterflow_df.py', 'td2d.py',
         'make_figures.py', 'run_all.py']


def main():
    out = os.path.join(SITE, 'downloads')
    os.makedirs(os.path.join(out, 'codes'), exist_ok=True)
    os.makedirs(os.path.join(out, 'comsol'), exist_ok=True)
    for pdf in ('main.pdf', 'main_instructor.pdf'):
        src = os.path.join(REPO, pdf)
        if os.path.exists(src):
            shutil.copy2(src, out)
        else:
            print('warning: %s not found' % pdf)
    with zipfile.ZipFile(os.path.join(out, 'codes.zip'), 'w', zipfile.ZIP_DEFLATED) as z:
        for f in CODES:
            shutil.copy2(os.path.join(REPO, 'codes', f), os.path.join(out, 'codes'))
            z.write(os.path.join(REPO, 'codes', f), 'combustion-codes/' + f)
    shutil.copy2(os.path.join(REPO, 'comsol', 'planar_flame_livelink.m'), os.path.join(out, 'comsol'))
    print('downloads written to', out)


if __name__ == '__main__':
    main()
