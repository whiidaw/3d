require('dotenv').config();

const path = require('node:path');
const express = require('express');
const cors = require('cors');
const apiRoutes = require('./routes');
const { cleanupModels } = require('./services/cleanup');
const { ensureSampleModel } = require('./adapters/formaAdapter');

const app = express();
const port = Number(process.env.PORT) || 4000;
const modelsDirectory = path.join(__dirname, 'models');

app.disable('x-powered-by');
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '16kb' }));
app.use('/models', express.static(modelsDirectory, { fallthrough: false, maxAge: '1h' }));
app.use('/api', apiRoutes);

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'kothar-api' }));

app.use((error, _req, res, _next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } });
  }
  if (error.status === 404) {
    return res.status(404).json({ error: { code: 'MODEL_NOT_FOUND', message: 'The requested product model was not found.' } });
  }
  console.error('[kothar] Unhandled request error:', error);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } });
});

async function start() {
  await cleanupModels(modelsDirectory);
  await ensureSampleModel(modelsDirectory);
  const server = app.listen(port, () => console.log(`Kothar API listening on http://localhost:${port}`));
  const cleanupInterval = setInterval(() => cleanupModels(modelsDirectory).catch(console.error), 15 * 60 * 1000);
  const shutdown = () => {
    clearInterval(cleanupInterval);
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (require.main === module) start().catch((error) => {
  console.error('[kothar] Startup failed:', error);
  process.exitCode = 1;
});

module.exports = { app, start };