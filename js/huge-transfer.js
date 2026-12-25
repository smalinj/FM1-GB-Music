// SPDX-License-Identifier: GPL-3.0-only
import * as SQ from './sequencer.js';
import { unpackPatch } from './engine.js';

export class HugeTransfer {
  constructor({ send, onExport, onError, onStatus }) {
    this.send = send;
    this.onExport = onExport;
    this.onError = onError;
    this.onStatus = onStatus || (() => {});
    this.active = null;
    this.rx = null;
  }

  get busy() { return this.active !== null; }

  request(format, slot) {
    if (this.busy) return false;
    this.active = { format, slot, stage: 'pattern', pattern: null, patches: new Map(), queue: [], index: 0, current: null };
    this.rx = null;
    this.onStatus(`Reading FM-1 pattern ${slot + 1}...`);
    this.send(0x5f, slot);
    return true;
  }

  cancel() { this.active = null; this.rx = null; }

  fail(message) {
    this.active = null;
    this.rx = null;
    this.onError(new Error(message));
  }

  begin(kind, slot) {
    this.rx = { kind, slot, bytes: [], lo: 0, sum: 0 };
  }

  nextPatch() {
    const a = this.active;
    if (a.index >= a.queue.length) {
      const lanePatches = a.laneSlots.map((slot) => {
        const key = slot === SQ.SLOT_PLAYING ? 'live' : String(slot);
        return unpackPatch(a.patches.get(key));
      });
      const result = { format: a.format, slot: a.slot, pattern: a.pattern, lanePatches };
      this.active = null;
      this.rx = null;
      this.onExport(result);
      return;
    }
    a.current = a.queue[a.index++];
    a.stage = 'patches';
    this.onStatus(`Reading FM-1 ${a.current.live ? 'current patch' : `patch slot ${a.current.slot + 1}`}...`);
    this.send(a.current.live ? 0x5d : 0x5c, a.current.live ? 0 : a.current.slot);
  }

  patternDone(r) {
    const a = this.active;
    const bytes = Uint8Array.from(r.bytes), why = SQ.checkPattern(bytes);
    if (why) { this.fail(`The FM-1 pattern is invalid: ${why}`); return; }
    a.pattern = bytes;
    a.laneSlots = [0, 1, 2].map((lane) => SQ.laneSlot(bytes, lane));
    const seen = new Set();
    a.queue = [];
    for (const slot of a.laneSlots) {
      const key = slot === SQ.SLOT_PLAYING ? 'live' : String(slot);
      if (seen.has(key)) continue;
      seen.add(key);
      a.queue.push({ key, slot, live: slot === SQ.SLOT_PLAYING });
    }
    a.index = 0;
    this.nextPatch();
  }

  patchDone(r) {
    const a = this.active, current = a.current;
    a.patches.set(current.key, Uint8Array.from(r.bytes));
    this.nextPatch();
  }

  done(r) {
    const expected = r.kind === 'pattern' ? SQ.PAT_BYTES : 64;
    const sum = r.bytes.reduce((a, b) => a + b, 0) & 0x3fff;
    if (r.bytes.length !== expected || r.sum !== sum) {
      this.fail(`A ${r.kind} from the FM-1 arrived damaged; ignored.`);
      return;
    }
    this.rx = null;
    if (r.kind === 'pattern') this.patternDone(r);
    else this.patchDone(r);
  }

  handle(d1, d2) {
    const a = this.active;
    if (!a) return false;
    if (a.stage === 'pattern') {
      if (d1 === 0x61) { this.fail(`FM-1 pattern slot ${d2 + 1} is empty, damaged, or unavailable.`); return true; }
      if (d1 === 0x60) { this.begin('pattern', d2); return true; }
      if (!this.rx || this.rx.kind !== 'pattern') return false;
      if (d1 === 0x62) { this.rx.lo = d2; return true; }
      if (d1 === 0x63) { this.rx.bytes.push(this.rx.lo | (d2 << 7)); return true; }
      if (d1 === 0x64) { this.rx.sum = d2; return true; }
      if (d1 === 0x65) { this.rx.sum |= d2 << 7; this.done(this.rx); return true; }
      return false;
    }
    if (d1 === 0x36) { this.fail(`FM-1 patch slot ${d2 + 1} is empty or unavailable.`); return true; }
    if (d1 === 0x30 || d1 === 0x37) { this.begin('patch', d2); return true; }
    if (!this.rx || this.rx.kind !== 'patch') return false;
    if (d1 === 0x32) { this.rx.lo = d2; return true; }
    if (d1 === 0x33) { this.rx.bytes.push(this.rx.lo | (d2 << 7)); return true; }
    if (d1 === 0x34) { this.rx.sum = d2; return true; }
    if (d1 === 0x35) { this.rx.sum |= d2 << 7; this.done(this.rx); return true; }
    return false;
  }
}
