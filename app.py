from flask import Flask, render_template, request, jsonify, send_file
from math import factorial
from io import BytesIO, StringIO
import csv, re, os, tempfile, zipfile
from flask import Response, stream_with_context

app = Flask(__name__)
MAX_PAGE = 500
MAX_EXPORT = 100000

def split_items(raw):
    return [x for x in re.split(r'[\s,;|]+', (raw or '').strip()) if x]

def symbols_from(data):
    raw = split_items(data.get("alphabet", ""))
    symbols = list(dict.fromkeys(raw))
    if not symbols:
        raise ValueError("Enter at least one alphabet symbol.")
    if len(symbols) > 500:
        raise ValueError("Maximum 500 unique symbols.")
    return symbols, len(raw)-len(symbols)

def p_count(n, k):
    return factorial(n)//factorial(n-k) if 0 <= k <= n else 0

def unrank(symbols, k, rank):
    pool = list(range(len(symbols)))
    result = []
    for pos in range(k):
        block = p_count(len(symbols)-pos-1, k-pos-1)
        q, rank = divmod(rank, block)
        result.append(symbols[pool.pop(q)])
    return ''.join(result)

def config(data):
    symbols, duplicates = symbols_from(data)
    lo, hi = int(data.get("min_length", 2)), int(data.get("max_length", 8))
    if lo < 1 or hi < lo:
        raise ValueError("Enter a valid length range.")
    if lo > len(symbols):
        raise ValueError("Minimum length exceeds the number of unique symbols.")
    hi = min(hi, len(symbols))
    return symbols, duplicates, lo, hi

def total_count(symbols, lo, hi):
    return sum(p_count(len(symbols), k) for k in range(lo, hi+1))

def page_generated(symbols, lo, hi, start, limit):
    n = len(symbols)
    offset, remaining = start, limit
    out = []
    for k in range(lo, hi+1):
        count = p_count(n, k)
        if offset >= count:
            offset -= count
            continue
        take = min(remaining, count-offset)
        out.extend(unrank(symbols, k, r) for r in range(offset, offset+take))
        remaining -= take
        if remaining == 0:
            break
        offset = 0
    return out

def parse_word(word, symbols):
    # Find a valid exact segmentation using distinct supplied symbols.
    # Backtracking handles overlapping/multi-character symbols safely.
    by_prefix = {}
    for sym in symbols:
        by_prefix.setdefault(sym[0], []).append(sym)
    for key in by_prefix:
        by_prefix[key].sort(key=len, reverse=True)
    def walk(pos, used):
        if pos == len(word):
            return used
        for sym in by_prefix.get(word[pos], []):
            if sym not in used and word.startswith(sym, pos):
                answer = walk(pos+len(sym), used+(sym,))
                if answer is not None:
                    return answer
        return None
    return walk(0, tuple())

LEXICON_PATH = os.path.join(os.path.dirname(__file__), "data", "amharic_words.txt")

def load_builtin_words():
    with open(LEXICON_PATH, encoding="utf-8") as f:
        raw = [line.strip() for line in f if line.strip() and not line.lstrip().startswith("#")]
    unique = list(dict.fromkeys(raw))
    return unique, len(raw) - len(unique)

def meaningful_words(data, symbols, lo, hi):
    # Filter the built-in Amharic word list against the user's entered symbols.
    # A candidate must be segmentable into the supplied symbols, without reusing
    # any one symbol, and its symbol count must fall within the chosen length range.
    words, _ = load_builtin_words()
    matches = []
    for word in words:
        parsed = parse_word(word, symbols)
        if parsed is not None and lo <= len(parsed) <= hi:
            matches.append(word)
    return matches

@app.get("/")
def home():
    return render_template("index.html")

@app.post("/api/analyze")
def analyze():
    try:
        symbols, duplicates, lo, hi = config(request.get_json(force=True))
        counts = [{"length": k, "count": p_count(len(symbols), k)} for k in range(lo, hi+1)]
        lexicon, lexicon_duplicates = load_builtin_words()
        matched = meaningful_words({}, symbols, lo, hi)
        return jsonify(symbols=symbols, unique_count=len(symbols), duplicates_removed=duplicates,
                       counts=counts, total=sum(x["count"] for x in counts), min_length=lo, max_length=hi,
                       dictionary_words=len(lexicon), dictionary_duplicates_removed=lexicon_duplicates,
                       meaningful_count=len(matched), meaningful_duplicates_removed=lexicon_duplicates)
    except Exception as e:
        return jsonify(error=str(e)), 400

