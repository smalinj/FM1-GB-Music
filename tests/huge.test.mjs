// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import * as SQ from '../js/sequencer.js';
import { defaultPatch } from '../js/engine.js';
import { patternToHugeSong, saveUGESong, exportHugeC, exportHugeASM, hugeRowDurations, VBLANK_HZ } from '../js/huge.js';

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log(`  ok    ${name}`); }
  catch (e) { fail++; console.log(`  FAIL  ${name}: ${e.message}`); }
}
const patches = () => {
  const p = [defaultPatch(), defaultPatch(), defaultPatch()];
  p[0].name = 'LEAD'; p[0].ch1.duty = 1; p[0].ch1.vol = 15;
  p[1].name = 'BASS'; p[1].ch2.duty = 3; p[1].ch2.vol = 12; p[1].ch2.coarse = -12;
  p[2].name = 'WAVE'; p[2].ch3.level = 2; p[2].ch3.wave = Array.from({ length: 32 }, (_, i) => i & 15);
  return p;
};
const drums = () => {
  const d = Array.from({ length: 4 }, () => defaultPatch());
  d.forEach((p, i) => { p.name = ['KICK', 'SNARE', 'HAT', 'TOM'][i]; p.ch4.vol = 15; p.ch4.shift = i + 1; p.ch4.divisor = i; });
  return d;
};
const convert = (b, p = patches(), d = drums(), options = {}) => patternToHugeSong(b, p, d, options);
const make = (length = 16, bpm = 120, swing = 50) => {
  const b = SQ.newPattern(); SQ.setLength(b, length); SQ.setTempo(b, bpm); SQ.setSwing(b, swing); return b;
};
const seal = (b) => SQ.sealPattern(b);
const effect = (cells, row, code) => cells.find((p) => p[row].effectCode === code)?.[row];

function readUGE(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let offset = 0;
  const u8 = () => v.getUint8(offset++);
  const u32 = () => { const x = v.getUint32(offset, true); offset += 4; return x; };
  const text = () => { const n = u8(); const s = new TextDecoder().decode(b.slice(offset, offset + n)); offset += 255; return s; };
  const version = u32(), name = text(), artist = text(), comment = text();
  offset += 45 * 1385 + 16 * 32;
  const ticksPerRow = u32(), timerEnabled = !!u8(), timerDivider = u32(), count = u32(), patterns = [], keys = [];
  for (let p = 0; p < count; p++) {
    keys.push(u32());
    const rows = [];
    for (let r = 0; r < 64; r++) {
      const note = u32(), instrument = u32(); u32();
      const effectCode = u32(), effectParam = u8();
      rows.push({ note: note === 90 ? null : note, instrument: instrument ? instrument - 1 : null,
        effectCode: effectCode || effectParam ? effectCode : null, effectParam: effectCode || effectParam ? effectParam : null });
    }
    patterns.push(rows);
  }
  const orders = [];
  for (let track = 0; track < 4; track++) {
    const countWithExtra = u32(), values = [];
    for (let i = 0; i < countWithExtra; i++) values.push(u32());
    orders.push(values);
  }
  for (let i = 0; i < 16; i++) u32();
  return { version, name, artist, comment, ticksPerRow, timerEnabled, timerDivider, patterns, keys, orders, offset, length: b.length };
}

console.log('HUGE STEP EXPORT');

check('one STEP pattern becomes an intro and a looping order, each with four 64-row channels', () => {
  const song = convert(seal(make()));
  assert.equal(song.patterns.length, 8);
  assert.ok(song.patterns.every((p) => p.length === 64));
  assert.deepEqual(song.sequence.map((s) => s.channels), [[0, 1, 2, 3], [4, 5, 6, 7]]);
  assert.equal(song.timerEnabled, false);
  assert.equal(song.dutyInstruments.length, 15);
  assert.equal(song.waveInstruments.length, 15);
  assert.equal(song.noiseInstruments.length, 15);
  assert.equal(song.waves.length, 16);
});

check('pulse, wave and noise notes keep their channel-specific pitch mapping', () => {
  const b = make(4);
  SQ.setStep(b, 0, 0, { note: 60, vel: 100 });
  SQ.setStep(b, 1, 0, { note: 60, vel: 100 });
  SQ.setStep(b, 2, 0, { note: 60, vel: 100 });
  SQ.setStep(b, 3, 0, { note: 60, vel: 100 });
  const song = convert(seal(b));
  assert.equal(song.patterns[0][0].note, 24);
  assert.equal(song.patterns[1][0].note, 12);
  assert.equal(song.patterns[2][0].note, 36);
  const noise = song.patterns[3][0].note;
  const n = (63 - noise) & 255;
  const poly = n < 7 ? n : (((Math.floor(n / 4) - 1) << 4) | ((n & 3) + 4)) & 255;
  assert.equal(poly, 0x01);
});

