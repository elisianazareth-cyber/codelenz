import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
async function importTypeScript(path) {
  const source = await readFile(resolve(root, path), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

test('stage palette exports the five required exact colors', async () => {
  const { STAGE_COLORS } = await importTypeScript('src/utils/stageColors.ts');
  assert.deepEqual(STAGE_COLORS, { analysis: '#86A81B', tasks: '#B0D12A', solutions: '#D4F53C', tests: '#E2F96E', validation: '#EEFCA0' });
});

test('town district boundary colors are sourced from the same stage palette', async () => {
  const source = await readFile(resolve(root, 'src/components/city/cityLayout.ts'), 'utf8');
  for (const stage of ['analysis', 'tasks', 'solutions', 'tests', 'validation']) {
    assert.match(source, new RegExp(`stage: '${stage}'[\\s\\S]*?accent: STAGE_COLORS\\.${stage}`));
  }
});

test('N district items create N buildings with one consistent building type', async () => {
  const { assignDistrictBuildings } = await importTypeScript('src/utils/cityBuildings.ts');
  const items = Array.from({ length: 7 }, (_, index) => ({ id: index }));
  for (const stage of ['analysis', 'tasks', 'solutions', 'tests', 'validation']) {
    const buildings = assignDistrictBuildings(stage, items);
    assert.equal(buildings.length, items.length);
    assert.ok(buildings.every((building, index) => building.item === items[index] && building.placeKind === buildings[0].placeKind));
  }
});

test('a saved address produces the same hierarchical map cells on every build', async () => {
  const { worldCells } = await importTypeScript('src/utils/worldGeometry.ts');
  const address = { continent: 2, country: 7, state: 3, city: 11 };
  assert.deepEqual(worldCells('place', address), worldCells('place', address));
});

test('child region cells stay inside the saved parent region', async () => {
  const { worldCells, pointInPolygon } = await importTypeScript('src/utils/worldGeometry.ts');
  const address = { continent: 2, country: 7, state: 3, city: 11 };
  const country = worldCells('country', address).cells[address.country].polygon;
  const stateGeometry = worldCells('state', address);
  assert.ok(stateGeometry.cells.every((cell) => cell.polygon.every((point) => pointInPolygon(point, country))));
});
