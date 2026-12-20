const fs = require('node:fs');
const path = require('node:path');

const capabilityPath = path.join(__dirname, '..', 'data', 'capabilities.json');
const recipePath = path.join(__dirname, '..', 'data', 'recipes.json');
const capabilities = JSON.parse(fs.readFileSync(capabilityPath, 'utf8'));
const recipes = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
const { compileRule } = require('./safeRuleEngine');
const RULE_TYPES = new Set(['material_minimum', 'fits_build_axis', 'minimum_parameter']);
const matrixDefaults = capabilities.familyDefaults;

function validateCapabilities(matrix = capabilities, recipeList = recipes) {
  const errors = [];
  const materialIds = new Set(matrix.materials.map((material) => material.id));
  const printerIds = new Set(matrix.printers.map((printer) => printer.profileId));
  const recipeIds = new Set(recipeList.map((recipe) => recipe.id));
  const familyIds = new Set();

  for (const material of matrix.materials) {
    if (!material.id || !['FDM', 'SLA', 'SLS'].includes(material.process)) errors.push(`Material ${material.id || '(missing id)'} has an invalid process.`);
    for (const field of ['minWallThicknessMm', 'minHoleSlotMm', 'minBlindHoleMm', 'minFineDetailMm', 'toleranceMm', 'costPerGramUsd']) {
      if (!Number.isFinite(material[field]) || material[field] <= 0) errors.push(`Material ${material.id} requires a positive ${field}.`);
    }
  }

  for (const printer of matrix.printers) {
    if (!printerIds.has(printer.profileId)) continue;
    if (!printer.buildVolumeMm || ['x', 'y', 'z'].some((axis) => !Number.isFinite(printer.buildVolumeMm[axis]) || printer.buildVolumeMm[axis] <= 0)) {
      errors.push(`Printer ${printer.profileId} requires positive X, Y, and Z build dimensions.`);
    }
    for (const materialId of printer.supportedMaterials || []) {
      if (!materialIds.has(materialId)) errors.push(`Printer ${printer.profileId} references unknown material ${materialId}.`);
    }
  }

  for (const family of matrix.families) {
    if (familyIds.has(family.familyId)) errors.push(`Duplicate family id ${family.familyId}.`);
    familyIds.add(family.familyId);
    if (!recipeIds.has(family.recipeId)) errors.push(`Family ${family.familyId} references unknown recipe ${family.recipeId}.`);
    if (!printerIds.has(family.printerProfileRef)) errors.push(`Family ${family.familyId} references unknown printer ${family.printerProfileRef}.`);
    for (const materialId of family.supportedMaterials || []) {
      if (!materialIds.has(materialId)) errors.push(`Family ${family.familyId} references unknown material ${materialId}.`);
    }
    const recipe = recipeList.find((item) => item.id === family.recipeId);
    if (recipe) {
      for (const [parameter, defaultValue, minimum, maximum, step] of [
        ['width', recipe.defaults.width, recipe.bounds.minW, recipe.bounds.maxW, 1],
        ['depth', recipe.defaults.depth, recipe.bounds.minD, recipe.bounds.maxD, 1],
        ['height', recipe.defaults.height, recipe.bounds.minH, recipe.bounds.maxH, 1],
      ]) {
        if (minimum > defaultValue || defaultValue > maximum) errors.push(`Recipe ${recipe.id} has a ${parameter} default outside its bounds.`);
        if (step <= 0) errors.push(`Recipe ${recipe.id} has an invalid ${parameter} parameter step.`);
      }
    }
    const printer = matrix.printers.find((item) => item.profileId === family.printerProfileRef);
    if (printer && (printer.tech !== 'FDM' || !(family.supportedMaterials || []).some((id) => printer.supportedMaterials.includes(id)))) {
      errors.push(`Family ${family.familyId} has no supported material on printer ${family.printerProfileRef}.`);
    }
    for (const rule of matrix.familyDefaults.feasibilityRules) {
      if (!RULE_TYPES.has(rule.type)) errors.push(`Family ${family.familyId} references unsupported rule type ${rule.type}.`);
      if (rule.type === 'material_minimum' && !matrix.materials.some((material) => Object.hasOwn(material, rule.materialField))) {
        errors.push(`Rule ${rule.id} references unknown material threshold ${rule.materialField}.`);
      }
      if (rule.type === 'fits_build_axis' && (!['x', 'y', 'z'].includes(rule.printerAxis) || !['width', 'depth', 'height'].includes(rule.parameter))) {
        errors.push(`Rule ${rule.id} references unknown printer axis ${rule.printerAxis}.`);
      }
      if (rule.type === 'minimum_parameter' && !rule.parameter) errors.push(`Rule ${rule.id} requires a parameter reference.`);
    }
  }

  for (const recipe of recipeList) {
    if (!familyIds.has(recipe.id)) errors.push(`Recipe ${recipe.id} has no matching capability family.`);
  }

  return { valid: errors.length === 0, errors };
}

