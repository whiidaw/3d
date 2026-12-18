# Kothar — 3D Prompt-to-Product Studio

Kothar is a local-first product design storefront. Describe furniture in plain English to receive a structured product, a live GLB preview, and a cart-ready listing. The backend uses a deterministic parser (no paid AI service) and can render a simple local mock GLB immediately or invoke the Sculta CLI.

## Requirements

- Node.js 20 or newer and npm
- Sculta is optional while `USE_MOCK_3D=true` (the default)

## Install and configure

Open two terminals from the project root and run:

```powershell
cd server
npm.cmd install
Copy-Item .env.example .env
```

```powershell
cd client
npm.cmd install
Copy-Item .env.example .env
```

Keep `USE_MOCK_3D=true` in `server/.env` for immediate mock geometry. To use the Sculta CLI, install the project dependency (already included), install or build a native Sculta executable, set `USE_MOCK_3D=false`, and set `SCULTA_BIN` to the executable if it is not on the package CLI path.

## Verify Sculta directly

From the `server` directory, check the installed CLI flags:

```powershell
npx.cmd sculta-3d --help
```

Create a quick `.glb` directly (the input is piped as data; no shell interpolation is used by the app's adapter):

```powershell
'product = box(1.2, 0.6, 0.75) | mat("oak", color=(0.68, 0.51, 0.33), roughness=0.72)' | npx.cmd sculta-3d eval --no-strict --unit m --out .\models\sculta-check.glb -
```

## Tests and API smoke test

```powershell
cd server
npm.cmd test
npm.cmd run dev
```

In another terminal, generate a product:

```powershell
curl.exe --% -X POST http://localhost:4000/api/generate-product -H "Content-Type: application/json" -d "{\"prompt\":\"black oak desk 120x60\"}"
```

The API also exposes `GET http://localhost:4000/api/catalog`, `POST http://localhost:4000/api/cart`, and `GET http://localhost:4000/api/health`.

## Run the client

In another terminal:

```powershell
cd client
npm.cmd run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Vite development server proxies API and model requests to port 4000.

## Product API contract

`POST /api/generate-product` accepts `{ "prompt": "black oak desk 120x60" }`. The response contains an ID, SKU, product name and category, USD price, centimeter dimensions, material, color, and a local model URL. Parser and generation failures use `{ "error": { "code": "...", "message": "..." } }`.

`POST /api/cart` accepts `{ "items": [{ "id": "...", "quantity": 1, "name": "...", "price": 240 }] }`, validates the item list, and returns a mock persisted cart snapshot.

## Structure

```text
client/
  src/components/ui/       Shared button, skeleton, toast, and error boundary
  src/features/cart/       Cart drawer
  src/features/catalog/    Starter products and catalog loading states
  src/features/prompt-studio/ Prompt composer and generated specifications
  src/features/viewport/   Three.js GLB viewport and GPU resource disposal
  src/pages/               Store, catalog, and branded not-found pages
  src/state/               Reducer-backed cart and active product context
server/
  adapters/                Safe Sculta CLI adapter and local GLB fallback
  controllers/             HTTP request/response handlers
  routes/                  API route declarations
  services/                Prompt parser, products, and model cleanup
```