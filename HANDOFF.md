# Kothar — Project Handoff

## Project Summary

Kothar is a local-first 3D-printing prompt-to-product storefront and capability-gated configurator.

The main application is built with:

- React + Vite
- React Router
- Three.js
- Express
- Node.js CommonJS
- Fuse.js for offline prompt matching
- A local parametric GLB preview exporter
- Optional Sculta CLI support
- Python + PyYAML for the standalone Step 1 capability matrix

## Current Product Families

The original Node.js application supports 12 catalog families:

1. Desk
2. Coffee table
3. Bookshelf
4. Bench
5. Nightstand
6. Desk lamp
7. Floor lamp
8. Storage crate
9. Organizer box
10. Monitor riser
11. Speaker stand
12. Plant stand

Example prompts:

- `Black oak desk 120x60`
- `Walnut coffee table 90x55x45 cm`
- `Oak bookshelf 80x30x160 cm`
- `Large bench 180x45x50`
- `Bronze desk lamp 28x28x42`
- `Tall black floor lamp`
- `PLA storage crate 50x30x25`
- `Wood organizer box 32x22x12`
- `Monitor riser 55x24x10`
- `Speaker stand 28x28x65`
- `Plant stand 30x30x55`

Prompts may include:

- Product family or aliases
- Color and finish
- FDM material: PLA, PETG, ABS, TPU, PA-CF, PET-CF
- Resin material: Standard Resin
- Dimensions in cm, mm, m, inches, or feet
- Size modifiers such as small, compact, large, wide, tall, and big

## Implemented Behavior

### Intent handling

The prompt parser uses a tri-state workflow:

- `confident`: one catalog family was matched clearly
- `ambiguous`: candidate families are returned for one clarification choice
- `no_match`: related matches may be returned, or the custom-request path is offered

No-match and ambiguous outcomes are structured HTTP errors with candidates, provenance, and fallback paths.

### Capability gating

The shop capability matrix and validator model:

- Printer profiles
- Material compatibility
- Build volumes
- Wall thickness
- Family support
- Feasibility rules
- Printable-family parameter bounds

Generation does not add a cartable product or quote for an infeasible result.

### Geometry

Each catalog family has a deterministic category-specific component builder.

The geometry result includes:

- Parts
- Volume in mm³
- Surface area in mm²
- Bounding box
- Component geometry validity
- A boundary-check note

The GLB preview uses the shared parametric geometry. Current geometry validation is component-level only. Watertightness, assembly joints, strength, and slicer validation are not currently verified.

Each of the 12 Node recipes defines a bounded `parameter_schema` and `feasibility_rules`. Dimensions, wall thickness, and applicable counts feed the component builders; organizer dividers and shelf counts change the generated parts. PromptStudio exposes schema-driven numeric controls, count steppers, and debounced parameter updates. Out-of-range values are rejected with structured guidance rather than clamped, and stale client responses are ignored.

### Estimates

The estimate service calculates:

- Estimated support volume
- Estimated mass
- Estimated print time
- Filament/material cost
- Machine cost
- Labor and extra cost
- Margin
- Unit and total estimate

All prices and print times are preliminary estimates. They are not final quotes until shop review and production slicing confirm them.

### Custom requests

No-match prompts can submit a custom request containing:

- Description
- Optional reference image URLs
- Optional target dimensions
- Material and color preferences
- Quantity
- Contact name and email
- Source prompt
- Session ID
- Closest family IDs

Requests are appended to:

- `server/data/custom-requests.jsonl`

Intent and generation decisions are appended to:

- `server/data/generation-audit.jsonl`

### Cart behavior

Cart updates only accept feasible generated or catalog products. Cart prices are stored as estimates.

## Main API Endpoints

- `GET /api/health`
- `GET /api/catalog`
- `POST /api/generate-product`
- `PATCH /api/products/:id/parameters`
- `POST /api/cart`
- `POST /api/custom-requests`

### Generate a product

```text
POST /api/generate-product
Content-Type: application/json

{
  "prompt": "black oak desk 120x60",
  "sessionId": "optional-session-id",
  "familyId": "optional-clarification-selection"
}

```

### Submit a custom request

```text
POST /api/custom-requests
Content-Type: application/json

{
  "description": "A custom enclosure for a small sensor.",
  "quantity": 1,
  "contact": {
    "name": "Customer Name",
    "email": "customer@example.com"
  },
  "targetDimensions": {
    "iDontKnow": true
  },
  "sourceQuery": "original prompt",
  "sessionId": "optional-session-id"
}
```

## Important Server Files

