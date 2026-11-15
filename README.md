# dsh-compaction-full-context

[English](README.md) | [简体中文](README.zh-CN.md)

A DeepSeek Harness compaction engine that lets the summarizer read the **whole
current conversation**, including the final assistant reply the checkpoint keeps
verbatim.

## Why

The shipped engine (`@deepseek-ai/dsh-compaction-basic`) builds the summarizer
input from the span it is about to replace only. The retained tail — bounded by
`retainTokens`, and on manual `/compact` just the last assistant reply — never
reaches the summarizer. Two consequences:

- the checkpoint's `Current Work` / `Next Step` sections describe work that the
  model can already see finished in the retained tail;
- the newest user request survives only as paraphrase, while its answer is
  verbatim.

Users read that as "the model talks about the previous round" right after a
compaction.

## What it changes

One thing only: **what the summarizer reads**. Every other part of compaction —
range selection, the replacement transaction, the checkpoint message, the
retained tail, the append-only log — stays exactly the shipped behaviour.

"The whole current conversation" means the region being replaced **plus the
retained tail**: the summarizer now sees the messages that stay verbatim after
the checkpoint, including the final assistant reply. The tail is not removed or
re-sent as new history; it still sits in the surface, and the summary finally
covers it.

The engine replays the whole current surface through the session's own
`deriveEventMessage`, so the summarization call reuses the same prefix the last
request used: the extra context is provider-cache warm and the only novel input
remains the trailing instruction.

## Scope and the `widenAuto` switch

| path | trigger | widened by default |
| --- | --- | --- |
| manual `/compact` | idle, no open turn | yes, always |
| automatic pressure | `agent/pre-step`, open turn | yes (`widenAuto: true`) |
| overflow recovery | provider reported a context overflow | **never** |

`widenAuto` (default `true`) decides the automatic pressure path. Turn it off
when the live context usually sits close to the window, where re-sending all of
it to the summarizer can waste one aux call before the engine continues:

```
presets = all; entry = id: compaction-basic; action = set(config.widenAuto, false)
```

Overflow recovery never widens: that context just exceeded the window, so
re-sending all of it would fail the very call meant to recover.

An unreadable session also degrades to the shipped input rather than breaking
compaction.

## Mount it

The package is an engine replacement, not an extra row. With
[`dsh-preset-rules`](https://github.com/wannaknowhys/dsh-preset-rules) installed,
one rule line swaps the engine inside every preset:

```
presets = all; entry = id: compaction-basic; action = set(name, "dsh-compaction-full-context")
```

Regenerate with `node bin/preset-rules.js --apply` (or restart) and start a new
session: presets apply to new sessions, existing ones keep their revision.

Without `dsh-preset-rules`, override the preset declaration by hand: restate the
preset's `config` with the `compaction-basic` row renamed to
`dsh-compaction-full-context`.

## Requirements

- dsh 0.2.2 or newer (the row and `retainTokens` behaviour it patches)
- no runtime dependencies; the engine class is imported from the installation

## Verify

```powershell
node --test test/                       # widening rules, turn guard, fail-safe paths
node bin/preset-rules.js --check        # shows the renamed row before writing
```

Runtime confirmation is a `/compact` in a new session followed by a look at the
dossier produced by
[`tools/extract-compactions.mjs`](https://github.com/wannaknowhys/dsh-preset-rules):
the summary should now mention the final reply's outcome instead of leaving it as
work in progress.

## License

MIT
