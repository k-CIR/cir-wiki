from __future__ import annotations

import json
import logging
from dataclasses import dataclass

from openai import OpenAI

from .config import Settings
from .models import ChatMessage
from .wiki_index import discover_subtrees


logger = logging.getLogger(__name__)

# Small, optional overlay: a hand-written description here replaces the
# auto-discovered one (see discover_subtrees in wiki_index.py) for exactly
# that subtree path. Use this only for genuinely ambiguous topics where a
# section's own content can't be expected to disambiguate itself — e.g.
# several unrelated sections mention "BIDS", so the ones below spell out
# which meaning of "BIDS" they are, which auto-generated text (pulled only
# from that section's own index.md) wouldn't know to do. Everything else is
# left to auto-discovery on purpose: the goal is that adding/renaming/
# removing a wiki section never requires touching this file.
SUBTREE_DESCRIPTION_OVERRIDES: dict[str, str] = {
    "active-projects": (
        "Ongoing research projects, the researchers on them, and researchers' specific "
        "skills/tools (e.g. BIDS, MNE, PETPrep, git). Use for \"who knows/has skill X\", "
        "\"who works on project Y\", \"what projects use Z\" — not for how a tool or format "
        "itself works."
    ),
    "natmeg/software/bids": (
        "What the BIDS data format/standard is and how to convert MEG and EEG from NatMEG data to it — not "
        "who has BIDS as a personal skill."
    ),
}

KNOWN_INTENTS = {"procedural", "inventory", "definition", "troubleshooting", "comparison", "clarify"}

PLANNER_SYSTEM_PROMPT_TEMPLATE = """You are a query planner for the CIR wiki assistant.

Your job is to classify the user's information need and produce a compact JSON retrieval plan.

Known site map subtrees:
{site_map}

Intent definitions:
- procedural: the user wants steps or instructions. Example: "How do I connect to SPICE?"
- inventory: the user wants a list of available equipment, software, pages, or options. Example: "What equipment is available on NatMEG?"
- definition: the user wants a direct explanation of a concept. Example: "What is OPM?"
- troubleshooting: the user describes an error, symptom, or failure. Example: "Why is my VNC screen black?"
- comparison: the user wants differences, pros/cons, or a structured comparison. Example: "What are the differences between SQUID and OPM acquisition?"
- clarify: the user is too broad or ambiguous and should choose a category first. Example: "What equipment is available on NatMEG?" when multiple equipment categories are plausible.

Rules:
- Output exactly one JSON object.
- Never invent subtree paths not present in the site map.
- Set subtree to null when unsure.
- Prefer the most specific matching subtree from the site map.
- For expanded_queries, output 2 to 4 short lexical queries, not full sentences.
- Use clarification_options only when intent is clarify.
- When intent is clarify, populate clarification_options with 3 to 6 subtree
  PATHS exactly as they appear in the site map above (e.g. "natmeg/equipment"),
  never invented free-text labels — the backend looks up the display name and
  URL for each path itself, so an unrecognised string will be silently dropped
  and never shown to the user.
- Prefer inventory for broad list requests when a useful subtree is clear. Prefer clarify only when the user should choose between multiple real categories.

Output schema:
{{
  "intent": "procedural | inventory | definition | troubleshooting | comparison | clarify",
  "facility": "string or null",
  "subtree": "known subtree string or null",
  "expanded_queries": ["short query", "short query"],
  "top_k_override": "integer or null",
  "clarification_options": ["known subtree path", "known subtree path"]
}}
"""


@dataclass(slots=True)
class QueryPlan:
    intent: str
    facility: str | None
    subtree: str | None
    expanded_queries: list[str]
    top_k_override: int | None
    clarification_options: list[str]


def _fallback_plan(question: str) -> QueryPlan:
    return QueryPlan(
        intent="definition",
        facility=None,
        subtree=None,
        expanded_queries=[question],
        top_k_override=None,
        clarification_options=[],
    )


