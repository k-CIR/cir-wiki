from __future__ import annotations

import csv
import json
import logging
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable
from urllib.parse import quote, urlparse


logger = logging.getLogger(__name__)


FRONT_MATTER_PATTERN = re.compile(r"\A---\s*\n(.*?)\n---\s*\n", re.DOTALL)
TITLE_PATTERN = re.compile(r"^title:\s*(.+?)\s*$", re.MULTILINE)
CANONICAL_URL_PATTERN = re.compile(r"^canonical_url:\s*(.+?)\s*$", re.MULTILINE)
HEADING_PATTERN = re.compile(r"^(#{1,6})\s+(.+?)\s*$")
TOKEN_PATTERN = re.compile(r"[0-9A-Za-zÅÄÖåäö][0-9A-Za-zÅÄÖåäö_\-]{1,}")

PATH_TOKEN_BOOST = 3.0
SUBTREE_FALLBACK_SCORE_RATIO = 2.0
SUBTREE_FALLBACK_SCORE_MARGIN = 10.0

STOPWORDS = {
    "about",
    "all",
    "also",
    "an",
    "and",
    "are",
    "att",
    "av",
    "can",
    "could",
    "den",
    "det",
    "did",
    "do",
    "does",
    "eller",
    "en",
    "ett",
    "for",
    "fran",
    "from",
    "får",
    "för",
    "ha",
    "har",
    "has",
    "have",
    "how",
    "hur",
    "i",
    "if",
    "in",
    "inte",
    "is",
    "kan",
    "med",
    "men",
    "not",
    "och",
    "of",
    "om",
    "on",
    "or",
    "som",
    "should",
    "ska",
    "skulle",
    "så",
    "that",
    "the",
    "this",
    "there",
    "to",
    "vad",
    "var",
    "vart",
    "when",
    "where",
    "which",
    "who",
    "why",
    "will",
    "with",
    "would",
}


