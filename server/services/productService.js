const path = require('node:path');
const { parsePrompt } = require('./parser');
const { generateModel } = require('../adapters/formaAdapter');
const { cleanupModels } = require('./cleanup');

const modelsDirectory = path.join(__dirname, '..', 'models');
const catalog = [
  { id: 'kth-studio-desk', sku: 'KTH-DSK-120X60', name: 'Studio Desk', category: 'desk', price: 240, currency: 'USD', specs: { width: 120, depth: 60, height: 75, unit: 'cm', material: 'oak', color: 'natural' }, modelUrl: '/models/catalog-sample.glb' },
  { id: 'kth-form-chair', sku: 'KTH-CHR-48X52', name: 'Form Chair', category: 'chair', price: 180, currency: 'USD', specs: { width: 48, depth: 52, height: 82, unit: 'cm', material: 'ash', color: 'black' }, modelUrl: '/models/catalog-chair.glb' },
  { id: 'kth-arc-lamp', sku: 'KTH-LMP-28X28', name: 'Arc Table Lamp', category: 'lamp', price: 95, currency: 'USD', specs: { width: 28, depth: 28, height: 42, unit: 'cm', material: 'brass', color: 'bronze' }, modelUrl: '/models/catalog-lamp.glb' },
  { id: 'kth-open-shelf', sku: 'KTH-SHF-80X30', name: 'Open Shelf', category: 'shelf', price: 210, currency: 'USD', specs: { width: 80, depth: 30, height: 160, unit: 'cm', material: 'walnut', color: 'walnut' }, modelUrl: '/models/catalog-shelf.glb' },
];
const generatedProducts = new Map();
let cartSnapshot = [];

async function createProductFromPrompt(prompt) {
  const parsed = parsePrompt(prompt);
  const id = `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const modelUrl = await generateModel(parsed, id, modelsDirectory);
  await cleanupModels(modelsDirectory);
  const { colorHex, ...product } = parsed;
  const generated = { id, ...product, modelUrl };
  generatedProducts.set(id, generated);
  return generated;
}

function getCatalogProducts() {
  return catalog.map((product) => ({ ...product }));
}

function saveCart(items) {
  if (!Array.isArray(items) || items.length > 50) throw new Error('Cart must contain a list of up to 50 items.');
  const validated = items.map((item) => {
    const product = catalog.find((entry) => entry.id === item?.id) || generatedProducts.get(item?.id);
    if (!product) throw new Error('Cart contains an unknown product.');
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error('Each quantity must be an integer from 1 to 99.');
    const details = product;
    if (typeof details.name !== 'string' || !Number.isFinite(Number(details.price)) || Number(details.price) < 0) throw new Error('Cart product details are invalid.');
    return { id: details.id, sku: details.sku, name: details.name, price: Number(details.price), currency: details.currency || 'USD', quantity };
  });
  cartSnapshot = validated;
  return cartSnapshot.map((item) => ({ ...item }));
}

module.exports = { createProductFromPrompt, getCatalogProducts, saveCart };