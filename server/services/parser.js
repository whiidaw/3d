const { recipes } = require('./capabilityValidator');
const { intentAnalysis } = require('./intentService');

const COLORS = ['charcoal', 'bronze', 'beige', 'black', 'white', 'grey', 'gray', 'matte', 'dark', 'light', 'natural', 'oak', 'walnut'];
const MATERIALS = ['aluminum', 'concrete', 'plastic', 'walnut', 'steel', 'glass', 'metal', 'wood', 'pine', 'oak', 'brass', 'PLA', 'PETG', 'ABS', 'TPU', 'PA-CF', 'PET-CF'];
const COLOR_HEX = {
  black: '#292725', charcoal: '#393936', white: '#e8e5df', oak: '#bc9568', walnut: '#654631',
  pine: '#b89562', bronze: '#8c6a4a', grey: '#85817a', gray: '#85817a', beige: '#cfc2aa',
  matte: '#77736b', dark: '#51483e', light: '#d8ccb4', natural: '#b98c61',
};
const MATERIAL_MULTIPLIERS = { wood: 1, oak: 1.12, walnut: 1.2, pine: 0.92, metal: 1.08, steel: 1.15, aluminum: 1.12, glass: 1.18, plastic: 0.82, concrete: 1.1, brass: 1.22 };
const PRODUCTION_MATERIALS = { 'standard resin': 'Standard Resin', pla: 'PLA', petg: 'PETG', abs: 'ABS', tpu: 'TPU', 'pa-cf': 'PA-CF', 'pet-cf': 'PET-CF' };
const SKU_CODES = {
  desk: 'DSK', coffee_table: 'CFT', bookshelf: 'BSH', bench: 'BNC', nightstand: 'NGT',
  desk_lamp: 'DLP', floor_lamp: 'FLP', storage_crate: 'SCR', organizer_box: 'ORG',
  monitor_riser: 'MRS', speaker_stand: 'SPS', plant_stand: 'PLS',
};
const DIMENSION_PATTERN = /(-?\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(-?\d+(?:\.\d+)?)(?:\s*(?:x|×|by)\s*(-?\d+(?:\.\d+)?))?(?:\s*(cm|mm|m|in|inch(?:es)?|ft))?/i;
const NEGATIVE_DIMENSION_PATTERN = /-\d+(?:\.\d+)?\s*(?:x|×|by)\s*-?\d+(?:\.\d+)?/i;

class PromptError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'PromptError';
    this.code = code;
    Object.assign(this, details);
  }
}

function recipeForFamily(familyId) {
  return recipes.find((recipe) => recipe.familyId === familyId) || null;
}

function extractDimensions(prompt, recipe) {
  const match = prompt.match(DIMENSION_PATTERN);
  if (!match) return { ...recipe.defaults };
  const unit = (match[4] || 'cm').toLowerCase();
  const factor = unit === 'mm' ? 0.1 : unit === 'm' ? 100 : ['in', 'inch', 'inches'].includes(unit) ? 2.54 : unit === 'ft' ? 30.48 : 1;
  const values = [Number(match[1]), Number(match[2]), match[3] === undefined ? recipe.defaults.height : Number(match[3])]
    .map((value) => Math.round(value * factor * 10) / 10);
  const limits = [[recipe.bounds.minW, recipe.bounds.maxW], [recipe.bounds.minD, recipe.bounds.maxD], [recipe.bounds.minH, recipe.bounds.maxH]];
  const labels = ['width', 'depth', 'height'];
  const invalid = values.findIndex((value, index) => !Number.isFinite(value) || value <= 0 || value < limits[index][0] || value > limits[index][1]);
  if (invalid !== -1) {
    const [minimum, maximum] = limits[invalid];
    throw new PromptError('INVALID_DIMENSIONS', `${labels[invalid]} must be between ${minimum} and ${maximum} cm for a ${recipe.name.toLowerCase()}.`, {
      familyId: recipe.familyId,
      fallbackPath: 'dimension_validation',
    });
  }
  return { width: values[0], depth: values[1], height: values[2] };
}

