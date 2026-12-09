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

**Existing example:** `docs/active-projects/_ciri_researcher_skill_index.md`
restates the researcher ↔ skill ↔ project relationships from
`researchers.csv` / `projects.csv` as plain text (grouped by researcher, by
skill, and by project), so questions like "who knows BIDS?" are answerable.
It is **hand-written, not auto-generated** — update it whenever
`researchers.csv` or `projects.csv` change, or answers will drift out of
date. If this becomes a maintenance burden, consider writing a small
script to regenerate it from the CSVs (there is currently no build step
that does this automatically).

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

### Remember to update both representations

`researchers.csv` / `projects.csv` drive the interactive graph, but they
are invisible to CIRI (see above) and to anyone reading Markdown source
directly. After changing the CSVs, also update:

1. `docs/active-projects/01_skills.md` — add/remove skill cards to match.
2. `docs/active-projects/_ciri_researcher_skill_index.md` — update the
   plain-text researcher/skill/project summary so CIRI's answers stay
   accurate.
