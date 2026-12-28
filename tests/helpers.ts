import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseContent, type GameContent } from '../src/core/content.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(relPath: string): any {
  return JSON.parse(readFileSync(join(ROOT, relPath), 'utf8'));
}

export function loadContent(): GameContent {
  const mapDir = join(ROOT, 'content/maps');
  const maps = readdirSync(mapDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => readJson(`content/maps/${f}`));
  return parseContent({
    balance: readJson('content/balance.json'),
    vehicles: readJson('content/vehicles.json').vehicles,
    weapons: readJson('content/weapons.json').weapons,
    maps,
  });
}

export const MAP_ID = 'medium-01';
export const MAP_IDS = ['medium-01', 'dunes-02', 'glacier-03', 'industry-04', 'canyon-05'];
