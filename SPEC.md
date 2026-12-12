# The `.mind` Format Specification (Core + `aiEdit`)

**Language**: **English (Normative)** | [简体中文](./SPEC.zh-CN.md)

- **Status**: Draft
- **Format Version**: `formatVersion: 3`
- **Date**: 2026-12-05
- **License**: MIT
- **Originating Implementation**: [ZipMind](https://zipmind.io)

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHALL**, **SHALL NOT**, **SHOULD**, **SHOULD NOT**, **RECOMMENDED**, **NOT RECOMMENDED**, **MAY**, and **OPTIONAL** in this document are to be interpreted as described in [BCP 14](https://www.rfc-editor.org/info/bcp14) ([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174)) when, and only when, they appear in all capitals, as shown here.

---

## 1. Overview & Two-Layer Architecture

`.mind` is a plain-text mind map format designed to be **co-read and co-authored by humans and AI Agents**: each line represents one node, dot-separated numbering encodes tree hierarchy, a trailing JSON object stores node properties, and the `aiEdit` field carries structured, non-destructive Agent edit proposals for human review.

To balance **effortless third-party adoption** with **rich editor innovation**, `.mind` uses a strict two-layer architecture:

1. **Open Core Layer (Normative in this specification, long-term stable)**
   - Line-oriented plain-text syntax, prefix-based tree resolution, unique node `id` rules, and document-level base metadata;
   - Five universal core node properties (`id`, `expand`, `note`, `hyperlinks`, `tags`);
   - **The `aiEdit` Edit Proposal Protocol** (`add`, `update`, and `delete` non-destructive change proposals).
   - Any script, CLI, Agent, or desktop/web application can implement complete Core + `aiEdit` read/write support in roughly 100 lines of code.
2. **Editor Extension Layer (Unconstrained, lossless pass-through)**
   - Both the trailing node suffix `#<JSON Object>#` and the trailing metadata line `$<JSON Object>$` act as **open JSON property bags**.
   - Full-featured editors (such as ZipMind) store advanced canvas layouts, rich node components (embedded tables, annotations, file preview cards, inline rich-text marks), cross-node connections, summary brackets, and visual themes in these bags.
   - General-purpose tools do not need to interpret or render extension fields; by obeying the **Golden Rule ("preserve unknown JSON fields verbatim")**, third-party tools interoperate losslessly with full visual editors.

---

## 2. Terminology

| Term | Definition |
| --- | --- |
| **Node** | The fundamental unit of a mind map, consisting of text content, a document-unique `id`, optional properties, and an ordered list of child nodes. |
| **Root** | A top-level node without a parent. A `.mind` document MAY contain zero, one, or multiple root nodes. |
| **Numbering** | The leading dot-separated sequence of non-negative decimal integers on a node line (e.g., `1.`, `1.2.3`). Numbering encodes hierarchy in text only and is NOT displayed as node text on canvas. |
| **Property Suffix** | An optional `#<JSON Object>#` segment immediately at the end of a node line carrying `id`, core properties, editor extension properties, and `aiEdit`. |
| **Metadata Line** | A standalone line formatted as `$<JSON Object>$` carrying document-level version, identity, and editor document-level extensions. |
| **Comment Line** | A non-data line starting with `//` (or any line matching neither Metadata Line nor Node Line), ignored into the data model during parsing. |

---

## 3. File Structure

### 3.1 Encoding, File Extension, and Media Type

- **Character Encoding**: `.mind` files MUST be encoded in UTF-8. Writers MUST NOT emit a UTF-8 BOM (`U+FEFF`); readers SHOULD strip a leading UTF-8 BOM if present before parsing.
- **File Extension**: `.mind`.
- **Media Type**: `text/plain; charset=utf-8`.

### 3.2 Line Endings

- Readers MUST split lines on LF (`\n`) and strip an optional trailing CR (`\r`) from each line, accepting both LF and CRLF transparently.
- Writers SHOULD emit LF (`\n`) line endings consistently and terminate non-empty files with a trailing newline.

### 3.3 Line Classification

For each line (after stripping any trailing `\r`), a reader MUST classify and process it in the following exact priority order:

1. **Blank Line**: Empty after trimming leading and trailing whitespace — MUST be ignored.
2. **Metadata Line**: Starts with `${` and ends with `}$` — parsed per [Section 7](#7-document-metadata-line).
3. **Node Line**: Matches the regular expression `^(\d+(?:\.\d+)*)\.?\s*(.*)$` — parsed per [Section 4](#4-node-lines--tree-hierarchy).
4. **Comment / Other Line**: Any remaining line (including lines starting with `//` used for human notes or machine directives) — MUST be ignored by the data model.

### 3.4 Recommended Block Order

Writers SHOULD emit blocks in the following order:

1. Optional file header comments (e.g., format pointer or Agent editing guide)
2. All Node Lines (in pre-order tree traversal)
3. A single Metadata Line
4. Optional file footer comments

---

## 4. Node Lines & Tree Hierarchy

### 4.1 Syntax

```text
<Numbering>[.]<Whitespace><LineText>[<PropertySuffix>]
```

- `<Numbering>`: Dot-separated decimal digits matching `\d+(?:\.\d+)*`. Splitting by `.` yields `segments`.
- `[.]`: Optional trailing dot. Writers MUST include a trailing dot on single-segment root lines (e.g., `1.`, `2.`) and omit it on multi-segment lines (e.g., `1.1`, `1.2.3`). Readers MUST ignore this optional trailing dot.
- `<Whitespace>`: Zero or more whitespace characters (`\s*`). Writers SHOULD right-pad `<Numbering>[.]` with spaces to the maximum numbering width so `<LineText>` aligns to a single column; readers MUST ignore padding whitespace.
- `<LineText>`: A JSON string literal encoding the node's text content.
- `[<PropertySuffix>]`: An optional trailing `#<JSON Object>#`.

### 4.2 Hierarchy & Prefix Parent Resolution

- **Segment Count Defines Depth; Line Order Defines Sibling Order**: A node's depth is determined solely by the **number of segments** (`segments.length`). Sibling order under the same parent is determined solely by **file line order**. The numeric value of the final segment is NOT used for sorting and MAY be non-consecutive or duplicated — allowing humans or Agents to insert new lines anywhere without renumbering subsequent siblings.
- **Prefix Parent Algorithm**: Readers maintain a map `idByPath: Record<string, string>` in file order. Given `segments` of length `k`:
  1. For `n` from `k - 1` down to `1`, look up `idByPath[segments.slice(0, n).join('.')]`.
  2. The first match becomes the current node's parent; append the current node to that parent's `children`.
  3. If no prefix matches, append the current node to the document's `roots`.
  4. Record `idByPath[segments.join('.')] = id` (if a path repeats, the newer node overwrites the map entry so subsequent descendants attach to the latest node).
- **Canonical Serialization**: Writers MUST serialize trees in pre-order traversal, numbering sibling children consecutively starting from `1` without duplicating visited nodes.

### 4.3 Line Text Encoding

- Writers MUST encode node text via `JSON.stringify` as a JSON string literal (e.g., `"Line 1\nLine 2"`, `""`), losslessly representing newlines, quotes, leading/trailing spaces, and `#` characters without colliding with `<PropertySuffix>`.
- After extracting `<PropertySuffix>`, readers MUST parse `<LineText>` via `JSON.parse` as a JSON string.

### 4.4 Property Suffix Backtracking Extraction

Because a node's text literal may itself contain `#{` or `}#`, readers MUST extract `#<JSON Object>#` from the post-numbering remainder `s` using right-to-left backtracking:

1. If `s` does not end with `}#`, there is no property suffix; treat all of `s` as `<LineText>`.
2. Starting from the rightmost index `i` of `#{` and scanning leftward to earlier occurrences of `#{`:
   - Parse `s.slice(i + 1, -1)` with `JSON.parse`. If parsing succeeds and produces a non-null, non-array plain object, extraction succeeds: `s.slice(0, i)` is `<LineText>` and the parsed object is the property map.
   - Otherwise continue scanning leftward to the previous `#{`.
3. If all candidate positions fail, there is no valid property suffix.

Writers MUST emit `#<JSON Object>#` suffixes in compact single-line JSON.

### 4.5 Single Source of Truth Constraints

- Tree structure is defined exclusively by numbering and line order: writers MUST NOT emit `children` inside `<PropertySuffix>`, and readers MUST ignore any residual `children` key in `<PropertySuffix>`.
- For committed (non-`add`) nodes, `<LineText>` is the sole source of node text: writers MUST NOT duplicate `content` at the top level of `<PropertySuffix>` (only inside `aiEdit`).

---

## 5. Node `id`

- **Document Uniqueness**: Except for unconfirmed `aiEdit.type === "add"` proposal lines, every node MUST carry a document-unique, non-empty string `id` in `<PropertySuffix>` when serialized. Writers SHOULD place `id` as the first key of the JSON object.
- **Recommended Alphabet**: Alphanumeric `[0-9a-zA-Z]` (avoiding path separators like `/`), such as 8-character short IDs.
- **Pre-Scan & Deterministic Assignment**:
  - Readers SHOULD pre-scan the file to collect document metadata and all explicit `id` values on non-`add` lines before generating missing IDs, preventing generated IDs from colliding with explicit IDs appearing later in the file.
  - If a node lacks a valid `id`, repeats an already-claimed `id`, or has `aiEdit.type === "add"` (readers MUST ignore any explicit `id` on `add` lines so copy-pasted lines never hijack existing nodes), the reader MUST assign a document-unique `id`.
  - Automatic assignment SHOULD use a deterministic hash seeded by `<document id>\0<numbering path>` (incrementing a salt on collision) so repeated parses of the same file yield identical IDs.

---

## 6. Core Node Properties & Open Extensions

### 6.1 Core Properties

This specification defines exactly five cross-tool core node properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | *(required)* | Document-unique node identifier (omitted on `add` proposal lines and derived by the reader). |
| `expand` | `boolean` | `true` | Whether the node's subtree is expanded; `false` means collapsed. |
| `note` | `string` | `""` | Long-form note attached to the node (`\n` for line breaks). |
| `hyperlinks` | `Hyperlink[]` | `[]` | Ordered list of links: `{"url": string, "name"?: string}` (`url` required, optional display `name`). |
| `tags` | `Tag[]` | `[]` | Ordered list of colored tags: `{"name": string, "color": string}`. |

**Default Omission**: To keep `.mind` files concise and `git diff` clean, writers SHOULD omit optional properties whose values equal their defaults; readers populate missing properties with their default values.

### 6.2 Editor Extension Properties & Lossless Round-Tripping (The Golden Rule)

Any key in `#<JSON Object>#` other than the five core properties in Section 6.1 and `aiEdit` in Section 8 is an **Editor Extension Property** (for example, ZipMind's custom styles, layouts, markers, embedded tables, annotations, file preview cards, rich-text marks, or third-party application metadata).

- **Lossless Preservation**: Any program that reads and writes back a `.mind` file SHOULD (and general-purpose tools / future editor versions MUST) preserve all unrecognized property keys and their JSON values verbatim on surviving nodes.
- Third-party tools attaching custom application state SHOULD namespace their fields under `"ext": {"<toolName>": {...}}` to avoid key collisions.

---

## 7. Document Metadata Line

### 7.1 Syntax & Fault Tolerance

A Metadata Line has the form `$<JSON Object>$`. Writers SHOULD emit a single Metadata Line after all Node Lines.

When encountering a line starting with `${` and ending with `}$`, readers strip the leading and trailing `$` and parse the JSON object. If parsing fails, readers MUST ignore the line without aborting or corrupting the parsed node tree.

### 7.2 Core Metadata Keys & Extension Preservation

| Key | Type | Description |
| --- | --- | --- |
| `formatVersion` | `number` (integer) | Format version number (`3` in the current specification release). |
| `id` | `string` | Globally unique document identifier (UUID RECOMMENDED). |

All other keys in the metadata object are **Document-Level Extension Properties** (such as canvas theme, layout settings, cross-node connections, or summary brackets). Programs reading and re-serializing `.mind` files SHOULD / MUST preserve unrecognized metadata keys verbatim.

---

## 8. `aiEdit`: Agent Edit Proposal Protocol

`aiEdit` is the defining capability of `.mind`: AI Agents propose edits as **structured, non-destructive diffs** — similar to Git Pull Requests or Track Changes — without overwriting human-authored content. Users then inspect, Accept, or Discard each proposal individually or in bulk inside a review-capable client (such as ZipMind).

### 8.1 Non-Destructive Editing Invariant

When modifying an existing `.mind` file, an Agent:

- **MUST NOT** alter the numbering, line order, `<LineText>`, `id`, or any existing property outside `aiEdit` on existing node lines.
- **MUST NOT** modify the trailing `$<JSON Object>$` Metadata Line.
- **MUST** express all additions, modifications, and deletions exclusively through `aiEdit` objects.

### 8.2 Proposal Types

#### 1. `update`: Modify an Existing Node

Add `"aiEdit": {"type": "update", ...}` to the target node's `<PropertySuffix>`, listing **only** the fields to change with their **desired final values**. Unlisted fields remain unchanged:

```text
1.2   "Old Title"#{"id":"x1A2b3C4","aiEdit":{"type":"update","content":"New Title","note":"Added context"}}#
```

#### 2. `delete`: Delete an Existing Node and Its Entire Subtree

Add `"aiEdit": {"type": "delete"}` to the target node's `<PropertySuffix>`. No keys other than `type` are permitted:

```text
1.3   "Deprecated Branch"#{"id":"x2B3c4D5","aiEdit":{"type":"delete"}}#
```

#### 3. `add`: Insert a New Node (or New Subtree)

Insert a new numbered line at the desired position:

- `<LineText>` is `""` or a JSON string. The new text goes in `aiEdit.content`. The property suffix uses a single `#{}#` layer.
- `<PropertySuffix>` MUST contain `aiEdit` as its **only** top-level key and MUST NOT include `id`.
- The current validator accepts only `""` as `<LineText>` on an `add` line. Other initial properties sit alongside `content` inside `aiEdit`.
- `<Numbering>` MUST have `>= 2` segments — exactly one segment deeper than its parent — and its parent prefix MUST match a node line already seen earlier in the file. The final segment integer MAY be any non-negative integer (file line order determines actual sibling position).
- When inserting an entire subtree, every line in the new subtree MUST be marked with `aiEdit.type === "add"`.

```text
1.2.9   ""#{"aiEdit":{"type":"add","content":"New Child Node","tags":[{"name":"Proposed","color":"#3b82f6"}]}}#
1.2.9.1 ""#{"aiEdit":{"type":"add","content":"New Grandchild Node"}}#
```

### 8.3 Editable Fields & Extension Schema Negotiation

- **Core Editable Fields**: `content`, `expand`, `note`, `hyperlinks`, `tags`.
- **Permanently Forbidden in `aiEdit`**: `id`, `children`, and layout geometry coordinates MUST NOT appear in `aiEdit`.
- **Extension Schema Negotiation**: Editors supporting richer node components MAY publish a complete `aiEdit` JSON Schema via an inline directive comment (e.g., `// @zipmind-ai-edit-schema <JSON Schema>`) or a companion local Agent Skill (`ai-edit-schema.json`).
  - When such a schema is present in the file or installed skill, Agents and validators enforce that schema;
  - Otherwise, Agents default to the five core editable fields above.

### 8.4 Review Semantics & Unconfirmed Round-Trip

| User Action | Proposal Type | Resulting State |
| --- | --- | --- |
| **Accept** | `update` | Apply fields listed in `aiEdit` onto the node itself and remove `aiEdit`. |
| **Accept** | `delete` | Delete the node and its entire subtree. |
| **Accept** | `add` | Remove the `aiEdit` wrapper; promote the node to a regular committed node keeping its deterministic `id`. |
| **Discard** | `update` / `delete` | Remove `aiEdit`; leave the original node and its subtree untouched. |
| **Discard** | `add` | Remove the unconfirmed `add` node and any unconfirmed descendants. |

- **Load-Time Normalization**: When loading a document, if a field inside an `update` proposal already equals the node's current value, readers SHOULD strip that redundant field from `aiEdit`, and remove `aiEdit` entirely if no changed fields remain.
- **Unconfirmed Round-Trip**: When saving a document that still contains unconfirmed `add` nodes, writers MUST re-serialize them in `add` form (`""` line text, no top-level `id`, properties inside `aiEdit`) for zero round-trip drift.

### 8.5 Validator Protocol

A compliant `.mind` validator checks at minimum:

1. Every node line carrying a property suffix has valid JSON parsing to a plain object.
2. Every `aiEdit` object has a valid `type` (`"update" | "delete" | "add"`) and conforms to the active closed `aiEdit` JSON Schema (rejecting undeclared properties).
3. Every `add` line has `""` as `<LineText>`, `aiEdit` as the sole top-level key in `<PropertySuffix>`, `segments.length >= 2`, and a parent prefix already seen earlier in the file.
4. Every `delete` line's `aiEdit` contains `type` as its sole key.
5. Every non-`add` node line carrying `aiEdit` retains a non-empty string `id` in `<PropertySuffix>`.

**Standard CLI Output Contract**:

- Valid: print `{"ok":true}` to stdout and exit with code `0`.
- Invalid: print `{"ok":false,"errors":[{"line":<1-based line>,"message":"<reason>"}]}` to stdout (`line: 0` for file-level errors) and exit with a non-zero code.

### 8.6 Referencing Nodes in Conversation

Because line-leading numbering is invisible on visual canvases, Agents discussing nodes with users SHOULD identify nodes by their `id` and text content, and SHOULD NOT refer to line numbers or leading numbering prefixes.

---

## 9. Comment Directives & Versioning

- **Comment Lines**: Lines starting with `//` are skipped during parsing; writers MAY refresh header/footer guide comments on save according to host configuration.
- **Machine Directives**: Comments matching `// @<name> ...` carry toolchain metadata (`@zipmind-*` is reserved by ZipMind, e.g., `// @zipmind-ai-edit-schema` and `// @zipmind-after-edit`).
- **Versioning (`formatVersion`)**: Current core version is `3`. Adding optional editor extension properties under the Golden Rule does NOT increment `formatVersion`; `formatVersion` increments only when core syntax or persisted schema fields change incompatibly. Readers encountering a higher `formatVersion` SHOULD parse best-effort and warn before overwriting unsupported newer features.

---

## 10. Complete Example

```text
// .mind format v3 — https://zipmind.io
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
${"formatVersion":3,"id":"8b1e3f2a-4c9d-4e7a-9b21-1f5e6a8c0d3e"}$
```
