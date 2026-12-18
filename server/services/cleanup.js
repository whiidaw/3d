const fs = require('node:fs/promises');
const path = require('node:path');

async function cleanupModels(directory, { maxFiles = 20, maxAgeMs = 60 * 60 * 1000 } = {}) {
  await fs.mkdir(directory, { recursive: true });
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.filter((entry) => entry.isFile() && entry.name.endsWith('.glb'))
    .map(async (entry) => {
      const filePath = path.join(directory, entry.name);
      const stat = await fs.stat(filePath);
      return { filePath, modifiedAt: stat.mtimeMs };
    }));
  const cutoff = Date.now() - maxAgeMs;
  const catalogModels = files.filter((file) => path.basename(file.filePath).startsWith('catalog-'));
  const catalogPaths = new Set(catalogModels.map((file) => file.filePath));
  const retained = files.filter((file) => !catalogPaths.has(file.filePath) && file.modifiedAt >= cutoff)
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
  const keep = new Set([...catalogPaths, ...retained.slice(0, Math.max(0, maxFiles - catalogPaths.size)).map((file) => file.filePath)]);
  await Promise.all(files.filter((file) => !keep.has(file.filePath)).map((file) => fs.unlink(file.filePath)));
  return files.length - keep.size;
}

module.exports = { cleanupModels };