- `server/server.js` — Express startup and middleware
- `server/routes/index.js` — API route registration
- `server/controllers/productController.js` — HTTP request handling
- `server/services/parser.js` — dimension and modifier parsing
- `server/services/intentService.js` — fuzzy tri-state intent matching
- `server/services/productService.js` — end-to-end generation pipeline
- `server/services/capabilityValidator.js` — capability matrix validation
- `server/services/geometryService.js` — deterministic family geometry
- `server/services/feasibilityService.js` — capability verdict evaluation
- `server/services/pricingService.js` — measured-estimate calculations
- `server/services/customRequestService.js` — custom-request validation and JSONL capture
- `server/adapters/formaAdapter.js` — local parametric GLB export
- `server/data/recipes.json` — 12 prompt-matching recipes
- `server/data/capabilities.json` — Node.js capability matrix
- `server/data/custom-requests.jsonl` — custom request log
- `server/data/generation-audit.jsonl` — generation and intent audit log

## Important Client Files

- `client/src/features/prompt-studio/PromptStudio.jsx` — prompt studio UI
- `client/src/features/viewport/Viewport3D.jsx` — Three.js GLB viewer
- `client/src/features/catalog/CatalogGrid.jsx` — catalog UI
- `client/src/features/cart/CartDrawer.jsx` — cart UI
- `client/src/state/AppContext.jsx` — active product and cart state
- `client/src/lib/api.js` — API request and error wrapper
- `client/src/index.css` — application styling

## Step 1 Python Capability Matrix

A separate four-family capability matrix is stored at the project root:

- `capabilities.yaml`
- `feasibility.py`
- `tests/test_capabilities.py`

The four Python matrix families are:

1. `desk_organizer`
2. `planter_pot`
3. `replacement_bracket`
4. `tabletop_miniature`

It contains the six shop printers and four material rule sets described in the shop capability document.

### Resin policy

The resin policy is strict Option A:

- Resin overhang limit is `0°`
- Every RESIN family requires `supports_enabled: true`
- Support cost is intentionally outside Step 1 pricing scope

### Python exports

- `evaluate(family_id, params, material_id, printer_id) -> Verdict`
- `validate(capabilities) -> list[ValidationError]`
- `defaults(family) -> dict`

Expressions are parsed and interpreted using a restricted Python AST walker. Raw `eval()` is not used.

## Validation Status

Latest validation completed after the parameter-schema migration:

- Server tests: 20 passed
- Node recipe matrix: 12 families, all parameter schemas and rules valid
- Python capability tests: 21 passed
- Capability matrix validation: 4 families, 0 errors
- Catalog smoke test: 12/12 default families feasible and generated previews
- Client production build: passed
- Known Vite output warning: the JavaScript chunk is approximately 787 kB, above the 500 kB advisory threshold

## Running the Application

### Server

```powershell
cd server
npm.cmd install
npm.cmd run dev
```

The API normally runs on:

```text
http://localhost:4000
```

### Client

```powershell
cd client
npm.cmd install
npm.cmd run dev
```

The client normally runs on:

```text
http://localhost:5173
```

## Running Tests

### Node.js server tests

```powershell
cd server
npm.cmd test
```

### Python capability tests

From the project root:

```powershell
python -m pip install PyYAML pytest
python feasibility.py
python -m pytest tests/test_capabilities.py
```

### Client build

```powershell
cd client
npm.cmd run build
```

## Local Configuration

Copy `server/.env.example` to `server/.env` and keep secrets local.

Do not commit:

- `server/.env`
- API credentials
- Contact/request personal information
- Generated model files
- Audit/request data containing customer prompts or contact information

## Known Limits

- The 12-family Node catalog and the four-family Python matrix are separate Step 1 implementations; parameter schema parity between overlapping concepts is not yet fully unified.
- The 12-family geometry is still component-based; solid assembly and watertightness are not verified.
- No quote is production-slicer-backed.
- Support and print times are heuristics.
- Resin production setup is not fully modeled in the Node application.
- Some large or complex shop constraints cannot be inferred from the prompt alone.
- No labeled prompt-evaluation dataset or metrics dashboard has been fully established.
- The existing large Three.js bundle could benefit from code splitting.

## Git and Remote

The Git remote is:

```text
https://github.com/whiidaw/3d.git
```

The previously pushed base commit was:

```text
3d93c71 — Build Kothar prompt-to-product MVP
```

Later capability-gated, Python matrix, and UI work may remain local and uncommitted unless reviewed and pushed.

Check the current state before committing:

```powershell
git status --short --branch
```

## Recommended Next Steps

1. Review and commit the capability-gated changes.
2. Unify the 12-family Node.js catalog with the four-family Python matrix.
3. Add parameters and rules for bracket, planter, organizer, and miniature families to the main application.
4. Add unit tests for API routes and custom-request persistence.
5. Replace estimate-only pricing with slicer-backed costs only after production validation.
6. Add watertight mesh validation and assembly/splitting checks.
7. Build a labeled real-prompt test set and report precision, recall, and clarification success.
8. Add an admin/review view for custom requests.
9. Review privacy and remove personal request data before sharing or committing backups.
