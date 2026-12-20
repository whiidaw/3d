# Kothar — 3D Prompt-to-Product Studio

Kothar is a local-first, catalog-aware 3D-print configurator. Describe a product in plain English to receive a family match, shared parametric geometry, a preliminary capability verdict, an estimated quote (only when the rules pass), and a GLB preview. There are no paid AI or external LLM calls.

Prompt understanding is fully local: Fuse.js retrieves from the versioned recipe and capability catalogs, a tri-state intent service chooses a confident match, requests one clarification, or offers a custom-request path. Explicit dimensions outside recipe bounds are rejected rather than silently clamped. Printer/material/family rules are validated at startup and are the source of truth for supported materials and build volumes.

The same deterministic geometry object feeds component measurements, preliminary printer-fit checks, estimated material/time/price, and GLB generation. Estimates are not production quotes. The current component builders do not validate watertightness, assembly joints, structural strength, tolerances, or slicer results; the verdict clearly indicates this is a preliminary rules-based check and shop review remains necessary.

Feasibility responses preserve the requested parameters and report every failed rule in declaration order with its rule-specific message. A single parameter-bound failure gets a nearest boundary/step-aligned suggestion; coupled or multiple failures trigger a joint search over only the numeric parameters referenced by those failures. The search evaluates schema-step values using normalized Euclidean distance, reports when the joint suggestion also resolves other failed rules, and never changes the submitted values. Searches are capped at 250,000 grid points; an exhaustive search with no solution recommends a custom request, while a capped search explicitly says validity is unknown and returns no candidate. Node responses expose `ruleViolations`, `nearestValidHint`, and `searchStats`; Python exposes equivalent `violations`, `nearest_valid_hint`, and `search_stats` fields.

## Requirements

- Node.js 20 or newer and npm
- The local parametric GLB exporter is used for previews; Sculta remains an optional project dependency for future production integration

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

The app exports preview GLBs from the shared parametric geometry. The legacy Sculta CLI setup below can still be used to verify the installed package independently; it is not currently used to generate the configurator previews.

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

The API also exposes `GET http://localhost:4000/api/catalog`, `POST http://localhost:4000/api/cart`, `POST http://localhost:4000/api/custom-requests`, and `GET http://localhost:4000/api/health`.

## Run the client

In another terminal:

```powershell
cd client
npm.cmd run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Vite development server proxies API and model requests to port 4000.

## Product API contract

`POST /api/generate-product` accepts `{ "prompt": "black oak desk 120x60", "sessionId": "optional", "familyId": "optional clarification selection" }`. Responses include retrieval provenance, typed parameters/schema, feasibility verdict/reasons, measured geometry, and a clearly labeled estimated quote when feasible. Ambiguous prompts return `409` with candidate families; unsupported prompts return `NO_MATCH` and the custom-request fallback; out-of-bounds inputs are rejected. The catalog is generated from all 12 capability-backed recipe families.

`POST /api/cart` accepts `{ "items": [{ "id": "...", "quantity": 1 }] }`; the server only accepts products from its generated, feasible catalog/session map. Prices remain labeled estimates.

`POST /api/custom-requests` validates the description, dimensions/unknown-dimensions flag, material/color preferences, quantity, and contact, then appends the request to `server/data/custom-requests.jsonl`. Generation decisions and intent outcomes are recorded in `server/data/generation-audit.jsonl` for local evaluation.

The recipe library in `server/data/recipes.json` currently covers desks, tables, shelving, benches, nightstands, desk and floor lamps, crates, organizer boxes, monitor risers, speaker stands, and plant stands. `server/data/capabilities.json` declares printers, material rules, supported family mappings, and estimate assumptions; `server/services/capabilityValidator.js` verifies cross-references and parameter bounds at startup.

## Capability matrix (Step 1)

The standalone capability matrix for the initial four typed product families is `capabilities.yaml`; `feasibility.py` safely parses its boolean/numeric rule expressions and does not execute raw expression strings. Install `PyYAML` and `pytest` with `python -m pip install PyYAML pytest`, then run `python feasibility.py` to validate the matrix or `python -m pytest tests/test_capabilities.py` to run the acceptance suite.

To add a family, add one record under `families` in `capabilities.yaml` with a unique `family_id`, aliases, category path, matching `tech`, existing `printer_ids` and `supported_materials`, a `parameter_schema` whose parameters declare `default`, `min`, `max`, `step`, and `type`, plus uniquely named feasibility rules. Expressions may reference only `params`, `material`, `printer`, and `size_guidance`; supported operators are boolean `and`/`or`/`not`, comparisons, basic arithmetic, literal-key/index access, and `max(...)`. Add explicit default printer/material IDs and choose defaults that satisfy every rule. Run `python feasibility.py` and `python -m pytest tests/test_capabilities.py` before using the family. Update tests with at least one feasible and one infeasible configuration for the new family.

### How to add a new parameter to a family

1. Add the parameter under the recipe's `parameter_schema` in `server/data/recipes.json` with `default`, `min`, `max`, `step`, `unit`, and a `type` of `number` or `count`.
2. Use the same key in a `feasibility_rules` expression only when it represents a shop capability constraint; rules are parsed by the restricted expression engine, never passed to `eval`.
3. Make the geometry builder consume the parameter, then confirm estimate and preview output use the resulting geometry. Count parameters automatically receive +/- controls in PromptStudio.
4. Add valid and invalid parser/geometry/feasibility tests. Run `npm.cmd run validate:matrix` and `npm.cmd test` from `server`; run `python -m pytest -q tests/test_capabilities.py` from the project root for the separate Python matrix.
5. Preserve printer/material thresholds, keep estimates labeled as estimates, and verify infeasible products cannot enter the cart.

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
  data/                    Parametric recipes, capability matrix, local audit/request logs
  adapters/                Shared parametric geometry to GLB exporter
  controllers/             HTTP request/response handlers
  routes/                  API route declarations
  services/                Intent, parsing, geometry, feasibility, estimates, requests, validation
```