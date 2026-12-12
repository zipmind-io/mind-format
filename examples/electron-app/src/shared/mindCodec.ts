/**
 * Reference implementation of the open `.mind` format specification (Core + `aiEdit`, formatVersion: 2).
 *
 * Implements:
 * - Dot-numbered line parsing & prefix parent resolution
 * - Right-to-left backtracking extraction of `#<JSON>#` property suffixes
 * - Deterministic 8-char ID assignment & pre-scan collision avoidance
 * - Golden Rule: lossless round-tripping of unknown node properties and `$<JSON>$` metadata keys
 * - Non-destructive `aiEdit` review transitions (`Accept` / `Discard` for `add` / `update` / `delete`)
 */

export const MIND_FORMAT_VERSION = 2;

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

export type MindHyperlink = {
    url: string;
    name?: string;
};

export type MindTag = {
    name: string;
    color: string;
};

export type MindAiEditFields = {
    content?: string;
    expand?: boolean;
    note?: string;
    hyperlinks?: MindHyperlink[];
    tags?: MindTag[];
    /** Preserves editor-specific editable fields inside aiEdit (e.g. table, markers) during pass-through */
    extraEdit?: Record<string, unknown>;
};

/**
 * Structured Agent edit proposal attached to a node (`SPEC.md` Section 8).
 * - `add`: Unconfirmed newly proposed node (serialized with `""` line text and no top-level `id`)
 * - `update`: Proposed field overrides on an existing committed node
 * - `delete`: Proposed removal of an existing node and its entire subtree
 */
export type MindAiEdit =
    | ({type: 'add'} & MindAiEditFields)
    | ({type: 'update'} & MindAiEditFields)
    | {type: 'delete'};

export type MindNode = {
    /** Document-unique node identifier */
    id: string;
    /** Effective node text (`\n` for multi-line content) */
    content: string;
    /** Whether child subtree is expanded (`true` by default) */
    expand: boolean;
    /** Plain-text or rich note attached to the node (`""` by default) */
    note: string;
    /** Associated hyperlinks (`[]` by default) */
    hyperlinks: MindHyperlink[];
    /** Colored tags (`[]` by default) */
    tags: MindTag[];
    /** Ordered child node IDs */
    children: string[];
    /** Optional pending Agent edit proposal; cleared upon Accept or Discard */
    aiEdit?: MindAiEdit;
    /** Golden Rule bag: unrecognized node-level JSON properties (including `ext`) preserved verbatim */
    extraProps: Record<string, unknown>;
};

export type MindDocument = {
    /** Globally unique document UUID */
    id: string;
    /** Core `.mind` format version (`2`) */
    formatVersion: number;
    /** Top-level root node IDs */
    roots: string[];
    /** Flat node dictionary keyed by `node.id` */
    nodes: Record<string, MindNode>;
    /** Golden Rule bag: unrecognized `$<JSON>$` metadata keys preserved verbatim */
    extraMeta: Record<string, unknown>;
};

const CORE_NODE_KEYS = new Set(['id', 'content', 'children', 'expand', 'note', 'hyperlinks', 'tags', 'aiEdit']);
const CORE_EDIT_KEYS = new Set(['type', 'content', 'expand', 'note', 'hyperlinks', 'tags']);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

/** Generates a random 8-character alphanumeric ID avoiding collisions in `taken`. */
export function newNodeId(taken?: (id: string) => boolean): string {
    const bytes = new Uint8Array(8);
    let id = '';
    do {
        crypto.getRandomValues(bytes);
        id = Array.from(bytes, b => ID_ALPHABET[b % ID_ALPHABET.length]).join('');
    } while (taken?.(id));
    return id;
}

/** Deterministic 8-character ID derived from `<docId>\0<numberingPath>` for `add` or ID-less lines. */
export function deterministicNodeId(seed: string, taken?: (id: string) => boolean): string {
    for (let salt = 0; ; salt++) {
        let h1 = 0x811c9dc5;
        let h2 = 0x9e3779b9 ^ salt;
        const input = salt ? `${seed}\0${salt}` : seed;
        for (let i = 0; i < input.length; i++) {
            const ch = input.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 0x01000193);
            h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
        }
        let id = '';
        for (let i = 0; i < 8; i++) {
            h1 = Math.imul(h1 ^ (h1 >>> 16), 0x7feb352d);
            h2 = Math.imul(h2 ^ (h2 >>> 15), 0x846ca68b);
            id += ID_ALPHABET[((h1 ^ h2) >>> 0) % ID_ALPHABET.length];
        }
        if (!taken?.(id)) return id;
    }
}

