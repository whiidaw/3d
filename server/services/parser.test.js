const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePrompt, PromptError } = require('./parser');

test('matches a desk despite misspelled natural-language aliases', () => {
  const product = parsePrompt('offise tble 140x70');
  assert.equal(product.category, 'desk');
  assert.equal(product.specs.width, 140);
  assert.equal(product.specs.depth, 70);
  assert.equal(product.sku, 'KTH-DSK-140X70');
});

test('asks for one clarification when a generic lamp prompt is ambiguous', () => {
  assert.throws(() => parsePrompt('minmalst lamp'), (error) => {
    assert.equal(error.code, 'AMBIGUOUS_MATCH');
    assert.equal(error.candidates.length, 2);
    return true;
  });
  const product = parsePrompt('minmalst lamp', { familyId: 'desk_lamp' });
  assert.equal(product.familyId, 'desk_lamp');
  assert.match(product.name, /Lamp/);
});

test('extracts natural-language size, color, and finish modifiers', () => {
  const product = parsePrompt('I want a large matte black desk');
  assert.equal(product.category, 'desk');
  assert.equal(product.specs.width, 150);
  assert.equal(product.specs.depth, 75);
  assert.equal(product.specs.color, 'black');
  assert.equal(product.price > 240, true);
});

test('parses dimensions joined with by', () => {
  const product = parsePrompt('oak shelf 80 by 30');
  assert.equal(product.category, 'shelf');
  assert.equal(product.specs.width, 80);
  assert.equal(product.specs.depth, 30);
  assert.equal(product.specs.height, 160);
});

test('rejects dimensions beyond the selected recipe bounds', () => {
  assert.throws(() => parsePrompt('desk 9999x5000'), (error) => error.code === 'INVALID_DIMENSIONS');
});

test('does not recommend unrelated recipes for an unmatched prompt', () => {
  assert.throws(() => parsePrompt('flying purple spaceship'), (error) => {
    assert.equal(error.code, 'NO_MATCH');
    assert.match(error.message, /closest matches/i);
    assert.equal(error.fallbackPath, 'custom_request');
    assert.equal(error.suggestions.length, 0);
    return true;
  });
});

test('flags broad product terms as ambiguous rather than guessing', () => {
  assert.throws(() => parsePrompt('lamp'), (error) => error.code === 'AMBIGUOUS_MATCH' && error.candidates.length >= 2);
});

test('does not silently clamp a size modifier beyond recipe bounds', () => {
  assert.throws(() => parsePrompt('large desk 180x100'), (error) => error.code === 'INVALID_DIMENSIONS' && Boolean(error.nearestValidHint));
});

test('supports a three-axis product and validates height against its recipe', () => {
  const product = parsePrompt('walnut coffee table 100x60x50 cm');
  assert.equal(product.category, 'table');
  assert.deepEqual([product.specs.width, product.specs.depth, product.specs.height], [100, 60, 50]);
  assert.equal(product.specs.material, 'walnut');
});

test('converts meter dimensions for a bookshelf', () => {
  const product = parsePrompt('oak bookshelf 0.8x0.3x1.6m');
  assert.equal(product.category, 'shelf');
  assert.deepEqual([product.specs.width, product.specs.depth, product.specs.height], [80, 30, 160]);
});

test('rejects empty prompt and negative dimensions with structured errors', () => {
  assert.throws(() => parsePrompt('  '), (error) => error instanceof PromptError && error.code === 'INVALID_PROMPT');
  assert.throws(() => parsePrompt('oak desk -120x60'), (error) => error.code === 'INVALID_DIMENSIONS');
});

test('extracts named dimensions and shelf counts from a free prompt', () => {
  const product = parsePrompt('oak bookshelf 120 wide, 6 shelves, height: 200');
  assert.equal(product.params.width, 120);
  assert.equal(product.params.height, 200);
  assert.equal(product.params.shelf_count, 6);
});

test('reports nearest valid parameter values without clamping', () => {
  assert.throws(() => parsePrompt('desktop tray with 13 compartments'), (error) => {
    assert.equal(error.code, 'INVALID_PARAMETER');
    assert.equal(error.ruleId, 'parameter_bounds:compartments');
    assert.equal(error.nearestValidValue, 12);
    assert.equal(error.feasible, false);
    return true;
  });
});

test('reports a family parameter that is not exposed', () => {
  assert.throws(() => parsePrompt('workstation with 3 drawers', { familyId: 'desk' }), (error) => {
    assert.equal(error.code, 'UNKNOWN_PARAMETER');
    assert.equal(error.ruleId, 'parameter_unknown');
    assert.ok(error.supportedParameters.includes('width'));
    assert.equal(error.feasible, false);
    return true;
  });
});