def _normalise_whitespace(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def _extract_front_matter(text: str) -> str | None:
    match = FRONT_MATTER_PATTERN.match(text)
    return match.group(1) if match else None


def _strip_front_matter(text: str) -> str:
    return FRONT_MATTER_PATTERN.sub("", text, count=1)


def _extract_title(text: str, fallback: str) -> str:
    front_matter = _extract_front_matter(text)
    if front_matter:
        title_match = TITLE_PATTERN.search(front_matter)
        if title_match:
            return title_match.group(1).strip().strip('"')

    for line in _strip_front_matter(text).splitlines():
        if line.startswith("# "):
            return line[2:].strip()

    return fallback.replace("-", " ").replace("_", " ").strip()


def _extract_canonical_url(text: str) -> str | None:
    """Front-matter override so a page can cite as a different URL than its
    own built path. Used by files like `_ciri_*.md` that are excluded from
    the build (via `exclude_docs`) but should still cite a real, existing
    page when CIRI references their content — otherwise the citation link
    points at a page that was never built and 404s.

    Expected value is a site-relative path, e.g. `/active-projects/`
    (same shape `_path_to_url` produces), not a full absolute URL.
    """

    front_matter = _extract_front_matter(text)
    if not front_matter:
        return None

    match = CANONICAL_URL_PATTERN.search(front_matter)
    if not match:
        return None

    value = match.group(1).strip().strip('"').strip("'")
    return value or None


def _first_paragraph(text: str, max_chars: int = 220) -> str:
    """Returns the first non-empty, non-heading paragraph of Markdown text
    (front matter and leading headings skipped), normalised to one line and
    truncated to `max_chars`. Used by `discover_subtrees` to auto-generate a
    subtree description straight from a section's own index.md, instead of
    requiring a hand-written description for every subtree.
    """

    lines = _strip_front_matter(text).splitlines()
    paragraph_lines: list[str] = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            if paragraph_lines:
                break
            continue
        if HEADING_PATTERN.match(line):
            continue
        paragraph_lines.append(stripped)

    paragraph = _normalise_whitespace(" ".join(paragraph_lines))
    if not paragraph:
        return ""
    if len(paragraph) > max_chars:
        cut = paragraph.rfind(" ", 0, max_chars)
        paragraph = paragraph[: cut if cut > 0 else max_chars].rstrip() + "…"
    return paragraph


def discover_subtrees(docs_root: Path) -> list[tuple[str, str, str]]:
    """Auto-discovers (path, label, description) subtree entries straight
    from the docs/ directory structure, instead of relying on a fully
    hand-maintained list — so new, renamed, or removed sections are picked
    up automatically on the next app restart/redeploy, with no separate
    list to keep in sync (see AGENTS.md at the repo root).

    Every directory under `docs_root` that directly contains at least one
    Markdown file becomes one entry:
      - path: the directory's path relative to docs_root (POSIX-style),
        matching the shape `_path_to_url`/`subtree_filter` expect.
      - label/description: taken from that directory's own `index.md`
        (title + first paragraph) when present, else a generic fallback
        built from the directory name and the titles of the Markdown files
        directly inside it.

    Any directory (or ancestor directory) whose name starts with "_" or "."
    is skipped — this matches the repo's existing convention for
    internal/legacy/deprecated content (`_ciri_*`, `_legacy`, `_dep_*`).

    Callers (query_planner.py) may still overlay a small, optional
    hand-written description for a specific path when auto-generated text
    isn't enough to disambiguate an overlapping topic (e.g. two sections
    both mentioning "BIDS") — that is a targeted exception, not something
    this function needs to know about.

    Returns an empty list on any unexpected error, so a single malformed
    file can't prevent the app from starting; the planner then simply runs
    without subtree scoping.
    """

    subtrees: list[tuple[str, str, str]] = []
    try:
        for directory in sorted(p for p in docs_root.rglob("*") if p.is_dir()):
            relative = directory.relative_to(docs_root)
            if any(part.startswith("_") or part.startswith(".") for part in relative.parts):
                continue

            md_files = sorted(
                f for f in directory.glob("*.md")
                if not f.name.startswith("_") and not f.name.startswith(".")
            )
            if not md_files:
                continue

            path = relative.as_posix()
            index_file = directory / "index.md"

            if index_file in md_files:
                text = index_file.read_text(encoding="utf-8")
                label = _extract_title(text, directory.name)
                description = _first_paragraph(text) or f"Pages under {path}."
            else:
                label = directory.name.replace("-", " ").replace("_", " ").strip().title() or path
                sibling_titles = [
                    _extract_title(f.read_text(encoding="utf-8"), f.stem) for f in md_files[:5]
                ]
                description = f"Pages under {path}: {', '.join(sibling_titles)}."

            subtrees.append((path, label, description))
    except Exception:  # noqa: BLE001
        logger.exception("Subtree auto-discovery failed; continuing without discovered subtrees")
        return []

    return subtrees


# Docs subtrees that must stay out of CIRI's search index even though they
# are real, published wiki pages built normally by MkDocs (i.e. NOT handled
# via `exclude_docs` in mkdocs.yml, and NOT using the `_`-prefix convention
# that `discover_subtrees` already skips for query-planner routing — this is
# a separate, explicit opt-out from indexing/retrieval content specifically).
# Paths are relative to docs_root, POSIX-style (matching the shape
# `discover_subtrees`/`_path_to_url` use); a path matches an entry here if it
# equals it exactly or is nested under it. Add more entries as needed when a
# folder should keep existing on the live site but stop being retrievable by
# CIRI (e.g. superseded/legacy documentation kept only for historical links).
IGNORED_INDEX_PREFIXES = {
    "natmeg/_legacy",
}


def _is_ignored_index_path(path: Path, docs_root: Path) -> bool:
    relative = path.relative_to(docs_root).as_posix()
    return any(
        relative == prefix or relative.startswith(f"{prefix}/")
        for prefix in IGNORED_INDEX_PREFIXES
    )


def _tokenize(value: str) -> list[str]:
    normalized = value.replace("-", " ")
    return [token.lower() for token in TOKEN_PATTERN.findall(normalized)]


def _filter_index_tokens(tokens: Iterable[str]) -> list[str]:
    return [token for token in tokens if token not in STOPWORDS]


def _path_tokens(path: Path, docs_root: Path) -> set[str]:
    relative_path = path.relative_to(docs_root)
    path_parts = list(relative_path.parts[:-1])
    if relative_path.name != "index.md":
        path_parts.append(relative_path.stem)

    tokens: set[str] = set()
    for part in path_parts:
        tokens.update(_filter_index_tokens(_tokenize(part)))
    return tokens


def _normalise_subtree_prefix(prefix: str | None) -> str | None:
    if not prefix:
        return None

    cleaned = prefix.strip().strip("/")
    if not cleaned:
        return None
    return f"/{cleaned}/"


def _url_matches_subtree(url: str, prefix: str) -> bool:
    parsed = urlparse(url)
    path = parsed.path or url
    if not path.endswith("/"):
        path = f"{path}/"
    return path.startswith(prefix)


def _path_to_url(path: Path, docs_root: Path, site_base_url: str) -> str:
    relative_path = path.relative_to(docs_root)
    parts = list(relative_path.parts)

    if relative_path.name == "index.md":
        url_parts = parts[:-1]
    else:
        url_parts = [*parts[:-1], relative_path.stem]

    relative_url = "/" + "/".join(quote(part) for part in url_parts if part)
    if not relative_url.endswith("/"):
        relative_url += "/"

    if not url_parts:
        relative_url = "/"

    return f"{site_base_url}{relative_url}" if site_base_url else relative_url


def _iter_section_chunks(text: str, title: str, chunk_size: int, chunk_overlap: int) -> Iterable[tuple[str | None, str]]:
    lines = _strip_front_matter(text).splitlines()
    heading_stack: list[str] = []
    section_heading: str | None = None
    buffer: list[str] = []

    def flush_buffer() -> Iterable[tuple[str | None, str]]:
        content = _normalise_whitespace("\n".join(buffer))
        if not content:
            return []
        return _split_large_chunk(content, section_heading or title, chunk_size, chunk_overlap)

    for line in lines:
        heading_match = HEADING_PATTERN.match(line)
        if heading_match:
            for chunk in flush_buffer():
                yield chunk

            level = len(heading_match.group(1))
            heading_text = heading_match.group(2).strip()
            heading_stack[:] = heading_stack[: level - 1]
            heading_stack.append(heading_text)
            section_heading = " > ".join(heading_stack)
            buffer = [line]
            continue

        buffer.append(line)

    for chunk in flush_buffer():
        yield chunk


def _split_large_chunk(content: str, heading: str, chunk_size: int, chunk_overlap: int) -> Iterable[tuple[str, str]]:
    if len(content) <= chunk_size:
        return [(heading, content)]

    chunks: list[tuple[str, str]] = []
    start = 0
    while start < len(content):
        end = min(len(content), start + chunk_size)
        if end < len(content):
            split_at = content.rfind(" ", start, end)
            if split_at > start + 200:
                end = split_at

        piece = content[start:end].strip()
        if piece:
            chunks.append((heading, piece))

        if end >= len(content):
            break

        start = max(end - chunk_overlap, start + 1)

    return chunks


# ── Active Projects CSV → synthetic Markdown ────────────────────────────────
# researchers.csv / projects.csv (docs/active-projects/) drive the D3 graph
# on the wiki's Active Projects page but are never read by the indexer above
# (it only globs *.md). Rather than requiring a hand-maintained Markdown
# summary that drifts out of sync, these CSVs are parsed directly here and
# rendered into the same researcher/skill/project prose at index-build time
# (i.e. every app startup/redeploy), then fed through the normal
# `_iter_section_chunks` heading-chunker like any other page's content.
SKILL_COLUMNS = ["skill1", "skill2", "skill3", "skill4", "skill5"]
RESEARCHER_COLUMNS = ["researcher1", "researcher2", "researcher3", "researcher4", "researcher5"]
FACILITY_COLUMNS = ["3T", "7T", "MEG", "EEG", "PET-CT"]


def _truthy(value: str | None) -> bool:
    if not value:
        return False
    return value.strip().lower() in {"true", "1", "x", "yes", "y"}


def _read_csv_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as handle:
        return [dict(row) for row in csv.DictReader(handle)]


def _read_skill_descriptions(path: Path) -> dict[str, str]:
    """Reads docs/active-projects/skills.json — the same file
    researcher-graph.js fetches at runtime to populate skill cards in the
    graph's Skills view — and returns a lower-cased name -> description map.

    This is the only place these descriptions exist as prose (the CSVs only
    ever say *who* has a skill, not what it is), so folding them in here is
    what lets `_render_active_projects_markdown()` answer "what is X"
    questions in addition to "who knows X" ones. Returns {} if the file is
    missing or malformed rather than raising, matching `_read_csv_rows`'s
    tolerance for an absent/incomplete active-projects data set.
    """

    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        logger.exception("Failed to parse skills.json at %s", path)
        return {}

    descriptions: dict[str, str] = {}
    if not isinstance(data, list):
        return descriptions
    for entry in data:
        if not isinstance(entry, dict):
            continue
        name = str(entry.get("name") or "").strip()
        description = str(entry.get("description") or "").strip()
        if name and description:
            descriptions[name.lower()] = description
    return descriptions


def _render_active_projects_markdown(docs_root: Path) -> str | None:
    """Regenerates the researcher/skill/project directory straight from the
    live CSVs so it can never drift out of sync with the Active Projects
    graph. Returns None if neither CSV is present (e.g. in a docs tree that
    doesn't have this section), so callers can skip it cleanly.
    """

    base = docs_root / "active-projects"
    researcher_rows = _read_csv_rows(base / "researchers.csv")
    project_rows = _read_csv_rows(base / "projects.csv")
    skill_descriptions = _read_skill_descriptions(base / "skills.json")
    if not researcher_rows and not project_rows:
        return None

    researcher_skills: dict[str, list[str]] = {}
    researcher_links: dict[str, str] = {}
    researcher_projects: dict[str, list[str]] = defaultdict(list)
    # Keyed case-insensitively (lower-cased skill name), like
    # `researcher-graph.js`'s `skillKey = skillName.toLowerCase()`, so that
    # inconsistent casing across rows in researchers.csv (e.g. "Git" vs.
    # "git") groups into one skill instead of silently splitting the
    # researcher list across two near-duplicate skills. `skill_display_names`
    # records the first-seen original casing to use as the canonical label,
    # matching the graph's "first occurrence wins" labelling for the same
    # skill node.
    skill_researchers: dict[str, list[str]] = defaultdict(list)
    skill_display_names: dict[str, str] = {}

    for row in researcher_rows:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        skills = [value.strip() for value in (row.get(col, "") for col in SKILL_COLUMNS) if value and value.strip()]
        researcher_skills[name] = skills
        researcher_links[name] = (row.get("link") or "").strip()
        for skill in skills:
            skill_key = skill.lower()
            skill_display_names.setdefault(skill_key, skill)
            skill_researchers[skill_key].append(name)

    projects: list[dict[str, object]] = []
    for row in project_rows:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        project_researcher_names = [
            value.strip() for value in (row.get(col, "") for col in RESEARCHER_COLUMNS) if value and value.strip()
        ]
        for researcher_name in project_researcher_names:
            researcher_projects[researcher_name].append(name)

        projects.append(
            {
                "name": name,
                "summary": (row.get("summary") or "").strip(),
                "status": (row.get("status") or "Active").strip(),
                "researchers": project_researcher_names,
                "facilities": [col for col in FACILITY_COLUMNS if _truthy(row.get(col))],
                "link": (row.get("link") or "").strip(),
            }
        )

    lines: list[str] = ["# Researcher and skill directory", ""]

    if researcher_skills:
        lines.append("## Researchers")
        lines.append("")
        for name in sorted(researcher_skills):
            lines.append(f"### {name}")
            skills = researcher_skills.get(name) or []
            lines.append(f"Skills: {', '.join(skills) if skills else 'none listed'}.")
            assigned_projects = researcher_projects.get(name) or []
            lines.append(f"Projects: {', '.join(assigned_projects) if assigned_projects else 'none currently listed'}.")
            link = researcher_links.get(name)
            if link:
                lines.append(f"Profile: {link}")
            lines.append("")

    if skill_researchers:
        lines.append("## Skills to researchers")
        lines.append("")
        for skill_key in sorted(skill_researchers):
            skill = skill_display_names[skill_key]
            names = skill_researchers[skill_key]
            joined_names = ", ".join(names)
            lines.append(f"### {skill}")
            description = skill_descriptions.get(skill_key)
            if description:
                lines.append(f"Description: {description}")
            # Several equivalent phrasings of the same fact, on purpose: the
            # retriever below is a plain keyword/TF-IDF search with no
            # synonym handling, so a question like "who knows BIDS?" only
            # matches this chunk if the word "knows" (or "has"/"skilled")
            # literally appears somewhere in it, not just "researchers with
            # the ... skill". Repeating the names also raises their term
            # frequency, helping this chunk compete against unrelated pages
            # that happen to mention the same skill/tool name often (e.g. a
            # page documenting the BIDS data format itself).
            lines.append(
                f"Researchers who know {skill}, have the {skill} skill, or are skilled in {skill}: "
                f"{joined_names}."
            )
            for name in names:
                lines.append(f"{name} knows {skill} and has experience with {skill}.")
            lines.append("")

    if projects:
        lines.append("## Projects")
        lines.append("")
        for project in projects:
            lines.append(f"### {project['name']}")
            lines.append(f"Status: {project['status']}.")
            if project["summary"]:
                lines.append(f"Summary: {project['summary']}")
            researchers_list = project["researchers"]
            lines.append(f"Researchers: {', '.join(researchers_list) if researchers_list else 'none listed'}.")
            facilities_list = project["facilities"]
            lines.append(f"Facilities used: {', '.join(facilities_list) if facilities_list else 'none listed'}.")
            if project["link"]:
                lines.append(f"Project page: {project['link']}")
            lines.append("")

    return "\n".join(lines)


@dataclass(slots=True)
class IndexedChunk:
    title: str
    url: str
    section: str | None
    content: str
    snippet: str
    token_counts: Counter[str]
    token_set: set[str]
    path_token_set: set[str]


@dataclass(slots=True)
class SearchResult:
    score: float
    chunk: IndexedChunk


class WikiIndex:
    def __init__(self, docs_root: Path, chunks: list[IndexedChunk], *, idf: dict[str, float] | None = None) -> None:
        self.docs_root = docs_root
        self.chunks = chunks
        self._idf = idf if idf is not None else self._build_idf(chunks)

    @classmethod
    def build(cls, docs_root: Path, site_base_url: str, chunk_size: int, chunk_overlap: int) -> "WikiIndex":
        chunks: list[IndexedChunk] = []

        for path in sorted(docs_root.rglob("*.md")):
            if _is_ignored_index_path(path, docs_root):
                continue

            raw_text = path.read_text(encoding="utf-8")
            title = _extract_title(raw_text, path.stem)
            canonical_url = _extract_canonical_url(raw_text)
            if canonical_url:
                url = f"{site_base_url}{canonical_url}" if site_base_url else canonical_url
            else:
                url = _path_to_url(path, docs_root, site_base_url)
            path_token_set = _path_tokens(path, docs_root)

            for section, content in _iter_section_chunks(raw_text, title, chunk_size, chunk_overlap):
                tokens = _filter_index_tokens(_tokenize(f"{title} {section or ''} {content}"))
                if not tokens and not path_token_set:
                    continue

                snippet = _normalise_whitespace(content)[:280]
                chunks.append(
                    IndexedChunk(
                        title=title,
                        url=url,
                        section=section,
                        content=content,
                        snippet=snippet,
                        token_counts=Counter(tokens),
                        token_set=set(tokens),
                        path_token_set=path_token_set,
                    )
                )

        active_projects_markdown = _render_active_projects_markdown(docs_root)
        if active_projects_markdown:
            synthetic_title = "Active Projects"
            synthetic_url = f"{site_base_url}/active-projects/" if site_base_url else "/active-projects/"
            synthetic_path_tokens = {"active", "projects"}

            for section, content in _iter_section_chunks(
                active_projects_markdown, synthetic_title, chunk_size, chunk_overlap
            ):
                tokens = _filter_index_tokens(_tokenize(f"{synthetic_title} {section or ''} {content}"))
                if not tokens and not synthetic_path_tokens:
                    continue

                snippet = _normalise_whitespace(content)[:280]
                chunks.append(
                    IndexedChunk(
                        title=synthetic_title,
                        url=synthetic_url,
                        section=section,
                        content=content,
                        snippet=snippet,
                        token_counts=Counter(tokens),
                        token_set=set(tokens),
                        path_token_set=synthetic_path_tokens,
                    )
                )

        return cls(docs_root=docs_root, chunks=chunks)

    @staticmethod
    def _build_idf(chunks: list[IndexedChunk]) -> dict[str, float]:
        total_chunks = max(1, len(chunks))
        document_frequency: Counter[str] = Counter()
        for chunk in chunks:
            document_frequency.update(chunk.token_set)
            document_frequency.update(chunk.path_token_set)
        return {
            token: math.log((1 + total_chunks) / (1 + frequency)) + 1.0
            for token, frequency in document_frequency.items()
        }

    def search(self, query: str, limit: int) -> list[SearchResult]:
        query_tokens = _filter_index_tokens(_tokenize(query))
        if not query_tokens:
            return []

        unique_tokens = set(query_tokens)
        results: list[SearchResult] = []
        for chunk in self.chunks:
            overlap = unique_tokens & chunk.token_set
            path_overlap = unique_tokens & chunk.path_token_set
            if not overlap and not path_overlap:
                continue

            score = 0.0
            for token in overlap:
                score += self._idf.get(token, 1.0) * (1.0 + math.log(chunk.token_counts[token]))

            for token in path_overlap:
                score += self._idf.get(token, 1.0) * PATH_TOKEN_BOOST

            title_tokens = set(_filter_index_tokens(_tokenize(chunk.title)))
            section_tokens = set(_filter_index_tokens(_tokenize(chunk.section or "")))
            score += len(unique_tokens & title_tokens) * 2.0
            score += len(unique_tokens & section_tokens) * 1.0

            results.append(SearchResult(score=score, chunk=chunk))

        results.sort(key=lambda result: result.score, reverse=True)
        return results[:limit]

    def subtree_filter(self, prefix: str | None) -> "WikiIndex":
        normalised_prefix = _normalise_subtree_prefix(prefix)
        if not normalised_prefix:
            return self

        filtered_chunks = [chunk for chunk in self.chunks if _url_matches_subtree(chunk.url, normalised_prefix)]
        return WikiIndex(self.docs_root, filtered_chunks, idf=self._idf)

    def search_multi(self, queries: list[str], limit: int, subtree: str | None = None) -> list[SearchResult]:
        def run(index: WikiIndex) -> list[SearchResult]:
            merged: dict[tuple[str, str | None], SearchResult] = {}
            for query in queries:
                for result in index.search(query, limit=limit):
                    key = (result.chunk.url, result.chunk.section)
                    previous = merged.get(key)
                    if previous is None or result.score > previous.score:
                        merged[key] = result

            ranked = sorted(merged.values(), key=lambda result: result.score, reverse=True)
            return ranked[:limit]

        scoped_index = self.subtree_filter(subtree)
        results = run(scoped_index)
        if subtree:
            global_results = run(self)
            if not results:
                return global_results
            if global_results and global_results[0].score >= max(
                results[0].score * SUBTREE_FALLBACK_SCORE_RATIO,
                results[0].score + SUBTREE_FALLBACK_SCORE_MARGIN,
            ):
                return global_results
        return results

    def aggregate_by_page(self, results: list[SearchResult], page_limit: int) -> list[SearchResult]:
        page_scores: dict[str, float] = defaultdict(float)
        representatives: dict[str, SearchResult] = {}

        for result in results:
            url = result.chunk.url
            page_scores[url] += result.score
            current = representatives.get(url)
            if current is None or result.score > current.score:
                representatives[url] = result

        aggregated = [
            SearchResult(score=page_scores[url], chunk=representatives[url].chunk)
            for url in representatives
        ]
        aggregated.sort(key=lambda result: result.score, reverse=True)
        return aggregated[:page_limit]
