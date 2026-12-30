import test from 'node:test';
import assert from 'node:assert/strict';
import {fingerprint, distance, focusScore, group, Index, manifest} from './analysis.mjs';

test('flat and falling gradients produce opposite signatures', () => {
  const flat = fingerprint(Array(81).fill(50));
  const gradient = fingerprint(Array.from({length:81}, (_, i) => 250-i));
  assert.equal(flat, 0n);
  assert.equal(distance(flat, gradient), 128);
  assert.throws(() => fingerprint([5]), RangeError);
});

test('adding constant brightness preserves relative comparisons', () => {
  const values = Array.from({length:81}, (_,i) => (i*19) % 120);
  assert.equal(fingerprint(values), fingerprint(values.map(n => n + 50)));
});

test('focus score detects local contrast', () => {
  const samples = Array(25).fill(50);
  assert.equal(focusScore(samples, 5), 0);
  samples[12] = 200;
  assert.ok(focusScore(samples, 5) > 0);
  assert.throws(() => focusScore([0,1], 1), RangeError);
});

test('the index matches exhaustive search over deterministic samples', () => {
  const index = new Index();
  const items = Array.from({length:160}, (_, i) =>
    BigInt((i * 36271) % 65537) << 64n | BigInt(i * 19));
  items.forEach((bits, i) => index.add(bits, i));
  for (const query of items.slice(0, 20)) {
    for (const radius of [0, 4, 8, 12, 16, 128]) {
      const actual = index.near(query, radius).sort((a,b) => a-b);
      const expected = items.flatMap((bits,i) => distance(query,bits) <= radius ? [i] : []);
      assert.deepEqual(actual, expected);
    }
  }
});

function frame(bits, id, focus = id) {
  return {bits, id, focus, name:'IMG.jpg', bytes:14, width:10, height:10};
}

test('a bridge connects two groups regardless of insertion order', () => {
  const frames = [frame(0n,0), frame(3n,1), frame(1n,2), frame(255n,3)];
  assert.deepEqual(group(frames, 1), [{ids:[0,1,2], best:2}, {ids:[3], best:3}]);
  assert.deepEqual(group(frames.reverse(), 1)[1], {ids:[2,1,0], best:2});
});

test('equal signatures retain all files and tie-break on import order', () => {
  const frames = [frame(1n, 7, 1),frame(1n, 1, 1),frame(1n, 3, 0)];
  assert.deepEqual(group(frames, 0), [{ids:[7,1,3],best:7}]);
});

test('empty inputs and threshold boundaries', () => {
  assert.deepEqual(group([], 1), []);
  for (const value of [-1, 1.2, 129]) assert.throws(() => group([], value), RangeError);
});

test('a manual pick with id zero overrides a suggestion, even for identical names', () => {
  const frames = [frame(1n,0),frame(1n,2)];
  const exportData = JSON.parse(JSON.stringify(manifest(frames,group(frames,0),[0],0)));
  assert.equal(exportData.groups[0].selected, 0);
  assert.equal(exportData.groups[0].suggested, 2);
  assert.deepEqual(exportData.groups[0].files.map(f=>f.id), [0,2]);
  assert.equal(exportData.groups[0].files[0].bits, undefined);
});
