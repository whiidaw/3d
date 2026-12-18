const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const MATERIAL_COLORS = {
  oak: [0.66, 0.48, 0.30], walnut: [0.36, 0.23, 0.14], ash: [0.72, 0.65, 0.52], maple: [0.78, 0.62, 0.40],
  pine: [0.72, 0.59, 0.37], steel: [0.42, 0.46, 0.48], aluminum: [0.62, 0.66, 0.68], brass: [0.55, 0.37, 0.15],
  glass: [0.63, 0.75, 0.78], marble: [0.80, 0.79, 0.75], leather: [0.22, 0.12, 0.08], linen: [0.75, 0.70, 0.60],
};
const COLOR_FACTORS = {
  black: [0.08, 0.075, 0.07], white: [0.88, 0.86, 0.82], natural: [0.68, 0.51, 0.33], brown: [0.37, 0.22, 0.12],
  walnut: [0.30, 0.18, 0.10], oak: [0.69, 0.52, 0.34], green: [0.25, 0.34, 0.27], blue: [0.23, 0.32, 0.39],
  red: [0.45, 0.19, 0.15], cream: [0.77, 0.70, 0.56], gray: [0.43, 0.42, 0.39], grey: [0.43, 0.42, 0.39], bronze: [0.43, 0.29, 0.15],
};

function makeFurnitureGlb(width, depth, height, color, category = 'desk') {
  const positions = new Float32Array([
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
    0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5,
    -0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5,
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5,
    0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5,
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -0.5,
  ]);
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15, 16, 17, 18, 16, 18, 19, 20, 21, 22, 20, 22, 23,
  ]);
  const positionBytes = Buffer.from(positions.buffer);
  const indexBytes = Buffer.from(indices.buffer);
  const binary = Buffer.concat([positionBytes, indexBytes]);
  const parts = [];
  const addPart = (name, partWidth, partHeight, partDepth, px, py, pz) => {
    parts.push({ name, mesh: 0, scale: [partWidth, partHeight, partDepth], translation: [px, py, pz] });
  };
  if (category === 'chair') {
    const legHeight = height * 0.53;
    addPart('Seat', width, height * 0.075, depth * 0.88, 0, height * 0.54, 0);
    for (const px of [-width * 0.42, width * 0.42]) {
      addPart('Chair leg', width * 0.07, legHeight, depth * 0.07, px, legHeight / 2, depth * 0.39);
      addPart('Chair leg', width * 0.07, legHeight, depth * 0.07, px, legHeight / 2, -depth * 0.39);
    }
    addPart('Back rest', width * 0.9, height * 0.42, depth * 0.07, 0, height * 0.78, -depth * 0.40);
  } else if (category === 'shelf') {
    addPart('Left side', width * 0.07, height, depth, -width * 0.465, height / 2, 0);
    addPart('Right side', width * 0.07, height, depth, width * 0.465, height / 2, 0);
    for (let index = 0; index < 4; index += 1) addPart(`Shelf ${index + 1}`, width * 0.88, height * 0.035, depth, 0, height * (0.08 + index * 0.28), 0);
  } else if (category === 'lamp') {
    addPart('Base', width * 0.72, height * 0.06, depth * 0.72, 0, height * 0.03, 0);
    addPart('Stem', width * 0.11, height * 0.52, depth * 0.11, 0, height * 0.32, 0);
    addPart('Shade', width * 0.78, height * 0.27, depth * 0.78, 0, height * 0.74, 0);
  } else {
    const topHeight = height * 0.075;
    const topY = category === 'table' ? height * 0.83 : height - topHeight / 2;
    addPart('Table top', width, topHeight, depth, 0, topY, 0);
    const legHeight = topY - topHeight / 2;
    for (const px of [-width * 0.43, width * 0.43]) {
      for (const pz of [-depth * 0.42, depth * 0.42]) {
        addPart('Leg', width * 0.065, legHeight, depth * 0.065, px, legHeight / 2, pz);
      }
    }
  }
  const document = {
    asset: { version: '2.0', generator: 'Kothar local mock geometry' },
    scene: 0,
    scenes: [{ nodes: parts.map((_part, index) => index) }],
    nodes: parts,
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ name: 'Product finish', pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0.05, roughnessFactor: 0.72 } }],
    buffers: [{ byteLength: binary.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionBytes.length, target: 34962 },
      { buffer: 0, byteOffset: positionBytes.length, byteLength: indexBytes.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR', min: [0], max: [23] },
    ],
  };
  let json = Buffer.from(JSON.stringify(document));
  const jsonPadding = (4 - (json.length % 4)) % 4;
  if (jsonPadding) json = Buffer.concat([json, Buffer.alloc(jsonPadding, 0x20)]);
  const binaryPadding = (4 - (binary.length % 4)) % 4;
  const paddedBinary = binaryPadding ? Buffer.concat([binary, Buffer.alloc(binaryPadding)]) : binary;
  const totalLength = 12 + 8 + json.length + 8 + paddedBinary.length;
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  header.writeUInt32LE(json.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(paddedBinary.length, 0);
  binaryHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, json, binaryHeader, paddedBinary]);
}

