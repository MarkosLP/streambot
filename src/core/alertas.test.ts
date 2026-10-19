import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { configureDatabase, truncateAll, getDb } from '../data/db.js';
import { normalize, type DomainEvent } from './events.js';
import * as alertas from './alertas.js';
import * as consent from './consent.js';

/**
 * Alertas y panel rotativo: qué avisos salen, qué se cuenta para la meta y
 * que lo de «Probar» no cuente para nada.
 */

before(() => configureDatabase(':memory:'));
beforeEach(() => {
  truncateAll();
  alertas.reset();
});

const ev = (nombre: string, datos: any): DomainEvent => normalize(nombre, datos, 'simulator');

describe('alertas', () => {
  test('Streamlabs: ajustes antiguos o nuevas peticiones no reactivan suscripciones ni regalos', () => {
    getDb().prepare('INSERT INTO ajustes (clave, valor, at) VALUES (?, ?, ?)').run('overlays', JSON.stringify({ ajustes: { alertas: { sub: true, regalo: true } } }), new Date().toISOString());
    alertas.reset();
    for (const tipo of ['sub', 'regalo'] as const) {
      assert.equal(alertas.ajustes().alertas[tipo], false);
      alertas.cambiarAjustes({ alertas: { [tipo]: true } });
      assert.equal(alertas.ajustes().alertas[tipo], false);
      assert.throws(() => alertas.probar(tipo), /Streamlabs/);
    }
    assert.equal(alertas.paraAlertas().alertas.length, 0);
  });
  test('el follow (captura) viene apagado: se cuenta y guarda sin alerta propia', () => {
    const e = ev('Twitch.Follow', { user_id: '7', user_login: 'raftaei', user_name: 'raftaei' });
    assert.equal(e.type, 'viewer.follow');
    assert.equal(alertas.ajustes().alertas.follow, false, 'hasta apagar el de Streamlabs no sale doble');
    assert.equal(alertas.alEvento(e), null);
    assert.equal(alertas.estado().ultimoFollow?.quien, 'raftaei');
    assert.equal(alertas.estado().mes.follows, 1);
  });

  test('encendido, el follow sale en el overlay; su prueba no cuenta', () => {
    alertas.cambiarAjustes({ alertas: { follow: true } });
    const a = alertas.alEvento(ev('Twitch.Follow', { user_id: '7', user_login: 'raftaei', user_name: 'raftaei' }));
    assert.equal(a?.tipo, 'follow');
    assert.equal(a?.quien, 'raftaei');
    const p = alertas.probar('follow');
    assert.equal(p.prueba, true);
    assert.equal(alertas.estado().mes.follows, 1);
    assert.equal(alertas.paraAlertas().alertas.length, 2);
  });

  test('!olvidame retira el último follow y la alerta, también después de releer ajustes', () => {
    alertas.cambiarAjustes({ alertas: { follow: true } });
    const e = ev('Twitch.Follow', { user_id: 'id-ana', user_login: 'ana', user_name: 'Ana' });
    assert.ok(alertas.alEvento(e));
    consent.olvidar('id-ana', 'Ana');
    assert.equal(alertas.paraRotativo().ultimoFollow, null);
    assert.equal(alertas.paraAlertas().alertas.length, 0);
    alertas.reset();
    assert.equal(alertas.paraRotativo().ultimoFollow, null);
    assert.equal(alertas.alEvento(e), null);
  });

  test('!olvidame retira un regalo que nombra al destinatario o al donante', () => {
    const regalo = ev('Twitch.GiftSub', { userId: 'id-luis', userName: 'luis', displayName: 'Luis', recipientUserId: 'id-ana', recipientUserName: 'ana', recipientDisplayName: 'Ana' });
    alertas.alEvento(regalo);
    assert.equal(alertas.paraRotativo().ultimoSub?.quien, 'Ana');
    consent.olvidar('id-luis', 'Luis');
    assert.equal(alertas.paraRotativo().ultimoSub, null);
  });

  test('dejar de seguir y volver no repite la alerta; los bots no cuentan', () => {
    alertas.cambiarAjustes({ alertas: { follow: true } });
    const f = ev('Twitch.Follow', { user_id: '7', user_login: 'raftaei', user_name: 'raftaei' });
    assert.ok(alertas.alEvento(f));
    assert.equal(alertas.alEvento(f), null);
    assert.equal(alertas.alEvento(ev('Twitch.Follow', { user_id: '9', user_login: 'streamelements', user_name: 'StreamElements' })), null);
    assert.equal(alertas.estado().mes.follows, 1);
  });

  test('subs, regalos, bomba, bits y raid; los regalos sueltos de una bomba no repiten alerta', () => {
    assert.equal(alertas.alEvento(ev('Twitch.ReSub', { userName: 'ana', displayName: 'Ana', cumulativeMonths: 6 })), null);
    assert.equal(alertas.alEvento(ev('Twitch.GiftBomb', { userName: 'pepe', displayName: 'Pepe', gifts: 5 })), null);
    assert.equal(alertas.alEvento(ev('Twitch.GiftSub', { userName: 'pepe', displayName: 'Pepe', recipientUserName: 'luis', recipientDisplayName: 'Luis', fromSubBomb: true, subBombCount: 5 })), null);
    assert.equal(alertas.alEvento(ev('Twitch.GiftSub', { userName: 'pepe', displayName: 'Pepe', recipientUserName: 'eva', recipientDisplayName: 'Eva' })), null);
    assert.equal(alertas.alEvento(ev('Twitch.Cheer', { userName: 'sombra', displayName: 'Sombra', bits: 500 }))!.texto, 'manda 500 bits');
    assert.equal(alertas.alEvento(ev('Twitch.Raid', { from_broadcaster_user_login: 'otro', from_broadcaster_user_name: 'Otro', viewers: 12 }))!.texto, 'llega de raid con 12 personas');
    assert.equal(alertas.estado().mes.subs, 3, 'el resub y los dos regalos');
  });

  test('una alerta apagada no sale, pero el último sub se sigue guardando', () => {
    alertas.cambiarAjustes({ alertas: { sub: false } });
    assert.equal(alertas.alEvento(ev('Twitch.Sub', { userName: 'ana', displayName: 'Ana' })), null);
    assert.equal(alertas.estado().ultimoSub?.quien, 'Ana');
  });

  test('«Probar» se ve en el overlay pero no cuenta ni cambia el último follow', () => {
    alertas.probar('raid');
    assert.equal(alertas.paraAlertas().alertas.length, 1);
    assert.equal(alertas.estado().ultimoFollow, null);
    assert.equal(alertas.estado().mes.follows, 0);
    assert.equal(alertas.estado().recientes.length, 0, 'el panel no la lista como real');
  });

  test('las alertas llevan un número que solo sube, para que el overlay sepa cuáles no ha visto', () => {
    const a = alertas.probar('bits');
    const b = alertas.probar('raid');
    assert.ok(b.n > a.n);
  });
});

