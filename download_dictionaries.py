"""Download freely available Amharic word-list sources into data/sources.

Run: python download_dictionaries.py
Network access is required. ADLIS/UoG and other restricted sources are deliberately
not scraped or copied; import only datasets you are authorized to use.
"""
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile, BadZipFile
from io import BytesIO

ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / "data" / "sources"

SOURCES_TO_FETCH = [
    (
        "Biniam-Gebremichael-Amharic-Web-Wordlist",
        "https://www.cs.ru.nl/ita/publications/papers/biniam/wl/am_ET.zip",
        "biniam",
    ),
    (
        "Geez-Frontier-Foundation-Amharic-Dictionaries",
        "https://github.com/geezorg/data/archive/refs/heads/master.zip",
        "gff",
    ),
    (
        "Admas-Dictionaries",
        "https://github.com/admas-net/dictionaries/archive/refs/heads/master.zip",
        "admas",
    ),
]


def download(url):
    request = Request(url, headers={"User-Agent": "AlphabetCombinationGenerator/1.0"})
    with urlopen(request, timeout=90) as response:
        return response.read()


def safe_extract_selected(data, destination, mode):
    destination.mkdir(parents=True, exist_ok=True)
    extracted = 0
    with ZipFile(BytesIO(data)) as archive:
        for member in archive.infolist():
            if member.is_dir():
                continue
            normalized = member.filename.replace("\\", "/")
            suffix = Path(normalized).suffix.lower()
            basename = Path(normalized).name
            metadata_file = basename.casefold() in {"license", "license.md", "readme", "readme.md"}
            if mode == "gff" and "/amharic/dictionaries/" not in normalized.lower():
                if not metadata_file:
                    continue
            if mode == "biniam" and suffix not in {".txt", ".dic", ".words", ".csv", ".tsv"}:
                continue
            if mode == "admas" and suffix != ".txt" and not metadata_file:
                continue
            if suffix not in {".txt", ".dic", ".words", ".csv", ".tsv", ".xlsx", ".json", ".zip"} and not metadata_file:
                continue
            # Keep only the basename; source folders separate projects and avoid traversal.
            target = destination / basename
            content = archive.read(member)
            if target.exists():
                if target.read_bytes() == content:
                    continue
                target = destination / (Path(normalized).stem + "_" + str(extracted) + suffix)
            target.write_bytes(content)
            extracted += 1
    return extracted


def unpack_nested_zips(folder):
    for archive_path in list(folder.rglob("*.zip")):
        target = archive_path.with_suffix("")
        try:
            count = safe_extract_selected(archive_path.read_bytes(), target, "nested")
            if count:
                archive_path.unlink()
        except (BadZipFile, OSError):
            # Leave an unreadable archive in place; the importer will ignore it.
            pass


def main():
    SOURCES.mkdir(parents=True, exist_ok=True)
    for name, url, mode in SOURCES_TO_FETCH:
        destination = SOURCES / name
        print(f"Downloading {name} ...")
        try:
            payload = download(url)
            count = safe_extract_selected(payload, destination, mode)
            unpack_nested_zips(destination)
            print(f"  Saved {count} source file(s) under {destination.relative_to(ROOT)}")
        except Exception as exc:
            print(f"  Could not download {name}: {exc}")
    print("\nDone. Restart the app; imported Ethiopic words are merged and deduplicated automatically.")


if __name__ == "__main__":
    main()
