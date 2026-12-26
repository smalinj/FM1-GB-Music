// SPDX-License-Identifier: GPL-3.0-only
import * as SQ from './sequencer.js';
import { normalizePatch } from './engine.js';
import { MASTER_CLOCK, NOISE_DIVISORS } from './apu.js';

export const UGE_VERSION = 6;
export const VBLANK_HZ = 4194304 / 70224;
export const HUGE_PERIODS = [
  44, 156, 262, 363, 457, 547, 631, 710, 786, 854, 923, 986, 1046, 1102, 1155,
  1205, 1253, 1297, 1339, 1379, 1417, 1452, 1486, 1517, 1546, 1575, 1602, 1627,
  1650, 1673, 1694, 1714, 1732, 1750, 1767, 1783, 1798, 1812, 1825, 1837, 1849,
  1860, 1871, 1881, 1890, 1899, 1907, 1915, 1923, 1930, 1936, 1943, 1949, 1954,
  1959, 1964, 1969, 1974, 1978, 1982, 1985, 1988, 1992, 1995, 1998, 2001, 2004,
  2006, 2009, 2011, 2013, 2015,
];

const EMPTY_NOTE = 90;
const FX_TONE_PORTA = 3;
const FX_SET_VOLUME = 12;
const FX_POSITION_JUMP = 11;
const FX_NOTE_CUT = 14;
const FX_SET_SPEED = 15;
const CHANNEL_KEYS = ['ch1', 'ch2', 'ch3', 'ch4'];
const WAVE_VOLUME_EFFECT = [0, 15, 5, 1];

const cell = () => ({ note: null, instrument: null, effectCode: null, effectParam: null, global: false });
const pattern = () => Array.from({ length: 64 }, cell);
const subpattern = () => Array.from({ length: 64 }, () => ({ note: null, jump: null, effectCode: null, effectParam: null }));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const copyState = (s) => s.map((x) => ({ ...x }));
const sameState = (a, b) => a.every((x, i) => x.note === b[i].note && x.ugeNote === b[i].ugeNote && x.volume === b[i].volume);

function defaultInstrument(family) {
  const base = { index: 0, name: '', length: null, subpatternEnabled: false, subpattern: subpattern() };
  if (family === 'duty') return { ...base, dutyCycle: 0, initialVolume: 0, volumeSweepChange: 0, frequencySweepTime: 0, frequencySweepShift: 0 };
  if (family === 'wave') return { ...base, volume: 0, waveIndex: 0 };
  return { ...base, initialVolume: 0, volumeSweepChange: 0, bitCount: 15 };
}

function envelopeChange(cp) {
  if (!cp.envPeriod) return 0;
  const amount = 8 - cp.envPeriod;
  return cp.envUp ? amount : -amount;
}

function noisePoly(note) {
  const n = (63 - note) & 0xff;
  if (n < 7) return n;
  const shift = Math.floor(n / 4) - 1;
  const divisor = (n & 3) + 4;
  return ((shift << 4) | divisor) & 0xff;
}

const NOISE_NOTES = Array.from({ length: 72 }, (_, note) => {
  const poly = noisePoly(note);
  const shift = poly >> 4;
  const divisor = poly & 7;
  return { note, poly, clock: MASTER_CLOCK / (NOISE_DIVISORS[divisor] << shift) };
});
const NOISE_RATES = [];
for (let shift = 0; shift < 14; shift++) for (let divisor = 0; divisor < 8; divisor++) {
  NOISE_RATES.push({ shift, divisor, clock: MASTER_CLOCK / (NOISE_DIVISORS[divisor] << shift) });
}

export function hugeRowDurations(b) {
  const why = SQ.checkPattern(b);
  if (why) throw new Error(`Invalid GB-1 pattern: ${why}`);
  const length = SQ.patLength(b), bpm = SQ.patTempo(b), swing = SQ.patSwing(b);
  const numerator = 44100 * 15;
  const per = Math.floor(numerator / bpm);
  const odd = Math.floor(per * (swing - 50) / 50);
  const targets = [];
  for (let k = 0; k <= length; k++) {
    const sample = Math.floor(k * numerator / bpm) + (k < length && k & 1 ? odd : 0);
    targets.push(Math.round(sample * 4194304 / (44100 * 70224)));
  }
  const durations = targets.slice(0, -1).map((v, i) => targets[i + 1] - v);
  if (durations.some((v) => v < 1 || v > 255)) throw new Error('The pattern tempo is outside the hUGE timer range');
  return durations;
}

