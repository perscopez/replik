#!/bin/bash
# The whole dictionary build: download (about 1 GB), extract, merge. Files already in the work folder are not loaded again.
#   tools/dict/run.sh <work folder> <Wortgarten folder>
# The Wortgarten folder supplies the WikDict file (public/dictionaries/de-tr.json) and your own word lists.
# Set OWN=- to leave your own lists out, for example for a copy that other people get.
# The result lands in <work folder>/out. Check it, then: cp -R <work folder>/out/. extension/dict/
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); work=${1:?work folder}; garden=${2:?Wortgarten folder}
mkdir -p "$work/raw" "$work/x" "$work/out"

get() {   # <name> <address>
  [[ -s "$work/raw/$1" ]] && return
  curl -fL --silent --show-error --retry 3 -o "$work/raw/$1.part" "$2" && mv "$work/raw/$1.part" "$work/raw/$1"
}
wiki=https://kaikki.org; freq=https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018
get de-de.gz "$wiki/dewiktionary/Deutsch/kaikki.org-dictionary-Deutsch.jsonl.gz"
get en-de.gz "$wiki/dictionary/German/kaikki.org-dictionary-German.jsonl.gz"
get en-en.gz "$wiki/dictionary/English/kaikki.org-dictionary-English.jsonl.gz"
get tr-de.gz "$wiki/trwiktionary/Almanca/kaikki.org-dictionary-Almanca.jsonl.gz"
get tr-tr.gz "$wiki/trwiktionary/T%C3%BCrk%C3%A7e/kaikki.org-dictionary-T%C3%BCrk%C3%A7e.jsonl.gz"
get de_50k.txt "$freq/de/de_50k.txt"
get tr_full.txt "$freq/tr/tr_full.txt"

jobs=()
step() { python3 -I "$here/$1.py" "$2" "$work/raw/$3" "$work/x/$4.jsonl" "${@:5}" & jobs+=($!); }
for n in 0 1 2 3 4 5; do step extract de de-de.gz "de.$n" "$n" 6; done
for n in 0 1; do step extract en en-de.gz "en.$n" "$n" 2; done
step extract tr tr-de.gz tr.0
step pivot tr tr-tr.gz pt.0
for j in "${jobs[@]}"; do wait "$j"; done
jobs=()
for n in 0 1 2 3 4 5; do step pivot en en-en.gz "pe.$n" "$n" 6; done
for j in "${jobs[@]}"; do wait "$j"; done

cd "$here"
python3 -I build.py "$work/x" "$work/raw/de_50k.txt" "$garden/public/dictionaries/de-tr.json" "$work/out" "${OWN:-$garden}" "$work/raw/tr_full.txt"
node "$here/bund.mjs" "$work/out"
