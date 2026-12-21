import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitCrop, dragCorner } from './boardCrop.js';

test('movement and scaling stay square, in frame and above the minimum size', () => {
  assert.deepEqual(fitCrop({ x: -4, y: 150, size: 20 }, 400, 240), { x: 0, y: 150, size: 64 });
  assert.deepEqual(fitCrop({ x: 200, y: 200, size: 500 }, 400, 240), { x: 160, y: 0, size: 240 });
  const initial = { x: 30, y: 50, size: 100 };
  assert.deepEqual(dragCorner(initial, 'nw', -100, -100, 400, 240), { x: 0, y: 20, size: 130 });
  assert.deepEqual(dragCorner(initial, 'se', -100, -100, 400, 240), { x: 30, y: 50, size: 64 });
});

test('read visible file order in either direction, abstain on missing or conflicting labels', async () => {
  const { fileOrder } = await import('./fileOrder.js');
  // Two distinct font metrics observed on small mobile and desktop boards.
  for (const [cell, short, tall, base, tail] of [[46, 5, 6, 1, 0], [87, 11, 14, 4, 1]]) {
    const labels = [...'abcdefgh'].map(letter => ({
      top: 'bdfh'.includes(letter) ? tall : short, bottom: letter === 'g' ? tail : base,
    }));
    assert.equal(fileOrder(labels, cell), 'white_bottom');
    assert.equal(fileOrder(labels.toReversed(), cell), 'black_bottom');
    assert.equal(fileOrder(labels.with(6, null), cell), null);
    assert.equal(fileOrder(labels.with(6, labels[0]), cell), null);
    assert.equal(fileOrder(labels.map(() => null), cell), null);
    assert.equal(fileOrder(labels.map(() => labels[6]), cell), null);
  }
});