export function patternToHugeSong(b, lanePatches, drumPatches, options = {}) {
  const durations = hugeRowDurations(b);
  const length = SQ.patLength(b);
  if (!Array.isArray(lanePatches) || lanePatches.length !== 3 || !Array.isArray(drumPatches) || drumPatches.length !== 4) {
    throw new Error('Three lane patches and four drum patches are required');
  }
  const lanes = lanePatches.map(normalizePatch);
  const drums = drumPatches.map(normalizePatch);
  const warnings = new Set();
  const warn = (message) => warnings.add(message);
  const dutyInstruments = [], waveInstruments = [], noiseInstruments = [], waves = [];
  const instrumentMaps = { duty: new Map(), wave: new Map(), noise: new Map() };
  const waveMap = new Map();
  const families = ['duty', 'duty', 'wave', 'noise'];
  const instrumentLists = { duty: dutyInstruments, wave: waveInstruments, noise: noiseInstruments };

  function waveIndex(values) {
    const key = values.join(',');
    if (waveMap.has(key)) return waveMap.get(key);
    if (waves.length >= 16) throw new Error('More than 16 hUGE waveforms are required');
    const index = waves.length;
    waves.push(Uint8Array.from(values));
    waveMap.set(key, index);
    return index;
  }

  function instrument(lane, patch, volume, silent = false) {
    const family = families[lane], cp = patch[CHANNEL_KEYS[lane]];
    let value;
    if (family === 'duty') {
      value = {
        name: `${patch.name} P${lane + 1}${silent ? ' MUTE' : ` V${volume}`}`.slice(0, 255),
        length: cp.length || null,
        dutyCycle: cp.duty,
        initialVolume: silent ? 0 : volume,
        volumeSweepChange: silent ? 0 : envelopeChange(cp),
        frequencySweepTime: lane === 0 ? cp.sweepPeriod : 0,
        frequencySweepShift: lane === 0 ? (cp.sweepNeg ? -cp.sweepShift : cp.sweepShift) : 0,
        subpatternEnabled: false,
        subpattern: subpattern(),
      };
    } else if (family === 'wave') {
      value = {
        name: `${patch.name} W${silent ? ' MUTE' : ` V${volume}`}`.slice(0, 255),
        length: cp.length || null,
        volume: silent ? 0 : volume,
        waveIndex: waveIndex(cp.wave),
        subpatternEnabled: false,
        subpattern: subpattern(),
      };
    } else {
      value = {
        name: `${patch.name} N${silent ? ' MUTE' : ` V${volume}`}`.slice(0, 255),
        length: cp.length || null,
        initialVolume: silent ? 0 : volume,
        volumeSweepChange: silent ? 0 : envelopeChange(cp),
        bitCount: cp.width7 ? 7 : 15,
        subpatternEnabled: false,
        subpattern: subpattern(),
      };
    }
    const key = JSON.stringify({ ...value, name: '' });
    if (instrumentMaps[family].has(key)) return instrumentMaps[family].get(key);
    const list = instrumentLists[family];
    if (list.length >= 15) throw new Error(`More than 15 hUGE ${family} instruments are required; simplify velocities or drum patches`);
    const index = list.length;
    value.index = index;
    list.push(value);
    instrumentMaps[family].set(key, index);
    return index;
  }

  function inspect(lane, patch) {
    const cp = patch[CHANNEL_KEYS[lane]];
    const prefix = `Lane ${lane + 1}`;
    if (cp.fine) warn(`${prefix}: fine tuning is rounded to the nearest hUGE semitone`);
    if (cp.delay) warn(`${prefix}: channel delay is not supported by hUGEDriver`);
    if (cp.pan !== 3) warn(`${prefix}: panoramic routing is not exported`);
    if (patch.vib.depth) warn(`${prefix}: vibrato is not exported`);
    if (patch.arp.on) warn(`${prefix}: arpeggios are not exported`);
    if (patch.release) warn(`${prefix}: release is replaced by an immediate note cut`);
    if (patch.porta) warn(`${prefix}: portamento between separate attacks is not exported; ties use hUGE portamento`);
  }

  function toneNote(lane, patch, note) {
    const cp = patch[CHANNEL_KEYS[lane]];
    let pitch = cp.fixed > 0 ? cp.fixed : note + cp.coarse + cp.fine / 100;
    if (lane === 2) pitch += 12;
    const rounded = Math.round(pitch), converted = rounded - 36;
    if (converted < 0 || converted > 71) warn(`Lane ${lane + 1}: notes outside C-3..B-8 are clamped to the hUGE range`);
    return clamp(converted, 0, 71);
  }

  function noiseNote(lane, patch, note) {
    const cp = patch.ch4;
    let shift = cp.shift, divisor = cp.divisor;
    if (cp.keyTrack) {
      const target = 440 * Math.pow(2, (note - 69) / 12) * 64;
      let best = NOISE_RATES[0], distance = Infinity;
      for (const rate of NOISE_RATES) {
        const d = Math.abs(Math.log2(rate.clock / target));
        if (d < distance) { distance = d; best = rate; }
      }
      shift = best.shift; divisor = best.divisor;
    }
    const clock = MASTER_CLOCK / (NOISE_DIVISORS[divisor] << shift);
    let best = NOISE_NOTES[0], distance = Infinity;
    for (const candidate of NOISE_NOTES) {
      const d = Math.abs(Math.log2(candidate.clock / clock));
      if (d < distance) { distance = d; best = candidate; }
    }
    if (best.clock !== clock) warn(`Lane ${lane + 1}: a noise clock is approximated by the nearest hUGE noise note`);
    return best.note;
  }

  function convertedNote(lane, patch, note) {
    return lane === 3 ? noiseNote(lane, patch, note) : toneNote(lane, patch, note);
  }

  function volume(lane, patch, st) {
    const cp = patch[CHANNEL_KEYS[lane]], velocity = st.accent ? 127 : st.vel;
    if (lane === 2) {
      let level = cp.level;
      if (level > 0 && patch.velSens) {
        if (velocity < 40) level = Math.min(3, level + 2);
        else if (velocity < 80) level = Math.min(3, level + 1);
      }
      return level;
    }
    let value = cp.vol;
    if (value > 0 && patch.velSens) value = Math.max(1, Math.round(value * velocity / 127));
    return value;
  }

  function baseVolume(lane, patch) {
    return lane === 2 ? patch.ch3.level : patch[CHANNEL_KEYS[lane]].vol;
  }

  function portaParam(patch, from, to) {
    const difference = Math.abs(HUGE_PERIODS[to] - HUGE_PERIODS[from]);
    if (!patch.porta) {
      warn('A tie with immediate pitch change uses the fastest hUGE portamento');
      return 255;
    }
    const param = Math.round(difference * 64 / (patch.porta * VBLANK_HZ));
    if (param < 1 || param > 255) warn('A tie portamento is clamped to the hUGE effect range');
    return clamp(param || 1, 1, 255);
  }

  function patchFor(lane, note) {
    return lane < 3 ? lanes[lane] : drums[SQ.DRUM_OF[note % 12]];
  }

  function renderPass(initial) {
    const result = Array.from({ length: 4 }, pattern), states = copyState(initial);
    for (let lane = 0; lane < 4; lane++) {
      const state = states[lane];
      for (let step = 0; step < length; step++) {
        const st = SQ.getStep(b, lane, step), patch = patchFor(lane, st.note), target = result[lane][step];
        inspect(lane, patch);
        target.lane = lane; target.patch = patch; target.previousNote = state.note; target.previousUgeNote = state.ugeNote;
        target.currentVolume = state.volume;
        if (st.rest) {
          target.effectCode = FX_NOTE_CUT; target.effectParam = 0;
          state.note = -1; state.ugeNote = -1; state.volume = 0;
          continue;
        }
        if (st.tie && state.note >= 0 && st.note === state.note) continue;
        const converted = convertedNote(lane, patch, st.note);
        if (st.tie && state.note >= 0 && lane < 3) {
          target.note = converted;
          target.effectCode = FX_TONE_PORTA;
          target.effectParam = portaParam(patch, state.ugeNote, converted);
          state.note = st.note; state.ugeNote = converted;
          continue;
        }
        if (st.tie && state.note >= 0) warn('Lane 4: a tie to another noise is exported as a new attack');
        const vol = volume(lane, patch, st);
        target.note = converted;
        target.volume = vol;
        target.instrument = instrument(lane, patch, lane === 3 ? vol : baseVolume(lane, patch));
        if (lane < 3) {
          target.effectCode = FX_SET_VOLUME;
          target.effectParam = lane === 2 ? WAVE_VOLUME_EFFECT[vol] : vol;
        }
        state.note = st.note; state.ugeNote = converted; state.volume = vol;
      }
    }
    return { cells: result, states };
  }

  function clearMusicalEffect(target) {
    const lane = target.lane, patch = target.patch;
    if (target.effectCode === FX_SET_VOLUME) {
      target.instrument = instrument(lane, patch, target.volume);
    } else if (target.effectCode === FX_NOTE_CUT) {
      target.note = target.previousUgeNote >= 0 ? target.previousUgeNote : 0;
      target.instrument = instrument(lane, patch, 0, true);
      target.volume = 0;
      warn(`Lane ${lane + 1}: a rest sharing a global-effect row uses a silent instrument`);
    } else if (target.effectCode === FX_TONE_PORTA) {
      target.instrument = instrument(lane, patch, target.currentVolume);
      warn(`Lane ${lane + 1}: a tie sharing a global-effect row is exported as a new attack`);
    } else {
      throw new Error('Unable to place a hUGE global effect');
    }
    target.effectCode = null; target.effectParam = null;
  }

  function placeGlobal(cells, row, code, param) {
    const rowCells = cells.map((p) => p[row]);
    let target = rowCells.find((c) => !c.global && c.effectCode === null);
    if (!target) {
      const fallback = [...rowCells].reverse();
      target = fallback.find((c) => !c.global && c.effectCode === FX_NOTE_CUT) ||
        fallback.find((c) => !c.global && c.effectCode === FX_SET_VOLUME) ||
        fallback.find((c) => !c.global && c.effectCode === FX_TONE_PORTA);
      if (!target) throw new Error(`Unable to place hUGE effect ${code.toString(16)} on row ${row}`);
      clearMusicalEffect(target);
    }
    target.effectCode = code; target.effectParam = param; target.global = true;
  }

  const empty = Array.from({ length: 4 }, () => ({ note: -1, ugeNote: -1, volume: 0 }));
  const intro = renderPass(empty);
  const loop = renderPass(intro.states);
  if (!sameState(loop.states, intro.states)) throw new Error('This pattern does not have a stable tied loop');
  const patterns = [intro.cells, loop.cells];
  for (const cells of patterns) {
    for (let row = 0; row < length; row++) {
      if (row === 0 || durations[row] !== durations[row - 1]) placeGlobal(cells, row, FX_SET_SPEED, durations[row]);
    }
    placeGlobal(cells, length - 1, FX_POSITION_JUMP, 2);
  }

  const duty = Array.from({ length: 15 }, (_, i) => dutyInstruments[i] || { ...defaultInstrument('duty'), index: i });
  const wave = Array.from({ length: 15 }, (_, i) => waveInstruments[i] || { ...defaultInstrument('wave'), index: i });
  const noise = Array.from({ length: 15 }, (_, i) => noiseInstruments[i] || { ...defaultInstrument('noise'), index: i });
  const allWaves = Array.from({ length: 16 }, (_, i) => waves[i] || new Uint8Array(32));
  const totalTicks = durations.reduce((a, v) => a + v, 0);
  const bpm = SQ.patTempo(b);
  const actualBpm = 15 * VBLANK_HZ * length / totalTicks;
  if (Math.abs(actualBpm - bpm) > 0.01) warn(`Tempo is quantized to ${actualBpm.toFixed(3)} BPM by the VBlank tick`);
  return {
    version: UGE_VERSION,
    name: String(options.name || 'FM1 PATTERN').slice(0, 255),
    artist: String(options.artist || 'FM1-GB-Music').slice(0, 255),
    comment: `FM-1 STEP: ${bpm} BPM, swing ${SQ.patSwing(b)}%, ${length} steps`,
    filename: String(options.filename || 'fm1-pattern').slice(0, 255),
    dutyInstruments: duty,
    waveInstruments: wave,
    noiseInstruments: noise,
    waves: allWaves,
    ticksPerRow: durations[0],
    timerEnabled: false,
    timerDivider: 0,
    patterns: [...intro.cells, ...loop.cells],
    sequence: [
      { splitPattern: false, channels: [0, 1, 2, 3] },
      { splitPattern: false, channels: [4, 5, 6, 7] },
    ],
    huge: { rowDurations: durations, totalTicks, actualBpm, targetBpm: bpm, warnings: [...warnings] },
  };
}

