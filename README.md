# Alphabet Combination Generator v4 — Automatic Meaningful Filter

## Install
```bat
py -m venv .venv
.venv\\Scripts\\activate
py -m pip install -r requirements.txt
py app.py
```
Open http://127.0.0.1:5000

## Meaningful-word filter
No dictionary text box or manual pasting is required. The application includes `data/amharic_words.txt`, a starter Amharic word list. The filter checks every built-in entry against the symbols entered by the user and the selected length range. It only accepts words that can be segmented into those exact entered symbols, with no symbol repeated in a word.

The UI reports built-in dictionary entries, meaningful matches, and duplicate dictionary entries removed. Generated permutations are already unique because the generation engine does not reuse symbols within a result.

**Coverage limitation:** the bundled word list is a starter list, not a complete Amharic/Ge'ez dictionary. Therefore, zero matches means no words in this bundled list matched; it does not prove that no meaningful words exist. Add properly licensed vocabulary to `data/amharic_words.txt` to expand coverage.

## Export formats
DOCX, PDF, XLSX, CSV, TXT and ACCDB. ACCDB requires Windows, Microsoft Access Database Engine, and pywin32 + pyodbc. Maximum 100,000 records per file; use batches for larger datasets.

## Dictionary source note
The included starter word list is a manually curated small sample. A public CC0 Amharic/Tigrinya/Oromo dictionary project is available at https://github.com/admas-net/dictionaries. Its source file contains mixed-language entries and should be cleaned and validated before using as a production dictionary.

## Full-dataset downloads (added)
The generated-combinations section and meaningful-words section now each provide two additional full-dataset actions:

- **One ZIP download:** creates one ZIP containing numbered TXT or CSV batch files (default 100,000 records per batch) and a README with the record count and batch details. The ZIP is created on the server using ZIP64 support.
- **One large TXT or CSV file:** streams the entire selected result set as one download. It is not restricted by the old 100,000-record per-file export cap and uses buffered streaming so the full result set is not loaded into server memory at once.

The old format export and current-batch download controls remain available. The new full-dataset actions are TXT/CSV only; the existing DOCX, PDF, XLSX and ACCDB export behavior is unchanged. Large exports can take time and need sufficient free disk space for ZIP creation.
