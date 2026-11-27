# Alphabet Combination Generator — combined Amharic dictionary

## Install and run

```bash
py -m venv .venv
.venv\\Scripts\\activate
py -m pip install -r requirements.txt
py download_dictionaries.py
py app.py
```

Open http://127.0.0.1:5000

On macOS/Linux, activate the virtual environment with `source .venv/bin/activate`.

## Meaningful-word filter

The filter checks the bundled `data/amharic_words.txt` starter lexicon plus all
supported dictionary files in `data/sources/`. It imports Ethiopic-script tokens
from TXT, DIC, WORDS, CSV, TSV, JSON and XLSX files, removes duplicates, then
checks whether each word can be segmented exactly into the entered symbols
without reusing a symbol. The chosen minimum and maximum lengths are respected.

Run `python download_dictionaries.py` to fetch the Biniam Gebremichael Amharic
web word list, the Ge'ez Frontier Foundation Amharic dictionaries, and Admas
dictionaries. Internet access is required. The app labels Biniam as corpus-only
and the dictionary files as dictionary-backed, so the source-type filter can
separate them. The downloader does not scrape restricted dictionary websites.
See `data/sources/README_SOURCES.txt` for attribution, licensing, coverage
limitations and sources that require permission or do not provide a public bulk
dataset.

The app's dictionary count is the number of unique Ethiopic word forms actually
loaded on this computer; it is not the sum of advertised project sizes. Web
crawls and mixed datasets may contain inflected forms, names, dialect words or
related-language forms, so results are dictionary matches, not a guarantee that
every match is a standard Amharic headword.

The page lets you search matches and filter by word length, source file, source
type, and starting/ending symbol. Gemini AI can classify words by the selected
sense. Each word keeps its source list. A form found in a dictionary file
is labelled `Dictionary source`; a form found only in a corpus file is labelled
`Corpus only`. These labels describe the imported file category and are not an
independent linguistic review.

### Gemini AI sense search

Create or copy a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
In PowerShell, save it as a Windows user environment variable without putting it
in the browser or project source:

```powershell
$secure = Read-Host "Gemini API key" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  [Environment]::SetEnvironmentVariable("GEMINI_API_KEY", $key, "User")
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  Remove-Variable key -ErrorAction SilentlyContinue
}
```

Reload the app page; it reads the Windows user setting and displays the Gemini
connection status. Enter the alphabet and calculate combinations, narrow the
candidate list with the available filters, choose a sense, then click **Search
this sense with Gemini**. Gemini receives the matching Amharic headwords and
available dictionary glosses. First-time classifications use API quota and are
cached in `data/gemini_sense_cache.sqlite3`; the app limits new requests to 100
per UTC day and 250,000 candidates per search. The key stays on the Flask server.

Use the Dictionary sources section to import TXT, DIC, WORDS, CSV, TSV, JSON or
XLSX files. Select whether the file contains dictionary headwords or
corpus-derived forms. User-added files are stored in
`data/sources/additional/`; the bundled starter lexicon and downloaded source
files are preserved. You can remove only user-added files from the page.

## Exports

DOCX, PDF, XLSX, CSV, TXT and ACCDB are supported. ACCDB requires Windows,
Microsoft Access Database Engine, `pywin32` and `pyodbc`. Generated exports
default to the current page, so the rows-per-page setting limits the download.
Choose the download-columns setting (42 by default) to control the table layout,
or choose all matching results for a full export. Meaningful-word exports apply
their current filters to all matches. Exports are written under the project's
`exports/` directory before download. Excel's worksheet limit is 1,048,575 data
rows plus its header; other format and disk-space limits still apply. Exports
run as background jobs and show record progress while the file is prepared.
Completed files and job status are kept in the project's `exports/` directory
until download; old job files are cleaned up when another export is started. If
the app stops during an export, the page reports the interruption and you can
restart the export from the same filters.