/** Right-to-left backtracking extraction of `#<JSON Object>#` suffix (`SPEC.md` Section 4.4). */
function extractPropertySuffix(rest: string): {lineText: string; props: Record<string, unknown> | null} {
    if (rest.endsWith('}#')) {
        for (let i = rest.lastIndexOf('#{'); i >= 0; i = i === 0 ? -1 : rest.lastIndexOf('#{', i - 1)) {
            try {
                const parsed: unknown = JSON.parse(rest.slice(i + 1, -1));
                if (isPlainObject(parsed)) {
                    return {lineText: rest.slice(0, i), props: parsed};
                }
            } catch {
                // Literal `#{` inside node text or string property; continue scanning leftward
            }
        }
    }
    return {lineText: rest, props: null};
}

function parseHyperlinks(raw: unknown): MindHyperlink[] {
    if (!Array.isArray(raw)) return [];
    const list: MindHyperlink[] = [];
    for (const item of raw) {
        if (isPlainObject(item) && typeof item.url === 'string') {
            const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : undefined;
            list.push(name ? {name, url: item.url} : {url: item.url});
        }
    }
    return list;
}

function parseTags(raw: unknown): MindTag[] {
    if (!Array.isArray(raw)) return [];
    const list: MindTag[] = [];
    for (const item of raw) {
        if (isPlainObject(item) && typeof item.name === 'string' && typeof item.color === 'string') {
            list.push({name: item.name, color: item.color});
        }
    }
    return list;
}

function parseAiEdit(raw: unknown): MindAiEdit | undefined {
    if (!isPlainObject(raw)) return undefined;
    if (raw.type === 'delete') return {type: 'delete'};
    if (raw.type === 'add' || raw.type === 'update') {
        const out: MindAiEditFields = {};
        if (typeof raw.content === 'string') out.content = raw.content;
        if (typeof raw.expand === 'boolean') out.expand = raw.expand;
        if (typeof raw.note === 'string') out.note = raw.note;
        if (Array.isArray(raw.hyperlinks)) out.hyperlinks = parseHyperlinks(raw.hyperlinks);
        if (Array.isArray(raw.tags)) out.tags = parseTags(raw.tags);
        const extraEdit: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(raw)) {
            if (!CORE_EDIT_KEYS.has(k) && v !== undefined) extraEdit[k] = v;
        }
        if (Object.keys(extraEdit).length > 0) out.extraEdit = extraEdit;
        return {type: raw.type, ...out};
    }
    return undefined;
}

