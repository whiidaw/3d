const { recipes, validateRecipeParameters } = require('../services/capabilityValidator');

const errors = validateRecipeParameters(recipes);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Recipe matrix valid: ${recipes.length} families, all parameter schemas and rules are present.`);
}
