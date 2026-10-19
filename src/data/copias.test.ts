import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { copiaDiaria } from './copias.js';

/** Copia diaria de la base de datos (19 oct 2026): data/ no entra en git. */

function preparar() {
  const dir = mkdtempSync(join(tmpdir(), 'crid4m-copias-'));
  const dbPath = join(dir, 'crid4m.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('mochila')");
  return { dir, dbPath, db, carpeta: join(dir, 'copias') };
}

test('saca una copia legible con los datos de hoy', () => {
  const { dbPath, db, carpeta } = preparar();
  const ruta = copiaDiaria(db, dbPath, { ahora: new Date('2026-10-19T12:00:00') });
  assert.equal(ruta, join(carpeta, 'crid4m-2026-10-19.sqlite'));
  const copia = new DatabaseSync(ruta!, { readOnly: true });
  assert.equal(copia.prepare('SELECT x FROM t').get()?.x, 'mochila');
  copia.close();
  db.close();
});

test('un segundo arranque el mismo día no la repite', () => {
  const { dbPath, db } = preparar();
  const ahora = new Date('2026-10-19T12:00:00');
  assert.ok(copiaDiaria(db, dbPath, { ahora }));
  assert.equal(copiaDiaria(db, dbPath, { ahora }), null);
  db.close();
});

test('conserva solo las últimas y no toca otros archivos', () => {
  const { dbPath, db, carpeta } = preparar();
  copiaDiaria(db, dbPath, { ahora: new Date('2026-10-01T12:00:00') });
  for (const d of ['2026-10-02', '2026-10-03']) writeFileSync(join(carpeta, `crid4m-${d}.sqlite`), 'x');
  writeFileSync(join(carpeta, 'mia.sqlite'), 'x');
  copiaDiaria(db, dbPath, { ahora: new Date('2026-10-04T12:00:00'), conservar: 2 });
  assert.deepEqual(readdirSync(carpeta).sort(), ['crid4m-2026-10-03.sqlite', 'crid4m-2026-10-04.sqlite', 'mia.sqlite']);
  db.close();
});
