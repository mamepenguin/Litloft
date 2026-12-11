"""Parse and compose Markdown files with YAML frontmatter.

The parser is deliberately small: PyYAML handles the frontmatter block,
everything after the closing ``---`` is body. Missing / malformed
frontmatter is not an error; ``metadata`` is ``{}`` and the caller
decides how to react — broken YAML should not block a save.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

import yaml

# Mirror ``TagUpdate`` (app/schemas.py) so extraction here yields names
# that ``replace_file_tags`` will accept without a 422 round-trip. Keep
# the regex and caps in sync with that validator.
_TAG_RE = re.compile(r"^[\w\-]+$", re.UNICODE)
_MAX_TAGS = 10
_MAX_TAG_LEN = 30

# Aliases are user-facing labels with weaker character constraints than tags
# (e.g. CJK and spaces are common). The caps are advisory — alias storage is
# a Text column, not a per-drive Tag namespace.
_MAX_ALIASES = 20
_MAX_ALIAS_LEN = 100

_MAX_ORIGIN_LEN = 32


@dataclass(frozen=True)
class ParsedMarkdown:
    metadata: dict[str, Any]
    body: str


_DELIM = "---"

_ID_RE = re.compile(r"^\d{12,17}$")


def _coerce_valid_id(value: Any) -> str | None:
    if isinstance(value, str):
        candidate = value
    elif isinstance(value, int) and not isinstance(value, bool):
        candidate = str(value)
    else:
        return None
    return candidate if _ID_RE.match(candidate) else None


def ensure_id(
    metadata: dict[str, Any],
    existing_id: str | None = None,
    now: datetime | None = None,
) -> tuple[dict[str, Any], str]:
    """Return ``(new_metadata, id_value)`` with a valid ``id:`` key.

    Collision disambiguation (3-digit ms suffix → 17 chars) is the
    caller's job.
    """
    preserved = _coerce_valid_id(metadata.get("id"))
    if preserved is not None:
        new_id = preserved
    elif (reused := _coerce_valid_id(existing_id)) is not None:
        new_id = reused
    else:
        moment = now if now is not None else datetime.now(timezone.utc)
        new_id = moment.strftime("%Y%m%d%H%M%S")

    rest = {k: v for k, v in metadata.items() if k != "id"}
    new_metadata = {"id": new_id, **rest}
    return new_metadata, new_id


def stamp_id(content: str, id_value: str) -> str | None:
    """Give the frontmatter a valid ``id`` by editing one line of ``content``.

    Returns a copy with ``id: '<id_value>'`` inserted after the opening ``---``
    line, or put in place of the existing ``id`` key's span, every other byte
    unchanged. Returns ``None`` when there is no readable block with a key, or
    when the edited block does not load as the old metadata plus that ``id`` —
    an ``id`` key the span rule cannot reach (``"id":``, a duplicate).
    """
    parsed = parse(content)
    if not parsed.metadata:
        return None

    bom_len = len(content) - len(content.lstrip("\ufeff"))
    head = content[:bom_len]
    lines = content[bom_len:].split("\n")
    close = next(i for i in range(1, len(lines)) if lines[i].strip() == _DELIM)
    keys = lines[1:close]

    id_line = f"id: '{id_value}'"
    at = next((i for i, line in enumerate(keys) if line.startswith("id:")), None)
    if at is None:
        keys.insert(0, id_line)
    else:
        end = at + 1
        while end < len(keys) and keys[end][:1] in ("", "-", " ", "\t"):
            end += 1
        # A blank line belongs to the span only when a later span line follows it.
        while end > at + 1 and not keys[end - 1].strip():
            end -= 1
        keys[at:end] = [id_line]

    edited = head + "\n".join([_DELIM, *keys, *lines[close:]])
    if parse(edited).metadata != {**parsed.metadata, "id": id_value}:
        return None
    return edited


def compose(metadata: dict[str, Any], body: str) -> str:
    """Join frontmatter and body.

    Uses ``yaml.safe_dump`` with ``sort_keys=False`` so the caller
    controls ordering (humans scan frontmatter top-down; the ``id``
    key should appear first when present).
    """
    if not metadata:
        return body
    dumped = yaml.safe_dump(
        metadata,
        sort_keys=False,
        allow_unicode=True,
        default_flow_style=False,
    ).rstrip()
    return f"{_DELIM}\n{dumped}\n{_DELIM}\n\n{body}"


def parse(content: str) -> ParsedMarkdown:
    """Split a ``.md`` string into frontmatter metadata and body.

    Returns ``ParsedMarkdown`` with ``metadata={}`` if the document has
    no frontmatter or the block is malformed (invalid YAML or an
    unclosed block). In the malformed case, the entire content is
    returned as ``body`` so downstream rendering still works.

    Callers must bound ``content`` size at their own boundary — this
    function performs no length check; an unbounded caller could trigger
    pathological ``split`` memory use or deep YAML recursion.
    """
    stripped = content.lstrip("\ufeff")
    if not stripped.startswith(_DELIM):
        return ParsedMarkdown(metadata={}, body=content)

    after_open = stripped[len(_DELIM):]
    if not after_open.startswith("\n"):
        return ParsedMarkdown(metadata={}, body=content)

    rest = after_open[1:]
    lines = rest.split("\n")
    close_idx = None
    for i, line in enumerate(lines):
        if line.strip() == _DELIM:
            close_idx = i
            break
    if close_idx is None:
        return ParsedMarkdown(metadata={}, body=content)

    raw_yaml = "\n".join(lines[:close_idx])
    body = "\n".join(lines[close_idx + 1 :])
    if body.startswith("\n"):
        body = body[1:]

    # Broad except: ``safe_load`` is known to raise ``YAMLError`` for
    # malformed input, but pathological nesting can surface as
    # ``RecursionError`` (not a YAMLError) and allocator pressure as
    # ``MemoryError``. The parse failure contract is "never crash the
    # caller" \u2014 the PUT handler relies on it to keep the write path
    # alive even when frontmatter is hostile.
    try:
        metadata = yaml.safe_load(raw_yaml) or {}
    except Exception:
        return ParsedMarkdown(metadata={}, body=content)

    if not isinstance(metadata, dict):
        return ParsedMarkdown(metadata={}, body=body)

    return ParsedMarkdown(metadata=metadata, body=body)


def has_unreadable_frontmatter(content: str) -> bool:
    """Whether ``content`` opens a frontmatter block that ``parse`` cannot read.

    ``parse`` reports a CRLF block, an unclosed block, broken YAML and a
    non-mapping block all as "no frontmatter", so composing over its result
    would stack a second block in front of the first or drop the block's text.
    """
    stripped = content.lstrip("﻿")
    first_line, sep, rest = stripped.partition("\n")
    if first_line.rstrip("\r") != _DELIM:
        return False
    if first_line != _DELIM or not sep:
        return True
    lines = rest.split("\n")
    close_idx = next((i for i, line in enumerate(lines) if line.strip() == _DELIM), None)
    if close_idx is None:
        return True
    try:
        loaded = yaml.safe_load("\n".join(lines[:close_idx]))
    except Exception:
        return True
    return loaded is not None and not isinstance(loaded, dict)


def strip(content: str) -> str:
    """Return the body of a Markdown document, discarding frontmatter."""
    return parse(content).body


def extract_valid_tags(metadata: dict[str, Any]) -> list[str]:
    """Pull a list of core-valid tag names from parsed frontmatter.

    Why silent-drop rather than raise: the caller is ``PUT /content``,
    and the write must succeed even if a user put an invalid tag in
    their frontmatter.

    Returns an empty list when the ``tags`` key is absent or not a
    list: absence of ``tags:`` in the frontmatter means ``File.tags``
    should be cleared.

    Hostile ``.md`` with a pathologically large ``tags:`` list is
    capped to ``_MAX_TAGS * 10`` entries up front so the regex loop
    can't be weaponised into a stall.
    """
    raw = metadata.get("tags") or []
    if not isinstance(raw, list):
        return []
    raw = raw[: _MAX_TAGS * 10]
    out: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, (str, int)):
            continue
        tag = str(item).strip()
        if not tag or len(tag) > _MAX_TAG_LEN:
            continue
        if not _TAG_RE.match(tag):
            continue
        key = tag.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(tag)
        if len(out) >= _MAX_TAGS:
            break
    return out


def extract_origin(content: str) -> str | None:
    """The frontmatter ``origin`` marker, stripped and capped, or ``None``.

    Only a string is a marker: a list, a mapping, a number or an empty value
    leaves none. Callers check ``has_unreadable_frontmatter`` first, because a
    block this function cannot read reports no marker at all.
    """
    raw = parse(content).metadata.get("origin")
    if not isinstance(raw, str):
        return None
    return raw.strip()[:_MAX_ORIGIN_LEN] or None


def extract_valid_aliases(metadata: dict[str, Any]) -> list[str]:
    """Sanitize frontmatter ``aliases:`` for projection to ``File.md_aliases``.

    Differences from :func:`extract_valid_tags`:

    * **Case-sensitive dedup** — aliases are user-facing display
      strings, not the per-drive Tag namespace, so preserving case
      matters for renderer output.
    * **No character regex** — aliases may contain spaces, punctuation,
      CJK, etc. We only enforce non-empty and length cap.
    * **Bool coercion is dropped** — YAML ``true``/``false`` would
      otherwise become the strings ``"True"``/``"False"`` (Python
      ``bool`` is a subclass of ``int``); aliases come from human
      typing, so silently drop non-strings.

    Returns an empty list when the key is missing, not a list, or every
    entry is invalid.
    """
    raw = metadata.get("aliases")
    if not isinstance(raw, list):
        return []
    raw = raw[: _MAX_ALIASES * 10]
    out: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, str):
            continue
        # Strip C0/C1 control chars + bidi overrides + zero-width chars.
        # Prevents homograph / RTL-spoofing aliases from ambushing the
        # resolver into matching a target that visually equals a benign one.
        cleaned = "".join(
            ch for ch in item
            if not (
                ord(ch) < 0x20
                or 0x7F <= ord(ch) <= 0x9F
                or ch in ("​", "‌", "‍", "⁠", "﻿")
                or ch in ("‪", "‫", "‬", "‭", "‮")
                or ch in ("⁦", "⁧", "⁨", "⁩")
            )
        )
        alias = cleaned.strip()
        if not alias or len(alias) > _MAX_ALIAS_LEN:
            continue
        if alias in seen:
            continue
        seen.add(alias)
        out.append(alias)
        if len(out) >= _MAX_ALIASES:
            break
    return out
