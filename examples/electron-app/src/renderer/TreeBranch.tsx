import {For, Show} from 'solid-js';
import {createMutable} from 'solid-js/store';
import type {MindDocument, MindHyperlink, MindNode, MindTag} from '../shared/mindCodec';
import styles from './TreeBranch.module.css';

const BRANCH_PALETTE = ['#e5484d', '#f76b15', '#46a758', '#0091ff', '#8e4ec6', '#f5a623'];

export type WorkspaceState = {
    doc: MindDocument;
    selectedId: string;
    dirty: boolean;
    onAccept: (id: string) => void;
    onDiscard: (id: string) => void;
    onOpenUrl: (url: string) => void;
};

export function TreeBranch(props: {
    workspace: WorkspaceState;
    nodeId: string;
    depth: number;
    branchColor: string;
}) {
    const view = createMutable({
        get node(): MindNode | undefined {
            return props.workspace.doc.nodes[props.nodeId];
        },
        get isSelected(): boolean {
            return props.workspace.selectedId === props.nodeId;
        },
        get isRoot(): boolean {
            return props.depth === 0;
        },
        get proposalType(): 'add' | 'update' | 'delete' | null {
            return this.node?.aiEdit?.type ?? null;
        },
        get updatedTitle(): string | undefined {
            if (this.node?.aiEdit?.type === 'update' && this.node.aiEdit.content !== undefined) {
                return this.node.aiEdit.content;
            }
            return undefined;
        },
        get effectiveNote(): string {
            if (this.node?.aiEdit?.type === 'update' && this.node.aiEdit.note !== undefined) {
                return this.node.aiEdit.note;
            }
            return this.node?.note ?? '';
        },
        get effectiveTags(): MindTag[] {
            if (this.node?.aiEdit?.type === 'update' && this.node.aiEdit.tags !== undefined) {
                return this.node.aiEdit.tags;
            }
            return this.node?.tags ?? [];
        },
        get effectiveLinks(): MindHyperlink[] {
            if (this.node?.aiEdit?.type === 'update' && this.node.aiEdit.hyperlinks !== undefined) {
                return this.node.aiEdit.hyperlinks;
            }
            return this.node?.hyperlinks ?? [];
        },
        get extCount(): number {
            return Object.keys(this.node?.extraProps ?? {}).length;
        },
        get hasChildren(): boolean {
            return (this.node?.children.length ?? 0) > 0;
        },
        get showsChildren(): boolean {
            return this.hasChildren && (this.node?.expand ?? true);
        },
        get cardClass(): string {
            const list = [styles.nodeCard];
            if (this.isRoot) list.push(styles.rootCard);
            if (this.isSelected) list.push(styles.selectedCard);
            if (this.proposalType === 'add') list.push(styles.proposalAdd);
            if (this.proposalType === 'update') list.push(styles.proposalUpdate);
            if (this.proposalType === 'delete') list.push(styles.proposalDelete);
            return list.join(' ');
        },
        get badgeClass(): string {
            const list = [styles.proposalBadge];
            if (this.proposalType === 'add') list.push(styles.badgeAdd);
            if (this.proposalType === 'update') list.push(styles.badgeUpdate);
            if (this.proposalType === 'delete') list.push(styles.badgeDelete);
            return list.join(' ');
        },
        get badgeLabel(): string {
            if (this.proposalType === 'add') return '+ Proposed Add';
            if (this.proposalType === 'update') return '~ Proposed Edit';
            if (this.proposalType === 'delete') return '- Proposed Delete';
            return '';
        },
    });

    return (
        <Show when={view.node}>
            <div class={styles.branchGroup} style={{'--branch-color': props.branchColor}}>
                <div class={styles.nodeAnchor}>
                    <div
                        class={view.cardClass}
                        tabIndex={0}
                        data-node-id={props.nodeId}
                        onClick={() => {
                            props.workspace.selectedId = props.nodeId;
                        }}
                        onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                props.workspace.selectedId = props.nodeId;
                            }
                        }}
                    >
                        <div class={styles.topMetaRow}>
                            <Show when={view.proposalType !== null} fallback={<span />}>
                                <span class={view.badgeClass}>{view.badgeLabel}</span>
                            </Show>
                            <span class={styles.nodeIdBadge}>{props.nodeId}</span>
                        </div>

                        <Show
                            when={view.updatedTitle !== undefined}
                            fallback={<div class={styles.nodeTitle}>{view.node!.content || 'Untitled'}</div>}
                        >
                            <div class={styles.diffTitleBox}>
                                <div class={styles.oldTitle}>{view.node!.content}</div>
                                <div class={styles.newTitle}>{view.updatedTitle}</div>
                            </div>
                        </Show>

                        <Show when={view.effectiveTags.length > 0 || view.effectiveLinks.length > 0 || view.extCount > 0}>
                            <div class={styles.pillsRow}>
                                <For each={view.effectiveTags}>
                                    {tag => (
                                        <span class={styles.tagPill}>
                                            <span class={styles.tagDot} style={{background: tag.color}} />
                                            {tag.name}
                                        </span>
                                    )}
                                </For>
                                <For each={view.effectiveLinks}>
                                    {link => (
                                        <button
                                            type="button"
                                            class={styles.linkPill}
                                            title={link.url}
                                            onClick={e => {
                                                e.stopPropagation();
                                                props.workspace.onOpenUrl(link.url);
                                            }}
                                        >
                                            <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6">
                                                <path d="M6.5 9.5L9.5 6.5M5.5 11.5L4.2 12.8a2.1 2.1 0 01-3-3L2.5 8.5M10.5 4.5l1.3-1.3a2.1 2.1 0 013 3L13.5 7.5" stroke-linecap="round" />
                                            </svg>
                                            {link.name || link.url}
                                        </button>
                                    )}
                                </For>
                                <Show when={view.extCount > 0}>
                                    <span class={styles.extPill} title="Unknown extension properties preserved verbatim">
                                        ext ({view.extCount})
                                    </span>
                                </Show>
                            </div>
                        </Show>

                        <Show when={view.effectiveNote.length > 0}>
                            <div class={styles.notePreview}>{view.effectiveNote}</div>
                        </Show>

                        <Show when={view.proposalType !== null}>
                            <div class={styles.reviewActions}>
                                <button
                                    type="button"
                                    class={styles.acceptBtn}
                                    onClick={e => {
                                        e.stopPropagation();
                                        props.workspace.onAccept(props.nodeId);
                                    }}
                                >
                                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke-linecap="round" stroke-linejoin="round" />
                                    </svg>
                                    Accept
                                </button>
                                <button
                                    type="button"
                                    class={styles.discardBtn}
                                    onClick={e => {
                                        e.stopPropagation();
                                        props.workspace.onDiscard(props.nodeId);
                                    }}
                                >
                                    <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5" stroke-linecap="round" />
                                    </svg>
                                    Discard
                                </button>
                            </div>
                        </Show>
                    </div>

                    <Show when={view.hasChildren}>
                        <button
                            type="button"
                            class={styles.foldButton}
                            title={view.node!.expand ? 'Collapse subtree' : 'Expand subtree'}
                            onClick={e => {
                                e.stopPropagation();
                                if (view.node) {
                                    view.node.expand = !view.node.expand;
                                    props.workspace.dirty = true;
                                }
                            }}
                        >
                            {view.node!.expand ? '−' : `+${view.node!.children.length}`}
                        </button>
                    </Show>
                </div>

                <Show when={view.showsChildren}>
                    <div class={styles.childrenColumn}>
                        <For each={view.node!.children}>
                            {(childId, idx) => (
                                <div class={styles.childRow}>
                                    <TreeBranch
                                        workspace={props.workspace}
                                        nodeId={childId}
                                        depth={props.depth + 1}
                                        branchColor={props.depth === 0 ? BRANCH_PALETTE[idx() % BRANCH_PALETTE.length] : props.branchColor}
                                    />
                                </div>
                            )}
                        </For>
                    </div>
                </Show>
            </div>
        </Show>
    );
}
