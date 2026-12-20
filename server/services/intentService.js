const Fuse = require('fuse.js');
const { recipes } = require('./capabilityValidator');

const CONFIDENT_SCORE = 0.28;
const PLAUSIBLE_SCORE = 0.62;
const AMBIGUOUS_MARGIN = 0.09;
const fuse = new Fuse(recipes, {
  keys: [
    { name: 'name', weight: 0.3 },
    { name: 'aliases', weight: 0.3 },
    { name: 'keywords', weight: 0.3 },
    { name: 'tags', weight: 0.1 },
  ],
  includeScore: true,
  threshold: PLAUSIBLE_SCORE,
  ignoreLocation: true,
  minMatchCharLength: 2,
});
const familyById = new Map(recipes.map((recipe) => [recipe.familyId, recipe]));
const knownTerms = [...new Set(recipes.flatMap((recipe) => [recipe.name, ...recipe.aliases, ...recipe.tags])
  .flatMap((phrase) => phrase.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 3)))];
const typoFuse = new Fuse(knownTerms, { includeScore: true, threshold: 0.34, ignoreLocation: true, minMatchCharLength: 3 });
const filler = new Set(['i', 'im', 'want', 'need', 'would', 'like', 'make', 'create', 'build', 'design', 'please', 'a', 'an', 'the', 'for', 'me', 'my', 'with', 'and', 'of', 'to', 'get', 'looking', 'it', 'some', 'something', 'width', 'wide', 'depth', 'deep', 'height', 'shelves', 'drawer', 'drawers', 'leg', 'legs', 'compartment', 'compartments', 'support', 'supports']);
const modifiers = new Set(['small', 'mini', 'compact', 'large', 'big', 'xl', 'wide', 'tall', 'high']);
const genericFamilyTerms = new Set(['lamp', 'table', 'stand', 'box', 'light', 'storage']);
const materials = new Set(['aluminum', 'concrete', 'plastic', 'walnut', 'steel', 'glass', 'metal', 'wood', 'pine', 'oak', 'brass']);
const finishes = new Set(['charcoal', 'bronze', 'walnut', 'beige', 'black', 'white', 'grey', 'gray', 'matte', 'dark', 'light', 'oak', 'natural']);
const dimensionsPattern = /-?\d+(?:\.\d+)?\s*(?:x|×|by)\s*-?\d+(?:\.\d+)?(?:\s*(?:x|×|by)\s*-?\d+(?:\.\d+)?)*(?:\s*(?:cm|mm|m|in|inch(?:es)?|ft))?/i;

function normalizeQuery(query) {
  return query.replace(dimensionsPattern, ' ')
    .toLowerCase()
    .replace(/[^a-z\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !filler.has(token) && !modifiers.has(token) && !materials.has(token) && !finishes.has(token))
    .map((token) => {
      if (knownTerms.includes(token) || token.length < 4) return token;
      const correction = typoFuse.search(token, { limit: 1 })[0];
      return correction && correction.score <= 0.3 ? correction.item : token;
    }).join(' ');
}

function searchCandidates(query) {
  const normalized = normalizeQuery(query);
  if (!normalized) return { normalized, results: [] };
  const results = fuse.search(normalized).slice(0, 5).map(({ item, score }) => ({ recipe: item, score: score ?? 1 }));
  return { normalized, results };
}

function intentAnalysis(query) {
  const { normalized, results } = searchCandidates(query);
  const retrievalScores = results.map(({ recipe, score }) => ({ familyId: recipe.familyId, score: Number(score.toFixed(4)) }));
  if (results.length === 0) {
    return { status: 'no_match', familyId: null, retrievalScores, fallbackPath: 'custom_request', suggestions: relatedSuggestions(query) };
  }
  const [first, second] = results;
  const broad = normalized.split(/\s+/).length === 1 && genericFamilyTerms.has(normalized);
  const closeCandidates = first.score > 0.01 && second && second.score <= PLAUSIBLE_SCORE && second.score - first.score <= AMBIGUOUS_MARGIN;
  if (first.score <= CONFIDENT_SCORE && !broad && !closeCandidates) {
    return { status: 'confident', familyId: first.recipe.familyId, retrievalScores, fallbackPath: 'recipe_match', recipe: first.recipe };
  }
  if (first.score <= PLAUSIBLE_SCORE) {
    const candidates = results.filter(({ score }) => score <= PLAUSIBLE_SCORE).slice(0, 3)
      .map(({ recipe }) => ({ familyId: recipe.familyId, name: recipe.name, categoryPath: recipe.categoryPath }));
    return { status: 'ambiguous', familyId: null, retrievalScores, fallbackPath: 'one_clarifying_question', candidates };
  }
  return { status: 'no_match', familyId: null, retrievalScores, fallbackPath: 'custom_request', suggestions: relatedSuggestions(query) };
}

function relatedSuggestions(query) {
  const { results } = searchCandidates(query);
  return results.filter(({ score }) => score <= 0.75).slice(0, 3).map(({ recipe }) => ({
    familyId: recipe.familyId,
    name: recipe.name,
    category: recipe.categoryPath[0],
    relation: 'closest_search_match',
  }));
}

function familyForId(familyId) {
  return familyById.get(familyId) || null;
}

module.exports = { intentAnalysis, searchCandidates, relatedSuggestions, familyForId, CONFIDENT_SCORE, PLAUSIBLE_SCORE };
