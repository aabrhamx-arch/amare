"""Neon Postgres and S3-compatible object storage adapters.

Local development keeps using the existing SQLite cache and filesystem imports
when DATABASE_URL and Neon storage credentials are not configured.
"""

from __future__ import annotations

import hashlib
import logging
import os
import tempfile
import threading
import uuid
from datetime import date


_SCHEMA_LOCK = threading.RLock()
_SCHEMA_READY = False
_S3_LOCK = threading.RLock()
_S3_CLIENT = None
_LOGGER = logging.getLogger(__name__)


def _database_url():
    return os.environ.get("DATABASE_URL", "").strip()


def postgres_enabled():
    return _database_url().lower().startswith(("postgres://", "postgresql://"))


def _connect():
    url = _database_url()
    if not url.lower().startswith(("postgres://", "postgresql://")):
        raise RuntimeError("DATABASE_URL must contain the Neon PostgreSQL connection URL.")
    try:
        import psycopg
        return psycopg.connect(url, connect_timeout=15)
    except ImportError as exc:
        raise RuntimeError("Install the psycopg[binary] package to connect to Neon PostgreSQL.") from exc


def ensure_schema():
    global _SCHEMA_READY
    if not postgres_enabled() or _SCHEMA_READY:
        return
    with _SCHEMA_LOCK:
        if _SCHEMA_READY:
            return
        with _connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS amare_gemini_classifications (
                        model TEXT NOT NULL,
                        sense TEXT NOT NULL,
                        entry_hash TEXT NOT NULL,
                        is_match BOOLEAN NOT NULL,
                        PRIMARY KEY (model, sense, entry_hash)
                    )
                """)
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS amare_gemini_daily_usage (
                        utc_day DATE PRIMARY KEY,
                        request_count INTEGER NOT NULL CHECK (request_count >= 0)
                    )
                """)
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS amare_dictionary_sources (
                        source_id TEXT PRIMARY KEY,
                        object_key TEXT NOT NULL UNIQUE,
                        filename TEXT NOT NULL,
                        language TEXT NOT NULL CHECK (language IN ('amharic', 'english')),
                        kind TEXT NOT NULL CHECK (kind IN ('dictionary', 'corpus')),
                        size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                """)
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS amare_recognized_amharic_words (
                        word TEXT PRIMARY KEY,
                        model TEXT NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                """)
        _SCHEMA_READY = True


def read_classifications(model, sense, hashes):
    if not hashes or not postgres_enabled():
        return {}
    ensure_schema()
    result = {}
    with _connect() as connection:
        with connection.cursor() as cursor:
            for offset in range(0, len(hashes), 800):
                batch = hashes[offset:offset + 800]
                cursor.execute(
                    "SELECT entry_hash, is_match FROM amare_gemini_classifications "
                    "WHERE model=%s AND sense=%s AND entry_hash = ANY(%s)",
                    (model, sense, batch),
                )
                result.update({digest: bool(is_match) for digest, is_match in cursor.fetchall()})
    return result


def write_classifications(model, sense, values):
    if not values or not postgres_enabled():
        return
    ensure_schema()
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO amare_gemini_classifications(model, sense, entry_hash, is_match) "
                "VALUES (%s, %s, %s, %s) ON CONFLICT (model, sense, entry_hash) "
                "DO UPDATE SET is_match=EXCLUDED.is_match",
                [(model, sense, digest, bool(is_match)) for digest, is_match in values.items()],
            )


def read_recognized_amharic_words_page(search="", word_length=None, starts_with="", ends_with="", start=0, limit=100):
    if not postgres_enabled():
        return 0, []
    ensure_schema()
    clauses, values = [], []
    if search:
        clauses.append("POSITION(%s IN word) > 0")
        values.append(search)
    if word_length is not None:
        clauses.append("CHAR_LENGTH(word) = %s")
        values.append(int(word_length))
    if starts_with:
        clauses.append("LEFT(word, 1) = %s")
        values.append(starts_with)
    if ends_with:
        clauses.append("RIGHT(word, 1) = %s")
        values.append(ends_with)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT COUNT(*) FROM amare_recognized_amharic_words" + where, values)
            total = int(cursor.fetchone()[0])
            cursor.execute(
                "SELECT word FROM amare_recognized_amharic_words" + where +
                " ORDER BY word OFFSET %s LIMIT %s", [*values, max(0, int(start)), max(1, int(limit))],
            )
            return total, [row[0] for row in cursor.fetchall()]