function validateRecipeParameters(recipeList = recipes) {
  const errors = [];
  for (const recipe of recipeList) {
    const schema = recipe.parameter_schema || recipe.parameterSchema;
    const rules = recipe.feasibility_rules || recipe.feasibilityRules || [];
    if (!schema || typeof schema !== 'object') {
      errors.push(`Recipe ${recipe.id} is missing parameter_schema.`);
      continue;
    }
    for (const [name, definition] of Object.entries(schema)) {
      if (!['default', 'min', 'max', 'step', 'type'].every((key) => Object.hasOwn(definition, key))) {
        errors.push(`Recipe ${recipe.id} parameter ${name} requires default, min, max, step, and type.`);
      } else if (!['number', 'count'].includes(definition.type) || !(Number.isFinite(definition.min) && definition.min <= definition.default && definition.default <= definition.max && definition.step > 0)) {
        errors.push(`Recipe ${recipe.id} parameter ${name} has invalid bounds or step.`);
      } else if (definition.type === 'count' && (!Number.isInteger(definition.default) || !Number.isInteger(definition.min) || !Number.isInteger(definition.max) || !Number.isInteger(definition.step))) {
        errors.push(`Recipe ${recipe.id} count parameter ${name} must use integer bounds and steps.`);
      } else if (Math.abs((definition.default - definition.min) / definition.step - Math.round((definition.default - definition.min) / definition.step)) > 1e-8) {
        errors.push(`Recipe ${recipe.id} parameter ${name} default must align to its step.`);
      }
    }
    for (const rule of rules) {
      if (!rule.rule_id || typeof rule.expression !== 'string') {
        errors.push(`Recipe ${recipe.id} has a malformed feasibility rule.`);
        continue;
      }
      if (typeof rule.message !== 'string' || !rule.message.trim()) errors.push(`Rule ${rule.rule_id} in ${recipe.id} requires a message template.`);
      try {
        compileRule(rule.expression);
        for (const [, parameter] of rule.expression.matchAll(/\bparams\.([A-Za-z_][A-Za-z0-9_]*)/g)) {
          if (!Object.hasOwn(schema, parameter)) errors.push(`Rule ${rule.rule_id} in ${recipe.id} references unknown parameter ${parameter}.`);
        }
      } catch (error) {
        errors.push(`Rule ${rule.rule_id} in ${recipe.id} is invalid: ${error.message}`);
      }
    }
    const family = capabilities.families.find((entry) => entry.recipeId === recipe.id);
    const printer = capabilities.printers.find((entry) => entry.profileId === family?.printerProfileRef);
    const material = capabilities.materials.find((entry) => family?.supportedMaterials.includes(entry.id));
    const ruleIds = new Set(rules.map((rule) => rule.rule_id));
    for (const requiredRule of ['wall_min', 'fits_x', 'fits_y', 'fits_z']) {
      if (!ruleIds.has(requiredRule)) errors.push(`Recipe ${recipe.id} is missing required rule ${requiredRule}.`);
    }
    if (printer && material) {
      const defaults = Object.fromEntries(Object.entries(schema).map(([name, definition]) => [name, definition.default]));
      const ruleContext = { params: defaults, material, printer };
      for (const rule of rules) {
        try {
          const result = compileRule(rule.expression)(ruleContext);
          if (typeof result !== 'boolean') errors.push(`Rule ${rule.rule_id} in ${recipe.id} must evaluate to a boolean.`);
          if (result === false && rule.rule_id === 'wall_min') errors.push(`Recipe ${recipe.id} default wall thickness violates wall_min.`);
        } catch (error) {
          errors.push(`Rule ${rule.rule_id} in ${recipe.id} cannot resolve its references: ${error.message}`);
        }
      }
    }
  }
  return errors;
}

const validation = validateCapabilities();
const parameterErrors = validateRecipeParameters();
const allErrors = [...validation.errors, ...parameterErrors];
if (allErrors.length) throw new Error(`Capability matrix validation failed:\n${allErrors.join('\n')}`);

const familyByRecipe = new Map(capabilities.families.map((family) => [family.recipeId, family]));
const enrichedRecipes = recipes.map((recipe) => {
  const family = familyByRecipe.get(recipe.id);
  return {
    ...recipe,
    familyId: family.familyId,
    categoryPath: [family.category, family.subcategory],
    aliases: [...new Set([...recipe.keywords, ...(family.aliases || [])])],
    parameter_schema: recipe.parameter_schema || recipe.parameterSchema,
    parameterSchema: recipe.parameter_schema || recipe.parameterSchema,
    supportedMaterials: [...family.supportedMaterials],
    colorOptions: [...(family.colorOptions || matrixDefaults.colorOptions)],
    multiColorSupported: family.multiColorSupported ?? matrixDefaults.multiColorSupported,
    printerProfileRef: family.printerProfileRef,
    printableEnvelopeCm: family.printableEnvelopeCm,
    feasibility_rules: recipe.feasibility_rules || recipe.feasibilityRules || matrixDefaults.feasibilityRules.map((rule) => rule.id),
    feasibilityRules: recipe.feasibility_rules || recipe.feasibilityRules || matrixDefaults.feasibilityRules.map((rule) => rule.id),
    geometryBuilderRef: `geometryService.buildParametricGeometry:${recipe.id}`,
    pricingBasis: ['volumeMm3', 'surfaceAreaMm2', 'boundingBox', 'supportEstimateMm3'],
  };
});

module.exports = { capabilities, recipes: enrichedRecipes, rawRecipes: recipes, validateCapabilities, validateRecipeParameters };
