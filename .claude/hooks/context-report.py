#!/usr/bin/env python3
"""Context window report for PreCompact / PostCompact hooks.

Usage:  context-report.py pre|post      (hook JSON on stdin)

Prints exactly one JSON object, {"systemMessage": "..."}, and always exits 0.
Anything else on stdout would be treated as compaction instructions for
PreCompact, so nothing but that JSON is ever written there.

Every number is derived from the session transcript. Anything that cannot be
derived is marked "n/a", anything inferred is marked "~". Python 3 stdlib only.
"""
import json
import os
import sys
import time

DEFAULT_WINDOW = 200_000
LARGE_WINDOW = 1_000_000


# --------------------------------------------------------------------------
# transcript parsing
# --------------------------------------------------------------------------
def read_entries(path):
    entries = []
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            for i, line in enumerate(f):
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except ValueError:
                    continue
                if isinstance(obj, dict):
                    obj["_i"] = i
                    entries.append(obj)
    except OSError:
        pass
    return entries


def usage_of(entry):
    """(total_context_tokens, model) for a main-thread assistant entry, else None."""
    if entry.get("type") != "assistant" or entry.get("isSidechain"):
        return None
    msg = entry.get("message")
    if not isinstance(msg, dict) or not isinstance(msg.get("usage"), dict):
        return None
    u = msg["usage"]
    total = (
        int(u.get("input_tokens") or 0)
        + int(u.get("cache_read_input_tokens") or 0)
        + int(u.get("cache_creation_input_tokens") or 0)
    )
    if total <= 0 or msg.get("model") == "<synthetic>":
        return None
    return total, msg.get("model") or ""


def last_usage(entries, after_index=-1):
    for e in reversed(entries):
        if e["_i"] <= after_index:
            break
        got = usage_of(e)
        if got:
            return got[0], got[1], e["_i"]
    return None


def first_usage(entries):
    for e in entries:
        got = usage_of(e)
        if got:
            return got[0], got[1], e["_i"]
    return None


def last_boundary(entries):
    for e in reversed(entries):
        if e.get("type") == "system" and e.get("subtype") == "compact_boundary":
            return e
    return None


def summary_chars(entries, after_index):
    """Length of the compact summary message written after the boundary."""
    for e in entries:
        if e["_i"] >= after_index and e.get("isCompactSummary"):
            content = (e.get("message") or {}).get("content")
            return len(content if isinstance(content, str) else json.dumps(content))
    return None


# --------------------------------------------------------------------------
# context math
# --------------------------------------------------------------------------
def window_for(model, used):
    """Return (window, how). CLAUDE_CONTEXT_WINDOW overrides everything."""
    env = os.environ.get("CLAUDE_CONTEXT_WINDOW")
    if env and env.isdigit():
        return int(env), "from CLAUDE_CONTEXT_WINDOW"
    if "1m" in (model or "").lower():
        return LARGE_WINDOW, "1M, from model id"
    if used > DEFAULT_WINDOW:
        return LARGE_WINDOW, "~1M, inferred: usage exceeds 200k"
    return DEFAULT_WINDOW, "200k default"


def snapshot(entries):
    last = last_usage(entries)
    if not last:
        return None
    total, model, idx = last
    first = first_usage(entries)
    baseline = first[0] if first else None
    window, how = window_for(model, total)
    return {
        "total": total,
        "model": model,
        "window": window,
        "window_how": how,
        "baseline": baseline,
        "usage_index": idx,
    }


def n(x):
    return "n/a" if x is None else f"{x:,}"


def pct(x, whole):
    return "n/a" if x is None or not whole else f"{100 * x / whole:.1f}%"


def table(s, title):
    total, window = s["total"], s["window"]
    base = s["baseline"]
    if base is not None and base > total:
        # The first turn was larger than what is in context now (e.g. after
        # compaction), so it cannot be a floor for the current total.
        base = None
    msgs = None if base is None else total - base
    free = max(window - total, 0)
    rows = [
        ("Used", f"{total:,}", f"{pct(total, window)} of {window:,}"),
        (
            "System prompt+tools+memory",
            ("~" + n(base)) if base is not None else "n/a",
            "first turn; incl. 1st prompt",
        ),
        ("  MCP / agents / CLAUDE.md", "n/a", "not split in transcript"),
        ("Messages", ("~" + n(msgs)) if msgs is not None else "n/a", "used - first turn"),
        ("Free space", f"{free:,}", pct(free, window)),
        ("Autocompact buffer", "n/a", "not in transcript"),
    ]
    return rows_to_text(title, rows, f"model {s['model'] or 'n/a'}; window {s['window_how']}")


def rows_to_text(title, rows, footer):
    w0 = max(len(r[0]) for r in rows)
    w1 = max(len(r[1]) for r in rows)
    out = [title, "-" * len(title)]
    for a, b, c in rows:
        out.append(f"{a:<{w0}}  {b:>{w1}}  {c}")
    out.append(footer)
    return "\n".join(out)


# --------------------------------------------------------------------------
# modes
# --------------------------------------------------------------------------
def snap_dir():
    root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    d = os.path.join(root, ".claude", "context-snapshots")
    os.makedirs(d, exist_ok=True)
    return d


