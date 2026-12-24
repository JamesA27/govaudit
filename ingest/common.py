"""Shared HTTP and file helpers. Standard library only, so the daily job needs no installs."""
import http.client, json, pathlib, time, urllib.error, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data"
UA = {"User-Agent": "govaudit-ingest/1.0", "Accept": "application/json, */*"}


def fetch(url, body=None, tries=3, timeout=60, extra=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = dict(UA, **({"Content-Type": "application/json"} if data else {}), **(extra or {}))
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code != 429:
                raise
            err = e
        except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException) as e:  # includes cut-off downloads
            err = e
        time.sleep(2 * (attempt + 1))
    raise err


def fetch_json(url, body=None, **kw):
    return json.loads(fetch(url, body, **kw))


def write(name, obj):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n")
