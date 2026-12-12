# `.mind` Electron Reference Studio

A standalone, MIT-licensed desktop application demonstrating a complete implementation of the **[`.mind` Format Specification (Core + `aiEdit`)](../../SPEC.md)** using **Electron + Vite + TypeScript + Solid.js**.

Zero private dependencies — clone and run immediately.

## What It Demonstrates

1. **Complete Reference Codec (`src/shared/mindCodec.ts`)**
   - Dot-separated line parsing and prefix parent resolution (`idByPath`).
   - Right-to-left backtracking extraction of `#<JSON Object>#` suffixes.
   - Deterministic 8-character node ID assignment and pre-scan collision prevention.
   - **The Golden Rule**: Unrecognized node properties (such as `"ext": {"obsidian": ...}` or editor layout/table fields) and unrecognized `$<JSON>$` metadata keys round-trip losslessly on save.
   - **Non-Destructive `aiEdit` Review State Machine**: Per-node and bulk **Accept** / **Discard** transitions for `add`, `update`, and `delete` proposals.
2. **Interactive Mind Map + Live `.mind` Wire Split View (`src/renderer/`)**
   - Horizontal branching mind map tree with collapse/expand badges, inline `update` title diffs, colored tags, clickable hyperlinks, and a property inspector.
   - Live `.mind` plain-text split editor that updates in real time as you edit or review proposals, and parses raw `.mind` edits back into the tree.
3. **Live External Agent File Watcher (`src/main/index.ts`)**
   - Uses `fs.watch` on the open `.mind` file: while the app is open, let your AI Coding Agent propose `aiEdit` edits on disk and watch them appear in the review banner automatically.

## Quick Start

```bash
cd examples/electron-app
npm install
npm start
```

### Development Mode (Hot Reload)

```bash
npm run dev
```

### Typecheck & Codec Unit Tests

```bash
npm run typecheck
```
