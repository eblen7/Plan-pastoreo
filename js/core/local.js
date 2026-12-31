// Datos guardados solo en este dispositivo, sin servidor. Cada fila va por
// separado en IndexedDB: guardar una no vuelve a escribir las demás.

import { idb } from './idb.js';
import { almacen } from './almacen.js';

// Lo que todavía no quedó escrito. Si falla, espera acá y se vuelve a intentar
// con el próximo cambio o con el botón del aviso.
const porGuardar = new Map();
const claveDe = x => `${x.tabla}/${x.fila.id}`;

async function escribir() {
  const ahora = [...porGuardar];
  if (!ahora.length) return;
  try {
    await idb.escribirVarios('datos', ahora);
    for (const [clave, x] of ahora) if (porGuardar.get(clave) === x) porGuardar.delete(clave);
    if (almacen.estado.sinGuardar) almacen.fijar({ sinGuardar: 0 });
  } catch (e) {
    console.error('No se pudo guardar en el dispositivo', e);
    almacen.fijar({ sinGuardar: porGuardar.size });
  }
}

export const local = {
  /** Todo lo guardado, con lo que todavía no se pudo escribir: [{ tabla, fila, t }]. */
  async todo() {
    const filas = new Map((await idb.todos('datos')).map(x => [claveDe(x), x]));
    for (const [clave, x] of porGuardar) filas.set(clave, x);
    return [...filas.values()];
  },

  /** Función que da las filas de cada tabla. */
  async leer() {
    const filas = await this.todo();
    return tabla => filas.filter(x => x.tabla === tabla).map(x => x.fila);
  },

  /** Escribe las filas de una copia: todas o ninguna. */
  async sumar(filas) {
    await idb.escribirVarios('datos', filas.map(x => [claveDe(x), x]));
    for (const x of filas) porGuardar.delete(claveDe(x));
  },

  async guardar(tabla, fila) {
    const x = { tabla, fila, t: Date.now() };   // t: para saber cuál es la última al juntar copias
    porGuardar.set(claveDe(x), x);
    await escribir();
  },

  reintentar: escribir,
};
