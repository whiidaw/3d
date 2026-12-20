const test = require('node:test');
const assert = require('node:assert/strict');
const { capabilities, recipes, validateCapabilities } = require('./capabilityValidator');
const { buildParametricGeometry } = require('./geometryService');
const { assessFeasibility } = require('./feasibilityService');
const { estimateQuote } = require('./pricingService');
const { validateCustomRequest } = require('./customRequestService');

const printers = new Map(capabilities.printers.map((printer) => [printer.profileId, printer]));

test('validates the capability matrix and enriched recipe coverage', () => {
  assert.deepEqual(validateCapabilities(), { valid: true, errors: [] });
  assert.equal(recipes.length, capabilities.families.length);
  for (const recipe of recipes) {
    assert.ok(recipe.parameterSchema.width);
    assert.ok(recipe.supportedMaterials.length > 0);
    assert.ok(recipe.geometryBuilderRef.includes(recipe.id));
  }
});

test('builds positive deterministic geometry across all configured families', () => {
  for (const recipe of recipes) {
    const printer = printers.get(recipe.printerProfileRef);
    const params = { ...recipe.defaults, wallThicknessMm: 2 };
    const first = buildParametricGeometry(recipe.id, params, printer, recipe.supportedMaterials[0]);
    const second = buildParametricGeometry(recipe.id, params, printer, recipe.supportedMaterials[0]);
    assert.ok(first.parts.length > 0, recipe.id);
    assert.equal(first.componentGeometryValid, true, recipe.id);
    assert.equal(first.validSolid, null, recipe.id);
    assert.ok(first.volumeMm3 > 0, recipe.id);
    assert.ok(first.surfaceAreaMm2 > 0, recipe.id);
    assert.deepEqual(first, second, recipe.id);
    assert.ok(first.parts.every((part) => part.widthMm > 0 && part.depthMm > 0 && part.heightMm > 0), recipe.id);
  }
});

test('keeps minimum and maximum recipe-bound configurations within printer limits', () => {
  for (const recipe of recipes) {
    const printer = printers.get(recipe.printerProfileRef);
    for (const params of [
      { width: recipe.bounds.minW, depth: recipe.bounds.minD, height: recipe.bounds.minH, wallThicknessMm: 2 },
      { width: recipe.bounds.maxW, depth: recipe.bounds.maxD, height: recipe.bounds.maxH, wallThicknessMm: 2 },
    ]) {
      const geometry = buildParametricGeometry(recipe.id, params, printer, recipe.supportedMaterials[0]);
      const verdict = assessFeasibility(recipe.familyId, params, recipe.supportedMaterials[0], geometry);
      assert.equal(verdict.feasible, true, `${recipe.familyId} at ${JSON.stringify(params)}: ${verdict.reasons.join('; ')}`);
      assert.equal(geometry.parts.every((part) => part.widthMm > 0 && part.depthMm > 0 && part.heightMm > 0), true);
    }
  }
});

test('returns explicit infeasibility for unavailable material and permits estimates only after a pass', () => {
  const recipe = recipes.find((item) => item.familyId === 'desk');
  const printer = printers.get(recipe.printerProfileRef);
  const params = { ...recipe.defaults, wallThicknessMm: 2 };
  const geometry = buildParametricGeometry(recipe.id, params, printer, 'PLA');
  const feasible = assessFeasibility(recipe.familyId, params, 'PLA', geometry);
  assert.equal(feasible.feasible, true);
  const estimate = estimateQuote(geometry, 'PLA', 2);
  assert.equal(estimate.isEstimate, true);
  assert.equal(estimate.totalPrice, estimate.unitPrice * 2);
  assert.ok(estimate.measured.volumeMm3 > 0);

  const infeasible = assessFeasibility(recipe.familyId, params, 'Standard Resin', geometry);
  assert.equal(infeasible.feasible, false);
  assert.ok(infeasible.violatedRules.length > 0);
});

test('checks custom-request schema without accepting missing contact or dimensions flag', () => {
  const valid = validateCustomRequest({
    description: 'A custom enclosure for a small sensor.',
    quantity: 1,
    contact: { name: 'Test User', email: 'test@example.com' },
    targetDimensions: { iDontKnow: true },
  });
  assert.equal(valid.valid, true);

  const invalid = validateCustomRequest({ description: 'tiny', quantity: 0, contact: {}, targetDimensions: { width: 10 } });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 3);
});

test('accepts a feasible parameter configuration and rejects a below-minimum value for every family', () => {
  for (const recipe of recipes) {
    const printer = printers.get(recipe.printerProfileRef);
    const params = Object.fromEntries(Object.entries(recipe.parameterSchema).map(([name, definition]) => [name, definition.default]));
    const geometry = buildParametricGeometry(recipe.id, params, printer, recipe.supportedMaterials[0]);
    const feasibility = assessFeasibility(recipe.familyId, params, recipe.supportedMaterials[0], geometry);
    assert.equal(geometry.valid, true, `${recipe.familyId} default geometry`);
    assert.equal(feasibility.feasible, true, `${recipe.familyId} default feasibility: ${feasibility.reasons.join('; ')}`);

    const [parameter, definition] = Object.entries(recipe.parameterSchema).find(([, entry]) => entry.type !== 'count' || entry.min > 0);
    assert.throws(() => buildParametricGeometry(recipe.id, { ...params, [parameter]: definition.min - definition.step }, printer, recipe.supportedMaterials[0]), (error) => {
      assert.equal(error.code, 'INVALID_PARAMETER', recipe.familyId);
      assert.equal(error.ruleId, `parameter_bounds:${parameter}`, recipe.familyId);
      assert.equal(error.nearestValidValue, definition.min, recipe.familyId);
      return true;
    });
  }
});
