import {createEffect, For, on, onCleanup, onMount, Show} from 'solid-js';
import {createMutable} from 'solid-js/store';
import {
    acceptAiEdit,
    collectPendingNodeIds,
    discardAiEdit,
    type MindDocument,
    type MindNode,
    newNodeId,
    parseMind,
    stringifyMind,
} from '../shared/mindCodec';
import styles from './App.module.css';
import {TreeBranch, type WorkspaceState} from './TreeBranch';

const FALLBACK_SAMPLE = `// .mind format v2 — https://zipmind.io
1.      ".mind Open Format"#{"id":"root0001"}#
1.1     "Plain-Text Core"#{"id":"core0001"}#
1.1.1   "Depth by segment count, sibling order by line\\nGit-diff friendly"#{"id":"core0002","tags":[{"name":"Core","color":"#3b82f6"}]}#
1.1.2   "Lossless unknown JSON pass-through"#{"id":"core0003","note":"Third-party tools can attach namespaced metadata safely","ext":{"obsidian":{"blockId":"mind-open-ext"}}}#
1.2     "AI Editing Workflow"#{"id":"flow0001","aiEdit":{"type":"update","content":"Human-in-the-Loop Review (aiEdit)","note":"Agents propose structured edits; humans Accept or Discard per node","hyperlinks":[{"name":"ZipMind","url":"https://zipmind.io"}]}}#
1.2.1   "Never overwrite human drafts directly"#{"id":"flow0002"}#
1.2.2   ""#{"aiEdit":{"type":"add","content":"Zero-dependency CLI validator","note":"Prints {\\"ok\\":true} with exit code 0 when valid","tags":[{"name":"Proposed","color":"#10b981"}]}}#
1.2.2.1 ""#{"aiEdit":{"type":"add","content":"Single-file Node.js 18+ script"}}#
1.3     "Legacy opaque binary format"#{"id":"lega0001","aiEdit":{"type":"delete"}}#
1.3.1   "Removed together with its parent branch"#{"id":"lega0002"}#
\${"formatVersion":2,"id":"8b1e3f2a-4c9d-4e7a-9b21-1f5e6a8c0d3e"}$
`;

