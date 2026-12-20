const { createProductFromPrompt, updateProductParameters, getCatalogProducts, saveCart } = require('../services/productService');
const { parsePromptError } = require('../services/parser');
const { createCustomRequest } = require('../services/customRequestService');

async function generateProduct(req, res) {
  try {
    const product = await createProductFromPrompt(req.body?.prompt, {
      familyId: req.body?.familyId,
      sessionId: req.body?.sessionId,
    });
    return res.status(200).json(product);
  } catch (error) {
    const clientError = error instanceof parsePromptError;
    const code = error.code || (clientError ? 'INVALID_PROMPT' : 'MODEL_GENERATION_FAILED');
    const status = error.code === 'AMBIGUOUS_MATCH' ? 409 : clientError ? 400 : 500;
    const details = { code, message: error.message };
    if (error.intentStatus) details.intentStatus = error.intentStatus;
    if (Array.isArray(error.suggestions)) details.suggestions = error.suggestions;
    if (Array.isArray(error.candidates)) details.candidates = error.candidates;
    if (Array.isArray(error.retrievalScores)) details.retrievalScores = error.retrievalScores;
    if (error.fallbackPath) details.fallbackPath = error.fallbackPath;
    if (error.nearestValidHint) details.nearestValidHint = error.nearestValidHint;
    for (const key of ['parameter', 'ruleId', 'requestedValue', 'minimum', 'maximum', 'unit', 'nearestValidValue', 'supportedParameters', 'feasible', 'reason']) if (error[key] !== undefined) details[key] = error[key];
    if (error.ruleId) details.rule_id = error.ruleId;
    return res.status(status).json({ error: details });
  }
}

async function getCatalog(_req, res) {
  try {
    return res.status(200).json(await getCatalogProducts());
  } catch (_error) {
    return res.status(500).json({ error: { code: 'CATALOG_FAILED', message: 'The catalog could not be prepared.' } });
  }
}

async function updateProduct(req, res) {
  try {
    return res.status(200).json(await updateProductParameters(req.params.id, req.body?.params, req.body?.lastEditedParameter));
  } catch (error) {
    const status = error.code === 'PRODUCT_NOT_FOUND' ? 404 : 400;
    return res.status(status).json({ error: {
      code: error.code || 'INVALID_PARAMETER', message: error.message,
      ...(error.parameter ? { parameter: error.parameter } : {}),
      ...(error.ruleId ? { ruleId: error.ruleId } : {}),
      ...(error.requestedValue !== undefined ? { requestedValue: error.requestedValue } : {}),
      ...(error.minimum !== undefined ? { minimum: error.minimum } : {}),
      ...(error.maximum !== undefined ? { maximum: error.maximum } : {}),
      ...(error.unit !== undefined ? { unit: error.unit } : {}),
      ...(error.nearestValidValue !== undefined ? { nearestValidValue: error.nearestValidValue } : {}),
      ...(error.nearestValidHint ? { nearestValidHint: error.nearestValidHint } : {}),
      ...(error.supportedParameters ? { supportedParameters: error.supportedParameters } : {}),
    } });
  }
}

async function submitCustomRequest(req, res) {
  try {
    const request = await createCustomRequest(req.body);
    return res.status(201).json(request);
  } catch (error) {
    return res.status(400).json({ error: {
      code: error.code || 'INVALID_CUSTOM_REQUEST',
      message: error.message,
      ...(Array.isArray(error.validationErrors) ? { validationErrors: error.validationErrors } : {}),
    } });
  }
}

function updateCart(req, res) {
  try {
    const cart = saveCart(req.body?.items);
    return res.status(200).json({ items: cart, itemCount: cart.reduce((total, item) => total + item.quantity, 0) });
  } catch (error) {
    return res.status(400).json({ error: { code: 'INVALID_CART', message: error.message } });
  }
}

module.exports = { generateProduct, getCatalog, updateProduct, updateCart, submitCustomRequest };