function textBytes(value) {
  const bytes = new TextEncoder().encode(String(value ?? ''));
  if (bytes.length > 255) throw new Error('A UGE string exceeds 255 UTF-8 bytes');
  return bytes;
}

export function saveUGESong(song) {
  const size = 1024 * 1024;
  const buffer = new ArrayBuffer(size), view = new DataView(buffer);
  let offset = 0;
  const u8 = (value) => { view.setUint8(offset, value); offset += 1; };
  const i8 = (value) => { view.setInt8(offset, value); offset += 1; };
  const u32 = (value) => { view.setUint32(offset, value >>> 0, true); offset += 4; };
  const text = (value) => {
    const bytes = textBytes(value);
    u8(bytes.length);
    new Uint8Array(buffer, offset, 255).set(bytes);
    offset += 255;
  };
  const sub = (instrument) => {
    i8(instrument.subpatternEnabled ? 1 : 0);
    for (let n = 0; n < 64; n++) {
      const c = instrument.subpattern?.[n] || { note: null, jump: null, effectCode: null, effectParam: null };
      u32(c.note ?? EMPTY_NOTE); u32(0); u32(c.jump ?? 0); u32(c.effectCode ?? 0); u8(c.effectParam ?? 0);
    }
  };
  const duty = (instrument, type) => {
    const i = instrument || defaultInstrument('duty');
    u32(type); text(i.name || '');
    u32(i.length !== null ? 64 - i.length : 0); u8(i.length === null ? 0 : 1); u8(i.initialVolume || 0);
    u32((i.volumeSweepChange || 0) < 0 ? 1 : 0); u8(i.volumeSweepChange ? 8 - Math.abs(i.volumeSweepChange) : 0);
    u32(i.frequencySweepTime || 0); u32((i.frequencySweepShift || 0) < 0 ? 1 : 0); u32(Math.abs(i.frequencySweepShift || 0));
    u8(i.dutyCycle || 0); u32(0); u32(0); u32(0); sub(i);
  };
  const wave = (instrument, type) => {
    const i = instrument || defaultInstrument('wave');
    u32(type); text(i.name || '');
    u32(i.length !== null ? 256 - i.length : 0); u8(i.length === null ? 0 : 1); u8(0); u32(0); u8(0);
    u32(0); u32(0); u32(0); u8(0); u32(i.volume || 0); u32(i.waveIndex || 0); u32(0); sub(i);
  };
  const noise = (instrument, type) => {
    const i = instrument || defaultInstrument('noise');
    u32(type); text(i.name || '');
    u32(i.length !== null ? 64 - i.length : 0); u8(i.length === null ? 0 : 1); u8(i.initialVolume || 0);
    u32((i.volumeSweepChange || 0) < 0 ? 1 : 0); u8(i.volumeSweepChange ? 8 - Math.abs(i.volumeSweepChange) : 0);
    u32(0); u32(0); u32(0); u8(0); u32(0); u32(0); u32(i.bitCount === 7 ? 1 : 0); sub(i);
  };

  u32(UGE_VERSION); text(song.name); text(song.artist); text(song.comment);
  for (let n = 0; n < 15; n++) duty(song.dutyInstruments[n], 0);
  for (let n = 0; n < 15; n++) wave(song.waveInstruments[n], 1);
  for (let n = 0; n < 15; n++) noise(song.noiseInstruments[n], 2);
  for (let n = 0; n < 16; n++) for (let m = 0; m < 32; m++) u8(song.waves[n]?.[m] || 0);
  u32(song.ticksPerRow); i8(song.timerEnabled ? 1 : 0); u32(song.timerDivider || 0);
  u32(song.patterns.length);
  song.patterns.forEach((p, key) => {
    if (p.length !== 64) throw new Error('A UGE pattern must have 64 rows');
    u32(key);
    for (const c of p) {
      u32(c.note ?? EMPTY_NOTE); u32(c.instrument === null ? 0 : c.instrument + 1); u32(0);
      u32(c.effectCode ?? 0); u8(c.effectParam ?? 0);
    }
  });
  for (let track = 0; track < 4; track++) {
    u32(song.sequence.length + 1);
    for (const order of song.sequence) u32(order.channels[track]);
    u32(0);
  }
  for (let n = 0; n < 16; n++) u32(0);
  return new Uint8Array(buffer.slice(0, offset));
}

