const CATEGORY_RULES = [
  ['desk', /\b(desk|workstation|writing table)\b/i],
  ['chair', /\b(chair|stool|seat)\b/i],
  ['lamp', /\b(lamp|light|sconce)\b/i],
  ['shelf', /\b(shelf|shelving|bookcase|bookshelf|rack)\b/i],
  ['table', /\b(table|coffee table|side table)\b/i],
];

const MATERIALS = ['oak', 'walnut', 'ash', 'maple', 'pine', 'steel', 'aluminum', 'brass', 'glass', 'marble', 'leather', 'linen'];
const COLORS = ['black', 'white', 'natural', 'brown', 'walnut', 'oak', 'green', 'blue', 'red', 'cream', 'gray', 'grey', 'bronze'];
const COLOR_HEX = {
  black: '#292725', white: '#e8e5df', natural: '#b98c61', brown: '#79543c', walnut: '#654631',
  oak: '#bc9568', green: '#536253', blue: '#566b7a', red: '#8b4e43', cream: '#d8ccb4',
  gray: '#85817a', grey: '#85817a', bronze: '#8c6a4a',
};
const DEFAULTS = {
  desk: { width: 120, depth: 60, height: 75, price: 240 },
  chair: { width: 48, depth: 52, height: 82, price: 180 },
  lamp: { width: 28, depth: 28, height: 42, price: 95 },
  shelf: { width: 80, depth: 30, height: 160, price: 210 },
  table: { width: 90, depth: 55, height: 45, price: 165 },
};

class PromptError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PromptError';
    this.code = code;
  }
}

function cleanWords(text) {
  return text.replace(/\b\d+(?:\.\d+)?\s*(?:x|×|by)\s*\d+(?:\.\d+)?(?:\s*(?:x|×|by)\s*\d+(?:\.\d+)?)?\s*(?:cm|mm|m|in|inch(?:es)?|ft)?\b/gi, ' ')
    .replace(/\b(product|please|make|create|generate|a|an|the|with|for|and)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}

function parseDimensions(prompt, fallback) {
  const match = prompt.match(/(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)(?:\s*(?:x|×|by)\s*(\d+(?:\.\d+)?))?\s*(cm|mm|m|in|inch(?:es)?|ft)?/i);
  if (!match) return { width: fallback.width, depth: fallback.depth, height: fallback.height };
  const unit = (match[4] || 'cm').toLowerCase();
  const factor = unit === 'mm' ? 0.1 : unit === 'm' ? 100 : ['in', 'inch', 'inches'].includes(unit) ? 2.54 : unit === 'ft' ? 30.48 : 1;
  const values = [Number(match[1]), Number(match[2]), match[3] ? Number(match[3]) : fallback.height].map((value) => Math.round(value * factor * 10) / 10);
  if (values.some((value) => !Number.isFinite(value) || value <= 0 || value > 500)) {
    throw new PromptError('IMPOSSIBLE_DIMENSIONS', 'Dimensions must be greater than 0 and no larger than 500 cm.');
  }
  return { width: values[0], depth: values[1], height: values[2] };
}

function titleCase(value) {
  return value.split(/\s+/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase()).join(' ');
}

function parsePrompt(prompt) {
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new PromptError('INVALID_PROMPT', 'Describe an item you would like to make, such as “black oak desk 120x60”.');
  }
  const normalized = prompt.trim();
  if (normalized.length > 240) throw new PromptError('INVALID_PROMPT', 'Keep your product description under 240 characters.');
  const categoryEntry = CATEGORY_RULES.find(([, pattern]) => pattern.test(normalized));
  if (!categoryEntry) throw new PromptError('UNSUPPORTED_PRODUCT', 'Try describing a desk, chair, lamp, shelf, or table.');
  const category = categoryEntry[0];
  const specs = parseDimensions(normalized, DEFAULTS[category]);
  const material = MATERIALS.find((item) => new RegExp(`\\b${item}\\b`, 'i').test(normalized)) || 'oak';
  const color = COLORS.find((item) => new RegExp(`\\b${item}\\b`, 'i').test(normalized)) || 'natural';
  const remainder = cleanWords(normalized).replace(new RegExp(`\\b(${MATERIALS.join('|')})\\b`, 'ig'), ' ')
    .replace(new RegExp(`\\b(${COLORS.join('|')})\\b`, 'ig'), ' ')
    .replace(new RegExp(`\\b(${CATEGORY_RULES.map(([name]) => name).join('|')}|workstation)\\b`, 'ig'), ' ')
    .replace(/\s+/g, ' ').trim();
  const descriptor = [color === 'natural' || color === material ? '' : color, material].filter(Boolean).join(' ');
  const name = titleCase([descriptor, remainder, category].filter(Boolean).join(' '));
  const skuCode = { desk: 'DSK', chair: 'CHR', lamp: 'LMP', shelf: 'SHF', table: 'TBL' }[category];
  const sku = `KTH-${skuCode}-${Math.round(specs.width)}X${Math.round(specs.depth)}`;
  const areaFactor = (specs.width * specs.depth) / (DEFAULTS[category].width * DEFAULTS[category].depth);
  const price = Math.max(35, Math.round(DEFAULTS[category].price * Math.min(3, Math.max(0.65, areaFactor))));
  return {
    sku,
    name,
    category,
    price,
    currency: 'USD',
    specs: { ...specs, unit: 'cm', material, color },
    colorHex: COLOR_HEX[color] || COLOR_HEX.natural,
  };
}

module.exports = { parsePrompt, PromptError, parsePromptError: PromptError };