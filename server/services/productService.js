const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { parsePrompt } = require('./parser');
const { recipes, capabilities } = require('./capabilityValidator');
const { buildParametricGeometry } = require('./geometryService');
const { assessFeasibility } = require('./feasibilityService');
const { estimateQuote } = require('./pricingService');
const { generateModel } = require('../adapters/formaAdapter');
const { cleanupModels } = require('./cleanup');

const modelsDirectory = path.join(__dirname, '..', 'models');
const auditPath = path.join(__dirname, '..', 'data', 'generation-audit.jsonl');
const generatedProducts = new Map();
const recipeByFamily = new Map(recipes.map((recipe) => [recipe.familyId, recipe]));
const printerById = new Map(capabilities.printers.map((printer) => [printer.profileId, printer]));
let cartSnapshot = [];

async function writeAudit(record) {
  await fs.appendFile(auditPath, `${JSON.stringify({ timestamp: new Date().toISOString(), ...record })}\n`, 'utf8');
}

async function createResolvedProduct(parsed, id, { catalogItem = false, quantity = 1, lastEditedParameter } = {}) {
  const recipe = recipeByFamily.get(parsed.familyId);
  const printer = printerById.get(parsed.printerProfileRef);
  const geometry = buildParametricGeometry(recipe.id, parsed.params, printer, parsed.productionMaterial);
  const feasibility = assessFeasibility(parsed.familyId, parsed.params, parsed.productionMaterial, geometry, { lastEditedParameter });
  const quote = feasibility.feasible ? estimateQuote(geometry, parsed.productionMaterial, quantity) : null;
  const modelUrl = feasibility.feasible ? await generateModel(parsed, id, modelsDirectory, geometry) : null;
  const { colorHex, ...product } = parsed;
  const resolved = {
    id,
    ...product,
    price: quote?.unitPrice ?? null,
    modelUrl,
    geometry: {
      volumeMm3: Math.round(geometry.volumeMm3),
      surfaceAreaMm2: Math.round(geometry.surfaceAreaMm2),
      boundingBox: geometry.boundingBox,
      partCount: geometry.parts.length,
      componentGeometryValid: geometry.componentGeometryValid,
      solidValidation: { passed: false, level: 'not_performed', note: geometry.hollowCheck.note },
    },
    feasibility: {
      status: feasibility.feasible ? 'feasible' : 'infeasible',
      feasible: feasibility.feasible,
      confidence: 'preliminary_rules_based',
      reasons: feasibility.reasons,
      violatedRules: feasibility.violatedRules,
      ruleViolations: feasibility.ruleViolations,
      searchStats: feasibility.searchStats,
      ...(feasibility.nearestValidHint ? { nearestValidHint: feasibility.nearestValidHint } : {}),
      disclaimer: 'Preliminary capability check only; confirm final tolerances, joints, supports, and slicer results before production.',
    },
    quote,
    isCatalogItem: catalogItem,
    quantity,
  };
  generatedProducts.set(id, resolved);
  await writeAudit({
    event: 'product_resolved',
    sourceQuery: parsed.sourceQuery,
    sessionId: parsed.sessionId || 'anonymous',
    familyId: parsed.familyId,
    retrievalScores: parsed.retrievalScores,
    fallbackPath: parsed.fallbackPath,
    feasible: feasibility.feasible,
    violatedRules: feasibility.violatedRules,
    quoteGenerated: Boolean(quote),
  });
  return resolved;
}

async function createProductFromPrompt(prompt, options = {}) {
  let parsed;
  try {
    parsed = parsePrompt(prompt, options);
  } catch (error) {
    await writeAudit({
      event: 'intent_rejected',
      sourceQuery: typeof prompt === 'string' ? prompt.slice(0, 240) : '',
      sessionId: options.sessionId || 'anonymous',
      intentStatus: error.code === 'AMBIGUOUS_MATCH' ? 'ambiguous' : error.code === 'NO_MATCH' ? 'no_match' : 'invalid',
      candidates: error.candidates || error.suggestions || [],
      retrievalScores: error.retrievalScores || [],
      fallbackPath: error.fallbackPath || 'input_validation',
    });
    throw error;
  }
  parsed.sessionId = options.sessionId || 'anonymous';
  const id = `prod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const product = await createResolvedProduct(parsed, id);
  await cleanupModels(modelsDirectory);
  return product;
}

async function updateProductParameters(productId, params = {}, requestedLastEditedParameter) {
  const existing = generatedProducts.get(productId);
  if (!existing) throw Object.assign(new Error('This generated product is no longer available for editing.'), { code: 'PRODUCT_NOT_FOUND' });
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw Object.assign(new Error('Parameters must be supplied as an object.'), { code: 'INVALID_PARAMETER' });
  const parsed = parsePrompt(existing.sourceQuery || existing.name, { familyId: existing.familyId, params });
  parsed.sessionId = existing.sessionId || 'anonymous';
  const lastEditedParameter = requestedLastEditedParameter || Object.keys(params).find((name) => params[name] !== existing.params?.[name]);
  const updated = await createResolvedProduct(parsed, productId, { catalogItem: existing.isCatalogItem, quantity: existing.quantity || 1, lastEditedParameter });
  await cleanupModels(modelsDirectory);
  return updated;
}

async function getCatalogProducts() {
  const products = [];
  for (const recipe of recipes) {
    const parsed = parsePrompt(recipe.name, { familyId: recipe.familyId });
    parsed.sourceQuery = `catalog:${recipe.familyId}`;
    parsed.price = recipe.basePrice;
    const id = `kth-${recipe.familyId}`;
    const product = await createResolvedProduct(parsed, id, { catalogItem: true });
    products.push(product);
  }
  return products;
}

function saveCart(items) {
  if (!Array.isArray(items) || items.length > 50) throw new Error('Cart must contain a list of up to 50 items.');
  const validated = items.map((item) => {
    const product = generatedProducts.get(item?.id);
    if (!product || product.feasibility?.feasible !== true || !product.quote?.isEstimate) throw new Error('Cart contains an unknown or infeasible product.');
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error('Each quantity must be an integer from 1 to 99.');
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      price: product.quote.unitPrice,
      currency: product.currency || 'USD',
      quantity,
      priceIsEstimate: true,
    };
  });
  cartSnapshot = validated;
  return cartSnapshot.map((item) => ({ ...item }));
}

module.exports = { createProductFromPrompt, updateProductParameters, getCatalogProducts, saveCart, writeAudit };
