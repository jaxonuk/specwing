import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory } from '../src/inventory.ts';

test('seed stock matches the fixture', () => {
  const inv = new Inventory();
  assert.equal(inv.available('classic-tee', 'Black', 'M'), 0);
  assert.equal(inv.available('classic-tee', 'White', 'M'), 3);
});

test('selling reduces stock but never below zero', () => {
  const inv = new Inventory();
  inv.sell('classic-tee', 'White', 'M', 5);
  assert.equal(inv.available('classic-tee', 'White', 'M'), 0);
});