def do_pre(hook):
    trigger = hook.get("trigger", "unknown")
    entries = read_entries(hook.get("transcript_path") or "")
    s = snapshot(entries)
    title = f"Context BEFORE compaction (trigger: {trigger})"
    if not s:
        return title + "\nNo assistant usage found in the transcript yet; nothing to report."
    s.update(trigger=trigger, taken_at=time.time(), session_id=hook.get("session_id"))
    sid = hook.get("session_id") or "unknown"
    with open(os.path.join(snap_dir(), f"{sid}.pre.json"), "w", encoding="utf-8") as f:
        json.dump(s, f, indent=2)
    return table(s, title)


def do_post(hook):
    trigger = hook.get("trigger", "unknown")
    sid = hook.get("session_id") or "unknown"
    entries = read_entries(hook.get("transcript_path") or "")
    title = f"Context AFTER compaction (trigger: {trigger})"

    pre = None
    try:
        with open(os.path.join(snap_dir(), f"{sid}.pre.json"), encoding="utf-8") as f:
            pre = json.load(f)
    except (OSError, ValueError):
        pass

    boundary = last_boundary(entries)
    b_idx = boundary["_i"] if boundary else -1
    notes = []
    s = None
    estimated = False

    fresh = last_usage(entries, after_index=b_idx) if boundary else None
    if fresh:
        s = snapshot(entries)
        s["total"], s["model"] = fresh[0], fresh[1]
        s["window"], s["window_how"] = window_for(fresh[1], fresh[0])
    else:
        # No assistant turn since compaction yet: estimate from the summary.
        notes.append("No new assistant usage since compaction yet.")
        chars = None
        if isinstance(hook.get("compact_summary"), str):
            chars = len(hook["compact_summary"])
            src = "hook compact_summary"
        elif boundary:
            chars = summary_chars(entries, b_idx)
            src = "transcript summary entry"
        reported = ((boundary or {}).get("compactMetadata") or {}).get("postTokens")
        if isinstance(reported, int) and reported > 0:
            window = (pre or {}).get("window") or DEFAULT_WINDOW
            s = {
                "total": reported,
                "model": (pre or {}).get("model", ""),
                "window": window,
                "window_how": (pre or {}).get("window_how", "200k default"),
                "baseline": (pre or {}).get("baseline"),
            }
            estimated = True
            notes.append("~ 'After' is postTokens from the transcript's compact_boundary entry, not a measured usage.")
        elif chars is not None:
            first = first_usage(entries)
            base = first[0] if first else (pre or {}).get("baseline") or 0
            est = base + chars // 4
            window = (pre or {}).get("window") or DEFAULT_WINDOW
            s = {
                "total": est,
                "model": (pre or {}).get("model", ""),
                "window": window,
                "window_how": (pre or {}).get("window_how", "200k default"),
                "baseline": base or None,
            }
            estimated = True
            notes.append(
                f"~ estimate = first-turn overhead + {chars:,} chars / 4 ({src}); "
                "excludes preserved recent messages and re-attached files."
            )
        else:
            notes.append("No compact summary available to estimate from.")

    if boundary:
        meta = boundary.get("compactMetadata") or {}
        if meta.get("postTokens") is not None:
            notes.append(f"Transcript boundary reports postTokens={meta['postTokens']:,}.")
        elif meta.get("preTokens") is not None:
            notes.append(f"Transcript boundary reports preTokens={meta['preTokens']:,}.")

    if not s:
        return title + "\n" + "\n".join(notes)

    text = table(s, title + (" (~estimated)" if estimated else ""))

    if pre and pre.get("total"):
        before, after = pre["total"], s["total"]
        freed = before - after
        mark = "~" if estimated else ""
        rows = [
            ("Before", f"{before:,}", pct(before, pre.get("window"))),
            ("After", f"{mark}{after:,}", pct(after, s["window"])),
            ("Freed", f"{mark}{freed:,}", ""),
            ("Reduction", f"{mark}{100 * freed / before:.1f}%", ""),
        ]
        text += "\n\n" + rows_to_text("Delta (before -> after)", rows, "")
    else:
        notes.append("No .pre.json snapshot found, so no delta.")

    if notes:
        text += "\n\n" + "\n".join(notes)
    return text


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    try:
        raw = sys.stdin.read()
        hook = json.loads(raw) if raw.strip() else {}
        if not isinstance(hook, dict):
            hook = {}
    except Exception:
        hook = {}
    try:
        if mode == "pre":
            msg = do_pre(hook)
        elif mode == "post":
            msg = do_post(hook)
        else:
            msg = "context-report.py: expected argument 'pre' or 'post'"
    except Exception as exc:  # never block compaction
        msg = f"context-report.py ({mode}) failed: {type(exc).__name__}: {exc}"

    # Keep a copy on disk: Claude Code may not display systemMessage for these events.
    try:
        sid = hook.get("session_id") or "unknown"
        with open(os.path.join(snap_dir(), f"{sid}.{mode or 'x'}.txt"), "w", encoding="utf-8") as f:
            f.write(msg + "\n")
    except Exception:
        pass

    sys.stdout.write(json.dumps({"systemMessage": msg}) + "\n")
    sys.exit(0)


if __name__ == "__main__":
    main()
