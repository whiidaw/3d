const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePrompt, PromptError } = require('./parser');

test('parses a black oak desk with explicit width and depth', () => {
  const product = parsePrompt('black oak desk 120x60');
  assert.equal(product.name, 'Black Oak Desk');
  assert.equal(product.sku, 'KTH-DSK-120X60');
  assert.deepEqual(product.specs, { width: 120, depth: 60, height: 75, unit: 'cm', material: 'oak', color: 'black' });
});

test('parses a walnut coffee table and converts inches to centimeters', () => {
  const product = parsePrompt('walnut coffee table 40x24 in');
  assert.equal(product.category, 'table');
  assert.equal(product.specs.width, 101.6);
  assert.equal(product.specs.depth, 61);
  assert.match(product.name, /Walnut Coffee/);
});

test('parses chair defaults and material/color', () => {
  const product = parsePrompt('green ash chair');
  assert.equal(product.category, 'chair');
  assert.equal(product.specs.material, 'ash');
  assert.equal(product.specs.color, 'green');
  assert.equal(product.specs.height, 82);
});

test('parses a lamp and three dimensions', () => {
  const product = parsePrompt('bronze brass lamp 25x25x50 cm');
  assert.equal(product.category, 'lamp');
  assert.equal(product.specs.height, 50);
  assert.equal(product.specs.material, 'brass');
});

test('converts meter dimensions and identifies shelving', () => {
  const product = parsePrompt('natural oak bookshelf 0.8x0.3x1.6m');
  assert.equal(product.category, 'shelf');
  assert.deepEqual([product.specs.width, product.specs.depth, product.specs.height], [80, 30, 160]);
});

test('rejects empty prompts, unsupported products, and impossible dimensions', () => {
  assert.throws(() => parsePrompt('  '), PromptError);
  assert.throws(() => parsePrompt('orange spaceship'), (error) => error.code === 'UNSUPPORTED_PRODUCT');
  assert.throws(() => parsePrompt('oak desk 0x60'), (error) => error.code === 'IMPOSSIBLE_DIMENSIONS');
});