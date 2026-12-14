import { CanvasTexture, SRGBColorSpace } from 'three';
import { ARENA_BLOCKS, type ArenaBlock } from '../game/arena';
import { ARENA_HALF_EXTENT } from '../game/constants';
import { surfaceTile } from './surfaceTextures';

const bays = ['north-wall', 'east-wall', 'south-wall', 'west-wall'];
const width = ARENA_HALF_EXTENT * 2;
const pixelsPerUnit = 24;

// Paint in world units once, with the top of the floor map facing north.
export function yardPaint(block: ArenaBlock) {
  const floor = block.id === 'floor';
  const height = floor ? width : block.halfExtents[1] * 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * pixelsPerUnit;
  canvas.height = height * pixelsPerUnit;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pixelsPerUnit, pixelsPerUnit);
  let seed = 719 + bays.indexOf(block.id);
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  rect(block.color, 0, 0, width, height);
  if (floor) {
    ctx.save();
    ctx.translate(ARENA_HALF_EXTENT, ARENA_HALF_EXTENT);
    // Weathered lane paint, interrupted at the cross aisle.
    for (const side of [-1, 1]) {
      for (const [start, run] of [
        [-21, 9],
        [-8, 10],
        [4, 7],
        [13, 7],
      ]) {
        rect('#e7dcc0da', side * 2.25 - 0.07, start, 0.14, run);
        rect('#e7dcc0da', side * 2.25, start, -side * 0.52, 0.13);
        rect('#e7dcc0da', side * 2.25, start + run - 0.13, -side * 0.52, 0.13);
      }
      for (let z = -20; z <= 20; z += 2) rect('#c7b89b', side * 16, z, 0.12, 0.9);
      for (const z of [-18, 0, 17]) {
        rect('#424849', side * 14 - 0.25, z, 0.5, 2.5);
        for (let i = 0; i < 18; i++)
          rect('#222628', side * 14 - 0.19, z + 0.08 + i * 0.13, 0.38, 0.07);
      }
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.arc(-10, 11, 10 + side * 0.86 + i * 0.04, -1.42, 0.75);
        ctx.strokeStyle = '#3027252d';
        ctx.lineWidth = 0.045;
        ctx.stroke();
      }
    }
    // Ground the permanent structures without adding decal or shadow draws.
    for (const {
      position: [x, y, z],
      halfExtents: [w, h, d],
    } of ARENA_BLOCKS) {
      if (y < 0 || y > h) continue;
      for (let pad = 0.72; pad > 0; pad -= 0.08) {
        rect('#211b1811', x - w - pad, z - d - pad, 2 * (w + pad), 2 * (d + pad));
      }
    }
    ctx.restore();
  } else {
    rect('#374e5d', 0, 5.45, width, 2.55);
    rect('#cf602f', 0, 5.08, width, 0.27);
    rect('#243746', 0, 0, width, 0.26);
    for (const x of [6.7, width - 12.7]) {
      rect('#344955', x, 0.26, 6, 4.82);
      rect('#cf602f', x, 0.26, 0.29, 4.82);
      ctx.fillStyle = '#e4e0d1';
      ctx.font = '900 4.5px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('0' + (bays.indexOf(block.id) + 1), x + 3.1, 4.2);
      rect('#344955', x + 0.4, 2.51, 5.6, 0.055);
    }
    for (let i = 0; i < 680; i++) {
      rect(
        '#1529340e',
        random() * width,
        0.26,
        0.025 + random() * 0.22,
        0.05 + random() ** 3 * 4.5,
      );
    }
    for (const y of [0, height]) {
      const fade = ctx.createLinearGradient(0, y, 0, y === 0 ? 1.2 : height - 1.7);
      fade.addColorStop(0, '#15232f99');
      fade.addColorStop(1, '#15232f00');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Slab joints, tie holes and worn edges interrupt both paint and bare concrete.
  const slab = floor ? 6 : 4;
  for (let x = 0; x < width; x += slab) {
    rect('#16242d70', x, 0, 0.04, height);
    rect('#f4e9d340', x + 0.05, 0, 0.03, height);
    for (let y = 0; y < height; y += slab) {
      rect('#16242d66', x, y, slab, 0.04);
      rect(random() < 0.5 ? '#2830380d' : '#ede2d011', x, y, slab, slab);
      if (!floor) {
        for (const dx of [0.25, slab - 0.25])
          for (const dy of [0.29, slab - 0.29]) rect('#17242e88', x + dx, y + dy, 0.085, 0.085);
      }
    }
  }
  for (let i = 0; i < height * 230; i++) {
    rect(
      random() < 0.45 ? '#27262a25' : '#dbd2bb30',
      random() * width,
      random() * height,
      0.03 + random() ** 4 * 0.25,
      0.025 + random() ** 3 * 0.08,
    );
  }

  // Reuse the existing tile as aggregate and as a coarser layer of weathering.
  const tile = surfaceTile(floor ? 'gravel' : 'concrete');
  const grain = document.createElement('canvas');
  grain.width = grain.height = Math.sqrt(tile.color.length / 4);
  const source = grain.getContext('2d')!;
  const pixels = source.createImageData(grain.width, grain.height);
  pixels.data.set(tile.color);
  source.putImageData(pixels, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  for (const scale of [4, 16]) {
    ctx.globalAlpha = scale === 4 ? 0.52 : 0.24;
    for (let x = 0; x < width; x += scale)
      for (let y = 0; y < height; y += scale) ctx.drawImage(grain, x, y, scale, scale);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
