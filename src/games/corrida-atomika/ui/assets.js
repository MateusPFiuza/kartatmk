// Loads data JSON and the generated pixel-art atlas. Any missing asset falls back (initials / procedural colors), never throws.
const BASE = new URL('../', import.meta.url);

async function json(path) {
  const r = await fetch(new URL(path, BASE));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}
function image(path) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = new URL(path, BASE).href;
  });
}
function pixelsOf(img, x = 0, y = 0, w = img.width, h = img.height) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, x, y, w, h, 0, 0, w, h);
  return { w, h, pixels: new Uint32Array(g.getImageData(0, 0, w, h).data.buffer) };
}

export async function loadData() {
  const [characters, phases, items, points] = await Promise.all([
    json('data/characters.json'), json('data/phases.json'), json('data/items.json'), json('data/points.json')]);
  return { characters: characters.characters, phases, items, points };
}

export async function loadAssets(phaseIds) {
  const out = { atlas: null, backgrounds: {}, tiles: {} };
  try {
    const [meta, img] = await Promise.all([json('assets/atlas.json'), image('assets/atlas.png')]);
    if (img && meta && meta.frames) {
      out.atlas = { image: img, frames: meta.frames };
      for (const [name, f] of Object.entries(meta.frames)) if (name.startsWith('tile_')) out.tiles[name.slice(5)] = pixelsOf(img, f.x, f.y, f.w, f.h);
    }
  } catch { /* atlas missing: initials fallback */ }
  await Promise.all(phaseIds.map(async (id) => {
    const img = await image(`assets/bg-${id}.png`);
    if (img) out.backgrounds[id] = pixelsOf(img);
  }));
  return out;
}

/** Draws an atlas frame into a canvas element (menus). Returns false if the frame is missing. */
export function paintFrame(canvas, atlas, name) {
  const f = atlas && atlas.frames[name];
  if (!f) return false;
  canvas.width = f.w; canvas.height = f.h;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, f.w, f.h);
  g.drawImage(atlas.image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  return true;
}
