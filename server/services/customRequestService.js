const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { capabilities } = require('./capabilityValidator');

const logPath = path.join(__dirname, '..', 'data', 'custom-requests.jsonl');
const materialIds = new Set(capabilities.materials.map((material) => material.id.toLowerCase()));
const allowedColors = new Set(capabilities.familyDefaults.colorOptions.map((color) => color.toLowerCase()));

function validateCustomRequest(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { valid: false, errors: ['Request body must be an object.'] };
  if (typeof payload.description !== 'string' || payload.description.trim().length < 8 || payload.description.length > 2000) errors.push('Description must be between 8 and 2000 characters.');
  if (payload.referenceImages !== undefined && (!Array.isArray(payload.referenceImages) || payload.referenceImages.length > 5 || payload.referenceImages.some((url) => typeof url !== 'string' || url.length > 2048))) errors.push('Reference images must be up to five image URLs.');
  if (payload.targetDimensions !== undefined && payload.targetDimensions !== null) {
    const dimensions = payload.targetDimensions;
    if (typeof dimensions !== 'object' || typeof dimensions.iDontKnow !== 'boolean') errors.push('Target dimensions must include an explicit iDontKnow flag.');
    if (dimensions.iDontKnow === false && ['width', 'depth', 'height'].some((key) => !Number.isFinite(dimensions[key]) || dimensions[key] <= 0 || dimensions[key] > 1000)) errors.push('Known target dimensions must be positive values no larger than 1000 cm.');
  }
  if (payload.materialPreference && !materialIds.has(String(payload.materialPreference).toLowerCase())) errors.push('Material preference is not in the shop material list.');
  if (payload.colorPreference && !allowedColors.has(String(payload.colorPreference).toLowerCase())) errors.push('Color preference is not in the shop color list.');
  if (!Number.isInteger(payload.quantity) || payload.quantity < 1 || payload.quantity > 99) errors.push('Quantity must be an integer from 1 to 99.');
  if (!payload.contact || typeof payload.contact !== 'object' || typeof payload.contact.name !== 'string' || payload.contact.name.trim().length < 2) errors.push('Contact name is required.');
  if (!payload.contact || typeof payload.contact.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.contact.email)) errors.push('A valid contact email is required.');
  if (payload.sourceQuery !== undefined && (typeof payload.sourceQuery !== 'string' || payload.sourceQuery.length > 240)) errors.push('Source query must be a string of 240 characters or fewer.');
  if (payload.sessionId !== undefined && (typeof payload.sessionId !== 'string' || payload.sessionId.length > 100)) errors.push('Session ID must be a string of 100 characters or fewer.');
  const nearestFamilies = payload.nearest_families ?? payload.nearestFamilies;
  if (nearestFamilies !== undefined && (!Array.isArray(nearestFamilies) || nearestFamilies.length > 5 || nearestFamilies.some((family) => !capabilities.families.some((entry) => entry.familyId === family)))) errors.push('Nearest families must reference known product families.');
  if (payload.requested_params !== undefined && (!payload.requested_params || typeof payload.requested_params !== 'object' || Array.isArray(payload.requested_params) || Object.entries(payload.requested_params).some(([, value]) => (typeof value !== 'number' && typeof value !== 'boolean') || (typeof value === 'number' && !Number.isFinite(value))))) errors.push('Requested parameters must be a map of finite numbers or booleans.');
  return { valid: errors.length === 0, errors };
}

async function createCustomRequest(payload) {
  const validation = validateCustomRequest(payload);
  if (!validation.valid) {
    const error = new Error(validation.errors.join(' '));
    error.code = 'INVALID_CUSTOM_REQUEST';
    error.validationErrors = validation.errors;
    throw error;
  }
  const request = {
    requestId: `custom_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    status: 'received',
    receivedAt: new Date().toISOString(),
    payload: {
      ...payload,
      description: payload.description.trim(),
      referenceImages: payload.referenceImages || [],
      sourceQuery: payload.sourceQuery || '',
      sessionId: payload.sessionId || 'anonymous',
      nearest_families: payload.nearest_families || payload.nearestFamilies || [],
      nearestFamilies: payload.nearest_families || payload.nearestFamilies || [],
      requested_params: payload.requested_params || {},
      targetDimensions: payload.targetDimensions || { iDontKnow: true },
    },
  };
  await fs.appendFile(logPath, `${JSON.stringify(request)}\n`, { encoding: 'utf8' });
  return { requestId: request.requestId, status: request.status, receivedAt: request.receivedAt };
}

module.exports = { createCustomRequest, validateCustomRequest };