check('velocity, accent, rests and same-note ties translate without losing their meaning', () => {
  const b = make(4), p = patches();
  p[0].ch1.vol = 15;
  SQ.setStep(b, 0, 0, { note: 60, vel: 64, accent: 0, tie: 0 });
  SQ.setStep(b, 0, 1, { note: 60, vel: 64, tie: 1 });
  SQ.setStep(b, 0, 2, { vel: 0 });
  SQ.setStep(b, 0, 3, { note: 60, vel: 127, accent: 1, tie: 0 });
  const song = convert(seal(b), p);
  const intro = song.patterns[0];
  assert.equal(intro[0].effectCode, 12);
  assert.equal(intro[0].effectParam, 8);
  assert.equal(intro[1].note, null);
  assert.equal(intro[2].effectCode, 14);
  assert.equal(intro[3].effectCode, 12);
  assert.equal(intro[3].effectParam, 15);
});

check('a tie to another note uses portamento and a noise tie is reported as a new attack', () => {
  const b = make(3);
  SQ.setStep(b, 0, 0, { note: 60, vel: 100, tie: 0 });
  SQ.setStep(b, 0, 1, { note: 64, vel: 100, tie: 1 });
  SQ.setStep(b, 3, 0, { note: 60, vel: 100, tie: 0 });
  SQ.setStep(b, 3, 1, { note: 62, vel: 100, tie: 1 });
  const song = convert(seal(b));
  assert.equal(song.patterns[0][1].effectCode, 3);
  assert.ok(song.patterns[0][1].effectParam >= 1);
  assert.notEqual(song.patterns[3][1].effectCode, 3);
  assert.ok(song.huge.warnings.some((x) => x.includes('Lane 4')));
});

check('a tie on step zero attacks in the intro but sustains in the stable loop', () => {
  const b = make(1);
  SQ.setStep(b, 0, 0, { note: 60, vel: 100, tie: 1 });
  const song = convert(seal(b));
  assert.equal(song.patterns[0][0].note, 24);
  assert.equal(song.patterns[4][0].note, null);
  for (const p of [0, 4]) {
    const jump = effect(song.patterns.slice(p, p + 4), 0, 11);
    assert.equal(jump.effectParam, 2);
  }
});

check('row durations preserve the sample-accurate STEP grid and swing direction', () => {
  const straight = seal(make(16, 120, 50));
  const d = hugeRowDurations(straight);
  const expected = [];
  let previous = 0;
  for (let k = 1; k <= 16; k++) {
    const target = Math.round(Math.floor(k * 44100 * 15 / 120) * 4194304 / (44100 * 70224));
    expected.push(target - previous); previous = target;
  }
  assert.deepEqual(d, expected);
  assert.ok(d.every((x) => x >= 1 && x <= 255));
  const swung = hugeRowDurations(seal(make(4, 120, 75)));
  assert.ok(swung[0] > swung[1]);
  assert.ok(swung[1] < swung[2]);
});

check('speed effects reproduce every changed row duration and report the quantized tempo', () => {
  const b = seal(make(8, 125, 61));
  const d = hugeRowDurations(b), song = convert(b);
  assert.equal(song.ticksPerRow, d[0]);
  for (const base of [0, 4]) {
    const channels = song.patterns.slice(base, base + 4);
    for (let row = 0; row < 8; row++) {
      if (row === 0 || d[row] !== d[row - 1]) {
        const fx = effect(channels, row, 15);
        assert.ok(fx, `missing speed effect on row ${row}`);
        assert.equal(fx.effectParam, d[row]);
      }
    }
    assert.equal(effect(channels, 7, 11).effectParam, 2);
  }
  const expectedBpm = 15 * VBLANK_HZ * 8 / d.reduce((a, x) => a + x, 0);
  assert.equal(song.huge.actualBpm, expectedBpm);
  assert.ok(Math.abs(expectedBpm - 125) < 1);
});