@app.post("/api/generated")
def generated():
    try:
        data = request.get_json(force=True)
        symbols, _, lo, hi = config(data)
        total = total_count(symbols, lo, hi)
        start = int(data.get("start", 0))
        limit = max(1, min(MAX_PAGE, int(data.get("limit", 100))))
        if start < 0 or start >= total:
            if total == 0 and start == 0: return jsonify(start=0, end=0, total=0, results=[], has_more=False)
            raise ValueError("Start position is outside the result set.")
        rows = page_generated(symbols, lo, hi, start, limit)
        return jsonify(start=start, end=start+len(rows), total=total, results=rows, has_more=start+len(rows)<total)
    except Exception as e:
        return jsonify(error=str(e)), 400

@app.post("/api/meaningful")
def meaningful():
    try:
        data = request.get_json(force=True)
        symbols, _, lo, hi = config(data)
        rows = meaningful_words(data, symbols, lo, hi)
        start = int(data.get("start", 0))
        limit = max(1, min(MAX_PAGE, int(data.get("limit", 100))))
        if start < 0: raise ValueError("Start cannot be negative.")
        page = rows[start:start+limit]
        return jsonify(start=start, end=start+len(page), total=len(rows), results=page,
                       has_more=start+len(page)<len(rows))
    except Exception as e:
        return jsonify(error=str(e)), 400

def make_accdb(rows, title):
    # A real .accdb requires Microsoft Access Database Engine / Access ODBC driver on Windows.
    try:
        import win32com.client
        import pyodbc
    except Exception as exc:
        raise RuntimeError("ACCDB export needs Windows with Microsoft Access Database Engine and Python packages pywin32 + pyodbc installed.") from exc
    fd, path = tempfile.mkstemp(suffix=".accdb")
    os.close(fd)
    os.unlink(path)
    catalog = win32com.client.Dispatch("ADOX.Catalog")
    catalog.Create("Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" + path + ";")
    del catalog
    conn = pyodbc.connect("DRIVER={Microsoft Access Driver (*.mdb, *.accdb)};DBQ=" + path)
    cur = conn.cursor()
    cur.execute("CREATE TABLE Combinations (ID AUTOINCREMENT PRIMARY KEY, Combination TEXT(255))")
    cur.fast_executemany = True
    cur.executemany("INSERT INTO Combinations (Combination) VALUES (?)", [(x,) for x in rows])
    conn.commit()
    conn.close()
    return path


def iter_rows(symbols, lo, hi, start=0, amount=None, chunk_size=5000):
    """Yield rows incrementally without retaining the full result set in memory."""
    total = total_count(symbols, lo, hi)
    stop = total if amount is None else min(total, start + amount)
    pos = start
    while pos < stop:
        take = min(chunk_size, stop - pos)
        yield from page_generated(symbols, lo, hi, pos, take)
        pos += take

def export_rows(kind, symbols, lo, hi):
    if kind == "meaningful":
        return meaningful_words({}, symbols, lo, hi)
    return None

def make_text_csv_stream(kind, fmt, symbols, lo, hi):
    """Stream one large TXT/CSV file with bounded memory and buffered chunks."""
    def generate():
        rows = export_rows(kind, symbols, lo, hi)
        iterator = iter(rows) if rows is not None else iter_rows(symbols, lo, hi)
        if fmt == "csv":
            header = StringIO()
            csv.writer(header).writerow(["Combination / Word"])
            yield header.getvalue().encode("utf-8-sig")
            chunk = StringIO()
            writer = csv.writer(chunk)
            count = 0
            for value in iterator:
                writer.writerow([value]); count += 1
                if count >= 2000:
                    yield chunk.getvalue().encode("utf-8")
                    chunk.seek(0); chunk.truncate(0); count = 0
            if count:
                yield chunk.getvalue().encode("utf-8")
        else:
            first = True
            chunk = []
            for value in iterator:
                chunk.append(("" if first else "\n") + value)
                first = False
                if len(chunk) >= 2000:
                    yield "".join(chunk).encode("utf-8-sig" if len(chunk) and not chunk[0].startswith("\n") else "utf-8")
                    chunk = []
            if chunk:
                yield "".join(chunk).encode("utf-8-sig" if not chunk[0].startswith("\n") else "utf-8")
    return generate()

