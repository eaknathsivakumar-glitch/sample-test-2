const assert = require('node:assert/strict');
const { test } = require('node:test');

test('3 + 3 equals 6', () => {
  assert.equal(3 + 3, 6);
});

test('4 + 4 equals 8', () => {
  assert.equal(4 + 4, 8);
});
