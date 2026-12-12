<div align="center">
  <h1><code>.mind</code> — Open Mind Map Format for Humans &amp; AI Agents</h1>

  <p>
    <strong>Plain-text, Git-diff friendly mind maps with native human-in-the-loop AI edit review (MIT License)</strong>
  </p>

  <p>
    <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
  </p>

  <p>
    <a href="./SPEC.md">Specification</a> ·
    <a href="./skills/zipmind/">Agent Skill</a> ·
    <a href="./examples/">Examples</a> ·
    <a href="./examples/electron-app/">Electron Reference App</a>
  </p>
</div>

---

## Why `.mind`?

Traditional mind map formats struggle in AI-assisted workflows:

- **Binary archives (`.xmind`, `.mmap`)**: Opaque to `git diff`, cumbersome for AI Agents to inspect or edit, and impossible to review line-by-line in Pull Requests.
- **Plain Markdown lists or deeply nested JSON**: Markdown lists lack stable node IDs and structured metadata, while deeply nested JSON trees are fragile for LLMs to edit — and **direct file overwrites silently replace human drafts without showing what changed**.

`.mind` solves both problems with a clean, two-layer plain-text design:

1. **One Line per Node, Naturally Git-Friendly**: Leading dot-separated numbers encode tree depth while file line order defines sibling order. Humans and Agents can insert new branches anywhere without renumbering subsequent siblings.
2. **Native `aiEdit` Review Protocol**: AI Agents **never overwrite human content directly**. Additions (`add`), edits (`update`), and removals (`delete`) are written into a structured `aiEdit` proposal field, verified by a zero-dependency validator, and reviewed interactively (**Accept / Discard**) by the human author.
3. **Open Core + Lossless Extensions**: The open specification standardizes just 5 universal properties (`id`, `expand`, `note`, `hyperlinks`, `tags`) implementable in ~100 lines of code, while obeying the **Golden Rule ("preserve unknown JSON fields verbatim")** so third-party scripts and full visual editors round-trip without losing layout, tables, annotations, or themes.

---

## Syntax in 30 Seconds

```text
// .mind format v2 — https://zipmind.io
1.      ".mind Open Format"#{"id":"root0001"}#
1.1     "Plain-Text Core"#{"id":"core0001"}#
1.1.1   "Depth by segment count, sibling order by line\nGit-diff friendly"#{"id":"core0002","tags":[{"name":"Core","color":"#3b82f6"}]}#
1.1.2   "Lossless unknown JSON pass-through"#{"id":"core0003","note":"Third-party tools can attach namespaced metadata safely","ext":{"obsidian":{"blockId":"mind-open-ext"}}}#
1.2     "AI Editing Workflow"#{"id":"flow0001","aiEdit":{"type":"update","content":"Human-in-the-Loop Review (aiEdit)","note":"Agents propose structured edits; humans Accept or Discard per node","hyperlinks":[{"name":"ZipMind","url":"https://zipmind.io"}]}}#
1.2.1   "Never overwrite human drafts directly"#{"id":"flow0002"}#
1.2.2   ""#{"aiEdit":{"type":"add","content":"Zero-dependency CLI validator","note":"Prints {\"ok\":true} with exit code 0 when valid","tags":[{"name":"Proposed","color":"#10b981"}]}}#
1.2.2.1 ""#{"aiEdit":{"type":"add","content":"Single-file Node.js 18+ script"}}#
1.3     "Legacy opaque binary format"#{"id":"lega0001","aiEdit":{"type":"delete"}}#
1.3.1   "Removed together with its parent branch"#{"id":"lega0002"}#
${"formatVersion":2,"id":"8b1e3f2a-4c9d-4e7a-9b21-1f5e6a8c0d3e"}$
```

Read the full normative specification in **[SPEC.md](./SPEC.md)** (Chinese translation: **[SPEC.zh-CN.md](./SPEC.zh-CN.md)**).

---

## Equip Your AI Agent in Seconds

The [`skills/zipmind/`](./skills/zipmind/) directory ships an official Agent Skill compatible with **Claude Code, Cursor, Codex, Antigravity, Windsurf**, and any Agent supporting `SKILL.md`, paired with a zero-dependency Node.js validator.

### 1. One-Line Prompt for Your AI Agent (Recommended)

