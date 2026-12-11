"""SPEC-CORE-204: core's reading of the shared tag-edit table.

The browser edits a note's ``tags:`` span in text. Core projects ``File.tags``
from the same file, so every expected output in the table must read, through
core's parser, as the edit intended, and every refusal the table attributes to
an unreadable block or a non-list ``tags:`` must be one core sees too.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.services.frontmatter import (
    extract_valid_tags,
    has_unreadable_frontmatter,
    parse,
)

_CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "tag_edit_cases.json").read_text(encoding="utf-8")
)

_EDITED = [c for c in _CASES if "refused" not in c]
_REFUSED = [c for c in _CASES if "refused" in c]


def _tags_of(metadata: dict) -> list:
    value = metadata.get("tags")
    if value is None or value == "":
        return []
    return value


def _without_tags(metadata: dict) -> dict:
    return {k: v for k, v in metadata.items() if k != "tags"}


@pytest.mark.parametrize("case", _EDITED, ids=[c["name"] for c in _EDITED])
def test_i1_i3_i4_spec_core_204_core_reads_each_edited_note_as_intended(case):
    if "expected" not in case:
        pytest.skip("block-form rewrite: the browser suite checks its shape")
    before = parse(case["note"])
    after = parse(case["expected"])

    assert not has_unreadable_frontmatter(case["expected"])
    assert after.body == before.body
    assert _without_tags(after.metadata) == _without_tags(before.metadata)
    assert _tags_of(after.metadata) == case["core_tags"]
    assert extract_valid_tags(after.metadata) == extract_valid_tags(
        {"tags": case["core_tags"]}
    )


@pytest.mark.parametrize("case", _EDITED, ids=[c["name"] for c in _EDITED])
def test_i2_spec_core_204_core_reads_every_appended_tag_as_the_added_string(case):
    if "expected" not in case:
        pytest.skip("block-form rewrite: the browser suite checks its shape")
    tags = _tags_of(parse(case["expected"]).metadata)
    before = [str(t).strip().lower() for t in _tags_of(parse(case["note"]).metadata)
              if isinstance(t, (str, int, float)) and not isinstance(t, bool)]
    removed = {r.lower() for r in case["remove"]}
    for added in case["add"]:
        if not extract_valid_tags({"tags": [added]}):
            continue
        if added.lower() in before and added.lower() not in removed:
            continue
        assert added in tags
        assert isinstance(tags[tags.index(added)], str)


@pytest.mark.parametrize("case", _REFUSED, ids=[c["name"] for c in _REFUSED])
def test_i5_spec_core_204_core_agrees_with_each_refusal(case):
    note = case["note"]
    if case["refused"] == "unreadable":
        assert has_unreadable_frontmatter(note)
    elif case["refused"] == "non_list":
        assert not has_unreadable_frontmatter(note)
        value = parse(note).metadata.get("tags")
        assert value is not None and value != "" and not isinstance(value, list)
    elif case["refused"] == "duplicate_tags":
        assert not has_unreadable_frontmatter(note)
        assert sum(1 for line in note.split("\n") if line.startswith("tags:")) > 1
    else:
        # A step 6 refusal is the browser's alone: core reads the note, so
        # the table must not claim core rejects it.
        assert case["refused"] == "check"
        assert not has_unreadable_frontmatter(note)
