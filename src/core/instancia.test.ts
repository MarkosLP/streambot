import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rutaCandado, reservar } from './instancia.js';

/** Un solo bot por base de datos (19 oct 2026): el 6 oct dos a la vez perdieron 69 eventos. */

const base = () => `data/prueba-${randomUUID()}.sqlite`;

test('el segundo bot con la misma base de datos no consigue el candado', async () => {
  const db = base();
  const soltar = await reservar(db);
  assert.ok(soltar);
  assert.equal(await reservar(db), null);
  soltar();
});

test('al soltarlo, el siguiente arranque sí lo consigue', async () => {
  const db = base();
  const primero = await reservar(db);
  assert.ok(primero);
  primero();
  await new Promise((r) => setImmediate(r));
  const segundo = await reservar(db);
  assert.ok(segundo);
  segundo();
});

test('bases de datos distintas (simulador, prueba de IA) no se estorban', async () => {
  const a = await reservar(base());
  const b = await reservar(base());
  assert.ok(a && b);
  a();
  b();
});

test('la misma base escrita de otra forma es el mismo candado', () => {
  assert.equal(rutaCandado('data/crid4m.sqlite'), rutaCandado('./data/../data/crid4m.sqlite'));
});
