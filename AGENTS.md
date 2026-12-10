# AGENTS.md

Notes for AI agents (and humans) working on this repo. This file lives at
the repo root, **outside** `docs/` (MkDocs' `docs_dir`, no override set in
`mkdocs.yml`), so it is never built into a wiki page and is never copied by
the Ginger deploy workflow (which only copies `docs/*`). It is purely
internal documentation — keep it that way; do not move or duplicate it
under `docs/`.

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
- A researcher not referenced by **any** project (an "orphan") is hidden
  from the graph entirely, not just dimmed.
- `summary` supports basic `[link text](https://...)` Markdown-style links
  (parsed by `linkifyText()` in the JS); other text is rendered literally.
- Skills are optional. When present, they:
  1. Power the "Show skills" toggle on the graph (adds skill nodes,
     shared across researchers who list the same skill name, arranged on
     an outer ring to reduce edge crossing).
  2. Show as clickable chips after each researcher's name in a project
     card's "Researchers:" list, each linking to
     `active-projects/01_skills.md#<skill name>`.

### Keeping the Skills page in sync

`docs/active-projects/01_skills.md` should have one collapsible card per
distinct skill named anywhere in `researchers.csv`'s `skill1`-`skill5`
columns, **in alphabetical order**:

```
??? info skill-card "Skill Name"
    Description text. <a class="skill-graph-button" href="../?skill=Skill%20Name"><span class="skill-graph-button__icon" aria-hidden="true"></span>View in graph</a>
```

- The skill-chip links above match cards by slugifying the `<summary>`
  text (see `docs/javascripts/skills-page.js`), so the title in quotes
  must match the skill name used in the CSV (case/spacing-insensitive).
- URL-encode the skill name in the `?skill=` query string if it contains
  spaces or other special characters (e.g. `Clinical%20research`).
- If you don't have real content yet for a new skill, use a clearly
  labelled placeholder (see existing entries) rather than inventing
  details.

### Directory-URL gotcha

`use_directory_urls` is on (MkDocs default): `index.md` files build to
their directory's own `index.html` (no subfolder), while any other `.md`
file (e.g. `01_skills.md`) builds into its own subdirectory
(`active-projects/01_skills/index.html`). This means relative links
between `active-projects/index.md` and `active-projects/01_skills.md` are
**not** simply `01_skills.md` / `index.md` — from the Skills page back to
the graph it's `../?skill=...`, and from the graph forward to the Skills
page it's `01_skills/#...`. Getting this wrong is a common source of
silent 404s on internal links with query strings or hashes, since MkDocs'
automatic `.md`-link rewriting only rewrites hrefs that literally end in
`.md` (a query string or hash after it defeats that check). When in doubt,
check `site/` (or a fresh `mkdocs build`) for the actual built path rather
than assuming.

### Remember to update the Skills page too

`researchers.csv` / `projects.csv` drive both the interactive graph and
(via `_render_active_projects_markdown()`, see above) CIRI's answers
automatically — but `docs/active-projects/01_skills.md` is still a
hand-written page, since it carries real descriptive prose per skill that
isn't in the CSV. After adding/removing a skill in `researchers.csv`, add
or remove its matching `skill-card` entry there too.