describe('meta y ajustes', () => {
  test('los ajustes antiguos reciben Próximo cofre una vez y luego se puede apagar', () => {
    getDb().prepare('INSERT INTO ajustes (clave, valor, at) VALUES (?, ?, ?)')
      .run('overlays', JSON.stringify({ ajustes: { rotativo: ['top', 'follow'] } }), new Date().toISOString());
    alertas.reset();
    assert.deepEqual(alertas.ajustes().rotativo, ['cofre', 'top', 'follow']);
    alertas.cambiarAjustes({ rotativo: ['top', 'follow'] });
    alertas.reset();
    assert.deepEqual(alertas.ajustes().rotativo, ['top', 'follow']);
  });

  test('un follow real con targetUser aparece en el panel rotativo', () => {
    const e = ev('Twitch.Follow', { targetUser: { id: '975661956', login: 'h4ppyo4', name: 'h4ppyo4' }, isTest: false });
    assert.equal(alertas.alEvento(e), null);
    assert.equal(alertas.paraRotativo().ultimoFollow?.quien, 'h4ppyo4');
  });

  test('la meta suma lo que ya llevabas y lo que cuenta el bot', () => {
    alertas.cambiarAjustes({ meta: { tipo: 'follows', objetivo: 50, base: 40, titulo: 'Hacia los 50' } });
    alertas.alEvento(ev('Twitch.Follow', { user_id: '1', user_login: 'a', user_name: 'A' }));
    assert.deepEqual(alertas.meta(), { titulo: 'Hacia los 50', actual: 41, objetivo: 50, tipo: 'follows' });
    alertas.cambiarAjustes({ meta: { tipo: 'ninguna' } });
    assert.equal(alertas.meta(), null);
  });

  test('los ajustes se limpian y sobreviven a un reinicio', () => {
    alertas.cambiarAjustes({ volumen: 9, segundos: 1, rotativo: ['meta', 'inventado', 'top', 'meta'], marco: 'cristal', opacidad: 0.61, meta: { objetivo: -3 } });
    alertas.reset();
    const a = alertas.ajustes();
    assert.equal(a.volumen, 1);
    assert.equal(a.segundos, 5);
    assert.equal(a.marco, 'cristal');
    assert.equal(a.opacidad, 0.61);
    assert.deepEqual(a.rotativo, ['meta', 'top']);
    assert.equal(a.meta.objetivo, 1);
  });
});