check('the UGE v6 binary round-trips every cell, pattern key, order and timing field', () => {
  const b = make(4, 130, 55);
  SQ.setStep(b, 0, 0, { note: 60, vel: 90 });
  SQ.setStep(b, 1, 1, { note: 48, vel: 80 });
  SQ.setStep(b, 2, 2, { note: 72, vel: 100 });
  SQ.setStep(b, 3, 3, { note: 38, vel: 127, accent: 1 });
  const song = convert(seal(b), patches(), drums(), { name: 'TEST LOOP' });
  const bytes = saveUGESong(song), read = readUGE(bytes);
  assert.equal(read.version, 6);
  assert.equal(read.name, 'TEST LOOP');
  assert.equal(read.ticksPerRow, song.ticksPerRow);
  assert.equal(read.timerEnabled, false);
  assert.equal(read.timerDivider, 0);
  assert.deepEqual(read.keys, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(read.patterns.length, 8);
  for (let p = 0; p < 8; p++) for (let r = 0; r < 64; r++) {
    const actual = read.patterns[p][r], expected = song.patterns[p][r];
    assert.equal(actual.note, expected.note, `note p${p} r${r}`);
    assert.equal(actual.instrument, expected.instrument, `instrument p${p} r${r}`);
    assert.equal(actual.effectCode, expected.effectCode, `effect p${p} r${r}`);
    assert.equal(actual.effectParam, expected.effectCode === null ? null : expected.effectParam, `param p${p} r${r}`);
  }
  assert.deepEqual(read.orders, [
    [0, 4, 0], [1, 5, 0], [2, 6, 0], [3, 7, 0],
  ]);
  assert.equal(read.offset, read.length);
  assert.equal(read.length, 72486);
});

check('GBDK C and RGBDS assembly contain the same notes, effects, instruments and orders', () => {
  const b = make(2);
  SQ.setStep(b, 0, 0, { note: 60, vel: 100 });
  const song = convert(seal(b));
  const c = exportHugeC(song, 'my loop'), asm = exportHugeASM(song, 'my loop');
  assert.ok(c.includes('const hUGESong_t my_loop ='));
  assert.ok(c.includes('DN(C_5,1,0x'));
  assert.ok(c.includes('my_loop_order1[] = {my_loop_P0,my_loop_P4}'));
  assert.ok(c.includes('static const hUGEDutyInstr_t my_loop_duty_instruments[]'));
  assert.ok(c.includes('static const hUGEWaveInstr_t my_loop_wave_instruments[]'));
  assert.ok(c.includes('static const hUGENoiseInstr_t my_loop_noise_instruments[]'));
  assert.ok(asm.includes('my_loop::'));
  assert.ok(asm.includes(' dn C_5,1,$'));
  assert.ok(asm.includes('my_loop_order1: dw my_loop_P0,my_loop_P4'));
  assert.ok(asm.includes('my_loop_duty_instruments:'));
  assert.ok(asm.includes('my_loop_wave0: db '));
});

check('unsupported synth modulation is reported instead of silently imported', () => {
  const b = make(1), p = patches();
  SQ.setStep(b, 0, 0, { note: 60, vel: 100 });
  p[0].vib.depth = 2; p[0].arp.on = 1; p[0].release = 2; p[0].ch1.delay = 4; p[0].ch1.pan = 1; p[0].ch1.fine = 20;
  const song = convert(seal(b), p);
  for (const word of ['vibrato', 'arpeggios', 'release', 'delay', 'panoramic', 'fine tuning']) {
    assert.ok(song.huge.warnings.some((x) => x.includes(word)), word);
  }
});

check('deterministic random patterns keep stable loops and valid UGE framing', () => {
  let seed = 0x12345678;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 0x100000000; };
  for (let n = 0; n < 40; n++) {
    const b = SQ.newPattern();
    SQ.setLength(b, 1 + Math.floor(random() * 64));
    SQ.setTempo(b, 40 + Math.floor(random() * 261));
    SQ.setSwing(b, 50 + Math.floor(random() * 26));
    for (let lane = 0; lane < 4; lane++) for (let step = 0; step < SQ.patLength(b); step++) {
      const action = random();
      if (action < 0.58) SQ.setStep(b, lane, step, { note: 36 + Math.floor(random() * 72), vel: 1 + Math.floor(random() * 127), accent: random() < 0.1 ? 1 : 0, tie: 0 });
      else if (action < 0.76) SQ.setStep(b, lane, step, { note: 36 + Math.floor(random() * 72), vel: 1 + Math.floor(random() * 127), tie: 1 });
      else SQ.setStep(b, lane, step, { vel: 0 });
    }
    const song = patternToHugeSong(SQ.sealPattern(b), [defaultPatch(), defaultPatch(), defaultPatch()], Array.from({ length: 4 }, () => defaultPatch()));
    const read = readUGE(saveUGESong(song));
    assert.equal(read.patterns.length, 8);
    assert.equal(read.offset, read.length);
  }
});

check('more than 15 required noise instruments is refused explicitly', () => {
  const b = make(16), d = drums();
  for (let step = 0; step < 15; step++) SQ.setStep(b, 3, step, { note: 60, vel: Math.round((step + 1) * 127 / 15), tie: 0 });
  SQ.setStep(b, 3, 15, { vel: 0 });
  assert.throws(() => convert(SQ.sealPattern(b), patches(), d), /More than 15 hUGE noise instruments/);
});

check('an invalid or damaged STEP frame is refused', () => {
  const b = make();
  SQ.setStep(b, 0, 0, { note: 60, vel: 100 });
  assert.throws(() => convert(b), /CRC/);
  assert.throws(() => hugeRowDurations(new Uint8Array(528)), /Invalid GB-1 pattern/);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
