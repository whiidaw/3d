const { recipes } = require('./capabilityValidator');

function boxPart(name, widthMm, depthMm, heightMm, xMm, yMm, zMm, materialId) {
  return {
    name,
    widthMm,
    depthMm,
    heightMm,
    centerMm: { x: xMm, y: yMm, z: zMm },
    volumeMm3: widthMm * depthMm * heightMm,
    surfaceAreaMm2: 2 * (widthMm * depthMm + widthMm * heightMm + depthMm * heightMm),
    materialId,
  };
}

function splitBox(name, widthMm, depthMm, heightMm, xMm, yMm, zMm, envelopeMm, materialId) {
  const counts = [Math.ceil(widthMm / envelopeMm.x), Math.ceil(depthMm / envelopeMm.y), Math.ceil(heightMm / envelopeMm.z)];
  const [countX, countY, countZ] = counts;
  const parts = [];
  for (let xIndex = 0; xIndex < countX; xIndex += 1) {
    for (let yIndex = 0; yIndex < countY; yIndex += 1) {
      for (let zIndex = 0; zIndex < countZ; zIndex += 1) {
        const segmentWidth = widthMm / countX;
        const segmentDepth = depthMm / countY;
        const segmentHeight = heightMm / countZ;
        const xOffset = -widthMm / 2 + segmentWidth * (xIndex + 0.5);
        const yOffset = -heightMm / 2 + segmentHeight * (zIndex + 0.5);
        const zOffset = -depthMm / 2 + segmentDepth * (yIndex + 0.5);
        parts.push(boxPart(`${name} segment ${parts.length + 1}`, segmentWidth, segmentDepth, segmentHeight, xMm + xOffset, yMm + yOffset, zMm + zOffset, materialId));
      }
    }
  }
  return parts;
}

