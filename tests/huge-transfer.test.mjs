// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import * as SQ from '../js/sequencer.js';
import { defaultPatch, packPatch } from '../js/engine.js';
import { HugeTransfer } from '../js/huge-transfer.js';

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log(`  ok    ${name}`); }
  catch (e) { fail++; console.log(`  FAIL  ${name}: ${e.stack}`); }
}

function harness() {
  const sent = [], exports = [], errors = [], statuses = [];
  const transfer = new HugeTransfer({
    send: (cc, value) => sent.push([cc, value]),
    onExport: (x) => exports.push(x),
    onError: (e) => errors.push(e.message),
    onStatus: (x) => statuses.push(x),
  });
  return { transfer, sent, exports, errors, statuses };
}

function frame(h, begin, slot, bytes, sumFix = 0) {
  h.transfer.handle(begin, slot);
  let sum = 0;
  for (const b of bytes) {
    const lo = b & 127, hi = b >> 7;
    h.transfer.handle(begin === 0x60 ? 0x62 : 0x32, lo);
    h.transfer.handle(begin === 0x60 ? 0x63 : 0x33, hi);
    sum += b;
  }
  sum = (sum + sumFix) & 0x3fff;
  h.transfer.handle(begin === 0x60 ? 0x64 : 0x34, sum & 127);
  h.transfer.handle(begin === 0x60 ? 0x65 : 0x35, sum >> 7);
}

const pattern = () => {
  const b = SQ.newPattern();
  SQ.setLaneSlot(b, 0, SQ.SLOT_PLAYING);
  SQ.setLaneSlot(b, 1, 0);
  SQ.setLaneSlot(b, 2, SQ.SLOT_PLAYING);
  SQ.setStep(b, 0, 0, { note: 60, vel: 100 });
  return SQ.sealPattern(b);
};

console.log('HUGE FM-1 TRANSFER');

check('pattern, current patch and referenced slot are read in order before export', () => {
  const h = harness(), b = pattern(), live = defaultPatch(), stored = defaultPatch();
  live.name = 'LIVE'; stored.name = 'STORED';
  assert.equal(h.transfer.request('uge', 2), true);
  assert.equal(h.transfer.request('c', 3), false);
  assert.deepEqual(h.sent, [[0x5f, 2]]);
  frame(h, 0x60, 2, b);
  assert.deepEqual(h.sent.slice(1), [[0x5d, 0], [0x5c, 0]].slice(0, 1));
  frame(h, 0x37, 7, packPatch(live));
  assert.deepEqual(h.sent.at(-1), [0x5c, 0]);
  frame(h, 0x30, 0, packPatch(stored));
  assert.equal(h.exports.length, 1);
  assert.equal(h.errors.length, 0);
  assert.equal(h.exports[0].format, 'uge');
  assert.equal(h.exports[0].slot, 2);
  assert.deepEqual(h.exports[0].pattern, b);
  assert.deepEqual(h.exports[0].lanePatches.map((p) => p.name), ['LIVE', 'STORED', 'LIVE']);
  assert.equal(h.transfer.busy, false);
});

check('a bad pattern CRC stops the transfer before any patch request', () => {
  const h = harness(), b = pattern();
  b[20] ^= 1;
  h.transfer.request('c', 0);
  frame(h, 0x60, 0, b);
  assert.equal(h.exports.length, 0);
  assert.equal(h.sent.length, 1);
  assert.ok(h.errors[0].includes('CRC'));
  assert.equal(h.transfer.busy, false);
});

check('an empty pattern slot and a bad transfer checksum are refused', () => {
  const h = harness();
  h.transfer.request('asm', 4);
  h.transfer.handle(0x61, 4);
  assert.ok(h.errors[0].includes('empty'));
  const i = harness(), b = pattern();
  i.transfer.request('uge', 0);
  frame(i, 0x60, 0, b, 1);
  assert.equal(i.exports.length, 0);
  assert.ok(i.errors[0].includes('damaged'));
});

check('a damaged patch stops the export instead of substituting browser data', () => {
  const h = harness(), b = pattern(), p = packPatch(defaultPatch());
  h.transfer.request('uge', 0);
  frame(h, 0x60, 0, b);
  frame(h, 0x37, 0, p, 1);
  assert.equal(h.exports.length, 0);
  assert.ok(h.errors[0].includes('damaged'));
  assert.equal(h.transfer.busy, false);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