async function findScultaCli() {
  if (process.env.SCULTA_BIN) return { executable: process.env.SCULTA_BIN, prefixArgs: [] };
  let current = path.dirname(require.resolve('sculta-3d'));
  while (current !== path.dirname(current)) {
    try {
      const manifest = JSON.parse(await fs.readFile(path.join(current, 'package.json'), 'utf8'));
      if (manifest.name === 'sculta-3d') {
        const entry = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.sculta;
        if (!entry) throw new Error('The installed sculta-3d package does not declare a CLI entry.');
        return { executable: process.execPath, prefixArgs: [path.resolve(current, entry)] };
      }
    } catch (error) {
      if (error.message.includes('does not declare')) throw error;
    }
    current = path.dirname(current);
  }
  throw new Error('Unable to locate the Sculta CLI. Set SCULTA_BIN to its executable path.');
}

async function generateModel(product, id, modelsDirectory) {
  await fs.mkdir(modelsDirectory, { recursive: true });
  const outputName = `${id}.glb`;
  const outputPath = path.join(modelsDirectory, outputName);
  if (String(process.env.USE_MOCK_3D || 'true').toLowerCase() === 'true') {
    const { width, depth, height, material, color } = product.specs;
    const colorFactor = COLOR_FACTORS[color] || MATERIAL_COLORS[material] || COLOR_FACTORS.natural;
    const model = makeFurnitureGlb(width / 100, depth / 100, height / 100, colorFactor, product.category);
    await fs.writeFile(outputPath, model);
    return `/models/${outputName}`;
  }

  const dimensions = product.specs;
  const colorFactor = COLOR_FACTORS[dimensions.color] || MATERIAL_COLORS[dimensions.material] || COLOR_FACTORS.natural;
  const script = `units("m")\nproduct = box(${(dimensions.width / 100).toFixed(3)}, ${(dimensions.depth / 100).toFixed(3)}, ${(dimensions.height / 100).toFixed(3)}) | mat("${dimensions.material}", color=(${colorFactor.map((value) => value.toFixed(3)).join(', ')}), roughness=0.72)\n`;
  const workDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'kothar-sculta-'));
  const inputPath = path.join(workDirectory, 'product.sculta');
  try {
    await fs.writeFile(inputPath, script, 'utf8');
    const cli = await findScultaCli();
    await execFileAsync(cli.executable, [...cli.prefixArgs, 'eval', '--no-strict', '--out', outputPath, inputPath], {
      timeout: Number(process.env.SCULTA_TIMEOUT_MS) || 20000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    const stat = await fs.stat(outputPath).catch(() => null);
    if (!stat || stat.size < 32) throw new Error('Sculta finished without producing a valid GLB file.');
    return `/models/${outputName}`;
  } catch (error) {
    await fs.rm(outputPath, { force: true });
    if (error.killed || error.code === 'ETIMEDOUT') throw Object.assign(new Error('Sculta took too long to generate this model. Try again with a simpler product.'), { code: 'MODEL_GENERATION_TIMEOUT' });
    if (error.code === 'ENOENT') throw Object.assign(new Error('Sculta CLI was not found. Install sculta-3d or set SCULTA_BIN.'), { code: 'SCULTA_NOT_FOUND' });
    if (error.message.includes('valid GLB')) throw Object.assign(error, { code: 'MODEL_OUTPUT_MISSING' });
    throw Object.assign(new Error(`Sculta could not generate this product: ${(error.stderr || error.message).trim().slice(0, 300)}`), { code: 'SCULTA_FAILED' });
  } finally {
    await fs.rm(workDirectory, { recursive: true, force: true });
  }
}

async function ensureSampleModel(modelsDirectory) {
  const samples = [
    ['catalog-sample.glb', 1.2, 0.6, 0.75, COLOR_FACTORS.natural, 'desk'],
    ['catalog-chair.glb', 0.48, 0.52, 0.82, COLOR_FACTORS.black, 'chair'],
    ['catalog-lamp.glb', 0.28, 0.28, 0.42, COLOR_FACTORS.bronze, 'lamp'],
    ['catalog-shelf.glb', 0.8, 0.3, 1.6, COLOR_FACTORS.walnut, 'shelf'],
  ];
  await fs.mkdir(modelsDirectory, { recursive: true });
  for (const [fileName, width, depth, height, color, category] of samples) {
    const samplePath = path.join(modelsDirectory, fileName);
    try {
      await fs.access(samplePath);
    } catch {
      await fs.writeFile(samplePath, makeFurnitureGlb(width, depth, height, color, category));
    }
  }
}

module.exports = { generateModel, ensureSampleModel, makeFurnitureGlb, findScultaCli };