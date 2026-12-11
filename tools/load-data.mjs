// Loads the editable JSON data in Node (tests and tools).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../src/games/corrida-atomika/data/', import.meta.url));
const read = (f) => JSON.parse(readFileSync(dir + f, 'utf8'));
export function loadData() {
  return {
    characters: read('characters.json').characters,
    phases: read('phases.json'),
    items: read('items.json'),
    points: read('points.json'),
  };
}
