"""Shared HTTP and file helpers. Standard library only, so the daily job needs no installs."""
import html, http.client, io, json, pathlib, re, time, urllib.error, urllib.parse, urllib.request, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data"
UA = {"User-Agent": "data-ingest/1.0", "Accept": "application/json, */*"}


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


def xlsx(data):
    """First sheet of a workbook as rows of cell values. Empty cells are left out."""
    z = zipfile.ZipFile(io.BytesIO(data))
    text = lambda x: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", x))).strip()
    strings = [text(x) for x in re.findall(r"<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode(), re.S)]
    cells = r'<c r="[A-Z]+\d+"([^>]*)>(?:<f>.*?</f>)?<v>(.*?)</v>'
    return [[strings[int(v)] if 't="s"' in a else v for a, v in re.findall(cells, r, re.S)] for r in re.findall(r"<row [^>]*>(.*?)</row>", z.read("xl/worksheets/sheet1.xml").decode(), re.S)]


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower().replace("'", "")).strip("-")