const NOTE_NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];
function noteName(note, asm = false) {
  if (note === null) return '___';
  const octave = 3 + Math.floor(note / 12), name = NOTE_NAMES[note % 12];
  if (asm) return name.replace('s', '#') + (name.includes('s') ? String(octave) : `_${octave}`);
  return name + (name.includes('s') ? String(octave) : `_${octave}`);
}
const hex3 = (code, param) => ((code << 8) | param).toString(16).toUpperCase().padStart(3, '0');
const symbol = (name) => {
  const result = String(name).replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z_]/.test(result) ? result : `_${result}`;
};
const instrumentAt = (song, family, index) => song[`${family}Instruments`][index] || defaultInstrument(family);

function instrumentBytes(song, family, index) {
  const i = instrumentAt(song, family, index);
  if (family === 'duty') {
    const sweep = ((i.frequencySweepTime || 0) << 4) | ((i.frequencySweepShift || 0) < 0 ? 8 : 0) | Math.abs(i.frequencySweepShift || 0);
    const lenDuty = ((i.dutyCycle || 0) << 6) | (i.length !== null ? (64 - i.length) & 63 : 0);
    let envelope = (i.initialVolume << 4) | (i.volumeSweepChange > 0 ? 8 : 0);
    if (i.volumeSweepChange) envelope |= 8 - Math.abs(i.volumeSweepChange);
    return [sweep, lenDuty, envelope, 0, 0x80 | (i.length !== null ? 0x40 : 0)];
  }
  if (family === 'wave') return [
    i.length !== null ? (256 - i.length) & 255 : 0, (i.volume || 0) << 5, i.waveIndex || 0, 0, 0x80 | (i.length !== null ? 0x40 : 0),
  ];
  let highmask = i.length !== null ? (64 - i.length) & 63 : 0;
  if (i.length !== null) highmask |= 0x40;
  if (i.bitCount === 7) highmask |= 0x80;
  let envelope = (i.initialVolume << 4) | (i.volumeSweepChange > 0 ? 8 : 0);
  if (i.volumeSweepChange) envelope |= 8 - Math.abs(i.volumeSweepChange);
  return [envelope, 0, highmask, 0, 0];
}

