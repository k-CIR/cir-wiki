# AGENTS.md

Notes for AI agents (and humans) working on this repo. This file lives at
the repo root, **outside** `docs/` (MkDocs' `docs_dir`, no override set in
`mkdocs.yml`), so it is never built into a wiki page and is never copied by
the Ginger deploy workflow (which only copies `docs/*`). It is purely
internal documentation — keep it that way; do not move or duplicate it
under `docs/`.

## CIRI architecture, local dev, and configuration

`docs/04_ciri_chat.md` is the **user-facing** page describing CIRI (how to
use it, what it can/can't do) — it intentionally does not contain the
implementation details below. This section is the maintenance-facing
counterpart; keep it current instead of expanding the wiki page when CIRI's
internals change.

**Frontend** (plain JS/CSS, no build step, injected via `mkdocs.yml`'s
`extra_javascript`/`extra_css`):

- `docs/javascripts/ginger-chat.js` — renders the chat panel, sends
  `POST /api/chat` and `POST /api/feedback` requests, renders Markdown
  answers with `marked`, forces `target="_blank" rel="noopener noreferrer"`
  on every link inside a rendered answer, and shows the 👍/👎 feedback
  controls plus the "Contribute to the wiki" nudge when `grounded` is
  `false`. Its own built-in defaults (`enabled: isLocal`, where `isLocal`
  checks for `localhost`/`127.0.0.1`, and `apiBaseUrl: "http://127.0.0.1:8000"`
  when local) only apply when nothing overrides them.
- `docs/javascripts/ginger-config.js` — loads **before** `ginger-chat.js` in
  `mkdocs.yml` and sets `window.__GINGER_CHAT_CONFIG__` to `{ enabled: true,
  apiBaseUrl: "<the real Azure backend URL>", assistantName: "CIRI" }`.
  `ginger-chat.js` spreads this over its own defaults, so **on the live,
  deployed site CIRI is enabled for every visitor**, not just on localhost —
  the plain `isLocal` check in `ginger-chat.js` only describes behavior when
  `ginger-config.js` is absent/stale (e.g. a stripped-down local checkout).
  Don't describe CIRI as "local-dev-only" without accounting for this file.
- Other supported runtime keys read from the same `window.__GINGER_CHAT_CONFIG__`
  object: `assistantName`, `maxHistoryMessages`, `placeholder`, `welcomeMessage`.
- `docs/assets/ginger-chat.css` — panel styling.

**Backend** (FastAPI app in `ginger_chat_backend/app/`):

- `main.py` — API routes, citation→Markdown-link rewriting
  (`_cited_sources`), clarification-answer rendering, feedback logging.
- `models.py` — request/response Pydantic models.
- `llm.py` — builds the prompt from retrieved chunks and calls the answer
  model; also does the crude "grounded" heuristic (a few hardcoded
  not-grounded marker phrases checked in the lower-cased answer text).
- `query_planner.py` — intent classification + subtree/clarification
  routing (see below).
- `wiki_index.py` — indexing and retrieval (see below and earlier sections).

Endpoints: `GET /health`, `POST /api/chat`, `POST /api/feedback`, and
`GET /api/feedback/download?token=...` (returns the accumulated
`feedback.jsonl`; 503 if `GINGER_CHAT_DOWNLOAD_TOKEN` isn't set, 401 if the
token doesn't match). The `sources` list is still returned in every
`/api/chat` response payload even though `ginger-chat.js` no longer renders
a separate "Sources" UI block for it — citations are inline Markdown links
rewritten directly into the answer text instead.

**Feedback log location:** `main.py` writes to `/home/ginger/feedback.jsonl`
when `/home` exists (Azure App Service, the only path that persists across
restarts/redeploys there), otherwise to
`ginger_chat_backend/eval/feedback.jsonl` (local dev fallback). `open(...,
"a")` creates the file automatically if missing — there's nothing to
pre-create.

**Running locally:**
```bash
cd ginger_chat_backend
pip install -r requirements.txt
uvicorn app.main:app --reload   # serves on http://127.0.0.1:8000 by default
```
Then `mkdocs serve` from the repo root and open the printed local URL — the
chat button should appear automatically via `ginger-chat.js`'s `isLocal`
default (no need for `ginger-config.js` locally).

**Settings** (`ginger_chat_backend/app/config.py`, all read from
environment variables / Azure App Service settings): `GINGER_CHAT_DOCS_ROOT`,
`GINGER_CHAT_AZURE_API_KEY` (falls back to `CIR_AZURE_API`),
`GINGER_CHAT_AZURE_ENDPOINT`, `GINGER_CHAT_AZURE_API_VERSION`,
`GINGER_CHAT_AZURE_DEPLOYMENT`, `GINGER_CHAT_PLANNING_MODEL`,
`GINGER_CHAT_ALLOWED_ORIGINS`, `GINGER_CHAT_RETRIEVAL_TOP_K`,
`GINGER_CHAT_CHUNK_SIZE`, `GINGER_CHAT_CHUNK_OVERLAP`,
`GINGER_CHAT_SOURCE_CHAR_LIMIT`, `GINGER_CHAT_SITE_BASE_URL`,
`GINGER_CHAT_DOWNLOAD_TOKEN`. Separately, `ginger_chat_backend/eval/run_eval.py`
(a standalone benchmark runner, not read by the app itself) reads
`GINGER_CHAT_EVAL_BASE_URL` (or the older `ZIGGA_CHAT_EVAL_BASE_URL` name,
kept only as a fallback) to know which backend to hit, defaulting to
`http://127.0.0.1:8001`.

**Validation checklist** after changing CIRI: (1) local MkDocs pages load
the chat widget; (2) `POST /api/chat` returns answers and renders Markdown
correctly; (3) inline citation links open the expected pages in a new tab;
(4) clarification options render as links when available; (5) ungrounded
answers show the contribution nudge; (6) 👍/👎 feedback creates entries in
the feedback log at the path above; (7) the "conversations are logged"
notice stays visible in the chat footer; (8) backend and frontend syntax
checks still pass.

## CIRI-visible-but-hidden-from-wiki files (`_ciri_*.md`)

CIRI (the wiki's chat assistant, `ginger_chat_backend/`) does **not** crawl
the built site and does **not** execute JavaScript. Its deploy workflow
(`.github/workflows/deploy_ginger.yml`) copies the raw `docs/` folder
as-is into the backend, and `ginger_chat_backend/app/wiki_index.py` builds
its search index by globbing `docs_root.rglob("*.md")` — plain Markdown
files only. It never reads `.csv`, `.json`, or anything rendered
client-side by JavaScript (e.g. the Active Projects graph, see below).

To give CIRI information that has no other static-text representation on
the wiki (without publishing a real wiki page for it), add a Markdown file
anywhere under `docs/` named `_ciri_<something>.md`. This naming
convention is matched by `exclude_docs` in `mkdocs.yml`:

```yaml
exclude_docs: |
  **/_ciri_*.md
```

`exclude_docs` tells MkDocs to skip matching files entirely during
`mkdocs build` — no HTML page, no nav entry, not in the built-in search
index, unreachable by any URL on the live site. The Ginger deploy workflow
bypasses MkDocs entirely (it just copies the raw folder), so these files
still get copied and indexed by CIRI.

Write `_ciri_*.md` files as plain prose with `#`/`##`/`###` headings —
`wiki_index.py` chunks content by heading, so put the facts you want
retrievable (names, relationships, keywords) together under a heading that
would plausibly match the kind of question being asked.

### Citations must point at a real page (`canonical_url`)

Because `exclude_docs` keeps `_ciri_*.md` files out of the build, their
"natural" URL (computed from the file's own path, e.g.
`/active-projects/_ciri_researcher_skill_index/`) was never actually
published and 404s if CIRI cites it. `wiki_index.py` supports an extra,
non-standard front-matter field — `canonical_url` — to fix this: set it to
the site-relative path of a real, existing page, and CIRI will cite that
page instead of the file's own path:

```yaml
---
title: Active Projects
canonical_url: /active-projects/
---
```

Also set `title` to match that real page's title, so the citation reads
naturally to wiki visitors instead of revealing the internal filename.
`canonical_url` applies to the whole file (front matter is per-file, not
per-section), so if a `_ciri_*.md` file's content should really cite two
different real pages depending on section (e.g. a "skills" section vs. a
"projects" section), split it into two separate `_ciri_*.md` files instead
of trying to vary the citation mid-file.

The Active Projects researcher/skill/project data (see below) used to need
exactly this kind of hand-written `_ciri_*.md` file, but it's now generated
automatically straight from the CSVs instead — see the next section. Use a
real hand-written `_ciri_*.md` file for anything that *isn't* already
backed by structured data the backend can parse itself.

## CIRI ingests the Active Projects CSVs directly (no manual summary)

`ginger_chat_backend/app/wiki_index.py` has `_render_active_projects_markdown()`,
which parses `docs/active-projects/researchers.csv` and `projects.csv`
directly with Python's stdlib `csv` module and renders the same kind of
researcher/skill/project prose a hand-written `_ciri_*.md` file would
("Researchers" / "Skills to researchers" / "Projects" sections), entirely
in memory. `WikiIndex.build()` feeds that generated text through the exact
same `_iter_section_chunks` heading-chunker used for real files, tagging
every resulting chunk with `title="Active Projects"` and
`url="/active-projects/"` (same `canonical_url` idea as above, just set in
code instead of front matter, since there's no file to put front matter
in). This runs fresh on every app startup/redeploy — pulled straight from
whatever is currently in the CSVs, so **there is nothing to manually keep
in sync** for this data; don't recreate a hand-written
`_ciri_researcher_skill_index.md` alongside it, as that would just produce
duplicate/competing chunks at retrieval time.

If you change the CSV *schema* (column names, add new columns you want
CIRI to know about, rename `active-projects/`, etc.), update
`_render_active_projects_markdown()` and its `SKILL_COLUMNS` /
`RESEARCHER_COLUMNS` / `FACILITY_COLUMNS` constants to match — it does not
infer structure from the CSV headers, it expects the same fixed columns
`docs/javascripts/researcher-graph.js` does (see below).

The same function also folds in prose from `docs/active-projects/skills.json`
(read by `_read_skill_descriptions()`) under each skill's `### <skill>`
heading, so CIRI can answer "what is X" in addition to "who knows X" —
see "Keeping skill descriptions in sync" below for why that file, and not
a `_ciri_*.md` file, is the source for this prose.

### CIRI retrieval reliability: query-planner subtree routing and phrasing

CIRI's retrieval is a plain keyword/TF-IDF search (`wiki_index.py`) with no
synonym handling, gated by an LLM `QueryPlanner` (`query_planner.py`) that
first classifies intent and optionally scopes retrieval to one subtree
(roughly, one top-level section of the docs tree).

**Subtrees are auto-discovered, not hand-maintained.** `QueryPlanner.__init__`
calls `discover_subtrees(docs_root)` (in `wiki_index.py`) at app startup —
the same moment `WikiIndex.build()` reads the docs tree — which walks every
directory under `docs/`, and turns each one that directly contains at
least one Markdown file into a `(path, label, description)` entry. `label`
and `description` are pulled from that directory's own `index.md` (title +
first paragraph) when present, or a generic fallback built from the
directory name and its files' titles otherwise. Directories (or ancestors)
starting with `_` or `.` are skipped, matching the existing
`_ciri_*`/`_legacy`/`_dep_*` convention. **This means adding, renaming, or
removing a wiki section never requires touching `query_planner.py` — the
site map the planner sees is always in sync with the actual docs tree.**

This replaced an earlier fully hand-written `KNOWN_SUBTREES` list, which
had drifted stale (a `natmeg/bids` entry that didn't match any real page —
the real page is `natmeg/software/bids.md` — and a missing
`natmeg/data-acquisition` entry that auto-discovery now correctly picks
up) and was the direct cause of unreliable answers to "who knows BIDS?".
Two things that fix addressed, worth remembering since they can resurface
in a different shape:

1. **Ambiguous/overlapping topics still need a human-written hint.**
   Auto-generated descriptions come from a section's *own* content, so
   they can't know that a *different, unrelated* section uses the same
   term differently — e.g. several NatMEG/MRC/SPICE pages discuss "BIDS"
   as a data format, which is a different question from "who has BIDS as
   a personal skill" (`active-projects`). For exactly this situation,
   `query_planner.py` has a small, optional `SUBTREE_DESCRIPTION_OVERRIDES`
   dict keyed by subtree path — a value there replaces the auto-generated
   description for that one path. Keep this dict tiny and only add to it
   when two real sections genuinely share ambiguous terminology; don't use
   it as a general-purpose description editor (that defeats the point of
   auto-discovery).
2. **Literal keyword dependence.** Since there's no synonym expansion,
   `_render_active_projects_markdown()` deliberately restates each skill's
   researcher list using several literal phrasings ("who know X", "have the
   X skill", "skilled in X", "knows X", "has experience with X") rather
   than one fixed sentence — a query only matches a chunk if its words
   literally appear there. If CIRI still misses an obvious phrasing,
   check first whether the actual query words appear anywhere in the
   relevant chunk's generated text before assuming it's a planner issue.

A third, related failure mode: when the planner picks `intent: "clarify"`,
`clarification_options` used to be freeform LLM-generated "human-readable
labels" matched against a *separate*, hand-maintained `known_routes` dict
in `main.py` (`_clarification_option_url`) — two independently-drifting
path tables for the same data, and that dict's URLs were also missing the
`site_base_url` prefix entirely, so even a successful match 404'd in
production. Fixed by making the discovered subtree table the single
source of truth: the planner is instructed to return
`clarification_options` as the *paths themselves* (not invented text),
`query_planner.py` validates them against `self.known_subtree_set` (same
validation `subtree` already got), and `main.py` derives both the display
label and the URL (correctly prefixed with `site_base_url`) from the
issuing `QueryPlanner` instance's `known_subtree_labels` plus the path
directly — no separate table to keep in sync. If clarification links ever
404 or show raw paths again, this is the first place to check.

**Debugging tip:** `QueryPlanner.__init__` logs `"Query planner discovered
N subtrees from docs/"` at startup (and logs a full exception, falling
back to zero subtrees, if discovery fails for any reason) — check the app
logs there first if subtree-scoped retrieval seems off after a docs/
reorganization.

## Excluding a real, published folder from CIRI's search index

`ginger_chat_backend/app/wiki_index.py`'s `WikiIndex.build()` globs
`docs_root.rglob("*.md")` directly — every Markdown file under `docs/`
becomes retrievable content by default, regardless of `mkdocs.yml`'s
`exclude_docs` (which only controls the MkDocs build output, not what
Ginger's backend indexes) and regardless of the `_`-prefix convention
(which only affects `discover_subtrees`'s query-planner routing, not
indexing — see above).

To keep a folder as a normal, published wiki page/section (built by
MkDocs, present in `nav`, reachable by URL) while stopping CIRI from
retrieving its content, add its path to `IGNORED_INDEX_PREFIXES` in
`wiki_index.py` (relative to `docs_root`, POSIX-style, e.g.
`"natmeg/_legacy"`). `WikiIndex.build()` skips any `.md` file whose path
equals or is nested under an entry there, before chunking/tokenizing it —
nothing else needs to change; no `exclude_docs` entry, no nav change, no
`query_planner.py` change. This is currently used for
`docs/natmeg/_legacy/` (superseded NatMEG documentation kept only for
historical/in-page links, not meant to surface in chat answers).

## Switching the chat/planning model

`GINGER_CHAT_AZURE_DEPLOYMENT` (answer generation, `llm.py`) and
`GINGER_CHAT_PLANNING_MODEL` (query planner, `query_planner.py`) are Azure
App Service application settings, not anything in this repo — set them in
the Portal under the `cir-ginger-backend` app's Configuration. The
hardcoded fallback defaults in `config.py` should still be kept in sync
with whatever model is actually in use, since those are what a fresh
deploy or local run falls back to if the app settings aren't set.

**Reasoning models reject non-default sampling parameters.** Both chat
completion calls used to always send `temperature`/`top_p` explicitly
(0.0–0.2 and 1.0). Switching to a reasoning-style model (e.g. `gpt-6-luna`)
surfaced `400 Unsupported value: 'temperature' does not support 0.2 with
this model. Only the default (1) value is supported.` — so both calls now
omit `temperature`/`top_p` entirely rather than pinning them. If a future
model swap reintroduces this error (or a similar one for another
parameter), the fix is the same: stop passing that parameter rather than
trying to find a value the new model accepts.

## Updating the Active Projects graph

The graph on `docs/active-projects/index.md` is rendered client-side by
`docs/javascripts/researcher-graph.js` (D3, no build step) directly from
two CSVs, so non-technical editors can update it without touching code:

- **`docs/active-projects/researchers.csv`** — columns `name, link,
  skill1, skill2, skill3, skill4, skill5` (max 5 skills per researcher).
  `link` should be a contact/profile URL; leave blank if unknown (renders
  as plain, non-clickable text instead of a link).
- **`docs/active-projects/projects.csv`** — columns `name, summary, status,
  researcher1..researcher5` (max 5 researchers per project), `3T, 7T, MEG,
  EEG, PET-CT` (binary facility flags), `link` (optional project page URL).
  Facility flags accept `TRUE`/`FALSE`, `x`/blank, `yes`/`no`, or `1`/`0` —
  whatever's easiest in a spreadsheet tool.
- Each `researcherN` value in `projects.csv` must match a `name` in
  `researchers.csv` **case-insensitively** (exact string otherwise). A
  mismatch logs a console warning naming the project and the unmatched
  researcher, and that edge is simply skipped.
- `summary` supports basic `[link text](https://...)` Markdown-style links
  (parsed by `linkifyText()` in the JS); other text is rendered literally.

### Manually arranging node start positions

The force simulation (re-)settles the layout on every load, but a node can
be given a specific starting position instead of the automatic ring (hubs)
/ d3 default spiral (researchers) placement — e.g. after adding a new
project, to put it somewhere sensible relative to its collaborators instead
of wherever the algorithm happens to drop it. Likewise, the graph's initial
zoom/pan can be tuned instead of left at its hand-tuned default.

**All of this tuning lives in one small, separate config file:
`docs/javascripts/researcher-graph-layout.js`.** It sets
`window.__RESEARCHER_GRAPH_LAYOUT__` and is loaded *before*
`researcher-graph.js` in `mkdocs.yml`'s `extra_javascript` — the same
"config file loads first and sets a `window` global, the main script reads
it" pattern `javascripts/ginger-config.js` already uses ahead of
`javascripts/ginger-chat.js`. **This is the only file to edit after a
layout pass — nothing in `researcher-graph.js` itself needs to change.**
`researcher-graph.js` reads `window.__RESEARCHER_GRAPH_LAYOUT__` with a
`|| {}` fallback, so a missing/not-yet-loaded config file degrades
gracefully to plain ring/spiral placement and the default zoom, rather than
breaking the graph.

That config object has four properties, all keyed by node label (not id)
where relevant:

- `nudges` — a small `{ dx, dy }` touch-up on top of the automatic ring
  placement, hub nodes (projects/skills) only. Use this for minor
  adjustments to an already-reasonable ring position. Does **not** freeze
  the node — the force simulation fully takes over from that starting
  point, same as any node without a nudge.
- `lockedPositions` — a full `{ dx, dy }` offset from canvas centre, for
  *any* node (researcher, project, or skill), that **permanently fixes**
  the node there (`n.fx`/`n.fy`, not just `n.x`/`n.y` — d3-force then never
  moves it via simulated forces). This reproduces exactly what
  dropping/pinning a node in the layout-editor tool shows. A site visitor
  can still drag a locked node away themselves in their own view — the
  existing drag handler releases `fx`/`fy` on drag end for every node
  regardless of how it got its position.

  An earlier version of this mechanism only set `n.x`/`n.y` (a starting
  point the simulation was then free to drag elsewhere, like `nudges`
  above) — that mismatch between "the tool pins permanently" and "the page
  only seeds a starting point" was the direct cause of a manually arranged
  layout visually not matching what the tool showed after export. If
  `lockedPositions` nodes ever visibly drift away from their configured
  `dx`/`dy` again, check that `applyLockedStartPosition()` in
  `researcher-graph.js` still sets `fx`/`fy`, not just `x`/`y`.
- `zoomScale` — initial zoom level (`1` = 100%).
- `zoomPan` — an optional `{ dx, dy }` pixel pan on top of that scale.

Don't hand-guess `lockedPositions`/`zoomScale`/`zoomPan` values. Instead use
`tools/active-projects-graph-layout-editor.html` (a standalone dev tool, not
part of the built site or referenced by `mkdocs.yml`) — open it directly in
a browser (no server needed). **Every node type is draggable, researchers
included** — the drag/pin handlers aren't hub-type-specific, so there is no
separate step needed to make researcher nodes arrangeable. Drag any node to
arrange it; dropping it pins it in place (amber outline); double-click a
pinned node to release it back to the simulation. The tool also has its
own zoom/pan (scroll to zoom, drag the empty background to pan — same
`d3.zoom()` mechanism as the live graph) and tracks whatever view you leave
it at. Click "Export locked positions" to get a ready-to-paste snippet
(each pinned-node entry commented with its node type for readability)
covering whichever nodes are currently pinned, plus the zoom/pan you left
the view at — paste it directly over the matching `lockedPositions` /
`zoomScale` / `zoomPan` properties in `researcher-graph-layout.js`.

**The export is the *entire* file content, not a fragment to splice in by
hand — replace `researcher-graph-layout.js`'s whole contents with it, don't
try to merge it into the existing file.** This is deliberate: an earlier
version only exported `lockedPositions`/`zoomScale`/`zoomPan` for manual
splicing, which turned out error-prone in practice (pasting the fragment in
twice without fully removing the old one, a misplaced brace, etc. all
produce a `researcher-graph-layout.js` that throws a `SyntaxError` on load
— and since `window.__RESEARCHER_GRAPH_LAYOUT__` then never gets assigned
at all, the graph silently falls back to empty defaults, which looks
exactly like "the page isn't respecting the config" with no obvious error
on the page itself). If that ever happens again: open the browser's dev
console on the live page first — a syntax error in this file logs there
immediately and is the fastest way to confirm this is what's wrong.

**Canvas width affects the result, so get it right before exporting.** The
live graph sizes itself to its `.researcher-graph-wrapper` element's actual
rendered width (`wrapper.clientWidth` in `researcher-graph.js`'s `init()`)
— that's responsive, not a fixed number, and `dx`/`dy` are offsets from
*that* width's centre. The tool mirrors this: it defaults to whatever
horizontal space is available in your own browser window (not a hardcoded
guess), so resizing the browser window to roughly match the live page gets
close. For an exact match, measure `.researcher-graph-wrapper`'s real
rendered width on the live `mkdocs serve` page (e.g. via browser dev
tools), type it into the tool's "Canvas width" field, and click "Apply
width" (this round-trips through a `?w=<px>` URL query param + reload, so
the simulation restarts cleanly at that width) before arranging nodes and
exporting.

The tool reads `docs/active-projects/researchers.csv`, `projects.csv`, and
(optionally) `docs/javascripts/researcher-graph-layout.js` directly via a
native file picker + `FileReader` — pick them from your checkout in the
"Load the current data" step before clicking "Build graph". There is no
bundled/hardcoded snapshot of that data in the tool to go stale. An earlier
version did inline a hand-copied snapshot of the two CSVs, which
(unsurprisingly) silently went stale the first time a project/researcher
was added without also remembering to re-paste it there — a file picker is
what actually fixes this, rather than just another reminder to keep two
copies in sync by hand. `fetch("file://...")` would have been blocked by
most browsers' CORS rules for a plain local file, which is why it's a
picker (a user-driven file read) and not a `fetch()` call; this works the
same whether the tool is opened directly (`file://`) or through a local
server. The optional `researcher-graph-layout.js` pick works the same way,
and for that one specifically the tool actually *executes* the picked
file's own code (it's trusted, since it's the same file you'd otherwise
paste by hand) to populate `nudges`/`lockedPositions`/`zoomScale`/`zoomPan`,
so a layout pass starts from whatever is already locked in rather than
from scratch — skip that pick to start from empty/neutral defaults
instead, same fallback `researcher-graph.js` itself uses when the config
file is missing.

### Projects view vs. Skills view

The graph has a **Projects / Skills** segmented toggle above it
(`#graph-view-toggle` in `index.md`) that switches which hub node type is
shown, instead of layering skill nodes on top of projects (that used to
make the combined graph hard to read — see git history on this file for
the old "Show skills" checkbox design if you need it).

- **Projects view** (default): researcher + project nodes/links, same
  behaviour as before. A researcher not referenced by **any** project (an
  "orphan") is hidden from the graph entirely, not just dimmed.
- **Skills view**: researcher + skill nodes/links instead — one skill node
  per distinct value across `researchers.csv`'s `skill1`-`skill5` columns,
  connected to every researcher who lists it. Project nodes are not shown
  at all here. A researcher with **no** skills listed is hidden entirely
  in this view (independently of whether they're hidden/shown in the
  Projects view — the two orphan rules are evaluated separately in
  `buildGraphData()`/`render()` in `researcher-graph.js`).
- Switching views also swaps the legend dots (`#legend-projects` /
  `#legend-skill`) and hides the modality filter chips (which only apply
  to projects) via `updateViewChrome()`.
- Clicking a researcher's skill chip inside a project card (or the
  fullscreen popup) switches to the Skills view and highlights that skill
  node (`jumpToSkill()`), the same as the `?skill=<name>` URL query
  parameter deep-link does on page load.
- Hub nodes (project or skill, whichever view is active) keep their own
  object identity and force-simulation position across view switches —
  only placed on the initial ring once per hub type (`placeHubNodesOnRing()`)
  — so toggling back and forth doesn't reshuffle a layout already settled.

### Keeping skill descriptions in sync

Skill *cards* (the list below the graph in the Skills view, and the
fullscreen popup) are driven by the same `skill1`-`skill5` columns as the
graph itself — add a skill to `researchers.csv` and it gets a node and a
card automatically, no separate page to maintain. Prose descriptions for
those cards come from **`docs/active-projects/skills.json`**: a JSON array
of `{ "name": ..., "description": ... }` objects, matched to a graph skill
node case-insensitively by name. `description` supports the same basic
`[link text](https://...)` Markdown-style links as project summaries
(parsed by the same `linkifyText()` in the JS).

- A skill used in `researchers.csv` with no matching entry in
  `skills.json` still gets a node and a card, just with a placeholder
  "No description yet." body — add an entry there to fill it in, rather
  than inventing details.
- `skills.json` is fetched client-side exactly like the two CSVs (same
  `fetch("./skills.json")` pattern in `researcher-graph.js`); a missing or
  malformed file degrades gracefully to placeholder descriptions rather
  than breaking the graph.
- `ginger_chat_backend/app/wiki_index.py`'s `_read_skill_descriptions()`
  also reads this same file server-side, so CIRI can describe a skill (not
  just say who has it) — see "CIRI ingests the Active Projects CSVs
  directly" above. Keep this file as the single place skill prose lives;
  don't duplicate it into a hand-written `_ciri_*.md` file too, for the
  same "don't produce duplicate/competing chunks" reason that section
  gives for the researcher/project data.

There used to be a hand-written `docs/active-projects/01_skills.md` page
(one collapsible `??? info skill-card "Name"` block per skill, with a
"View in graph" link back to `index.md?skill=...`) that served this same
purpose as a real wiki page. It was removed once the graph's own Skills
view could show the same cards in place of the project list, so its
content lives in `skills.json` now; there's no separate Skills page left
in `mkdocs.yml`'s nav to keep in sync with the CSVs' skills.
