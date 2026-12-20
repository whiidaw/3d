# Supported Prints and Configuration Options

This document lists every product family currently represented by the project’s print catalogs. It is an inventory of supported **types** and their configurable ranges—not a literal enumeration of every possible design. Dimensions and numeric parameters vary by step, so the number of valid configurations is very large. A configuration is only a candidate until it passes the family, material, printer, and geometry checks.

## Main configurator: 12 product families

Dimensions below are **width × depth × height**, in centimeters. Numeric bounds are inclusive; valid values must follow the listed step. The defaults are shown as `default (minimum–maximum, step)`.

| Print family | Example prompt | Dimensions: W × D × H (cm) | Additional configurable parameters | Allowed material / printer profile |
|---|---|---|---|
| Desk | `Oak desk 120x60` | `120 (60–220, 1)` × `60 (35–120, 1)` × `75 (55–110, 1)` | Wall: `2 mm (0.8–10, 0.1)`; legs: `4 (2–6, 1)` | PLA/PETG/ABS · FDM Large Format |
| Coffee table | `Walnut coffee table 90x55x45 cm` | `90 (35–160, 1)` × `55 (30–100, 1)` × `45 (25–75, 1)` | Wall: `2 mm (0.8–10, 0.1)`; legs: `4 (2–6, 1)` | PLA/PETG/ABS · FDM Large Format |
| Bookshelf | `Oak bookshelf 80x30x160 cm` | `80 (35–180, 1)` × `30 (18–60, 1)` × `160 (60–240, 1)` | Wall: `2 mm (0.8–10, 0.1)`; shelves: `5 (1–12, 1)` | PLA/PETG/ABS · FDM Large Format |
| Bench | `Bench 180x45x50 cm` | `110 (55–200, 1)` × `38 (25–65, 1)` × `45 (30–65, 1)` | Wall: `2 mm (0.8–10, 0.1)`; legs/supports: `2 (2–4, 1)` | PLA/PETG/ABS · FDM Large Format |
| Nightstand | `Walnut nightstand 45x38x55 cm` | `45 (25–80, 1)` × `38 (25–65, 1)` × `55 (35–85, 1)` | Wall: `2 mm (0.8–10, 0.1)`; drawers: `1 (0–4, 1)` | PLA/PETG/ABS · FDM Standard |
| Desk lamp | `Bronze desk lamp 28x28x42 cm` | `28 (12–50, 1)` × `28 (12–50, 1)` × `42 (20–90, 1)` | Wall: `2 mm (0.8–10, 0.1)`; base width must be at least 40% of height | PLA/PETG/ABS · FDM Standard |
| Floor lamp | `Tall black floor lamp 38x38x155 cm` | `38 (20–70, 1)` × `38 (20–70, 1)` × `155 (100–220, 1)` | Wall: `2 mm (0.8–10, 0.1)`; base width must be at least 20% of height | PLA/PETG/ABS · FDM Large Format |
| Storage crate | `PLA storage crate 40x30x25 cm` | `40 (18–90, 1)` × `30 (15–70, 1)` × `25 (12–60, 1)` | Wall: `2 mm (0.8–10, 0.1)`; compartments: `1 (1–8, 1)` | PLA/PETG/ABS · FDM Standard |
| Organizer box | `Wood organizer box 32x22x12 cm` | `32 (12–65, 1)` × `22 (10–45, 1)` × `12 (6–30, 1)` | Wall: `2 mm (0.8–10, 0.1)`; compartments: `3 (1–12, 1)`, at least 3 cm width per compartment | PLA/PETG/ABS · FDM Standard |
| Monitor riser | `Monitor riser 55x24x10 cm` | `55 (30–100, 1)` × `24 (15–40, 1)` × `10 (5–25, 1)` | Wall: `2 mm (0.8–10, 0.1)`; supports: `2 (1–4, 1)` | PLA/PETG/ABS · FDM Standard |
| Speaker stand | `Speaker stand 28x28x65 cm` | `28 (15–55, 1)` × `28 (15–55, 1)` × `65 (35–120, 1)` | Wall: `2 mm (0.8–10, 0.1)` | PLA/PETG/ABS · FDM Standard |
| Plant stand | `Plant stand 30x30x55 cm` | `30 (15–70, 1)` × `30 (15–70, 1)` × `55 (20–120, 1)` | Wall: `2 mm (0.8–10, 0.1)`; shelves: `1 (1–5, 1)` | PLA/PETG/ABS · FDM Standard |

