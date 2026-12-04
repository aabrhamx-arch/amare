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
from TXT, DIC, WORDS, CSV, TSV, JSON, XLSX, DOC and DOCX files, removes duplicates, then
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
cached in `data/gemini_sense_cache.sqlite3`; the app limits new requests to 110
per UTC day and 250,000 candidates per search. Google can impose a lower
per-model/project limit; the app reads quota reset hints from HTTP 429 responses,
pauses an exhausted model until its reported reset, and retains completed batch
classifications. Narrow the filters when the candidate set is large. Large
sense searches run as a background job and report classification progress. The default model is
`gemini-flash-latest`; on overload or timeout the app can fall back to
`gemini-3.5-flash-lite`. Set `GEMINI_MODEL` to choose another primary model
available to your key. Cache entries are tracked by model. The key stays on
the Flask server.

Use the dictionary import form to add TXT, DIC, WORDS, CSV, TSV, JSON, XLSX,
DOC or DOCX files. Select whether the file contains dictionary headwords or
corpus-derived forms. During local development, user-added files are stored in
`data/sources/additional/`; the bundled starter lexicon and downloaded source
files are preserved. You can remove only user-added files from the page.

Generated-word recognition checks imported Amharic dictionary headwords first
and accepts exact dictionary matches locally. Gemini checks candidates absent
from the dictionary, then saves accepted words in the reusable Amharic lexicon.
Future scans reuse those accepted words without another Gemini call. Local runs
store this lexicon in `data/gemini_sense_cache.sqlite3`; Render stores it in the
Neon PostgreSQL database when `DATABASE_URL` is configured.

The generated-combination recognizer can also be set to dictionary-only (no
Gemini) or AI-only. Open `/meaningful-words` to search saved AI-recognized words by
text, length, first symbol, and last symbol, and download all current matches as
a UTF-8 text file. The dictionary import form accepts TXT, DIC, WORDS, CSV,
TSV, JSON, XLSX, DOC, and DOCX vocabulary sources.

### Render persistence with Neon

For Render, set `DATABASE_URL` to the Neon PostgreSQL connection string, and set
`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`,
and `NEON_STORAGE_BUCKET` (`dictionary`) from the Neon Object Storage connection
settings. Keep all credentials in Render environment variables; do not commit
them. With these settings, Gemini classifications and daily request counters use
Neon PostgreSQL, while user-imported dictionary files are stored in the private
Neon S3-compatible bucket and their metadata is indexed in PostgreSQL. Bundled
dictionary files remain in the repository. When these variables are absent, the
app retains its local SQLite and filesystem behavior for development.

### Dictionary chat and writing

The creative-writing panel can find Amharic words directly from a prompt, such
as `ስለ ፍቅር ግጥም ጻፍ` or `Write a sad poem`. Automatic topic search runs locally
against the imported dictionary headwords and any English meanings in those
files; it does not call Gemini to classify each word or require the separate
sense-filter results. In the chatbot, requests such as `find sadness words` or
`show words about love` return matching dictionary entries, meanings and source
files directly, without using Gemini quota. Select the **Word list** writing type
to search a topic directly and display up to 1,000 matches. Recognized themes include the app's emotion terms plus
topics such as hope, peace, family, Ethiopia and coffee. The matching headwords
and imported meanings are then sent to Gemini as vocabulary context for a new
poem, song, story, chat answer or other selected form.

Choose **All matching dictionary words** to use the current meaning-filter
results instead, or **Selected words only** to use chosen result tiles (up to 30).
The server checks supplied headwords against imported dictionaries before
sending their records to Gemini. Poems are requested as complete original work
with a title, stanzas, imagery and rhythm, rather than a list of definitions.
Chat history is stored in this browser and recent completed turns provide
conversation context. Failed, unanswered turns are omitted from Gemini's
conversation history. Bilingual writing requires imported English glosses for
the Amharic words it uses. Automatic dictionary search is local; generating the
creative response still needs the configured Gemini API and available quota.

The Gemini key is read by Flask from the `GEMINI_API_KEY`/`GOOGLE_API_KEY`
server environment or the current Windows user's environment registry. It is
never sent to the browser. After setting a key, restart the Flask process if the
AI status still says it is disconnected. Do not paste the key into HTML,
JavaScript, or a source file.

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


## Site pages

The site has four linked pages: `/` for the combination generator, `/dictionary` for importing and filtering dictionary words, `/meaningful-words` for recognition scans and filtering or downloading saved words, and `/chat` for AI writing and conversation.

The dictionary page's default sense filter searches dictionary definition terms locally and caches gloss lookups during the server session. Select Gemini meaning analysis for a deeper AI judgment when needed; that mode uses Gemini quota and may take longer.