/** Parses `.mind` UTF-8 text into a `MindDocument` (`SPEC.md` Sections 3–8). */
export function parseMind(rawText: string): MindDocument {
    const cleanText = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
    const doc: MindDocument = {
        id: '',
        formatVersion: MIND_FORMAT_VERSION,
        roots: [],
        nodes: {},
        extraMeta: {},
    };

    type RawRow = {
        segments: string[];
        content: string;
        props: Record<string, unknown> | null;
        aiEdit: MindAiEdit | undefined;
        explicitId: string;
    };

    const rows: RawRow[] = [];
    const reservedIds = new Set<string>();

    for (const rawLine of cleanText.split('\n')) {
        const line = rawLine.replace(/\r$/, '');
        if (!line.trim()) continue;

        if (line.startsWith('${') && line.endsWith('}$')) {
            try {
                const meta: unknown = JSON.parse(line.slice(1, -1));
                if (isPlainObject(meta)) {
                    for (const [k, v] of Object.entries(meta)) {
                        if (v === undefined) continue;
                        if (k === 'id' && typeof v === 'string') doc.id = v;
                        else if (k === 'formatVersion' && typeof v === 'number' && Number.isFinite(v)) doc.formatVersion = v;
                        else doc.extraMeta[k] = v;
                    }
                }
            } catch {
                // Fault tolerance (`SPEC.md` 7.1): ignore malformed metadata line without aborting
            }
            continue;
        }

        const match = /^(\d+(?:\.\d+)*)\.?\s*(.*)$/.exec(line);
        if (!match) continue;

        const segments = match[1].split('.');
        const {lineText, props} = extractPropertySuffix(match[2]);
        let content = lineText.trim();
        try {
            const parsedText: unknown = JSON.parse(lineText.trim());
            if (typeof parsedText === 'string') content = parsedText;
        } catch {
            // Keep raw slice if malformed
        }

        const aiEdit = parseAiEdit(props?.aiEdit);
        const isAdd = aiEdit?.type === 'add';
        const explicitId = !isAdd && typeof props?.id === 'string' && props.id.length > 0 ? props.id : '';
        if (explicitId) reservedIds.add(explicitId);
        rows.push({segments, content, props, aiEdit, explicitId});
    }

    const idByPath: Record<string, string> = {};
    for (const row of rows) {
        const path = row.segments.join('.');
        let id: string;
        if (row.explicitId && !doc.nodes[row.explicitId]) {
            id = row.explicitId;
        } else {
            id = deterministicNodeId(`${doc.id}\0${path}`, candidate => reservedIds.has(candidate) || candidate in doc.nodes);
            reservedIds.add(id);
        }

        const isAdd = row.aiEdit?.type === 'add';
        const sourceProps: Record<string, unknown> = row.props ?? {};
        const extraProps: Record<string, unknown> = {};
        if (!isAdd) {
            for (const [k, v] of Object.entries(sourceProps)) {
                if (!CORE_NODE_KEYS.has(k) && v !== undefined) extraProps[k] = v;
            }
        } else if (row.aiEdit?.type === 'add' && row.aiEdit.extraEdit) {
            Object.assign(extraProps, row.aiEdit.extraEdit);
        }

        const node: MindNode = {
            id,
            content: isAdd && row.aiEdit?.type === 'add' ? (row.aiEdit.content ?? '') : row.content,
            expand: isAdd && row.aiEdit?.type === 'add'
                ? (row.aiEdit.expand ?? true)
                : (typeof sourceProps.expand === 'boolean' ? sourceProps.expand : true),
            note: isAdd && row.aiEdit?.type === 'add'
                ? (row.aiEdit.note ?? '')
                : (typeof sourceProps.note === 'string' ? sourceProps.note : ''),
            hyperlinks: isAdd && row.aiEdit?.type === 'add'
                ? (row.aiEdit.hyperlinks ? [...row.aiEdit.hyperlinks] : [])
                : parseHyperlinks(sourceProps.hyperlinks),
            tags: isAdd && row.aiEdit?.type === 'add'
                ? (row.aiEdit.tags ? [...row.aiEdit.tags] : [])
                : parseTags(sourceProps.tags),
            children: [],
            ...(row.aiEdit ? {aiEdit: row.aiEdit} : {}),
            extraProps,
        };

        // Load-time normalization (`SPEC.md` 8.4): drop redundant update fields matching current values
        if (node.aiEdit?.type === 'update') {
            const edit = node.aiEdit;
            if (edit.content !== undefined && edit.content === node.content) delete edit.content;
            if (edit.expand !== undefined && edit.expand === node.expand) delete edit.expand;
            if (edit.note !== undefined && edit.note === node.note) delete edit.note;
            if (edit.hyperlinks !== undefined && JSON.stringify(edit.hyperlinks) === JSON.stringify(node.hyperlinks)) delete edit.hyperlinks;
            if (edit.tags !== undefined && JSON.stringify(edit.tags) === JSON.stringify(node.tags)) delete edit.tags;
            const remainingKeys = Object.keys(edit).filter(k => k !== 'type' && (edit as Record<string, unknown>)[k] !== undefined);
            if (remainingKeys.length === 0) delete node.aiEdit;
        }

        doc.nodes[id] = node;

        let parentId: string | undefined;
        for (let n = row.segments.length - 1; n >= 1 && parentId === undefined; n--) {
            parentId = idByPath[row.segments.slice(0, n).join('.')];
        }
        if (parentId !== undefined && doc.nodes[parentId]) {
            doc.nodes[parentId].children.push(id);
        } else {
            doc.roots.push(id);
        }
        idByPath[path] = id;
    }

    if (!doc.id) doc.id = crypto.randomUUID();
    return doc;
}

/** Serializes a `MindDocument` back to canonical `.mind` UTF-8 text. */
export function stringifyMind(doc: MindDocument): string {
    const entries: {numbering: string; rest: string}[] = [];
    const visited = new Set<string>();

    const writeNode = (id: string, path: string) => {
        const node = doc.nodes[id];
        if (!node || visited.has(id)) return;
        visited.add(id);

        const coreFields: Record<string, unknown> = {};
        if (node.expand === false) coreFields.expand = false;
        if (node.note !== '') coreFields.note = node.note;
        if (node.hyperlinks.length > 0) coreFields.hyperlinks = node.hyperlinks;
        if (node.tags.length > 0) coreFields.tags = node.tags;

        let lineText: string;
        let suffixProps: Record<string, unknown>;

        if (node.aiEdit?.type === 'add') {
            const addPayload: Record<string, unknown> = {
                type: 'add',
                ...(node.content ? {content: node.content} : {}),
                ...coreFields,
                ...(node.aiEdit.extraEdit ?? {}),
            };
            lineText = '""';
            suffixProps = {aiEdit: addPayload};
        } else {
            suffixProps = {
                id: node.id,
                ...coreFields,
                ...node.extraProps,
            };
            if (node.aiEdit?.type === 'delete') {
                suffixProps.aiEdit = {type: 'delete'};
            } else if (node.aiEdit?.type === 'update') {
                const updatePayload: Record<string, unknown> = {type: 'update'};
                if (node.aiEdit.content !== undefined) updatePayload.content = node.aiEdit.content;
                if (node.aiEdit.expand !== undefined) updatePayload.expand = node.aiEdit.expand;
                if (node.aiEdit.note !== undefined) updatePayload.note = node.aiEdit.note;
                if (node.aiEdit.hyperlinks !== undefined) updatePayload.hyperlinks = node.aiEdit.hyperlinks;
                if (node.aiEdit.tags !== undefined) updatePayload.tags = node.aiEdit.tags;
                if (node.aiEdit.extraEdit) Object.assign(updatePayload, node.aiEdit.extraEdit);
                suffixProps.aiEdit = updatePayload;
            }
            lineText = JSON.stringify(node.content);
        }

        const numbering = path.includes('.') ? path : `${path}.`;
        entries.push({numbering, rest: `${lineText}#${JSON.stringify(suffixProps)}#`});
        node.children.forEach((childId, idx) => writeNode(childId, `${path}.${idx + 1}`));
    };

    doc.roots.forEach((rootId, idx) => writeNode(rootId, `${idx + 1}`));

    const width = Math.max(0, ...entries.map(e => e.numbering.length));
    const lines = entries.map(e => `${e.numbering.padEnd(width)} ${e.rest}`);

    const meta: Record<string, unknown> = {
        formatVersion: doc.formatVersion || MIND_FORMAT_VERSION,
        id: doc.id || crypto.randomUUID(),
        ...doc.extraMeta,
    };
    lines.push(`$${JSON.stringify(meta)}$`);

    return `// .mind format v${MIND_FORMAT_VERSION} — https://zipmind.io\n${lines.join('\n')}\n`;
}