### Main configurator materials and finishes

- **Materials:** PLA, PETG, ABS, TPU, PA-CF, PET-CF, and Standard Resin are in the shop capability catalog. Individual product families have narrower allowed-material lists; the UI/API feasibility check decides whether a particular combination is supported.
- **Colors/finishes:** black, white, grey/gray, charcoal, beige, oak, walnut, bronze, natural, matte, dark, and light. Exact options depend on the family.
- **Size modifiers:** small/mini/compact, large/big/XL/wide, and tall/high may adjust dimensions. The resulting dimensions are still validated against that family’s bounds.
- **Units accepted in prompts:** cm, mm, m, inches, and feet. Three-axis dimensions can be specified, for example `90x55x45 cm`.
- **Printer profiles:** FDM Standard (220 × 220 × 250 mm), FDM Large Format (300 × 300 × 400 mm), and SLA Detail (130 × 80 × 160 mm). A product’s printable components and selected material must fit the configured profile. Some large objects are split into components; assembly and watertightness are not certified.

## Separate Python capability-matrix families

These four families belong to the standalone Python capability matrix. They are **not currently the same catalog** as the 12-family main configurator. Dimensions and wall/hole values are in millimeters.

| Print family | Default printer/material | Configurable parameters (default; range; step) |
|---|---|---|
| Desk organizer | Bambu Lab P2S / A1 Combo; PLA | Width `120; 20–250; 1`; depth `80; 20–250; 1`; height `100; 20–250; 1`; wall `1.2; 0.4–10; 0.1`; compartments `3; 1–12; 1`; multi-color `false/true` |
| Planter pot | Bambu Lab P2S / A1 Combo; PLA | Width `100; 30–250; 1`; depth `100; 30–250; 1`; height `120; 30–250; 1`; wall `1.2; 0.4–10; 0.1`; drain hole `4; 1–20; 0.5`; multi-color `false/true` |
| Replacement bracket | Bambu Lab P2S / A1 Combo; PLA | Width `100; 10–250; 1`; depth `40; 5–250; 1`; height `80; 10–250; 1`; wall `2; 0.4–15; 0.1`; hole diameter `6; 1–30; 0.5`; multi-color `false/true` |
| Tabletop miniature | Elegoo Saturn 4 Ultra 16K; Standard Resin | Width `32; 5–150; 0.1`; depth `32; 5–150; 0.1`; height `75; 5–150; 0.1`; wall `0.6; 0.3–5; 0.1`; horizontal hole `2; 0.8–20; 0.1`; vertical hole `2; 0.8–20; 0.1`; supports `true/false`; overhang `0; 0–100; 0.1 mm`; multi-color `false/true` |

Python-matrix printer alternatives:

- **FDM families:** Bambu Lab P2S / A1 Combo (256 × 256 × 256 mm), Prusa Core One (250 × 220 × 270 mm), Creality SparkX i7 (260 × 260 × 255 mm), or Elegoo Neptune 4 Max (420 × 420 × 480 mm), subject to each family’s printer allowlist.
- **Resin miniature:** Elegoo Saturn 4 Ultra 16K (211.68 × 118.37 × 220 mm) or Elegoo Jupiter 2 (302 × 162 × 300 mm).
- **Python-matrix materials:** PLA, PETG, TPU, and Standard Resin, subject to family allowlists. Multi-color is limited to PLA/PETG on the AMS-capable Bambu profile. The resin policy requires supports for the miniature family.

## How to request an item

Describe a supported family and optionally include dimensions, material, color, or named counts. For example:

- `Black oak desk 120x60`
- `Organizer box 32x22x12 cm with 4 compartments`
- `PETG planter pot 100x100x120 mm`
- `Resin tabletop miniature 32x32x75 mm with supports`

A value within its numeric range can still fail a coupled rule, material limit, printer limit, or step requirement. The configurator reports those failures and may suggest a nearby valid configuration; it does not silently change the submitted values. For an unsupported product or design, use the custom-request option.

## Source of truth

- Main configurator: `server/data/recipes.json` and `server/data/capabilities.json`
- Standalone Python matrix: `capabilities.yaml`

If this list and the application differ, those configuration files define the current behavior.
