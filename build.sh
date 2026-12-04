#!/bin/sh
# Build both editions of the tutorial from the same source.
#   main.pdf             student workbook (questions and hints, no answers)
#   main_instructor.pdf  instructor edition (answers collected in an appendix)
set -e
cd "$(dirname "$0")"
mkdir -p solutions
for i in 1 2 3; do
  pdflatex -interaction=nonstopmode -halt-on-error main.tex > /dev/null
done
for i in 1 2 3; do
  pdflatex -interaction=nonstopmode -halt-on-error -jobname=main_instructor \
    "\def\withsolutions{}\input{main}" > /dev/null
done
echo "built main.pdf and main_instructor.pdf"
