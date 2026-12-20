const { capabilities } = require('./capabilityValidator');

const materialMap = new Map(capabilities.materials.map((material) => [material.id.toLowerCase(), material]));

function estimateQuote(geometry, materialId, quantity = 1) {
  const material = materialMap.get(String(materialId || '').toLowerCase());
  if (!material) throw new Error(`Unknown production material: ${materialId}`);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error('Quantity must be an integer from 1 to 99.');
  const defaults = capabilities.quoteDefaults;
  const supportVolumeMm3 = geometry.volumeMm3 * 0.12;
  const totalMaterialVolumeCm3 = (geometry.volumeMm3 + supportVolumeMm3) / 1000;
  const massGrams = totalMaterialVolumeCm3 * defaults.densityGramPerCm3[material.id];
  const filamentCostUsd = massGrams * material.costPerGramUsd;
  const printVolumeCm3 = (geometry.volumeMm3 + supportVolumeMm3) / 1000;
  const printTimeHours = Math.max(0.25, printVolumeCm3 / (8 * Math.max(defaults.layerHeightMm / 0.2, 0.5)));
  const machineTimeCostUsd = printTimeHours * defaults.machineHourlyRateUsd;
  const subtotal = filamentCostUsd * defaults.efficiencyFactor + machineTimeCostUsd + defaults.labourCostUsd + defaults.extraCostUsd;
  const estimatedUnitPrice = Math.ceil(subtotal / (1 - defaults.margin));
  return {
    isEstimate: true,
    currency: 'USD',
    quantity,
    unitPrice: estimatedUnitPrice,
    totalPrice: estimatedUnitPrice * quantity,
    materialId: material.id,
    measured: {
      volumeMm3: Math.round(geometry.volumeMm3),
      surfaceAreaMm2: Math.round(geometry.surfaceAreaMm2),
      supportEstimateMm3: Math.round(supportVolumeMm3),
      massGrams: Number(massGrams.toFixed(1)),
      estimatedPrintTimeHours: Number(printTimeHours.toFixed(2)),
    },
    costBreakdown: {
      filamentCostUsd: Number(filamentCostUsd.toFixed(2)),
      machineTimeCostUsd: Number(machineTimeCostUsd.toFixed(2)),
      labourCostUsd: defaults.labourCostUsd,
      extraCostUsd: defaults.extraCostUsd,
      marginPercent: Math.round(defaults.margin * 100),
    },
    disclaimer: 'Price and print time are estimates until confirmed with production slicing and shop review.',
  };
}

module.exports = { estimateQuote };
