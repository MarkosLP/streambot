import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

/**
 * Copia diaria de la base de datos (19 oct 2026).
 *
 * `data/` no entra en git, así que el progreso del chat (mochilas, mundo,
 * temporadas) solo existía en un archivo. Al arrancar, una copia por día en
 * `data/copias/`, conservando las últimas. `VACUUM INTO` saca una foto
 * coherente aunque el bot esté escribiendo.
 *
 * Para recuperar una: cerrar el bot, borrar `crid4m.sqlite`, `-wal` y `-shm`
 * y poner la copia en su lugar con ese nombre.
 */

export const COPIAS_CONSERVADAS = 10;

function fecha(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Devuelve la ruta de la copia nueva, o null si la de hoy ya existía. */
export function copiaDiaria(
  db: DatabaseSync,
  dbPath: string,
  { ahora = new Date(), carpeta = join(dirname(dbPath), 'copias'), conservar = COPIAS_CONSERVADAS } = {},
): string | null {
  const nombre = basename(dbPath, extname(dbPath));
  mkdirSync(carpeta, { recursive: true });
  const ruta = join(carpeta, `${nombre}-${fecha(ahora)}.sqlite`);
  let creada: string | null = null;
  if (!existsSync(ruta)) {
    db.exec(`VACUUM INTO '${ruta.replaceAll("'", "''")}'`);
    creada = ruta;
  }
  const patron = new RegExp(`^${nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{4}-\\d{2}-\\d{2}\\.sqlite$`);
  const copias = readdirSync(carpeta).filter((f) => patron.test(f)).sort();
  for (const vieja of copias.slice(0, Math.max(0, copias.length - conservar))) rmSync(join(carpeta, vieja), { force: true });
  return creada;
}
