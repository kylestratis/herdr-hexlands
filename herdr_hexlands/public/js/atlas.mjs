// The KayKit textures as palettes: repainting their swatches at runtime is what lets
// a pack recolor them with no texture files of its own (see packs/kaykit.mjs).
import * as THREE from "three";

const COLUMNS = 8;
const ROWS = 4;

/** `texture` with the swatches in `cells` repainted; the others keep their colors. */
export function repaint(texture, cells = {}) {
  if (!texture || Object.keys(cells).length === 0) return texture;
  const { image } = texture;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  const width = canvas.width / COLUMNS;
  const height = canvas.height / ROWS;
  for (const [cell, [top, bottom]] of Object.entries(cells)) {
    const [row, column] = cell.split(",").map(Number);
    const gradient = context.createLinearGradient(0, row * height, 0, (row + 1) * height);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    context.fillStyle = gradient;
    context.fillRect(column * width, row * height, width, height);
  }
  const painted = new THREE.CanvasTexture(canvas);
  painted.flipY = texture.flipY;
  painted.colorSpace = texture.colorSpace;
  return painted;
}

/** Gives a procedural geometry the color of a swatch; `shade` runs from 0, its top, to 1. */
export function useSwatch(geometry, cell, shade) {
  const [row, column] = cell.split(",").map(Number);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (column + 0.5) / COLUMNS, (row + shade) / ROWS);
  return geometry;
}