function applySizeModifiers(prompt, recipe, dimensions) {
  const normalized = prompt.toLowerCase();
  const result = { ...dimensions };
  const scale = /\b(small|mini|compact)\b/.test(normalized) ? 0.8 : /\b(large|big|xl|wide)\b/.test(normalized) ? 1.25 : 1;
  result.width *= scale;
  result.depth *= scale;
  if (scale > 1) result.height *= scale;
  if (/\b(tall|high)\b/.test(normalized)) result.height *= 1.3;
  for (const [parameter, min, max] of [
    ['width', recipe.bounds.minW, recipe.bounds.maxW],
    ['depth', recipe.bounds.minD, recipe.bounds.maxD],
    ['height', recipe.bounds.minH, recipe.bounds.maxH],
  ]) {
    result[parameter] = Math.round(result[parameter] * 10) / 10;
    if (result[parameter] < min || result[parameter] > max) {
      throw new PromptError('INVALID_DIMENSIONS', `${parameter} after applying the size modifier must be between ${min} and ${max} cm for a ${recipe.name.toLowerCase()}.`, {
        familyId: recipe.familyId,
        nearestValidHint: `Choose ${min}–${max} cm for ${parameter}, or remove the size modifier.`,
        fallbackPath: 'dimension_validation',
      });
    }
  }
  return result;
}

