# Style Explorer

Build an interactive, offline comparison page when the user explicitly asks to compare design directions or layouts side by side and pick one. Do not open one by default when merely offering variants: give the variants in text first, and build the page only for an explicit comparison request.

## Inputs

Collect candidate pages into one directory, pass several HTML files directly, or write a `manifest.json` beside them. Each candidate is one screen: the existing entry or the most different step for an existing product; the representative page for a whole-site proposal. Titles come from `<title>`, falling back to the filename.

Minimal manifest:

```json
{ "candidates": [{ "source": "a.html" }, { "source": "b.html" }] }
```

Optional candidate fields: `nativeViewport` ("WxH") for fixed canvases, `interactive: true` for operable samples, `kind: "url"` plus a local `url` for dev-server pages, `kind: "image"` plus `source` for screenshot-only candidates, `baseline: true` for the current version. A top-level `serve` object documents how to start the local server.

Candidates must share content, primary action, and audience; vary composition, information order, typographic character, color relationships, and density. Three candidates differing only by accent color are not a comparison.

## Command

```text
python3 <skill-base-dir>/scripts/build_explorer.py <dir-or-files> --output <path>.html
```

The output defaults to `style-explorer.html` beside the input. It refuses to overwrite without `--force` and refuses to write inside the skill directory. Run `--help` for the full option list; a failing command prints the reason and a `--force` hint to stderr.

## Output contract

One self-contained HTML file that opens offline: local assets are embedded, external connections are blocked by CSP, and only local dev-server origins on localhost are whitelisted. The shell offers side-by-side and single view, desktop and mobile widths, actual-size viewing, keyboard navigation, and copying a selection sentence such as "round: pick 2 Name". The shell is only a comparison frame; it is not a design reference for the candidates.

## Selection loop

Tell the user how to pick, or hand the page over. When the user replies with a selection, continue with that direction only and record it in the design notes. One explorer per round; do not rebuild it to add late candidates.

## Failure and verification

If the generator fails (missing Python, malformed manifest, unreadable input), fix the input and re-run; never hand-write a replacement explorer page. Verify each candidate renders correctly with the browser verification workflow in the browser-devtools reference before shipping the page.

**Shell font exemption.** Instrument Serif is bundled for the tool shell only; client UI typography still follows the font rules in the design-reference reference.

## Provenance

Generator scripts and HTML shell are vendored from oil-oil/oil-ui v0.33.2 under MIT (full text in `assets/LICENSE-oil-ui.txt` and inline in `build_explorer.py`; the test script carries a short MIT/copyright notice). Instrument Serif ships with its own OFL.txt; `logo.png` is a repo-owned replacement mark, not upstream's asset.