function removeSubtree(doc: MindDocument, targetId: string) {
    const collect = (id: string, acc: Set<string>) => {
        if (acc.has(id)) return;
        acc.add(id);
        for (const childId of doc.nodes[id]?.children ?? []) collect(childId, acc);
    };
    const toDelete = new Set<string>();
    collect(targetId, toDelete);

    doc.roots = doc.roots.filter(id => !toDelete.has(id));
    for (const node of Object.values(doc.nodes)) {
        if (!toDelete.has(node.id)) {
            node.children = node.children.filter(cid => !toDelete.has(cid));
        }
    }
    for (const id of toDelete) {
        delete doc.nodes[id];
    }
}

/** Accepts a pending `aiEdit` proposal on `nodeId` (`SPEC.md` Section 8.4). */
export function acceptAiEdit(doc: MindDocument, nodeId: string): void {
    const node = doc.nodes[nodeId];
    if (!node?.aiEdit) return;

    if (node.aiEdit.type === 'delete') {
        removeSubtree(doc, nodeId);
        return;
    }

    if (node.aiEdit.type === 'update') {
        if (node.aiEdit.content !== undefined) node.content = node.aiEdit.content;
        if (node.aiEdit.expand !== undefined) node.expand = node.aiEdit.expand;
        if (node.aiEdit.note !== undefined) node.note = node.aiEdit.note;
        if (node.aiEdit.hyperlinks !== undefined) node.hyperlinks = [...node.aiEdit.hyperlinks];
        if (node.aiEdit.tags !== undefined) node.tags = [...node.aiEdit.tags];
        if (node.aiEdit.extraEdit) Object.assign(node.extraProps, node.aiEdit.extraEdit);
        delete node.aiEdit;
        return;
    }

    if (node.aiEdit.type === 'add') {
        // Also promote any unconfirmed `add` ancestors so the accepted node is never orphaned on Discard
        const parentMap = new Map<string, string>();
        for (const n of Object.values(doc.nodes)) {
            for (const c of n.children) parentMap.set(c, n.id);
        }
        let cur: string | undefined = nodeId;
        while (cur) {
            const target = doc.nodes[cur];
            if (target?.aiEdit?.type === 'add') delete target.aiEdit;
            cur = parentMap.get(cur);
        }
    }
}

/** Discards a pending `aiEdit` proposal on `nodeId` (`SPEC.md` Section 8.4). */
export function discardAiEdit(doc: MindDocument, nodeId: string): void {
    const node = doc.nodes[nodeId];
    if (!node?.aiEdit) return;

    if (node.aiEdit.type === 'add') {
        removeSubtree(doc, nodeId);
        return;
    }

    if (node.aiEdit.type === 'update' || node.aiEdit.type === 'delete') {
        delete node.aiEdit;
    }
}

/** Returns pending `aiEdit` node IDs in pre-order (descendants under `delete` are collapsed into their root). */
export function collectPendingNodeIds(doc: MindDocument): string[] {
    const ids: string[] = [];
    const walk = (id: string) => {
        const node = doc.nodes[id];
        if (!node) return;
        if (node.aiEdit?.type === 'delete') {
            ids.push(id);
            return;
        }
        if (node.aiEdit) ids.push(id);
        for (const childId of node.children) walk(childId);
    };
    for (const rootId of doc.roots) walk(rootId);
    return ids;
}
