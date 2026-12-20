const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error?.message || `Request failed (${response.status}).`);
    error.code = body.error?.code;
    error.suggestions = Array.isArray(body.error?.suggestions) ? body.error.suggestions : [];
    error.candidates = Array.isArray(body.error?.candidates) ? body.error.candidates : [];
    error.validationErrors = Array.isArray(body.error?.validationErrors) ? body.error.validationErrors : [];
    error.nearestValidHint = body.error?.nearestValidHint;
    error.parameter = body.error?.parameter;
    error.ruleId = body.error?.ruleId;
    error.nearestValidValue = body.error?.nearestValidValue;
    error.requestedValue = body.error?.requestedValue;
    error.minimum = body.error?.minimum;
    error.maximum = body.error?.maximum;
    error.unit = body.error?.unit;
    error.fallbackPath = body.error?.fallbackPath;
    error.intentStatus = body.error?.intentStatus;
    throw error;
  }
  return body;
}

export function resolveModelUrl(modelUrl) {
  return `${API_BASE}${modelUrl}`;
}