function extractFirst(prompt, options, fallback) {
  const lower = prompt.toLowerCase();
  return options.map((value) => ({ value, index: lower.search(new RegExp(`\\b${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')) }))
    .filter((entry) => entry.index >= 0)
    .sort((left, right) => left.index - right.index)[0]?.value || fallback;
}

function extractColor(prompt, fallback) {
  const pigment = extractFirst(prompt, ['charcoal', 'bronze', 'beige', 'black', 'white', 'grey', 'gray', 'oak', 'walnut', 'natural', 'dark', 'light'], null);
  return pigment || fallback;
}

function extractMaterial(prompt, fallback) {
  return extractFirst(prompt, ['PA-CF', 'PET-CF', 'aluminum', 'concrete', 'plastic', 'walnut', 'steel', 'glass', 'brass', 'metal', 'wood', 'pine', 'oak', 'TPU', 'PETG', 'ABS', 'PLA'], fallback);
}

function extractProductionMaterial(prompt, recipe) {
  const lower = prompt.toLowerCase();
  const requested = Object.entries(PRODUCTION_MATERIALS).find(([alias]) => new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower))?.[1];
  return requested || recipe.supportedMaterials[0];
}

function parameterSchemaFor(recipe) {
  return recipe.parameterSchema;
}

function extractNamedParams(prompt, recipe) {
  const requested = {};
  const aliases = {
    shelves: 'shelf_count', shelf: 'shelf_count', drawers: 'drawer_count', drawer: 'drawer_count',
    legs: 'leg_count', compartments: recipe.id === 'storage_crate' ? 'compartment_count' : 'compartments',
    supports: 'support_count',
  };
  const assign = (rawName, rawValue) => {
    const name = aliases[rawName.toLowerCase()] || rawName;
    if (!Object.hasOwn(recipe.parameterSchema || {}, name)) {
      throw new PromptError('UNKNOWN_PARAMETER', `Unknown parameter "${rawName}" for ${recipe.name}.`, {
        familyId: recipe.familyId, parameter: rawName, ruleId: 'parameter_unknown',
        supportedParameters: Object.keys(recipe.parameterSchema || {}), feasible: false,
        nearestValidHint: `Supported parameters: ${Object.keys(recipe.parameterSchema || {}).join(', ')}.`,
      });
    }
    requested[name] = Number(rawValue);
  };
  const assignmentPattern = /\b([a-z][a-z0-9_]*)\s*[:=]\s*(-?\d+(?:\.\d+)?)/gi;
  for (const match of prompt.matchAll(assignmentPattern)) assign(match[1], match[2]);
  for (const [label, name] of [['shelves?', 'shelf_count'], ['drawers?', 'drawer_count'], ['legs?', 'leg_count'], ['supports?', 'support_count'], ['compartments?', aliases.compartments]]) {
    const expression = new RegExp(`\\b(\\d+)\\s+${label}\\b`, 'i');
    const match = prompt.match(expression);
    if (match) assign(label.replace(/\?$/, ''), match[1]);
  }
  const dimensionAliases = { wide: 'width', width: 'width', deep: 'depth', depth: 'depth', tall: 'height', high: 'height', height: 'height' };
  const unitFactor = (unit = 'cm') => ({ mm: 0.1, m: 100, in: 2.54, inch: 2.54, inches: 2.54, ft: 30.48 }[unit.toLowerCase()] || 1);
  for (const match of prompt.matchAll(/\b(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch(?:es)?|ft)?\s*(wide|width|deep|depth|tall|high|height)\b/gi)) {
    const name = dimensionAliases[match[3].toLowerCase()];
    if (!Object.hasOwn(recipe.parameterSchema || {}, name)) {
      throw new PromptError('UNKNOWN_PARAMETER', `Unknown parameter "${match[3]}" for ${recipe.name}.`, {
        familyId: recipe.familyId, parameter: match[3], ruleId: 'parameter_unknown',
        supportedParameters: Object.keys(recipe.parameterSchema || {}), feasible: false,
        nearestValidHint: `Supported parameters: ${Object.keys(recipe.parameterSchema || {}).join(', ')}.`,
      });
    }
    requested[name] = Math.round(Number(match[1]) * unitFactor(match[2]) * 10) / 10;
  }
  const wallMatch = prompt.match(/\bwall(?:\s+thickness)?\s*(?:[:=]|of)?\s*(\d+(?:\.\d+)?)\s*(mm|cm)?\b/i);
  if (wallMatch && Object.hasOwn(recipe.parameterSchema || {}, 'wallThicknessMm')) {
    requested.wallThicknessMm = Number(wallMatch[1]) * (wallMatch[2]?.toLowerCase() === 'cm' ? 10 : 1);
  }
  return requested;
}

function nearestStepValue(value, definition) {
  const steps = Math.round((value - definition.min) / definition.step);
  return Math.min(definition.max, Math.max(definition.min, definition.min + steps * definition.step));
}

function validateParams(params, schema, recipe) {
  for (const [name, value] of Object.entries(params)) {
    const definition = schema[name];
    if (!definition) {
      throw new PromptError('UNKNOWN_PARAMETER', `Unknown parameter "${name}" for ${recipe.name}.`, {
        familyId: recipe.familyId, parameter: name, ruleId: 'parameter_unknown', supportedParameters: Object.keys(schema),
        feasible: false, nearestValidHint: `Supported parameters: ${Object.keys(schema).join(', ')}.`,
      });
    }
    const count = definition.unit === 'count';
    const valid = Number.isFinite(value) && value >= definition.min && value <= definition.max
      && (!count || Number.isInteger(value))
      && (count || definition.step >= 1 || Math.abs((value - definition.min) / definition.step - Math.round((value - definition.min) / definition.step)) < 1e-8);
    if (!valid) {
      const nearestValidValue = Number.isFinite(value) ? nearestStepValue(value, definition) : definition.default;
      throw new PromptError('INVALID_PARAMETER', `${name}: requested ${value}; allowed interval ${definition.min}–${definition.max} ${definition.unit || ''}; nearest step-aligned value ${nearestValidValue}.`, {
        familyId: recipe.familyId, parameter: name, ruleId: `parameter_bounds:${name}`, requestedValue: value, minimum: definition.min, maximum: definition.max, unit: definition.unit, nearestValidValue,
        nearestValidHint: `Use ${nearestValidValue} for ${name}, or choose a value from ${definition.min} to ${definition.max}.`,
        feasible: false, reason: `${name} must be within its configured range and match its step.`,
      });
    }
  }
}

function parsePrompt(prompt, options = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new PromptError('INVALID_PROMPT', 'Describe the object you want to print.');
  const sourceQuery = prompt.trim();
  if (sourceQuery.length > 240) throw new PromptError('INVALID_PROMPT', 'Keep your product description under 240 characters.');
  if (NEGATIVE_DIMENSION_PATTERN.test(sourceQuery)) throw new PromptError('INVALID_DIMENSIONS', 'Dimensions must be positive values within the selected recipe bounds.', { fallbackPath: 'dimension_validation' });

  const intent = intentAnalysis(sourceQuery);
  let selectedFamilyId = intent.familyId;
  if (intent.status === 'ambiguous') {
    if (options.familyId && intent.candidates.some((candidate) => candidate.familyId === options.familyId)) {
      selectedFamilyId = options.familyId;
    } else {
    throw new PromptError('AMBIGUOUS_MATCH', 'A quick detail will help us choose the right print.', {
      intentStatus: 'ambiguous',
      candidates: intent.candidates,
      retrievalScores: intent.retrievalScores,
      fallbackPath: intent.fallbackPath,
      sourceQuery,
    });
    }
  }
  if (intent.status === 'no_match') {
    throw new PromptError('NO_MATCH', "We couldn't find a close catalog match. Here are the closest matches, or you can request a custom print.", {
      intentStatus: 'no_match',
      suggestions: intent.suggestions,
      retrievalScores: intent.retrievalScores,
      fallbackPath: intent.fallbackPath,
      sourceQuery,
    });
  }

  if (intent.status === 'confident' && options.familyId && options.familyId !== intent.familyId) {
    throw new PromptError('INVALID_FAMILY_SELECTION', 'The selected family does not match the catalog result.', { fallbackPath: 'family_selection_validation' });
  }
  const recipe = recipeForFamily(selectedFamilyId);
  const dimensions = applySizeModifiers(sourceQuery, recipe, extractDimensions(sourceQuery, recipe));
  const visualMaterial = extractMaterial(sourceQuery, recipe.defaults.material);
  const color = extractColor(sourceQuery, recipe.defaults.color);
  const productionMaterial = extractProductionMaterial(sourceQuery, recipe);
  const defaultVolume = recipe.defaults.width * recipe.defaults.depth * recipe.defaults.height;
  const volumeRatio = Math.min(3, Math.max(0.35, (dimensions.width * dimensions.depth * dimensions.height) / defaultVolume));
  const price = Math.max(recipe.basePrice, Math.round(recipe.basePrice * (0.7 + volumeRatio * 0.3) * (MATERIAL_MULTIPLIERS[productionMaterial.toLowerCase()] || 1)));
  const skuCode = SKU_CODES[recipe.id];
  const sku = `KTH-${skuCode}-${Math.round(dimensions.width)}X${Math.round(dimensions.depth)}`;
  const parameterSchema = parameterSchemaFor(recipe);
  const params = Object.fromEntries(Object.entries(parameterSchema).map(([name, definition]) => [name, definition.default]));
  Object.assign(params, { width: dimensions.width, depth: dimensions.depth, height: dimensions.height });
  Object.assign(params, extractNamedParams(sourceQuery, recipe));
  if (options.params !== undefined) {
    if (!options.params || typeof options.params !== 'object' || Array.isArray(options.params)) {
      throw new PromptError('INVALID_PARAMETER', 'Parameter overrides must be an object.');
    }
    Object.assign(params, options.params);
  }
  if (options.wallThicknessMm !== undefined) params.wallThicknessMm = options.wallThicknessMm;
  validateParams(params, parameterSchema, recipe);
  const resolvedDimensions = { width: params.width, depth: params.depth, height: params.height };
  const resolvedSku = `KTH-${skuCode}-${Math.round(params.width)}X${Math.round(params.depth)}`;

  return {
    intentStatus: intent.status,
    familyId: recipe.familyId,
    sku: resolvedSku,
    name: [color && !['natural', 'oak', 'walnut'].includes(color) ? color : '', visualMaterial, recipe.name.replace(/_/g, ' ')].filter(Boolean).join(' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
    category: recipe.category,
    categoryPath: recipe.categoryPath,
    price,
    currency: 'USD',
    specs: { ...resolvedDimensions, unit: 'cm', material: visualMaterial, color },
    productionMaterial,
    colorHex: COLOR_HEX[color] || COLOR_HEX.natural,
    params,
    parameterSchema,
    supportedMaterials: recipe.supportedMaterials,
    colorOptions: recipe.colorOptions,
    multiColorSupported: recipe.multiColorSupported,
    printerProfileRef: recipe.printerProfileRef,
    retrievalScores: intent.retrievalScores,
    fallbackPath: intent.fallbackPath,
    sourceQuery,
  };
}

module.exports = { parsePrompt, PromptError, parsePromptError: PromptError };
