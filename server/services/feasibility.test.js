const test = require('node:test');
const assert = require('node:assert/strict');
const { capabilities, recipes } = require('./capabilityValidator');
const { assessFeasibility, evaluateRecipeRules, nearestValid } = require('./feasibilityService');

const materials = new Map(capabilities.materials.map((material) => [material.id.toLowerCase(), material]));
const printers = new Map(capabilities.printers.map((printer) => [printer.profileId, printer]));
const recipe = (familyId) => recipes.find((entry) => entry.familyId === familyId);
const defaults = (entry) => Object.fromEntries(Object.entries(entry.parameterSchema).map(([name, definition]) => [name, definition.default]));
const assess = (familyId, params, materialId = 'PLA') => assessFeasibility(familyId, params, materialId, null);

test('single maximum violation suggests the actual maximum without mutating input', () => {
  const entry = recipe('desk');
  const params = { ...defaults(entry), width: 230 };
  const before = structuredClone(params);
  const result = assess('desk', params);
  assert.deepEqual(result.nearestValidHint.params, { width: 220 });
  assert.deepEqual(params, before);
  assert.ok(result.ruleViolations.some((violation) => violation.ruleId === 'width_max'));
});

test('single minimum violation suggests the actual minimum', () => {
  const entry = recipe('organizer_box');
  const result = assess('organizer_box', { ...defaults(entry), depth: 5 });
  assert.deepEqual(result.nearestValidHint.params, { depth: 10 });
  assert.doesNotMatch(result.nearestValidHint.reason, /depth 28/i);
});

test('bookshelf coupled rule finds a jointly valid step-aligned point and explains resolved failures', () => {
  const entry = recipe('bookshelf');
  const params = { ...defaults(entry), height: 60, shelf_count: 12 };
  const result = assess('bookshelf', params);
  assert.deepEqual(result.violatedRules, ['shelf_spacing']);
  assert.equal(result.nearestValidHint.params.height, 78);
  assert.match(result.nearestValidHint.reason, /nearest valid|nearest step-aligned/i);
});

test('compound compartment and wall failures are all returned and jointly resolved', () => {
  const entry = recipe('organizer_box');
  const params = { ...defaults(entry), width: 12, wallThicknessMm: 0.5, compartments: 12 };
  const result = assess('organizer_box', params);
  assert.ok(result.violatedRules.includes('wallThicknessMm_min'));
  assert.ok(result.violatedRules.includes('compartment_size'));
  assert.equal(result.ruleViolations.length, result.reasons.length);
  assert.ok(result.nearestValidHint.params.width / result.nearestValidHint.params.compartments >= 3);
  assert.ok(result.nearestValidHint.reason.includes('also resolves'));
  assert.equal(result.nearestValidHint.params.wallThicknessMm, 0.8);
});

test('joint search reports no candidate when the family constraints cannot be satisfied', () => {
  const synthetic = {
    parameterSchema: { width: { type: 'number', min: 1, max: 5, step: 1, default: 3 } },
    feasibilityRules: [{ rule_id: 'impossible', expression: 'params.width >= 6', message: 'Width is too small.' }],
  };
  const failures = evaluateRecipeRules(synthetic, { width: 3 }, materials.get('pla'), printers.get('fdm_standard'));
  const search = nearestValid(synthetic, { width: 3 }, failures, { material: materials.get('pla'), printer: printers.get('fdm_standard') });
  assert.equal(search.hint, null);
  assert.equal(search.gridSize, 5);
});

test('nearest point respects schema step alignment', () => {
  const entry = recipe('desk');
  const result = assess('desk', { ...defaults(entry), wallThicknessMm: 1.15 });
  assert.equal(result.nearestValidHint.params.wallThicknessMm, 1.1);
  assert.ok(Math.abs((result.nearestValidHint.params.wallThicknessMm - 0.8) / 0.1 - Math.round((result.nearestValidHint.params.wallThicknessMm - 0.8) / 0.1)) < 1e-8);
});

test('all reported failures preserve caller parameter values and declaration order', () => {
  const entry = recipe('bookshelf');
  const params = { ...defaults(entry), height: 60, shelf_count: 12, wallThicknessMm: 0.5 };
  const before = structuredClone(params);
  const result = assess('bookshelf', params);
  assert.deepEqual(params, before);
  assert.deepEqual(result.violatedRules, ['wallThicknessMm_min', 'wall_min', 'shelf_spacing']);
  assert.deepEqual(result.ruleViolations.map(({ ruleId }) => ruleId), result.violatedRules);
  assert.ok(result.reasons.every((message) => typeof message === 'string' && message.length > 0));
});