function packedWaves(song) {
  return Array.from({ length: 16 }, (_, w) => Array.from({ length: 16 }, (_, n) =>
    ((song.waves[w]?.[n * 2] || 0) << 4) | (song.waves[w]?.[n * 2 + 1] || 0)));
}

export function exportHugeC(rawSong, rawName = 'fm1_pattern') {
  const song = rawSong, name = symbol(rawName), out = ['#include "hUGEDriver.h"', '#include <stddef.h>', ''];
  out.push(`static const unsigned char ${name}_order_cnt = ${song.sequence.length * 2};`, '');
  song.patterns.forEach((p, index) => {
    out.push(`static const unsigned char ${name}_P${index}[] = {`);
    for (const c of p) out.push(`    DN(${noteName(c.note)},${c.instrument === null ? 0 : c.instrument + 1},0x${hex3(c.effectCode ?? 0, c.effectParam ?? 0)}),`);
    out.push('};', '');
  });
  for (let track = 0; track < 4; track++) {
    const orders = song.sequence.map((s) => `${name}_P${s.channels[track]}`).join(',');
    out.push(`static const unsigned char* ${name}_order${track + 1}[] = {${orders}};`);
  }
  out.push('');
  for (const family of ['duty', 'wave', 'noise']) {
    const type = family === 'duty' ? 'hUGEDutyInstr_t' : family === 'wave' ? 'hUGEWaveInstr_t' : 'hUGENoiseInstr_t';
    out.push(`static const ${type} ${name}_${family}_instruments[] = {`);
    for (let i = 0; i < 15; i++) {
      const bytes = instrumentBytes(song, family, i);
      if (family === 'noise') out.push(`    {${bytes[0]},0,${bytes[2]},0,0},`);
      else out.push(`    {${bytes[0]},${bytes[1]},${bytes[2]},0,${bytes[4]}},`);
    }
    out.push('};', '');
  }
  out.push(`static const unsigned char ${name}_waves[] = {`);
  for (const wave of packedWaves(song)) out.push(`    ${wave.join(',')},`);
  out.push('};', '');
  out.push(`const hUGESong_t ${name} = {${song.ticksPerRow},&${name}_order_cnt,${name}_order1,${name}_order2,${name}_order3,${name}_order4,${name}_duty_instruments,${name}_wave_instruments,${name}_noise_instruments,NULL,${name}_waves};`, '');
  return out.join('\n');
}

