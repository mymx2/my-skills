# Read Methods Reference

## Helper Directory

Scripts ship inside the read skill: `<skill-base-dir>/scripts`. Set `READ_SCRIPT_DIR` to that directory; if `fetch.sh` is absent there, the skill install is broken — reinstall it.

## Built-in Fetcher

```bash
bash "$READ_SCRIPT_DIR/fetch.sh" "{url}"
```

The script owns extraction order and content checks: request the source site and extract locally first. On failure, inspect its structured stderr. The curl-based third-party tiers retry once (total 2 attempts) with a 2s backoff; the local extractor and DeepSeek call are single attempts. Do not add extra retries around it. Only when the user has opted into third-party extraction for a public URL, run:

```bash
bash "$READ_SCRIPT_DIR/fetch.sh" --use-proxy "{url}"
```

Do not send authenticated, internal, or otherwise sensitive URLs to third-party extraction services or reader plugins. An installed plugin is an optional reader under the same privacy boundary, not automatic permission to disclose a URL. If a reader returns JSON, extract its Markdown-bearing field before answering or saving.

## DeepSeek Search and Fetch

Needs `DEEPSEEK_API_KEY` from the DeepSeek platform, set as an environment variable (shell profile on POSIX; user or system environment on Windows). Without it the script exits 2 and sends nothing. When the key is unset, stop and give one concrete non-key next step: propose one or two revised built-in search queries, or ask for a URL or source file. Do not only say the built-in path exists or ask the user to set the key.

```bash
python3 "$READ_SCRIPT_DIR/deepseek.py" search "{query}" --count 10
python3 "$READ_SCRIPT_DIR/deepseek.py" fetch "{url}"
```

- `search` prints numbered results with URL, site, date, `authority` and `rerank_score` indices, plus a short summary. Both indices are relative to the returned set; compare them within one response rather than treating a fixed cutoff as absolute. Summaries are DeepSeek's index-time snapshot, so read the page before quoting a fact from it.
- The query is 1-128 characters and supports operators such as `site:`, `lang:` and `after:`. `--content` adds page bodies; `--json` returns the raw response.
- Each successful request is billed; failed, empty and timed-out requests are not. Plan the query set before running a batch.
- `fetch.sh --use-proxy` tries this tier after the local extractor and before defuddle when the key is set. The same privacy rule applies: only public URLs, and only after the user opts into third-party extraction.

## GitHub URLs

Prefer raw content or `gh` first:

```bash
# Raw file content (fastest)
curl -sL "https://raw.githubusercontent.com/{user}/{repo}/{branch}/{path}"

# Via gh CLI (works with private repos)
gh api repos/{user}/{repo}/contents/{path} --jq '.content' | base64 -d
```

Use the built-in fetcher only as a fallback for public GitHub pages that are not raw file views (e.g. issue threads, README renders). Keep private content on the authenticated `gh` path.

## PDF to Markdown

### Remote PDF URL

Download from the source site into a session temp directory and extract locally:

```bash
READ_PDF_DIR=$(mktemp -d)
curl -fL "{pdf_url}" -o "$READ_PDF_DIR/input.pdf"
pdftotext -layout "$READ_PDF_DIR/input.pdf" -
```

If local extraction fails, a third-party PDF reader may be used only for a public URL with user opt-in, under the same boundary as the built-in fetcher. Never treat failure as consent.

### Local PDF file

```bash
# Best quality (requires: pip install marker-pdf)
marker_single /path/to/file.pdf --output_dir "${READ_OUTPUT_DIR:-/tmp/read-output}"

# Fast, text-heavy PDFs (requires poppler: brew install poppler, apt install poppler-utils, or scoop install poppler)
pdftotext -layout /path/to/file.pdf - | sed 's/\f/\n---\n/g'

# Python fallback (requires pypdf)
python3 -c "
import pypdf, sys
r = pypdf.PdfReader(sys.argv[1])
print('\n\n'.join(p.extract_text() for p in r.pages))
" /path/to/file.pdf
```

Use `marker` when layout matters (papers, tables). Use `pdftotext` for speed.

## Feishu / Lark Document

Use `READ_SCRIPT_DIR` from [Helper Directory](#helper-directory).

Requires `requests` and Feishu app credentials:

```bash
pip install requests  # one-time setup
export FEISHU_APP_ID=your_app_id
export FEISHU_APP_SECRET=your_app_secret
python3 "$READ_SCRIPT_DIR/fetch_feishu.py" "{url}"
```

Supports: docx and wiki pages. Legacy `/docs/` pages are not supported by this script; convert them to docx first. The script returns an error for unsupported or failed pages; it does not fall back automatically. App needs `docx:document:readonly` and `wiki:wiki:readonly` permissions.
Output: YAML frontmatter (title, document_id, url) + Markdown body.

Do not tell every user to install `lark-cli` up front. Use it as the user-login fallback when the API helper fails because app credentials are missing, or when the user explicitly prefers OAuth login over `FEISHU_APP_ID` / `FEISHU_APP_SECRET`:

```bash
npm install -g @larksuite/cli  # one-time setup if lark-cli is absent
lark-cli auth login            # one-time login
lark-cli docs +fetch --doc "{url}" --format json
```

`lark-cli docs +fetch` returns structured document JSON, not final Markdown. Extract and convert the useful content before answering; do not return raw JSON.

## WeChat Public Account

Use [Built-in Fetcher](#built-in-fetcher) first, including its opt-in boundary for third-party extraction.

If extraction fails, use the built-in Playwright script to read the source page in a local browser (requires ~300 MB one-time install):

```bash
pip install playwright beautifulsoup4 lxml && playwright install chromium
python3 "$READ_SCRIPT_DIR/fetch_weixin.py" "{url}"
```

Output defaults to Markdown; pass `--json` when piping to another tool.
