"""The `request` fence: an HTTP request whose parts explain themselves.

The fence body names a JSON file in `content/components/`. Each part carries
anchor text rather than byte offsets, so editing the request cannot silently
mislabel a span: a missing or ambiguous anchor fails the build.

The output is static. `assets/js/request.js` adds pointer/keyboard selection and
the Chain/Detect switch; without JavaScript every note is still readable.
"""

from __future__ import annotations

import html
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

Inline = Callable[[str], str]


@dataclass(frozen=True)
class Part:
    key: str
    stage: str
    stage_key: str
    label: str
    chain: str
    detect: str
    start: int
    end: int


def _require(mapping: dict[str, Any], key: str, where: str) -> Any:
    value = mapping.get(key)
    if value in (None, ""):
        raise ValueError(f"{where}: missing {key!r}")
    return value


def _locate(wire: str, spec: dict[str, Any], where: str) -> tuple[int, int]:
    anchor = str(_require(spec, "anchor", where))
    nth = int(spec.get("nth", 1))
    if nth < 1:
        raise ValueError(f"{where}: nth must be 1 or greater")

    start = -1
    for _ in range(nth):
        start = wire.find(anchor, start + 1)
        if start < 0:
            raise ValueError(f"{where}: anchor {anchor!r} has no occurrence {nth}")
    if "nth" not in spec and wire.find(anchor, start + 1) >= 0:
        raise ValueError(f"{where}: anchor {anchor!r} is ambiguous; add nth")

    end = start + len(anchor)
    if "end" in spec:
        trailer = str(spec["end"])
        found = wire.find(trailer, end)
        if found < 0:
            raise ValueError(f"{where}: end anchor {trailer!r} not found after {anchor!r}")
        end = found + len(trailer)
    return start, end


def _load(name: str, components: Path) -> tuple[dict[str, Any], list[Part]]:
    path = components / f"{name}.json"
    if not path.is_file():
        raise ValueError(f"request component: no data file at {path}")
    data = json.loads(path.read_text(encoding="utf-8"))
    data.setdefault("slug", name)
    wire = str(_require(data, "target", "request component"))

    parts: list[Part] = []
    seen: set[str] = set()
    for index, spec in enumerate(data.get("parts", []), start=1):
        where = f"request component part {index}"
        key = str(_require(spec, "key", where))
        if key in seen:
            raise ValueError(f"{where}: duplicate key {key!r}")
        seen.add(key)
        start, end = _locate(wire, spec, f"request component {key!r}")
        parts.append(
            Part(
                key=key,
                stage=str(_require(spec, "stage", where)),
                stage_key=str(_require(spec, "stage_key", where)),
                label=str(_require(spec, "label", where)),
                chain=str(_require(spec, "chain", where)),
                detect=str(_require(spec, "detect", where)),
                start=start,
                end=end,
            )
        )

    if not parts:
        raise ValueError("request component: no parts")
    parts.sort(key=lambda part: part.start)
    for previous, current in zip(parts, parts[1:]):
        if current.start < previous.end:
            raise ValueError(f"request component: {previous.key!r} overlaps {current.key!r}")
    return data, parts


def _note_id(data: dict[str, Any], part: Part) -> str:
    slug = str(data.get("slug", "request"))
    return f"{slug}-{part.key}"


def _wire_html(data: dict[str, Any], parts: list[Part]) -> str:
    target = str(data["target"])
    cursor = 0
    chunks: list[str] = []
    for part in parts:
        chunks.append(html.escape(target[cursor : part.start]))
        note_id = _note_id(data, part)
        chunks.append(
            f'<button type="button" class="request__part" data-request-part="{html.escape(part.key)}"'
            f' data-stage="{html.escape(part.stage_key)}"'
            f' aria-controls="{html.escape(note_id)}"'
            f' aria-label="{html.escape(part.label)}">'
            f'{html.escape(target[part.start : part.end])}</button>'
        )
        cursor = part.end
    chunks.append(html.escape(target[cursor:]))

    lines = [
        '<span class="request__line">'
        f'<span class="request__verb">{html.escape(str(data["method"]))}</span> '
        f'{"".join(chunks)} '
        f'<span class="request__proto">{html.escape(str(data.get("proto", "HTTP/1.1")))}</span>'
        "</span>"
    ]
    for header in data.get("headers", []):
        lines.append(f'<span class="request__line">{html.escape(str(header))}</span>')
    return (
        '<pre class="request__wire"><code>'
        + "".join(lines)
        + "</code></pre>"
    )


def _response_html(data: dict[str, Any]) -> str:
    lines = data.get("response") or []
    if not lines:
        return ""
    body = "".join(f'<span class="request__line">{html.escape(str(line))}</span>' for line in lines)
    return (
        '<div class="request__response">'
        '<span class="request__response-label">Response</span>'
        f'<pre class="request__wire request__wire--response"><code>{body}</code></pre>'
        "</div>"
    )


def _notes_html(data: dict[str, Any], parts: list[Part], inline: Inline) -> str:
    notes = []
    for part in parts:
        notes.append(
            f'<li class="request__note" id="{html.escape(_note_id(data, part))}"'
            f' data-request-note="{html.escape(part.key)}"'
            f' data-stage="{html.escape(part.stage_key)}"'
            ' data-active="false">'
            '<div class="request__note-head">'
            f'<span class="request__stage">{html.escape(part.stage)}</span>'
            f'<span class="request__note-label">{html.escape(part.label)}</span>'
            "</div>"
            f'<p class="request__note-text" data-view="chain">'
            f'<span class="request__note-tag">Chain</span>{inline(part.chain)}</p>'
            f'<p class="request__note-text" data-view="detect">'
            f'<span class="request__note-tag">Defenders see</span>{inline(part.detect)}</p>'
            "</li>"
        )
    return '<ol class="request__notes">' + "".join(notes) + "</ol>"


def request_block(name: str, components: Path, inline: Inline) -> str:
    """Render one annotated request from `<components>/<name>.json`."""
    if not name:
        raise ValueError("request component: the fence needs a data file name")
    data, parts = _load(name, components)
    title = html.escape(str(data.get("title", "Request")))
    hint = str(data.get("hint", "Hover, tap, or tab through the highlighted parts."))
    wire_line = f'{data["method"]} {data["target"]} {data.get("proto", "HTTP/1.1")}'
    return (
        '<figure class="request" data-request data-mode="chain"'
        f' data-request-line="{html.escape(wire_line, quote=True)}">'
        '<div class="request__bar">'
        f'<span class="request__title">{title}</span>'
        '<span class="request__modes" role="group" aria-label="Explanation">'
        '<button class="request__mode" type="button" data-request-mode="chain" aria-pressed="true">Chain</button>'
        '<button class="request__mode" type="button" data-request-mode="detect" aria-pressed="false">Detect</button>'
        "</span>"
        '<button class="request__copy" type="button" data-request-copy>Copy request</button>'
        "</div>"
        f'<p class="request__hint">{inline(hint)}</p>'
        f"{_wire_html(data, parts)}"
        f"{_response_html(data)}"
        f"{_notes_html(data, parts, inline)}"
        "</figure>"
    )