def read_recognized_amharic_words(search="", word_length=None, starts_with="", ends_with=""):
    words = []
    offset = 0
    while True:
        total, page = read_recognized_amharic_words_page(
            search, word_length, starts_with, ends_with, offset, 1000
        )
        words.extend(page)
        offset += len(page)
        if not page or offset >= total:
            return words


def write_recognized_amharic_words(words, model):
    if not words or not postgres_enabled():
        return
    ensure_schema()
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO amare_recognized_amharic_words(word, model) VALUES (%s, %s) "
                "ON CONFLICT (word) DO NOTHING",
                [(word, str(model or "unknown")) for word in dict.fromkeys(words)],
            )


def reserve_daily_request(utc_day, limit):
    if not postgres_enabled():
        return None
    ensure_schema()
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO amare_gemini_daily_usage(utc_day, request_count) VALUES (%s, 1) "
                "ON CONFLICT (utc_day) DO UPDATE SET request_count="
                "amare_gemini_daily_usage.request_count + 1 "
                "WHERE amare_gemini_daily_usage.request_count < %s RETURNING request_count",
                (date.fromisoformat(str(utc_day)), int(limit)),
            )
            row = cursor.fetchone()
            if row is None:
                raise ValueError(f"Gemini's daily request limit for this app has been reached ({limit}). Try again tomorrow.")
            return row[0]


def _storage_config():
    values = {
        "endpoint_url": os.environ.get("AWS_ENDPOINT_URL_S3", "").strip(),
        "access_key": os.environ.get("AWS_ACCESS_KEY_ID", "").strip(),
        "secret_key": os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip(),
        "region": os.environ.get("AWS_REGION", "").strip(),
        "bucket": os.environ.get("NEON_STORAGE_BUCKET", "dictionary").strip(),
    }
    supplied = [bool(values[key]) for key in ("endpoint_url", "access_key", "secret_key", "region")]
    if not any(supplied):
        return None
    if not all(supplied) or not values["bucket"]:
        raise RuntimeError("Neon object storage needs its S3 endpoint, access key ID, secret, region, and bucket configured.")
    if not postgres_enabled():
        raise RuntimeError("Set DATABASE_URL to Neon PostgreSQL before enabling Neon object storage.")
    return values


def object_storage_enabled():
    return _storage_config() is not None


def _s3_client():
    global _S3_CLIENT
    config = _storage_config()
    if config is None:
        raise RuntimeError("Neon object storage is not configured.")
    with _S3_LOCK:
        if _S3_CLIENT is None:
            try:
                import boto3
                from botocore.config import Config
            except ImportError as exc:
                raise RuntimeError("Install boto3 to connect to Neon object storage.") from exc
            _S3_CLIENT = boto3.client(
                "s3", endpoint_url=config["endpoint_url"], region_name=config["region"],
                aws_access_key_id=config["access_key"], aws_secret_access_key=config["secret_key"],
                config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
            )
        return _S3_CLIENT, config["bucket"]


def _s3_failure_summary(exc):
    """Return a safe, actionable S3 error without exposing request secrets."""
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        error = response.get("Error") or {}
        metadata = response.get("ResponseMetadata") or {}
        code = str(error.get("Code") or "").strip()
        status = metadata.get("HTTPStatusCode")
        messages = {
            "AccessDenied": "Neon denied storage access; verify the key has storage:write permission for this branch",
            "InvalidAccessKeyId": "Neon rejected the S3 access key ID",
            "SignatureDoesNotMatch": "Neon rejected the S3 secret key or request signature",
            "NoSuchBucket": "The configured Neon storage bucket was not found",
        }
        description = messages.get(code, f"Neon S3 error {code}" if code else "Neon S3 request failed")
        return f"{description} (HTTP {status})" if status else description
    return f"{type(exc).__name__} (see Render service logs for details)"


def list_dictionary_sources():
    if not postgres_enabled():
        return []
    ensure_schema()
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT source_id, object_key, filename, language, kind, size_bytes "
                "FROM amare_dictionary_sources ORDER BY created_at, source_id"
            )
            return [dict(zip(("source_id", "object_key", "filename", "language", "kind", "size_bytes"), row))
                    for row in cursor.fetchall()]


