const { capabilities, recipes } = require('./capabilityValidator');
const { compileRule } = require('./safeRuleEngine');

const familyMap = new Map(capabilities.families.map((family) => [family.familyId, family]));
const materialMap = new Map(capabilities.materials.map((material) => [material.id.toLowerCase(), material]));
const printerMap = new Map(capabilities.printers.map((printer) => [printer.profileId, printer]));
const recipeMap = new Map(recipes.map((recipe) => [recipe.familyId, recipe]));

const MAX_SEARCH_POINTS = 250000;

function renderRuleMessage(rule, params, schema, material, printer) {
  const template = rule.message || rule.reason;
  const axis = rule.rule_id?.match(/^fits_([xyz])$/)?.[1];
  const parameter = { x: 'width', y: 'depth', z: 'height' }[axis];
  const values = { params, material, printer, axis, requested: parameter ? params[parameter] * 10 : undefined,
    limit: axis ? printer?.buildVolumeMm?.[axis] : material?.minWallThicknessMm };
  const resolve = (path) => path.split('.').reduce((value, key) => value?.[key], values);
  return template.replace(/\{\{([^}]+)\}\}/g, (_match, path) => resolve(path) ?? _match)
    .replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_match, name) => {
    const value = params[name];
    const unit = schema[name]?.unit;
    return `${value}${unit && unit !== 'count' ? ` ${unit}` : ''}`;
  });
}

