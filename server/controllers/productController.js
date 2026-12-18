const { createProductFromPrompt, getCatalogProducts, saveCart } = require('../services/productService');
const { parsePromptError } = require('../services/parser');

async function generateProduct(req, res) {
  try {
    const product = await createProductFromPrompt(req.body?.prompt);
    return res.status(200).json(product);
  } catch (error) {
    const clientError = error instanceof parsePromptError;
    const code = error.code || (clientError ? 'INVALID_PROMPT' : 'MODEL_GENERATION_FAILED');
    const status = clientError ? 400 : 500;
    return res.status(status).json({ error: { code, message: error.message } });
  }
}

function getCatalog(_req, res) {
  return res.status(200).json(getCatalogProducts());
}

function updateCart(req, res) {
  try {
    const cart = saveCart(req.body?.items);
    return res.status(200).json({ items: cart, itemCount: cart.reduce((total, item) => total + item.quantity, 0) });
  } catch (error) {
    return res.status(400).json({ error: { code: 'INVALID_CART', message: error.message } });
  }
}

module.exports = { generateProduct, getCatalog, updateCart };