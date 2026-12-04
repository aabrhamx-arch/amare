AMHARIC DICTIONARY SOURCES AND IMPORT NOTES

How to add sources
------------------
1. Run: python download_dictionaries.py
2. Restart the Flask app.
3. The app scans this folder and imports Ethiopic-script words from TXT, DIC,
   WORDS, CSV, TSV, JSON and XLSX files. It ignores non-Ethiopic glosses and
   removes duplicate entries across all loaded files.
4. You may also place your own properly licensed/authorized exports here.

Sources included in the downloader
----------------------------------
* Biniam Gebremichael, Amharic web word list (reported 342,625 forms; updated
  April 2011). The source page says the word list is free to download and use
  for research. Treat it as a historical web-crawl word list, not a curated
  modern dictionary. If downloaded, the app labels its forms as corpus-derived.
  Its current redirect fails TLS hostname validation in this environment, so
  the downloader reports the failure and continues with the other sources.
  Source:
  https://www.cs.ru.nl/~biniam/geez/crawl.php

* Ge'ez Frontier Foundation lexical data repository. The downloader selects
  Amharic dictionary folders only (Amsalu Aklilu, Desta Tekle Wold, Tessema
  Habte Mikael Getzew and other listed Amharic dictionary collections).
  Repository and license:
  https://github.com/geezorg/data
  https://data.geez.org/
  The repository identifies a Creative Commons Attribution-ShareAlike 4.0
  license. Retain attribution and the applicable license when redistributing.

* Admas Dictionaries. The downloader includes the repository's TXT dictionaries
  and its license/readme metadata. Its repository is marked CC0-1.0, including
  the Science and Technology terminology list and other Amharic dictionary
  material. Source and license:
  https://github.com/admas-net/dictionaries
  https://github.com/admas-net/dictionaries/blob/master/LICENSE

Additional bundled open source
-------------------------------
* Shega and AKOFADA, DFS Glossary — Amharic & Afaan Oromoo, version 1.0 (2026).
  This adapted Amharic subset contains 87 expert-reviewed digital financial
  services terms, with English terms and definitions to support meaning search.
  It is a specialized glossary, not a general-purpose dictionary. The included
  README and LICENSE retain the required CC BY 4.0 attribution and adaptation
  notes. Source and dataset details:
  https://huggingface.co/datasets/shega-insight/dfs-glossary
  https://digitalfinance.shega.co/data

Sources that require permission or are not currently offered as a public data file
----------------------------------------------------------------------------------
* University of Gondar ADLIS: its site advertises a dictionary with 50,000+
  words and lists JSON/CSV/TEI downloads. Its download page describes the data
  as open, while its current Terms of Use restrict downloading, storing,
  redistributing or modifying site content without prior written consent. Due
  to these conflicting statements, this project does not scrape or bundle
  ADLIS data. If you obtain written permission or an explicitly licensed export,
  place the authorized file in this folder and it will be imported.
  https://dictionary.uog.edu.et/en
  https://dictionary.uog.edu.et/en/download
  https://dictionary.uog.edu.et/en/core
  https://dictionary.uog.edu.et/en/terms

* Academy of Ethiopian Languages and Cultures / Addis Ababa University
  electronic monolingual dictionary project: a 30,000-entry target is described
  in a 2024 project presentation; that source does not provide a downloadable
  dictionary dataset. No entries are fabricated or scraped by this app.
  https://www.aai.uni-hamburg.de/afrika/veranstaltungen/cefr2024/abstracts/etaferahu-hailu-tessema.pdf

* A contemporary Ethiopic dictionary site reports about 50,462 Amharic-Amharic
  entries in its current catalog. Its page does not establish a reusable open
  data license or a bulk download for this app, so it is not copied.
  https://ethiopicdictionary.com/

Important coverage note
-----------------------
Counts published by different projects use different definitions: headwords,
entries, inflected forms, senses and multi-language records are not equivalent.
Do not add their headline counts together. The app reports the actual number of
unique Ethiopic word forms loaded from files on this computer. Some mixed or
noisy corpora can contain names, dialect forms or words from related languages;
manual curation may still be needed for a production Amharic dictionary.