function evaluateRecipeRules(recipe, params, material, printer) {
  const failed = [];
  const schema = recipe.parameterSchema || {};
  for (const [name, definition] of Object.entries(schema)) {
    if (definition.type === 'boolean') continue;
    const value = params[name];
    if (!Number.isFinite(value)) continue;
    if (value < definition.min) failed.push({ rule_id: `${name}_min`, message: `${name} must be at least ${definition.min}${definition.unit && definition.unit !== 'count' ? ` ${definition.unit}` : ''} (got ${value}).`, params: [name] });
    if (value > definition.max) failed.push({ rule_id: `${name}_max`, message: `${name} must be at most ${definition.max}${definition.unit && definition.unit !== 'count' ? ` ${definition.unit}` : ''} (got ${value}).`, params: [name] });
    if (definition.type === 'count' && !Number.isInteger(value)) failed.push({ rule_id: `${name}_integer`, message: `${name} must be a whole-number count (got ${value}).`, params: [name] });
    const steps = (value - definition.min) / definition.step;
    if (Math.abs(steps - Math.round(steps)) > 1e-8) failed.push({ rule_id: `${name}_step`, message: `${name} must align to step ${definition.step} (got ${value}).`, params: [name] });
  }
  for (const rule of recipe.feasibilityRules || []) {
    if (/^fits_[xyz]$/.test(rule.rule_id)) continue;
    let passes = false;
    try { passes = compileRule(rule.expression)({ params, material, printer }); } catch (_error) { passes = false; }
    if (!passes) {
      const referenced = [...rule.expression.matchAll(/\bparams\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((match) => match[1]);
      failed.push({ ...rule, message: renderRuleMessage(rule, params, schema, material, printer), params: referenced });
    }
  }
  return failed;
}

function makeSearchAxes(recipe, params, failedRules, lastEditedParameter) {
  const schema = recipe.parameterSchema || {};
  const names = new Set(failedRules.flatMap((rule) => rule.params || []));
  if (lastEditedParameter && names.has(lastEditedParameter)) {
    names.delete(lastEditedParameter);
    names.add(lastEditedParameter);
  }
  return [...names].map((name) => ({ name, definition: schema[name] }))
    .filter(({ definition }) => definition && ['number', 'count'].includes(definition.type));
}

function nearestValid(recipe, currentParams, failedRules, context = {}) {
  const schema = recipe.parameterSchema || {};
  const axes = makeSearchAxes(recipe, currentParams, failedRules, context.lastEditedParameter);
  if (!axes.length) return { hint: null, evaluatedPoints: 0, gridSize: 0 };
  const base = { ...currentParams };
  for (const [name, definition] of Object.entries(schema)) base[name] ??= definition.default;
  const boundaryFailures = failedRules.filter((rule) => /^(.*)_(min|max)$/.test(rule.rule_id) && schema[rule.rule_id.replace(/_(min|max)$/, '')]);
  if (boundaryFailures.length === 1) {
    const ruleId = boundaryFailures[0].rule_id;
    const name = ruleId.replace(/_(min|max)$/, '');
    const definition = schema[name];
    const direction = ruleId.endsWith('_min') ? 'min' : 'max';
    const precision = String(definition.step).split('.')[1]?.length || 0;
    const value = direction === 'min'
      ? definition.min
      : Number((definition.min + Math.floor((definition.max - definition.min) / definition.step + 1e-8) * definition.step).toFixed(precision));
    const candidate = { ...base, [name]: value };
    if (!evaluateRecipeRules(recipe, candidate, context.material, context.printer).length) {
      const requested = currentParams[name];
      const unit = definition.unit && definition.unit !== 'count' ? ` ${definition.unit}` : '';
      return { hint: { params: { [name]: value }, reason: `${name} requested ${requested} is outside ${definition.min}–${definition.max}${unit}; ${value} is the nearest valid boundary value.` }, evaluatedPoints: 1, gridSize: 1 };
    }
  }

  const nearestGridValue = (value, definition) => {
    const steps = Math.round((value - definition.min) / definition.step);
    return Math.max(definition.min, Math.min(definition.max, definition.min + steps * definition.step));
  };
  const values = axes.map(({ name, definition }) => {
    const count = Math.floor((definition.max - definition.min) / definition.step + 1e-8) + 1;
    const target = Number.isFinite(currentParams[name]) ? currentParams[name] : definition.default;
    const precision = String(definition.step).split('.')[1]?.length || 0;
    return Array.from({ length: count }, (_unused, index) => Number((definition.min + index * definition.step).toFixed(precision)))
      .filter((value) => value <= definition.max + 1e-8)
      .sort((left, right) => Math.abs(left - target) - Math.abs(right - target));
  });
  const gridSize = values.reduce((total, list) => total * list.length, 1);
  if (gridSize > MAX_SEARCH_POINTS) return { hint: null, evaluatedPoints: 0, gridSize, searchLimitExceeded: true };

  let best = null;
  let evaluatedPoints = 0;
  const candidate = { ...base };
  const search = (axisIndex, distance) => {
    if (best && distance > best.distance + 1e-12) return;
    if (axisIndex === axes.length) {
      evaluatedPoints += 1;
      const failures = evaluateRecipeRules(recipe, candidate, context.material, context.printer);
      if (failures.length) return;
      if (!best || distance < best.distance - 1e-12) best = { params: Object.fromEntries(axes.map(({ name }) => [name, candidate[name]])), distance };
      return;
    }
    const { name, definition } = axes[axisIndex];
    const target = Number.isFinite(currentParams[name]) ? currentParams[name] : definition.default;
    const scale = Math.max(definition.max - definition.min, definition.step);
    for (const value of values[axisIndex]) {
      const delta = (value - target) / scale;
      candidate[name] = value;
      search(axisIndex + 1, distance + delta * delta);
    }
  };
  search(0, 0);
  if (!best) return { hint: null, evaluatedPoints, gridSize };

  const fixed = { ...base, ...best.params };
  const fixedFailures = evaluateRecipeRules(recipe, fixed, context.material, context.printer);
  const extraRules = failedRules.map((rule) => rule.rule_id).filter((ruleId) => !fixedFailures.some((rule) => rule.rule_id === ruleId));
  const paramsLabel = Object.entries(best.params).map(([name, value]) => `${name} ${value}${schema[name]?.unit && schema[name].unit !== 'count' ? ` ${schema[name].unit}` : ''}`).join(', ');
  const reason = extraRules.length
    ? `${paramsLabel} is the nearest valid setting; it also resolves ${extraRules.join(', ')}.`
    : `${paramsLabel} is the nearest step-aligned configuration satisfying all family rules.`;
  return { hint: { params: best.params, reason }, evaluatedPoints, gridSize };
}

function assessFeasibility(familyId, params, materialId, geometry, options = {}) {
  const family = familyMap.get(familyId);
  const reasons = [];
  const violatedRules = [];
  const ruleViolations = [];
  if (!family) {
    return { feasible: false, reasons: ['This product family is not in the shop capability catalog.'], violatedRules: ['family_unknown'], ruleViolations: [{ ruleId: 'family_unknown', message: 'This product family is not in the shop capability catalog.' }] };
  }
  const material = materialMap.get(String(materialId || '').toLowerCase());
  const printer = printerMap.get(family.printerProfileRef);
  if (!material || !family.supportedMaterials.includes(material.id)) {
    reasons.push(`${materialId || 'The requested material'} is not available for this product family.`);
    violatedRules.push('material_supported');
    ruleViolations.push({ ruleId: 'material_supported', message: reasons.at(-1) });
  }
  if (!printer || (material && !printer.supportedMaterials.includes(material.id))) {
    reasons.push('No configured printer can process this material and product family together.');
    violatedRules.push('printer_material_compatibility');
    ruleViolations.push({ ruleId: 'printer_material_compatibility', message: reasons.at(-1) });
  }

  const recipe = recipeMap.get(familyId);
  let failedRules = [];
  if (recipe && material && printer) {
    const resolvedParams = Object.fromEntries(Object.entries(recipe.parameterSchema || {}).map(([name, definition]) => [name, definition.default]));
    Object.assign(resolvedParams, params);
    failedRules = evaluateRecipeRules(recipe, resolvedParams, material, printer);
    reasons.push(...failedRules.map((rule) => rule.message));
    violatedRules.push(...failedRules.map((rule) => rule.rule_id));
    ruleViolations.push(...failedRules.map((rule) => ({ ruleId: rule.rule_id, message: rule.message })));
  }

  if (geometry?.parts && printer) {
    const volumeLimits = Object.values(printer.buildVolumeMm).sort((a, b) => a - b);
    const unprintablePart = geometry.parts.find((part) => {
      const partDimensions = [part.widthMm, part.depthMm, part.heightMm].sort((a, b) => a - b);
      return partDimensions.some((dimension, index) => dimension > volumeLimits[index]);
    });
    if (unprintablePart) {
      reasons.push(`${unprintablePart.name} does not fit the selected printer build volume in any orientation.`);
      violatedRules.push('geometry_part_build_volume');
      ruleViolations.push({ ruleId: 'geometry_part_build_volume', message: reasons.at(-1) });
    }
  }

  const feasible = reasons.length === 0;
  const search = !feasible && recipe && material && printer
    ? nearestValid(recipe, { ...Object.fromEntries(Object.entries(recipe.parameterSchema).map(([name, definition]) => [name, definition.default])), ...params }, failedRules, { material, printer, lastEditedParameter: options.lastEditedParameter })
    : { hint: null, evaluatedPoints: 0, gridSize: 0 };
  const searchRuleCount = (recipe?.feasibilityRules || []).length + Object.keys(recipe?.parameterSchema || {}).length * 4;
  const nearestValidHint = !feasible && !search.hint
    ? { params: null, reason: search.searchLimitExceeded
      ? `Nearest-valid search exceeded the ${MAX_SEARCH_POINTS.toLocaleString()}-point safety cap; no candidate was evaluated, so validity is unknown.`
      : 'No valid configuration exists within this family’s parameter bounds; consider a custom request.' }
    : search.hint;
  return {
    feasible, reasons, violatedRules, ruleViolations,
    violated_rules: violatedRules,
    ...(nearestValidHint ? { nearestValidHint, nearest_valid_hint: nearestValidHint } : {}),
    searchStats: { gridSize: search.gridSize, evaluatedPoints: search.evaluatedPoints, ruleCount: searchRuleCount, estimatedRuleEvaluations: search.gridSize * searchRuleCount, searchLimitExceeded: Boolean(search.searchLimitExceeded) },
    params: { ...params },
  };
}

module.exports = { assessFeasibility, nearestValid, evaluateRecipeRules };
