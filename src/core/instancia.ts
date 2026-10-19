import { createConnection, createServer, type Server } from 'node:net';
import { createHash } from 'node:crypto';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

/**
 * Un solo bot por base de datos (19 oct 2026).
 *
 * El 6 oct se arrancó un segundo bot con el primero aún abierto: el panel
 * avisó del puerto ocupado, pero los dos siguieron escuchando el chat. Cada
 * mensaje se procesó dos veces y 69 eventos se perdieron por «database is
 * locked».
 *
 * El candado es una tubería con nombre (Windows) o un socket local: lo
 * libera el sistema aunque el bot se cuelgue, así que nunca queda un candado
 * viejo que impida arrancar. Va ligado a la ruta de la base de datos: el
 * simulador y la prueba de IA usan otras y pueden convivir con el bot.
 */

export function rutaCandado(dbPath: string): string {
  const id = createHash('sha1').update(resolve(dbPath).toLowerCase()).digest('hex').slice(0, 12);
  return process.platform === 'win32' ? `\\\\.\\pipe\\crid4m-${id}` : resolve(tmpdir(), `crid4m-${id}.sock`);
}

function escuchar(ruta: string): Promise<Server | null> {
  return new Promise((ok, mal) => {
    const server = createServer((s) => s.end());
    server.once('error', (err: NodeJS.ErrnoException) => (err.code === 'EADDRINUSE' ? ok(null) : mal(err)));
    server.listen(ruta, () => ok(server));
  });
}

/** ¿Contesta alguien en el candado? */
function hayOtro(ruta: string): Promise<boolean> {
  return new Promise((ok) => {
    const s = createConnection(ruta);
    s.once('connect', () => { s.destroy(); ok(true); });
    s.once('error', () => ok(false));
  });
}

/**
 * Reserva el candado. Devuelve una función para soltarlo, o null si ya hay
 * otro bot abierto con esa base de datos.
 */
export async function reservar(dbPath: string): Promise<(() => void) | null> {
  const ruta = rutaCandado(dbPath);
  let server = await escuchar(ruta);
  if (!server) {
    if (await hayOtro(ruta)) return null;
    // Fuera de Windows, un cierre brusco deja el archivo del socket: se quita y se reintenta.
    if (process.platform !== 'win32') rmSync(ruta, { force: true });
    server = await escuchar(ruta);
    if (!server) return null;
  }
  // El candado no mantiene vivo el proceso por sí solo.
  server.unref();
  const s = server;
  return () => s.close();
}