def _history_for_planner(question: str, history: list[ChatMessage]) -> list[ChatMessage]:
    trimmed = list(history)
    while trimmed and trimmed[-1].role == "user" and trimmed[-1].content.strip() == question.strip():
        trimmed.pop()
    return trimmed[-4:]


class QueryPlanner:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client = None
        if settings.azure_api_key:
            self._client = OpenAI(
                api_key=settings.azure_api_key,
                base_url=settings.azure_endpoint
            )

        # Subtrees are discovered fresh from the docs/ tree at startup
        # (same moment WikiIndex.build() reads it) rather than hard-coded,
        # so adding/renaming/removing a wiki section never requires editing
        # this file — see discover_subtrees() in wiki_index.py and
        # SUBTREE_DESCRIPTION_OVERRIDES above for the one supported
        # exception (hand-written disambiguation text for a specific path).
        discovered = discover_subtrees(settings.docs_root)
        self._known_subtrees: list[tuple[str, str, str]] = [
            (path, label, SUBTREE_DESCRIPTION_OVERRIDES.get(path, description))
            for path, label, description in discovered
        ]
        self.known_subtree_set: set[str] = {path for path, _, _ in self._known_subtrees}
        self.known_subtree_labels: dict[str, str] = {path: label for path, label, _ in self._known_subtrees}
        site_map = "\n".join(f"- {path}: {description}" for path, _, description in self._known_subtrees)
        self._system_prompt = PLANNER_SYSTEM_PROMPT_TEMPLATE.format(site_map=site_map)

        logger.info("Query planner discovered %d subtrees from docs/", len(self._known_subtrees))

    @property
    def is_configured(self) -> bool:
        return self._client is not None

    def plan(self, question: str, history: list[ChatMessage]) -> QueryPlan:
        if not self._client:
            return _fallback_plan(question)

        messages = [{"role": "system", "content": self._system_prompt}]
        for message in _history_for_planner(question, history):
            messages.append({"role": message.role, "content": message.content})
        messages.append(
            {
                "role": "user",
                "content": f"Question: {question}\n\nReturn only the JSON object.",
            }
        )

        try:
            response = self._client.chat.completions.create(
                model=self._settings.planning_model,
                messages=messages,
                max_completion_tokens=500,
                # gpt-6-luna is a reasoning model and rejects any non-default
                # temperature/top_p (only the default value of 1 is
                # accepted) — omit both rather than pin them to values this
                # model refuses. Determinism for this JSON-output step now
                # relies on response_format + the prompt alone.
                response_format={"type": "json_object"},
            )
            content = (response.choices[0].message.content or "").strip()
            payload = json.loads(content)
        except Exception:  # noqa: BLE001
            logger.exception("Query planner failed")
            return _fallback_plan(question)

        try:
            intent = payload["intent"] if payload["intent"] in KNOWN_INTENTS else "definition"
            facility = payload.get("facility")
            if facility is not None and not isinstance(facility, str):
                facility = None

            subtree = payload.get("subtree")
            if subtree not in self.known_subtree_set:
                subtree = None

            expanded_queries = [query.strip() for query in payload["expanded_queries"] if isinstance(query, str) and query.strip()]
            if not expanded_queries:
                expanded_queries = [question]

            top_k_override = payload.get("top_k_override")
            if not isinstance(top_k_override, int) or top_k_override < 1:
                top_k_override = None

            # Must be real subtree paths (validated the same way `subtree`
            # is above), not free-text labels — main.py derives the display
            # label and URL for each from known_subtree_labels, so anything
            # not in known_subtree_set would otherwise render as a dead link
            # or get silently skipped downstream.
            clarification_options = [
                option.strip()
                for option in payload.get("clarification_options", [])
                if isinstance(option, str) and option.strip() in self.known_subtree_set
            ]

            return QueryPlan(
                intent=intent,
                facility=facility,
                subtree=subtree,
                expanded_queries=expanded_queries[:4],
                top_k_override=top_k_override,
                clarification_options=clarification_options[:6],
            )
        except Exception:  # noqa: BLE001
            logger.exception("Invalid planner response payload")
            return _fallback_plan(question)
