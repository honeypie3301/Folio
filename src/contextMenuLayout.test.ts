import test from 'node:test';
import assert from 'node:assert/strict';
import { clampMenuPosition } from './contextMenuLayout';

test('clampMenuPosition keeps coordinates when menu fits within viewport', () => {
  const pos = clampMenuPosition({
    x: 120,
    y: 200,
    menuWidth: 220,
    menuHeight: 240,
    viewportWidth: 1280,
    viewportHeight: 860,
  });
  assert.deepEqual(pos, { left: 120, top: 200 });
});

test('clampMenuPosition flips left and up near bottom-right edges', () => {
  const pos = clampMenuPosition({
    x: 1240,
    y: 830,
    menuWidth: 220,
    menuHeight: 240,
    viewportWidth: 1280,
    viewportHeight: 860,
  });
  assert.deepEqual(pos, { left: 1020, top: 590 });
});

test('clampMenuPosition clamps to minimum margin on tiny viewports', () => {
  const pos = clampMenuPosition({
    x: 10,
    y: 10,
    menuWidth: 300,
    menuHeight: 400,
    viewportWidth: 260,
    viewportHeight: 320,
    margin: 8,
  });
  assert.deepEqual(pos, { left: 8, top: 8 });
});