def _cached_source_path(source_id, filename):
    extension = os.path.splitext(filename)[1].lower()
    cache_dir = os.path.join(tempfile.gettempdir(), "aamre-neon-source-cache")
    os.makedirs(cache_dir, exist_ok=True)
    name = hashlib.sha256(source_id.encode("utf-8")).hexdigest() + extension
    return os.path.join(cache_dir, name)


def materialize_dictionary_source(source):
    client, bucket = _s3_client()
    path = _cached_source_path(source["source_id"], source["filename"])
    if os.path.isfile(path) and os.path.getsize(path) == int(source["size_bytes"]):
        return path
    client.download_file(bucket, source["object_key"], path)
    return path


def store_dictionary_source(source_id, filename, language, kind, file_path, size_bytes):
    if not postgres_enabled():
        raise RuntimeError("DATABASE_URL must contain the Neon PostgreSQL connection URL.")
    client, bucket = _s3_client()
    ensure_schema()
    object_key = f"user-sources/{uuid.uuid4().hex}/{filename}"
    try:
        client.upload_file(file_path, bucket, object_key)
        with _connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO amare_dictionary_sources(source_id, object_key, filename, language, kind, size_bytes) "
                    "VALUES (%s, %s, %s, %s, %s, %s)",
                    (source_id, object_key, filename, language, kind, int(size_bytes)),
                )
    except Exception as exc:
        summary = _s3_failure_summary(exc)
        _LOGGER.error("Neon dictionary upload failed: %s", summary)
        try:
            client.delete_object(Bucket=bucket, Key=object_key)
        except Exception:
            pass
        raise RuntimeError(f"The dictionary could not be saved to Neon object storage. {summary}.") from exc


def replace_dictionary_source(source_id, file_path, size_bytes):
    """Replace an imported source blob while keeping its source ID and metadata."""
    if not postgres_enabled():
        raise RuntimeError("DATABASE_URL must contain the Neon PostgreSQL connection URL.")
    client, bucket = _s3_client()
    ensure_schema()
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT object_key, filename FROM amare_dictionary_sources WHERE source_id=%s",
                (source_id,),
            )
            row = cursor.fetchone()
    if row is None:
        return False
    old_object_key, filename = row
    new_object_key = f"user-sources/{uuid.uuid4().hex}/{filename}"
    try:
        client.upload_file(file_path, bucket, new_object_key)
        with _connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE amare_dictionary_sources SET object_key=%s, size_bytes=%s WHERE source_id=%s",
                    (new_object_key, int(size_bytes), source_id),
                )
                if cursor.rowcount != 1:
                    raise RuntimeError("The imported dictionary source no longer exists.")
    except Exception as exc:
        summary = _s3_failure_summary(exc)
        _LOGGER.error("Neon dictionary edit upload failed: %s", summary)
        try:
            client.delete_object(Bucket=bucket, Key=new_object_key)
        except Exception:
            pass
        if isinstance(exc, RuntimeError):
            raise
        raise RuntimeError(f"The edited dictionary could not be saved to Neon object storage. {summary}.") from exc
    try:
        client.delete_object(Bucket=bucket, Key=old_object_key)
    except Exception:
        # The database now points to the replacement; a failed old-blob cleanup
        # should not make the successful edit appear to have failed.
        pass
    cache_path = _cached_source_path(source_id, filename)
    try:
        os.remove(cache_path)
    except FileNotFoundError:
        pass
    return True


def remove_dictionary_source(source_id):
    if not postgres_enabled():
        return False
    ensure_schema()
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT object_key, filename FROM amare_dictionary_sources WHERE source_id=%s",
                (source_id,),
            )
            row = cursor.fetchone()
    if row is None:
        return False
    object_key, filename = row
    client, bucket = _s3_client()
    client.delete_object(Bucket=bucket, Key=object_key)
    with _connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM amare_dictionary_sources WHERE source_id=%s", (source_id,))
    cache_path = _cached_source_path(source_id, filename)
    try:
        os.remove(cache_path)
    except FileNotFoundError:
        pass
    return True