Copy and paste this single prompt into your coding Agent:

```text
Install the `zipmind` skill from https://github.com/zipmind-io/mind-format (`skills/zipmind`, or `./skills/zipmind` if cloned locally) into `~/.config/agents/skills/zipmind` so you can read, propose non-destructive `aiEdit` changes, and validate `.mind` mind map files.
```

### 2. Manual CLI Installation

```bash
mkdir -p ~/.config/agents/skills
cp -R skills/zipmind ~/.config/agents/skills/zipmind
```

> If you use the ZipMind Desktop App or IDE Extension, you can also install and auto-update the skill with one click in Settings.

### 3. Run the Zero-Dependency Validator

Requires Node.js 18+ with zero npm packages to install:

```bash
node skills/zipmind/zipmind-ai-edit-check.mjs examples/minimal.mind
# {"ok":true}

node skills/zipmind/zipmind-ai-edit-check.mjs examples/ai-edit-review.mind
# {"ok":true}
```

When an edit violates schema or tree constraints, the validator exits non-zero with exact line-level diagnostics so Agents self-correct automatically:

```json
{"ok":false,"errors":[{"line":8,"message":"add 行后缀只能有 aiEdit"}]}
```

---

## Complete Electron Reference Project

Want to see how little code it takes to build a native `.mind` desktop app? Check out **[`examples/electron-app/`](./examples/electron-app/)** — a standalone, MIT-licensed Electron + Vite + TypeScript + Solid.js application implementing the full `.mind` Core + `aiEdit` specification:

- **~180-line Reference Codec (`src/shared/mindCodec.ts`)**: Prefix parent resolution, backtracking `#<JSON>#` extraction, deterministic IDs, lossless unknown field preservation, and `Accept` / `Discard` state transitions.
- **Interactive Mind Map Tree + Raw `.mind` Split View**: Edit nodes, notes, tags, and hyperlinks while inspecting live serialized `.mind` text and preserved third-party `ext` fields.
- **Live Agent File Watcher (`fs.watch`)**: Keep a `.mind` file open while an external AI Agent edits it on disk — incoming `add` / `update` / `delete` proposals appear automatically for single-click or bulk review.

```bash
cd examples/electron-app
npm install
npm start
```

---

## Visual Editing & Review

`.mind` is an open format that any script or application can read and write freely. For the **richest visual canvas and interactive `aiEdit` diff review experience** — featuring freeform multi-layout canvases, inline node diff cards, one-click Previous/Next change navigation, embedded tables, annotations, live file previews, and shared local version history — we recommend **[ZipMind](https://zipmind.io)**:

- **Website & Desktop App (macOS / Windows)**: [https://zipmind.io](https://zipmind.io)
- **VS Code Extension**: [Visual Studio Marketplace (`ZipMind.zipmind`)](https://marketplace.visualstudio.com/items?itemName=ZipMind.zipmind)
- **Cursor / Windsurf / Antigravity Extension**: [Open VSX (`zipmind/zipmind`)](https://open-vsx.org/extension/zipmind/zipmind)

---

## Repository Contents

| Path | Description |
| --- | --- |
| [`SPEC.md`](./SPEC.md) | Normative `.mind` format specification (`formatVersion: 2`, Core + `aiEdit`) |
| [`SPEC.zh-CN.md`](./SPEC.zh-CN.md) | Official Simplified Chinese translation of the specification |
| [`skills/zipmind/`](./skills/zipmind/) | Official Agent Skill (`SKILL.md`, `ai-edit-schema.json`, and zero-dependency `zipmind-ai-edit-check.mjs`) |
| [`examples/minimal.mind`](./examples/minimal.mind) | Minimal outline example using only core properties |
| [`examples/ai-edit-review.mind`](./examples/ai-edit-review.mind) | Complete example showcasing `add` / `update` / `delete` proposals and `ext` pass-through |
| [`examples/electron-app/`](./examples/electron-app/) | Complete runnable Electron desktop reference application |
| [`LICENSE`](./LICENSE) | MIT License |

---

## License

All specifications, Agent Skills, validators, sample files, and reference code in this repository are released under the **[MIT License](./LICENSE)**. You are free to parse, generate, and extend `.mind` in any open-source or commercial software.