export function exportHugeASM(rawSong, rawName = 'fm1_pattern') {
  const song = rawSong, name = symbol(rawName), out = ['include "hUGE.inc"', '', `SECTION "${name} Song Data", ROMX`, '', `${name}::`, `db ${song.ticksPerRow}`, `dw ${name}_order_cnt`, `dw ${name}_order1, ${name}_order2, ${name}_order3, ${name}_order4`, `dw ${name}_duty_instruments, ${name}_wave_instruments, ${name}_noise_instruments`, `dw ${name}_routines`, `dw ${name}_waves`, '', `${name}_order_cnt: db ${song.sequence.length * 2}`];
  for (let track = 0; track < 4; track++) {
    const orders = song.sequence.map((s) => `${name}_P${s.channels[track]}`).join(',');
    out.push(`${name}_order${track + 1}: dw ${orders}`);
  }
  out.push('');
  song.patterns.forEach((p, index) => {
    out.push(`${name}_P${index}:`);
    for (const c of p) out.push(` dn ${noteName(c.note, true)},${c.instrument === null ? 0 : c.instrument + 1},$${hex3(c.effectCode ?? 0, c.effectParam ?? 0)}`);
    out.push('');
  });
  for (const family of ['duty', 'wave', 'noise']) {
    out.push(`${name}_${family}_instruments:`);
    for (let i = 0; i < 15; i++) {
      const bytes = instrumentBytes(song, family, i), prefix = family === 'duty' ? 'Duty' : family === 'wave' ? 'Wave' : 'Noise';
      out.push(`${name}_it${prefix}Inst${i}:`);
      if (family === 'noise') out.push(`db ${bytes[0]}`, 'dw 0', `db ${bytes[2]}`, 'ds 2');
      else out.push(`db ${bytes[0]}`, `db ${bytes[1]}`, `db ${bytes[2]}`, 'dw 0', `db ${bytes[4]}`);
      out.push('');
    }
  }
  out.push(`${name}_routines:`);
  for (let i = 0; i < 16; i++) out.push(`${name}_Routine${i}:`, 'ret');
  out.push('', `${name}_waves:`);
  packedWaves(song).forEach((wave, i) => out.push(`${name}_wave${i}: db ${wave.join(',')}`));
  out.push('');
  return out.join('\n');
}