@app.post("/api/export-all-stream")
def export_all_stream():
    data = request.form if request.form else request.get_json(force=True)
    try:
        symbols, _, lo, hi = config(data)
        kind = data.get("kind", "generated")
        fmt = str(data.get("format", "txt")).lower()
        if fmt not in ("txt", "csv"):
            raise ValueError("Single-file export supports TXT or CSV only.")
        rows = export_rows(kind, symbols, lo, hi)
        total = len(rows) if rows is not None else total_count(symbols, lo, hi)
        stem = f"{kind}_{lo}-to-{hi}_all"
        generator = make_text_csv_stream(kind, fmt, symbols, lo, hi)
        mime = "text/csv; charset=utf-8" if fmt == "csv" else "text/plain; charset=utf-8"
        return Response(stream_with_context(generator), mimetype=mime,
                        headers={"Content-Disposition": f'attachment; filename="{stem}.{fmt}"',
                                 "X-Export-Records": str(total),
                                 "Cache-Control": "no-store"})
    except Exception as e:
        return jsonify(error=str(e)), 400

@app.post("/api/export-zip")
def export_all_zip():
    data = request.form if request.form else request.get_json(force=True)
    path = None
    try:
        symbols, _, lo, hi = config(data)
        kind = data.get("kind", "generated")
        fmt = str(data.get("format", "txt")).lower()
        if fmt not in ("txt", "csv"):
            raise ValueError("ZIP batch files support TXT or CSV only.")
        batch_size = int(data.get("batch_size", 100000))
        if batch_size < 1 or batch_size > 100000:
            raise ValueError("ZIP batch size must be between 1 and 100,000.")
        rows = export_rows(kind, symbols, lo, hi)
        total = len(rows) if rows is not None else total_count(symbols, lo, hi)
        fd, path = tempfile.mkstemp(suffix=".zip")
        os.close(fd)
        stem = f"{kind}_{lo}-to-{hi}"
        with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED,
                             compresslevel=3, allowZip64=True) as archive:
            batch_count = (total + batch_size - 1) // batch_size
            for batch_index in range(batch_count):
                start = batch_index * batch_size
                end = min(total, start + batch_size)
                filename = f"{stem}_part_{batch_index+1:05d}.{fmt}"
                with archive.open(filename, "w", force_zip64=True) as member:
                    if fmt == "csv":
                        member.write(b"Combination / Word\r\n")
                    if rows is not None:
                        iterator = iter(rows[start:end])
                    else:
                        iterator = iter_rows(symbols, lo, hi, start, end-start)
                    first = True
                    buffer = []
                    for value in iterator:
                        if fmt == "txt":
                            buffer.append(("" if first else "\n") + value)
                        else:
                            buffer.append(csv_line(value) + "\r\n")
                        first = False
                        if len(buffer) >= 2000:
                            member.write("".join(buffer).encode("utf-8-sig" if fmt == "txt" and start == 0 and not buffer[0].startswith("\n") else "utf-8"))
                            buffer = []
                    if buffer:
                        member.write("".join(buffer).encode("utf-8-sig" if fmt == "txt" and start == 0 and not buffer[0].startswith("\n") else "utf-8"))
            manifest = (f"Alphabet Combination Generator\nKind: {kind}\n"
                        f"Lengths: {lo}-{hi}\nTotal records: {total}\n"
                        f"Batch size: {batch_size}\nBatch files: {batch_count}\n"
                        f"Format: {fmt.upper()}\n").encode("utf-8")
            archive.writestr("README.txt", manifest)
        response = send_file(path, mimetype="application/zip", as_attachment=True,
                             download_name=f"{stem}_ALL_BATCHES.zip", max_age=0)
        response.call_on_close(lambda: os.path.exists(path) and os.unlink(path))
        return response
    except Exception as e:
        if path and os.path.exists(path):
            os.unlink(path)
        return jsonify(error=str(e)), 400