export function App() {
    const initialDoc = parseMind(FALLBACK_SAMPLE);

    const state = createMutable({
        filePath: null as string | null,
        fileName: 'ai-edit-review.mind',
        viewMode: 'split' as 'canvas' | 'split',
        notice: '',
        rawDraft: '',
        rawEdited: false,
        tagDraftName: '',
        tagDraftColor: '#3b82f6',
        linkDraftName: '',
        linkDraftUrl: '',
        reviewCursor: 0,
    });

    const workspace = createMutable<WorkspaceState>({
        doc: initialDoc,
        selectedId: initialDoc.roots[0] ?? '',
        dirty: false,
        onAccept(id: string) {
            acceptAiEdit(this.doc, id);
            this.dirty = true;
            if (!this.doc.nodes[this.selectedId]) {
                this.selectedId = this.doc.roots[0] ?? '';
            }
        },
        onDiscard(id: string) {
            discardAiEdit(this.doc, id);
            this.dirty = true;
            if (!this.doc.nodes[this.selectedId]) {
                this.selectedId = this.doc.roots[0] ?? '';
            }
        },
        onOpenUrl(url: string) {
            if (window.mindBridge) {
                void window.mindBridge.openExternal(url);
            } else {
                window.open(url, '_blank', 'noopener,noreferrer');
            }
        },
    });

    const derived = createMutable({
        get selectedNode(): MindNode | undefined {
            return workspace.doc.nodes[workspace.selectedId];
        },
        get parentOfSelected(): string | null {
            for (const node of Object.values(workspace.doc.nodes)) {
                if (node.children.includes(workspace.selectedId)) return node.id;
            }
            return null;
        },
        get canDeleteSelected(): boolean {
            if (!this.selectedNode) return false;
            if (workspace.doc.roots.length <= 1 && workspace.doc.roots.includes(workspace.selectedId)) return false;
            return true;
        },
        get pendingIds(): string[] {
            return collectPendingNodeIds(workspace.doc);
        },
        get serializedText(): string {
            return stringifyMind(workspace.doc);
        },
        get extraPropsJson(): string {
            const extra = this.selectedNode?.extraProps ?? {};
            return Object.keys(extra).length > 0 ? JSON.stringify(extra, null, 2) : '';
        },
        get totalNodesCount(): number {
            return Object.keys(workspace.doc.nodes).length;
        },
    });

    const loadPayload = (filePath: string | null, fileName: string, text: string, flash?: string) => {
        const parsed = parseMind(text);
        state.filePath = filePath;
        state.fileName = fileName;
        workspace.doc = parsed;
        const firstPending = collectPendingNodeIds(parsed)[0];
        workspace.selectedId = firstPending ?? parsed.roots[0] ?? '';
        workspace.dirty = false;
        state.rawEdited = false;
        state.rawDraft = stringifyMind(parsed);
        if (flash) {
            state.notice = flash;
            setTimeout(() => {
                if (state.notice === flash) state.notice = '';
            }, 3200);
        }
    };

    const addChildNode = () => {
        const target = derived.selectedNode;
        if (!target) return;
        const id = newNodeId(candidate => candidate in workspace.doc.nodes);
        workspace.doc.nodes[id] = {
            id,
            content: 'New Topic',
            expand: true,
            note: '',
            hyperlinks: [],
            tags: [],
            children: [],
            extraProps: {},
        };
        target.expand = true;
        target.children.push(id);
        workspace.selectedId = id;
        workspace.dirty = true;
    };

    const addSiblingNode = () => {
        if (!derived.selectedNode) return;
        const id = newNodeId(candidate => candidate in workspace.doc.nodes);
        workspace.doc.nodes[id] = {
            id,
            content: 'New Sibling Topic',
            expand: true,
            note: '',
            hyperlinks: [],
            tags: [],
            children: [],
            extraProps: {},
        };
        const parentId = derived.parentOfSelected;
        if (parentId && workspace.doc.nodes[parentId]) {
            const siblings = workspace.doc.nodes[parentId].children;
            const idx = siblings.indexOf(workspace.selectedId);
            siblings.splice(idx + 1, 0, id);
        } else {
            const rootIdx = workspace.doc.roots.indexOf(workspace.selectedId);
            workspace.doc.roots.splice(rootIdx + 1, 0, id);
        }
        workspace.selectedId = id;
        workspace.dirty = true;
    };

    const saveCurrentDocument = async () => {
        const text = derived.serializedText;
        if (!window.mindBridge) return;
        const saved = await window.mindBridge.saveFile(state.filePath, text);
        if (saved) {
            state.filePath = saved.filePath;
            state.fileName = saved.fileName;
            workspace.dirty = false;
            state.notice = 'Saved';
            setTimeout(() => {
                if (state.notice === 'Saved') state.notice = '';
            }, 2000);
        }
    };

    createEffect(
        on(
            () => derived.serializedText,
            latest => {
                if (!state.rawEdited) {
                    state.rawDraft = latest;
                }
            }
        )
    );

    onMount(() => {
        if (window.mindBridge) {
            void window.mindBridge.loadInitial().then(payload => {
                loadPayload(payload.filePath, payload.fileName, payload.text);
            });
            const disposeWatch = window.mindBridge.onExternalChange(payload => {
                loadPayload(payload.filePath, payload.fileName, payload.text, 'Reloaded external Agent changes');
            });
            onCleanup(disposeWatch);
        } else {
            state.rawDraft = derived.serializedText;
        }

        const onWindowKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement | null)?.tagName;
            const inInput = tag === 'INPUT' || tag === 'TEXTAREA';

            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void saveCurrentDocument();
                return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
                e.preventDefault();
                if (window.mindBridge) {
                    void window.mindBridge.openFile().then(picked => {
                        if (picked) loadPayload(picked.filePath, picked.fileName, picked.text);
                    });
                }
                return;
            }
            if (inInput) return;

            if (e.key === 'Tab') {
                e.preventDefault();
                addChildNode();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                addSiblingNode();
            }
        };

        window.addEventListener('keydown', onWindowKeyDown);
        onCleanup(() => window.removeEventListener('keydown', onWindowKeyDown));
    });

    return (
        <div class={styles.appShell}>
            <header class={styles.topBar}>
                <div class={styles.brandCluster}>
                    <span class={styles.brandMark}>.m</span>
                    <div class={styles.filePill} title={state.filePath ?? state.fileName}>
                        <span class={styles.fileNameText}>{state.fileName}</span>
                        <Show when={workspace.dirty}>
                            <span class={styles.dirtyDot} title="Unsaved changes" />
                        </Show>
                    </div>
                    <Show when={state.notice.length > 0}>
                        <span class={styles.statusNotice}>{state.notice}</span>
                    </Show>
                </div>

                <div class={styles.toolbarGroup}>
                    <button
                        type="button"
                        class={styles.toolBtn}
                        onClick={() => {
                            const freshId = crypto.randomUUID();
                            const freshText = `// .mind format v2 — https://zipmind.io\n1. "Central Topic"#{"id":"root0001"}#\n\${"formatVersion":2,"id":"${freshId}"}$\n`;
                            loadPayload(null, 'untitled.mind', freshText);
                        }}
                    >
                        New
                    </button>
                    <button
                        type="button"
                        class={styles.toolBtn}
                        onClick={() => {
                            if (window.mindBridge) {
                                void window.mindBridge.openFile().then(picked => {
                                    if (picked) loadPayload(picked.filePath, picked.fileName, picked.text);
                                });
                            }
                        }}
                    >
                        Open
                    </button>
                    <button
                        type="button"
                        class={`${styles.toolBtn} ${styles.primaryBtn}`}
                        onClick={() => {
                            void saveCurrentDocument();
                        }}
                    >
                        Save
                    </button>

                    <span class={styles.divider} />

                    <button
                        type="button"
                        class={styles.toolBtn}
                        disabled={!derived.selectedNode}
                        onClick={() => {
                            addChildNode();
                        }}
                    >
                        + Child
                    </button>
                    <button
                        type="button"
                        class={styles.toolBtn}
                        disabled={!derived.selectedNode}
                        onClick={() => {
                            addSiblingNode();
                        }}
                    >
                        + Sibling
                    </button>

                    <span class={styles.divider} />

                    <div class={styles.segmentedToggle}>
                        <button
                            type="button"
                            class={`${styles.segOption} ${state.viewMode === 'canvas' ? styles.segActive : ''}`}
                            onClick={() => {
                                state.viewMode = 'canvas';
                            }}
                        >
                            Canvas
                        </button>
                        <button
                            type="button"
                            class={`${styles.segOption} ${state.viewMode === 'split' ? styles.segActive : ''}`}
                            onClick={() => {
                                state.viewMode = 'split';
                            }}
                        >
                            Split .mind
                        </button>
                    </div>
                </div>
            </header>

            <Show when={derived.pendingIds.length > 0}>
                <div class={styles.reviewBanner}>
                    <div class={styles.reviewSummary}>
                        <span class={styles.countChip}>{derived.pendingIds.length} Pending</span>
                        <span>
                            AI Agent edit proposals (<code>aiEdit</code>) awaiting human review
                        </span>
                    </div>
                    <div class={styles.reviewControls}>
                        <button
                            type="button"
                            class={styles.navBtn}
                            onClick={() => {
                                const list = derived.pendingIds;
                                if (list.length === 0) return;
                                state.reviewCursor = (state.reviewCursor - 1 + list.length) % list.length;
                                const targetId = list[state.reviewCursor];
                                workspace.selectedId = targetId;
                                document.querySelector(`[data-node-id="${targetId}"]`)?.scrollIntoView({behavior: 'smooth', block: 'center'});
                            }}
                        >
                            Prev
                        </button>
                        <button
                            type="button"
                            class={styles.navBtn}
                            onClick={() => {
                                const list = derived.pendingIds;
                                if (list.length === 0) return;
                                state.reviewCursor = (state.reviewCursor + 1) % list.length;
                                const targetId = list[state.reviewCursor];
                                workspace.selectedId = targetId;
                                document.querySelector(`[data-node-id="${targetId}"]`)?.scrollIntoView({behavior: 'smooth', block: 'center'});
                            }}
                        >
                            Next
                        </button>
                        <button
                            type="button"
                            class={styles.acceptAllBtn}
                            onClick={() => {
                                for (const id of [...derived.pendingIds]) {
                                    acceptAiEdit(workspace.doc, id);
                                }
                                workspace.dirty = true;
                                if (!workspace.doc.nodes[workspace.selectedId]) {
                                    workspace.selectedId = workspace.doc.roots[0] ?? '';
                                }
                            }}
                        >
                            Accept All
                        </button>
                        <button
                            type="button"
                            class={styles.discardAllBtn}
                            onClick={() => {
                                for (const id of [...derived.pendingIds]) {
                                    discardAiEdit(workspace.doc, id);
                                }
                                workspace.dirty = true;
                                if (!workspace.doc.nodes[workspace.selectedId]) {
                                    workspace.selectedId = workspace.doc.roots[0] ?? '';
                                }
                            }}
                        >
                            Discard All
                        </button>
                    </div>
                </div>
            </Show>

            <div class={styles.mainBody}>
                <div class={styles.workspaceColumn}>
                    <main class={styles.canvasStage}>
                        <div class={styles.rootsStack}>
                            <For each={workspace.doc.roots}>
                                {rootId => (
                                    <TreeBranch workspace={workspace} nodeId={rootId} depth={0} branchColor="#007acc" />
                                )}
                            </For>
                        </div>
                    </main>

                    <Show when={state.viewMode === 'split'}>
                        <section class={styles.sourcePane}>
                            <div class={styles.sourceHeader}>
                                <span>
                                    Live <code>.mind</code> Plain-Text Wire Format
                                </span>
                                <Show when={state.rawEdited}>
                                    <button
                                        type="button"
                                        class={styles.applyRawBtn}
                                        onClick={() => {
                                            loadPayload(state.filePath, state.fileName, state.rawDraft, 'Parsed raw .mind text');
                                            workspace.dirty = true;
                                        }}
                                    >
                                        Parse Raw Edits
                                    </button>
                                </Show>
                            </div>
                            <textarea
                                class={styles.sourceEditor}
                                spellcheck={false}
                                value={state.rawDraft}
                                onInput={e => {
                                    state.rawDraft = e.currentTarget.value;
                                    state.rawEdited = true;
                                }}
                            />
                        </section>
                    </Show>
                </div>

                <aside class={styles.inspectorPane}>
                    <Show
                        when={derived.selectedNode}
                        fallback={<div class={styles.emptyInspector}>Select any node on the canvas to edit its core .mind properties.</div>}
                    >
                        <div class={styles.inspectorTitleRow}>
                            <h2 class={styles.inspectorHeading}>
                                Node <code>{derived.selectedNode!.id}</code>
                            </h2>
                            <button
                                type="button"
                                class={styles.deleteNodeBtn}
                                disabled={!derived.canDeleteSelected}
                                onClick={() => {
                                    const targetId = workspace.selectedId;
                                    const fallbackId = derived.parentOfSelected ?? workspace.doc.roots.find(r => r !== targetId) ?? '';
                                    const collect = (id: string, acc: Set<string>) => {
                                        acc.add(id);
                                        for (const cid of workspace.doc.nodes[id]?.children ?? []) collect(cid, acc);
                                    };
                                    const drop = new Set<string>();
                                    collect(targetId, drop);
                                    workspace.doc.roots = workspace.doc.roots.filter(r => !drop.has(r));
                                    for (const n of Object.values(workspace.doc.nodes)) {
                                        if (!drop.has(n.id)) n.children = n.children.filter(c => !drop.has(c));
                                    }
                                    for (const id of drop) delete workspace.doc.nodes[id];
                                    workspace.selectedId = fallbackId;
                                    workspace.dirty = true;
                                }}
                            >
                                Delete
                            </button>
                        </div>

                        <div class={styles.fieldGroup}>
                            <label class={styles.fieldLabel}>
                                Content <code>\n multi-line</code>
                            </label>
                            <textarea
                                class={styles.textAreaInput}
                                rows={3}
                                value={derived.selectedNode!.content}
                                onInput={e => {
                                    if (derived.selectedNode) {
                                        derived.selectedNode.content = e.currentTarget.value;
                                        workspace.dirty = true;
                                    }
                                }}
                            />
                        </div>

                        <div class={styles.fieldGroup}>
                            <label class={styles.fieldLabel}>
                                Note <code>note</code>
                            </label>
                            <textarea
                                class={styles.textAreaInput}
                                rows={3}
                                placeholder="Attach context or references..."
                                value={derived.selectedNode!.note}
                                onInput={e => {
                                    if (derived.selectedNode) {
                                        derived.selectedNode.note = e.currentTarget.value;
                                        workspace.dirty = true;
                                    }
                                }}
                            />
                        </div>

                        <div class={styles.fieldGroup}>
                            <label class={styles.fieldLabel}>
                                Tags <code>tags</code>
                            </label>
                            <Show when={derived.selectedNode!.tags.length > 0}>
                                <div class={styles.tagsWrap}>
                                    <For each={derived.selectedNode!.tags}>
                                        {(tag, idx) => (
                                            <span class={styles.editableTag}>
                                                <span class={styles.swatch} style={{background: tag.color}} />
                                                {tag.name}
                                                <button
                                                    type="button"
                                                    class={styles.removeItemBtn}
                                                    onClick={() => {
                                                        derived.selectedNode?.tags.splice(idx(), 1);
                                                        workspace.dirty = true;
                                                    }}
                                                >
                                                    ×
                                                </button>
                                            </span>
                                        )}
                                    </For>
                                </div>
                            </Show>
                            <div class={styles.inlineAddRow}>
                                <input
                                    type="color"
                                    class={styles.colorSelect}
                                    value={state.tagDraftColor}
                                    onInput={e => {
                                        state.tagDraftColor = e.currentTarget.value;
                                    }}
                                />
                                <input
                                    type="text"
                                    class={styles.textInput}
                                    placeholder="Tag name"
                                    value={state.tagDraftName}
                                    onInput={e => {
                                        state.tagDraftName = e.currentTarget.value;
                                    }}
                                />
                                <button
                                    type="button"
                                    class={styles.smallAddBtn}
                                    onClick={() => {
                                        const name = state.tagDraftName.trim();
                                        if (!name || !derived.selectedNode) return;
                                        derived.selectedNode.tags.push({name, color: state.tagDraftColor});
                                        state.tagDraftName = '';
                                        workspace.dirty = true;
                                    }}
                                >
                                    Add
                                </button>
                            </div>
                        </div>

                        <div class={styles.fieldGroup}>
                            <label class={styles.fieldLabel}>
                                Hyperlinks <code>hyperlinks</code>
                            </label>
                            <Show when={derived.selectedNode!.hyperlinks.length > 0}>
                                <div class={styles.linksList}>
                                    <For each={derived.selectedNode!.hyperlinks}>
                                        {(link, idx) => (
                                            <div class={styles.linkRow}>
                                                <button
                                                    type="button"
                                                    class={styles.linkAnchor}
                                                    onClick={() => {
                                                        workspace.onOpenUrl(link.url);
                                                    }}
                                                >
                                                    {link.name ? `${link.name} (${link.url})` : link.url}
                                                </button>
                                                <button
                                                    type="button"
                                                    class={styles.removeLinkBtn}
                                                    onClick={() => {
                                                        derived.selectedNode?.hyperlinks.splice(idx(), 1);
                                                        workspace.dirty = true;
                                                    }}
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        )}
                                    </For>
                                </div>
                            </Show>
                            <input
                                type="text"
                                class={styles.textInput}
                                placeholder="Optional label (e.g. Docs)"
                                value={state.linkDraftName}
                                onInput={e => {
                                    state.linkDraftName = e.currentTarget.value;
                                }}
                            />
                            <div class={styles.inlineAddRow}>
                                <input
                                    type="url"
                                    class={styles.textInput}
                                    placeholder="https://..."
                                    value={state.linkDraftUrl}
                                    onInput={e => {
                                        state.linkDraftUrl = e.currentTarget.value;
                                    }}
                                />
                                <button
                                    type="button"
                                    class={styles.smallAddBtn}
                                    onClick={() => {
                                        const url = state.linkDraftUrl.trim();
                                        const name = state.linkDraftName.trim();
                                        if (!url || !derived.selectedNode) return;
                                        derived.selectedNode.hyperlinks.push(name ? {name, url} : {url});
                                        state.linkDraftName = '';
                                        state.linkDraftUrl = '';
                                        workspace.dirty = true;
                                    }}
                                >
                                    Add
                                </button>
                            </div>
                        </div>

                        <Show when={derived.extraPropsJson.length > 0}>
                            <div class={styles.fieldGroup}>
                                <label class={styles.fieldLabel}>Preserved Extensions (Golden Rule)</label>
                                <pre class={styles.extCodeBox}>{derived.extraPropsJson}</pre>
                            </div>
                        </Show>
                    </Show>
                </aside>
            </div>

            <footer class={styles.footerBar}>
                <div class={styles.shortcutHints}>
                    <span>{derived.totalNodesCount} nodes</span>
                    <span>
                        <kbd>Tab</kbd> Add Child
                    </span>
                    <span>
                        <kbd>Enter</kbd> Add Sibling
                    </span>
                    <span>
                        <kbd>Cmd/Ctrl+S</kbd> Save
                    </span>
                </div>
                <button
                    type="button"
                    class={styles.zipmindCredit}
                    onClick={() => {
                        workspace.onOpenUrl('https://zipmind.io');
                    }}
                >
                    Reference Core + aiEdit Studio · Full Canvas Editor at zipmind.io →
                </button>
            </footer>
        </div>
    );
}