function buildParametricGeometry(familyId, params, printerProfile, materialId) {
  const recipe = recipes.find((item) => item.id === familyId);
  if (!recipe) throw new Error(`Unknown geometry family: ${familyId}`);
  const schema = recipe.parameterSchema || {};
  for (const name of Object.keys(params || {})) {
    if (!Object.hasOwn(schema, name) && !['unit', 'color', 'material'].includes(name)) {
      throw Object.assign(new Error(`Unknown parameter "${name}" for ${recipe.name}.`), {
        code: 'UNKNOWN_PARAMETER', parameter: name, ruleId: 'parameter_unknown',
        supportedParameters: Object.keys(schema),
      });
    }
  }
  for (const [name, definition] of Object.entries(schema)) {
    const value = params[name] ?? definition.default;
    const stepAligned = Number.isFinite(value) && Math.abs((value - definition.min) / definition.step - Math.round((value - definition.min) / definition.step)) < 1e-8;
    if (!Number.isFinite(value) || value < definition.min || value > definition.max || !stepAligned || (definition.type === 'count' && !Number.isInteger(value))) {
      throw Object.assign(new Error(`${name} must be between ${definition.min} and ${definition.max}.`), {
        code: 'INVALID_PARAMETER', parameter: name, ruleId: `parameter_bounds:${name}`,
        requestedValue: value, minimum: definition.min, maximum: definition.max, unit: definition.unit,
        nearestValidValue: Number.isFinite(value)
          ? Math.min(definition.max, Math.max(definition.min, definition.min + Math.round((value - definition.min) / definition.step) * definition.step))
          : definition.default,
      });
    }
  }
  const envelopeMm = printerProfile.buildVolumeMm;
  const width = (params.width ?? recipe.defaults.width) * 10;
  const depth = (params.depth ?? recipe.defaults.depth) * 10;
  const height = (params.height ?? recipe.defaults.height) * 10;
  const parts = [];
  const add = (name, w, d, h, x, y, z) => parts.push(...splitBox(name, w, d, h, x, y, z, envelopeMm, materialId));
  const leg = Math.max(12, Math.min(24, Math.min(width, depth) * 0.07));
  const wall = params.wallThicknessMm ?? recipe.defaults.wallThicknessMm ?? 2;
  const legCount = params.leg_count ?? recipe.defaults.leg_count ?? 4;
  const shelfCount = params.shelf_count ?? recipe.defaults.shelf_count ?? 1;
  const drawerCount = params.drawer_count ?? recipe.defaults.drawer_count ?? 1;
  const supportCount = params.support_count ?? recipe.defaults.support_count ?? 2;
  const compartmentCount = params.compartments ?? params.compartment_count ?? recipe.defaults.compartments ?? recipe.defaults.compartment_count ?? 1;

  switch (familyId) {
    case 'desk':
    case 'coffee_table':
    case 'bench': {
      const topThickness = Math.max(wall, height * 0.07);
      add('Top', width, depth, topThickness, 0, height - topThickness / 2, 0);
      if (familyId === 'bench') {
        for (let index = 0; index < legCount; index += 1) {
          const x = legCount === 1 ? 0 : -width * 0.4 + width * 0.8 * index / (legCount - 1);
          add('Support', leg, depth * 0.65, height * 0.78, x, height * 0.39, 0);
        }
      } else {
        const positions = [[-0.43, -0.4], [-0.43, 0.4], [0.43, -0.4], [0.43, 0.4], [0, -0.4], [0, 0.4]];
        for (const [x, z] of positions.slice(0, legCount)) {
          add('Leg', leg, leg, height * 0.92, width * x, height * 0.46, depth * z);
        }
      }
      break;
    }
    case 'bookshelf': {
      for (const x of [-width * 0.46, width * 0.46]) add('Side upright', leg, depth, height, x, height / 2, 0);
      for (let level = 0; level < shelfCount; level += 1) {
        add(`Shelf ${level + 1}`, width * 0.9, depth, Math.max(wall, leg * 0.55), 0, height * (level + 1) / (shelfCount + 1), 0);
      }
      break;
    }
    case 'nightstand':
      add('Top', width, depth, height * 0.08, 0, height * 0.96, 0);
      for (let index = 0; index < drawerCount; index += 1) {
        const drawerHeight = height * 0.48 / Math.max(1, drawerCount);
        add(`Drawer ${index + 1}`, width * 0.82, depth * 0.68, drawerHeight, 0, height * 0.35 + drawerHeight * (index + 0.5), -depth * 0.04);
      }
      for (const x of [-width * 0.4, width * 0.4]) {
        for (const z of [-depth * 0.4, depth * 0.4]) add('Foot', leg, leg, height * 0.2, x, height * 0.1, z);
      }
      break;
    case 'desk_lamp':
    case 'floor_lamp':
      add('Base', width, depth, Math.max(wall, height * 0.07), 0, Math.max(wall, height * 0.07) / 2, 0);
      add('Stem', leg * 0.55, leg * 0.55, height * 0.7, 0, height * 0.42, 0);
      add('Shade', width, depth, height * 0.2, 0, height * 0.83, 0);
      break;
    case 'storage_crate':
    case 'organizer_box':
      add('Base', width, depth, Math.max(wall, height * 0.08), 0, Math.max(wall, height * 0.08) / 2, 0);
      const side = Math.max(wall, width * 0.06);
      for (const x of [-width / 2 + side / 2, width / 2 - side / 2]) add('Long wall', side, depth, height * 0.92, x, height * 0.54, 0);
      for (const z of [-depth / 2 + side / 2, depth / 2 - side / 2]) add('End wall', width, Math.max(wall, depth * 0.06), height * 0.92, 0, height * 0.54, z);
      if (compartmentCount > 1) {
        for (let index = 1; index < compartmentCount; index += 1) {
          add(`Divider ${index}`, wall, Math.max(wall, depth - side * 2), height * 0.75, -width / 2 + width * index / compartmentCount, height * 0.5, 0);
        }
      }
      break;
    case 'monitor_riser':
      add('Platform', width, depth, Math.max(wall, height * 0.16), 0, height - Math.max(wall, height * 0.16) / 2, 0);
      for (let index = 0; index < supportCount; index += 1) {
        const x = supportCount === 1 ? 0 : -width * 0.38 + width * 0.76 * index / (supportCount - 1);
        add('Riser support', leg, depth * 0.75, height * 0.72, x, height * 0.4, 0);
      }
      break;
    case 'speaker_stand':
    case 'plant_stand': {
      add('Base', width * 0.85, depth * 0.85, Math.max(wall, height * 0.07), 0, Math.max(wall, height * 0.07) / 2, 0);
      add('Column', leg, leg, height * 0.82, 0, height * 0.48, 0);
      if (familyId === 'plant_stand') {
        for (let index = 0; index < shelfCount; index += 1) {
          add(`Shelf ${index + 1}`, width * 0.85, depth * 0.85, Math.max(wall, height * 0.06), 0, height * (index + 1) / (shelfCount + 1), 0);
        }
      }
      add('Platform', width, depth, Math.max(wall, height * 0.08), 0, height * 0.92, 0);
      break;
    }
    default:
      throw new Error(`Geometry builder is missing family: ${familyId}`);
  }

  const minX = Math.min(...parts.map((part) => part.centerMm.x - part.widthMm / 2));
  const maxX = Math.max(...parts.map((part) => part.centerMm.x + part.widthMm / 2));
  const minY = Math.min(...parts.map((part) => part.centerMm.y - part.heightMm / 2));
  const maxY = Math.max(...parts.map((part) => part.centerMm.y + part.heightMm / 2));
  const minZ = Math.min(...parts.map((part) => part.centerMm.z - part.depthMm / 2));
  const maxZ = Math.max(...parts.map((part) => part.centerMm.z + part.depthMm / 2));
  const boundingBox = { widthMm: maxX - minX, depthMm: maxZ - minZ, heightMm: maxY - minY };
  const partEnvelopeValid = parts.every((part) => {
    const dimensions = [part.widthMm, part.depthMm, part.heightMm].sort((a, b) => a - b);
    const limits = Object.values(envelopeMm).sort((a, b) => a - b);
    return dimensions.every((dimension, index) => Number.isFinite(dimension) && dimension > 0 && dimension <= limits[index]);
  });
  const valid = parts.length > 0 && parts.every((part) => part.volumeMm3 > 0 && [part.widthMm, part.depthMm, part.heightMm].every(Number.isFinite)) && partEnvelopeValid;
  return {
    parts,
    volumeMm3: parts.reduce((sum, part) => sum + part.volumeMm3, 0),
    surfaceAreaMm2: parts.reduce((sum, part) => sum + part.surfaceAreaMm2, 0),
    boundingBox,
    componentGeometryValid: valid,
    partEnvelopeValid,
    validSolid: null,
    valid,
    hollowCheck: { applicable: false, validated: false, note: 'These families do not request hollow cavities; watertightness and assembly joints are not validated.' },
  };
}

module.exports = { buildParametricGeometry, boxPart };