def csv_line(value):
    stream = StringIO()
    csv.writer(stream, lineterminator="").writerow([value])
    return stream.getvalue()

@app.post("/api/export")
def export():
    data = request.get_json(force=True)
    kind = data.get("kind", "generated")
    fmt = str(data.get("format", "txt")).lower()
    try:
        symbols, _, lo, hi = config(data)
        if kind == "meaningful":
            all_rows = meaningful_words(data, symbols, lo, hi)
        else:
            all_rows = None
        total = len(all_rows) if all_rows is not None else total_count(symbols, lo, hi)
        start = 0 if data.get("export_all") else int(data.get("start", 0))
        amount = total if data.get("export_all") else int(data.get("amount", 1000))
        if start < 0 or start > total: raise ValueError("Invalid starting result.")
        if amount < 1 and total: raise ValueError("Batch size must be at least 1.")
        if amount > MAX_EXPORT: raise ValueError(f"Maximum {MAX_EXPORT:,} records per download. Export in batches.")
        amount = min(amount, total-start)
        rows = all_rows[start:start+amount] if all_rows is not None else page_generated(symbols, lo, hi, start, amount)
    except Exception as e:
        return jsonify(error=str(e)), 400

    stem = f"{kind}_{lo}-to-{hi}_{'all' if data.get('export_all') else f'{start+1}-to-{start+len(rows)}'}"
    bio = BytesIO()
    if fmt == "txt":
        bio.write("\n".join(rows).encode("utf-8-sig")); mime, ext = "text/plain; charset=utf-8", "txt"
    elif fmt == "csv":
        s = StringIO(); w = csv.writer(s); w.writerow(["Combination"]); w.writerows([[x] for x in rows])
        bio.write(s.getvalue().encode("utf-8-sig")); mime, ext = "text/csv; charset=utf-8", "csv"
    elif fmt == "docx":
        from docx import Document
        doc = Document(); doc.add_heading("Generated combinations", 0)
        doc.add_paragraph(f"{kind.title()} results, lengths {lo}–{hi}: {len(rows):,} records")
        table = doc.add_table(rows=1, cols=2); table.style = "Table Grid"
        table.rows[0].cells[0].text = "No."
        table.rows[0].cells[1].text = "Combination / Word"
        for i, value in enumerate(rows, 1):
            cells = table.add_row().cells
            cells[0].text = str(i)
            cells[1].text = value
        doc.save(bio); mime, ext = "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"
    elif fmt == "pdf":
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.lib import colors
        from xml.sax.saxutils import escape
        styles = getSampleStyleSheet()
        story = [Paragraph("Generated combinations", styles["Title"]),
                 Paragraph(f"{kind.title()} results, lengths {lo}–{hi}: {len(rows):,} records", styles["Normal"]),
                 Spacer(1, 5)]
        data_table = [["No.", "Combination / Word"]]
        data_table.extend([[str(i), Paragraph(escape(value), styles["Normal"])] for i, value in enumerate(rows, 1)])
        table = Table(data_table, colWidths=[18*mm, 155*mm], repeatRows=1)
        table.setStyle(TableStyle([("GRID", (0,0), (-1,-1), 0.35, colors.grey),
                                   ("BACKGROUND", (0,0), (-1,0), colors.whitesmoke),
                                   ("VALIGN", (0,0), (-1,-1), "TOP")]))
        story.append(table)
        SimpleDocTemplate(bio, leftMargin=15*mm, rightMargin=15*mm).build(story)
        mime, ext = "application/pdf", "pdf"
    elif fmt == "xlsx":
        from openpyxl import Workbook
        wb = Workbook(write_only=True); ws = wb.create_sheet("Combinations")
        ws.append(["Combination"])
        for x in rows: ws.append([x])
        wb.save(bio); mime, ext = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"
    elif fmt == "accdb":
        try:
            path = make_accdb(rows, stem)
            return send_file(path, mimetype="application/x-msaccess", as_attachment=True, download_name=stem+".accdb")
        except Exception as e:
            return jsonify(error=str(e)), 400
    else:
        return jsonify(error="Unsupported export format."), 400
    bio.seek(0)
    return send_file(bio, mimetype=mime, as_attachment=True, download_name=stem+"."+ext)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 10000))
    app.run(host="0.0.0.0", port=port)
