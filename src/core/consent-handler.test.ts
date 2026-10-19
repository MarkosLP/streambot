import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { configureDatabase, getDb, truncateAll } from '../data/db.js';
import { setSender } from './output.js';
import { normalize } from './events.js';
import { handleEvent } from './handler.js';
import * as consent from './consent.js';
import * as alertas from './alertas.js';
import { recientes } from './logger.js';
import * as chatReciente from './chat-reciente.js';
import * as loot from '../interactions/loot/index.js';

before(() => configureDatabase(':memory:'));
beforeEach(() => {
  truncateAll();
  alertas.reset();
  setSender(async () => {});
});

const mensaje = (texto: string) => normalize('Twitch.ChatMessage', {
  messageId: `olvido-${texto}`,
  user: { id: 'id-ana', login: 'ana', name: 'Ana', role: 1, badges: ['subscriber'], subscribed: true },
  text: texto, meta: {},
}, 'simulator');

test('!olvidame impide que controles y comandos vuelvan a crear la ficha o la suscripción', async () => {
  const desde = recientes().at(-1)?.n ?? 0;
  await handleEvent(mensaje('!olvidame'));
  for (const texto of ['!estado', '!inventario', '!pregunta hola', 'hola']) await handleEvent(mensaje(texto));
  assert.equal(consent.haPedidoOlvido('id-ana'), true);
  for (const tabla of ['users', 'suscriptores', 'loot', 'interactions']) {
    const n = (getDb().prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE twitch_id = ?`).get('id-ana') as { n: number }).n;
    assert.equal(n, 0, tabla);
  }
  assert.equal(recientes(desde).some((linea) => linea.msg.includes('Ana') || linea.msg.includes('id-ana')), false);
});

test('un aviso posterior de sub o follow tampoco vuelve a registrar a quien pidió el olvido', async () => {
  await handleEvent(mensaje('!olvidame'));
  await handleEvent(normalize('Twitch.Sub', { userId: 'id-ana', userName: 'ana', displayName: 'Ana' }, 'simulator'));
  await handleEvent(normalize('Twitch.Follow', { user_id: 'id-ana', user_login: 'ana', user_name: 'Ana' }, 'simulator'));
  assert.deepEqual(getDb().prepare('SELECT * FROM suscriptores WHERE twitch_id = ?').all('id-ana'), []);
  assert.equal(alertas.paraRotativo().ultimoFollow, null);
  assert.equal(alertas.paraRotativo().ultimoSub, null);
});

test('el olvido desde el panel también retira presencia y chat temporal', () => {
  const e = mensaje('hola');
  assert.equal(e.type, 'viewer.message');
  chatReciente.apuntar(e);
  loot.recordarVisto(e.viewer);
  consent.olvidar(e.viewer.id, e.viewer.displayName);
  assert.deepEqual(chatReciente.recientes(), []);
  consent.volverARecordar(e.viewer.id);
  assert.equal(loot.buscarPresente(e.viewer.login), null, 'la presencia anterior no revive tras un consentimiento manual');
});
