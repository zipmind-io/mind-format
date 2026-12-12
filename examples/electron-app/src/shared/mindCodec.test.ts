import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {acceptAiEdit, collectPendingNodeIds, discardAiEdit, parseMind, stringifyMind} from './mindCodec';

const assert = (cond: boolean, message: string) => {
    if (!cond) throw new Error(`Assertion failed: ${message}`);
};

const examplesDir = join(import.meta.dirname, '../../..');
const reviewText = readFileSync(join(examplesDir, 'ai-edit-review.mind'), 'utf8');
const doc = parseMind(reviewText);

assert(doc.roots.length === 1, 'Expected 1 root node');
assert((doc.nodes.core0003.extraProps.ext as Record<string, unknown>)?.obsidian !== undefined, 'Expected ext.obsidian preserved');

const pending = collectPendingNodeIds(doc);
assert(pending.length === 4, `Expected 4 pending aiEdit nodes, got ${pending.length}`);

// Round-trip before review must be byte-for-byte stable
const reserialized = stringifyMind(doc);
assert(reserialized === reviewText, 'Expected byte-for-byte round-trip parity with ai-edit-review.mind');

// Accept update on flow0001 and discard delete on lega0001
acceptAiEdit(doc, 'flow0001');
assert(doc.nodes.flow0001.content === 'Human-in-the-Loop Review (aiEdit)', 'Expected updated content applied');
assert(doc.nodes.flow0001.aiEdit === undefined, 'Expected aiEdit cleared on flow0001');

discardAiEdit(doc, 'lega0001');
assert(doc.nodes.lega0001 !== undefined && doc.nodes.lega0001.aiEdit === undefined, 'Expected lega0001 kept after discard delete');

console.log('mindCodec tests passed');
