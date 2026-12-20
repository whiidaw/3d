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

function makeParametricGlb(geometry, color = [0.68, 0.51, 0.33]) {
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
  const positionsBuffer = Buffer.from(positions.buffer);
  const indicesBuffer = Buffer.from(indices.buffer);
  const binary = Buffer.concat([positionsBuffer, indicesBuffer]);
  const nodes = geometry.parts.map((part) => ({
    name: part.name,
    mesh: 0,
    scale: [part.widthMm / 1000, part.heightMm / 1000, part.depthMm / 1000],
    translation: [part.centerMm.x / 1000, part.centerMm.y / 1000, part.centerMm.z / 1000],
  }));
  const document = {
    asset: { version: '2.0', generator: 'Kothar shared parametric geometry' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_node, index) => index) }],
    nodes,
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ name: 'Production material preview', pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0.05, roughnessFactor: 0.72 } }],
    buffers: [{ byteLength: binary.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionsBuffer.length, target: 34962 },
      { buffer: 0, byteOffset: positionsBuffer.length, byteLength: indicesBuffer.length, target: 34963 },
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

async function generateModel(product, id, modelsDirectory, geometry) {
  await fs.mkdir(modelsDirectory, { recursive: true });
  const outputName = `${id}.glb`;
  const outputPath = path.join(modelsDirectory, outputName);
  if (!geometry?.parts?.length) throw new Error('Shared parametric geometry is required to generate a product model.');
  const colorFactor = COLOR_FACTORS[product.specs.color] || MATERIAL_COLORS[product.specs.material] || COLOR_FACTORS.natural;
  await fs.writeFile(outputPath, makeParametricGlb(geometry, colorFactor));
  return `/models/${outputName}`;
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

module.exports = { generateModel, ensureSampleModel, makeFurnitureGlb, makeParametricGlb, findScultaCli };