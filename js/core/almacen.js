// Estado en memoria + caché local. Todo lo que dibuja la interfaz sale de acá,
// nunca directo de la red: así la app abre con datos aunque no haya señal.

import { idb, hayIndexedDB } from './idb.js';

export const TABLAS = ['lotes', 'parcelas', 'rodeos', 'elementos', 'eventos', 'ajustes_parametro'];

const estado = {
  usuario: null,
  establecimientos: [],
  activo: null,              // id del establecimiento en pantalla
  lotes: [],
  parcelas: [],
  rodeos: [],
  elementos: [],
  eventos: [],
  ajustes_parametro: [],
  catalogo: null,
  conexion: 'sin_conexion',  // en_linea | sincronizando | sin_conexion
  espera: null,              // por qué no salen los pendientes: red | sesion | servidor
  pendientes: 0,
  rechazados: [],            // cambios que el servidor no aceptó
  sinGuardar: 0,             // sin servidor: cambios que el dispositivo no pudo guardar
  sinLeer: false,            // sin servidor: no se pudo leer lo guardado
};

const oyentes = new Set();

export const almacen = {
  get estado() { return estado; },

  suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); },

  emitir() { for (const fn of oyentes) fn(estado); },

  fijar(parcial, callado = false) {
    Object.assign(estado, parcial);
    if (!callado) this.emitir();
  },

  /** Reemplaza una tabla entera (viene del servidor). */
  reemplazar(tabla, filas) {
    estado[tabla] = filas || [];
    this.emitir();
  },

  /** Aplica un cambio puntual, venga de Realtime o de una escritura propia. */
  aplicar(tabla, operacion, fila) {
    const lista = estado[tabla];
    if (!Array.isArray(lista) || !fila) return;
    const i = lista.findIndex(f => f.id === fila.id);
    if (operacion === 'DELETE') {
      if (i >= 0) lista.splice(i, 1);
    } else if (i >= 0) {
      lista[i] = { ...lista[i], ...fila };
    } else {
      lista.push(fila);
    }
    this.emitir();
  },

  /** Devuelve las filas de una tabla que pertenecen al establecimiento activo. */
  de(tabla) {
    const lista = estado[tabla] || [];
    if (!estado.activo) return lista;
    return lista.filter(f => !f.establecimiento_id || f.establecimiento_id === estado.activo);
  },

  porId(tabla, id) { return (estado[tabla] || []).find(f => f.id === id) || null; },

  // ------------------------------------------------------------ caché local
  async guardarCache(establecimientoId) {
    if (!hayIndexedDB || !establecimientoId) return;
    const datos = {};
    for (const t of TABLAS) datos[t] = estado[t];
    try {
      await idb.escribir('cache', `est:${establecimientoId}`, datos);
    } catch { /* el modo privado puede negar IndexedDB; no es crítico */ }
  },

  async restaurarCache(establecimientoId) {
    if (!hayIndexedDB || !establecimientoId) return false;
    try {
      const datos = await idb.leer('cache', `est:${establecimientoId}`);
      // Sin copia guardada se vacía: si no, quedan en pantalla los datos del
      // establecimiento anterior.
      if (!datos) {
        for (const t of TABLAS) estado[t] = [];
        this.emitir();
        return false;
      }
      for (const t of TABLAS) estado[t] = datos[t] || [];
      this.emitir();
      return true;
    } catch { return false; }
  },

  /** La lista de establecimientos también se guarda: sin ella no se abre nada sin señal. */
  async guardarEstablecimientos(filas, usuarioId) {
    if (!hayIndexedDB) return;
    try { await idb.escribir('cache', 'establecimientos', { usuarioId, filas }); } catch {}
  },

  async restaurarEstablecimientos(usuarioId) {
    if (!hayIndexedDB) return [];
    try {
      const g = await idb.leer('cache', 'establecimientos');
      return g && g.usuarioId === usuarioId ? g.filas : [];
    } catch { return []; }
  },

  async guardarCatalogo(catalogo, version) {
    estado.catalogo = catalogo;
    if (hayIndexedDB) {
      try { await idb.escribir('cache', 'catalogo', { version, catalogo }); } catch {}
    }
    this.emitir();
  },

  async restaurarCatalogo(version) {
    if (!hayIndexedDB) return false;
    try {
      const guardado = await idb.leer('cache', 'catalogo');
      if (!guardado || guardado.version !== version) return false;
      // Una caché sin especies es una caché envenenada: se guardó mientras los
      // pedidos fallaban. Se descarta para que se vuelva a pedir.
      if (!guardado.catalogo?.especies?.length) {
        try { await idb.borrar('cache', 'catalogo'); } catch {}
        return false;
      }
      estado.catalogo = guardado.catalogo;
      this.emitir();
      return true;
    } catch { return false; }
  },
};
