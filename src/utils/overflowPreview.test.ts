import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { isTextClipped, placeOverflowPreview } from './overflowPreview';

const exactFit = { clientWidth: 100, clientHeight: 32, scrollWidth: 100, scrollHeight: 32 };

test('detects single-line and multiline overflow but not exact fits or hidden text', () => {
  assert.equal(isTextClipped(exactFit), false);
  assert.equal(isTextClipped({ ...exactFit, scrollWidth: 101 }), true);
  assert.equal(isTextClipped({ ...exactFit, scrollHeight: 48 }), true);
  assert.equal(isTextClipped({ ...exactFit, clientWidth: 0 }, true), false);
  assert.equal(isTextClipped(exactFit, true), true);
});

test('places the card below the trigger when there is room', () => {
  assert.deepEqual(
    placeOverflowPreview({ left: 90, top: 90, bottom: 110 }, { width: 250, height: 72 }, { width: 500, height: 440 }),
    { left: 90, top: 116, maxHeight: 72 },
  );
});

test('flips above the trigger and keeps the card inside the right edge', () => {
  assert.deepEqual(
    placeOverflowPreview({ left: 320, top: 380, bottom: 400 }, { width: 240, height: 88 }, { width: 400, height: 430 }),
    { left: 152, top: 286, maxHeight: 88 },
  );
});

test('bounds a tall card to the viewport with scrollable height', () => {
  const position = placeOverflowPreview(
    { left: 0, top: 150, bottom: 176 }, { width: 440, height: 900 }, { width: 320, height: 350 },
  );
  assert.equal(position.left, 8);
  assert.ok(position.top >= 8);
  assert.ok(position.top + position.maxHeight <= 342);
  assert.ok(position.maxHeight >= 96);
});
