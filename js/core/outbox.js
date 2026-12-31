// Cola de cambios pendientes. Mientras no hay señal, las escrituras se guardan
// acá y se mandan solas cuando vuelve. Como cada fila lleva un id generado en
// el cliente, reintentar nunca duplica nada.
//
// Nada sale de la cola sin haber llegado al servidor, salvo que el usuario lo
// descarte: lo que el servidor rechaza queda apartado y a la vista.

import { idb, hayIndexedDB } from './idb.js';
import { supabase } from './supabase.js';
import { almacen } from './almacen.js';
import { motivoDeEspera, explicarRechazo } from './cola.js';

const MEMORIA = [];   // respaldo si IndexedDB no está disponible
let enCurso = null;        // envío en marcha, para no superponer dos
let otraVuelta = false;    // entró algo nuevo mientras se enviaba
let orden = 0;             // desempata dos cambios del mismo milisegundo
let fallosSeguidos = 0;
let reintento = null;

async function leerTodo() {
  let guardados = [];
  if (hayIndexedDB) {
    try { guardados = (await idb.todos('pendientes')) || []; } catch {}
  }
  return [...guardados, ...MEMORIA].sort((a, b) => a.clave.localeCompare(b.clave));
}

async function sacar(clave) {
  const i = MEMORIA.findIndex(p => p.clave === clave);
  if (i >= 0) { MEMORIA.splice(i, 1); return; }
  if (hayIndexedDB) { try { await idb.borrar('pendientes', clave); } catch {} }
}

async function guardarItem(item) {
  const i = MEMORIA.findIndex(p => p.clave === item.clave);
  if (i >= 0) { MEMORIA[i] = item; return; }
  if (hayIndexedDB) {
    try { await idb.escribir('pendientes', item.clave, item); return; } catch {}
  }
  MEMORIA.push(item);
}

async function contar() {
  const todos = await leerTodo();
  const rechazados = todos.filter(i => i.rechazo);
  almacen.fijar({
    pendientes: todos.length - rechazados.length,
    rechazados: rechazados.map(i => ({
      clave: i.clave, tabla: i.tabla, motivo: i.rechazo,
      nombre: i.fila.nombre ?? i.fila.tipo ?? '' })),
  });
  return todos.length - rechazados.length;
}

/** Manda un cambio. Devuelve null si entró, o la falla con su estado HTTP. */
async function mandar({ tabla, operacion, fila }) {
  const t = supabase.from(tabla);
  let r;
  if (operacion === 'DELETE') r = await t.delete().eq('id', fila.id);
  else if (operacion === 'INSERT') r = await t.insert(fila);
  else if (operacion === 'UPDATE') {
    // Sin permiso, la base no da error: afecta 0 filas. Hay que pedir qué cambió.
    r = await t.update(fila).eq('id', fila.id).select('id');
    if (!r.error && !r.data?.length) return { status: 403, code: '42501' };
  }
  // Los eventos no se pueden modificar: si el reintento llega repetido, se ignora.
  else if (tabla === 'eventos') r = await t.upsert(fila, { onConflict: 'id', ignoreDuplicates: true });
  else r = await t.upsert(fila);

  if (!r.error) return null;
  // Clave repetida al insertar: ya había llegado en un intento anterior.
  if (operacion === 'INSERT' && r.error.code === '23505') return null;
  return { status: r.status, code: r.error.code, message: r.error.message };
}

async function vaciarCola() {
  const todos = (await leerTodo()).filter(i => !i.rechazo);
  if (todos.length) almacen.fijar({ conexion: 'sincronizando' });

  let espera = null;
  for (const item of todos) {
    let falla;
    try { falla = await mandar(item); } catch (e) { falla = { message: String(e?.message ?? e) }; }
    if (!falla) { fallosSeguidos = 0; await sacar(item.clave); continue; }

    espera = motivoDeEspera(falla, navigator.onLine);
    if (espera) break;                       // respeta el orden: lo que sigue espera
    console.error('Cambio rechazado por el servidor', item, falla);
    await guardarItem({ ...item, rechazo: explicarRechazo(falla.code) });
  }

  await contar();
  almacen.fijar({ espera, conexion: espera || !navigator.onLine ? 'sin_conexion' : 'en_linea' });
  programarReintento(espera);
}

/** Reintenta con espera creciente, hasta un minuto. */
function programarReintento(espera) {
  clearTimeout(reintento);
  if (!espera) { fallosSeguidos = 0; return; }
  const ms = Math.min(60000, 2000 * 2 ** fallosSeguidos++);
  reintento = setTimeout(() => outbox.enviar(), ms);
}

export const outbox = {
  contar,
  pendientes: leerTodo,

  async encolar(tabla, operacion, fila) {
    const clave = `${Date.now()}-${String(++orden).padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;
    await guardarItem({ clave, tabla, operacion, fila });
    await contar();
    this.enviar();
  },

  /** Intenta vaciar la cola. Respeta el orden: si una falla, para. */
  enviar() {
    if (enCurso) { otraVuelta = true; return enCurso; }
    if (!supabase || !navigator.onLine) return Promise.resolve();
    enCurso = vaciarCola().finally(() => {
      enCurso = null;
      if (otraVuelta) { otraVuelta = false; this.enviar(); }
    });
    return enCurso;
  },

  /** Vuelve a intentar lo que el servidor había rechazado. */
  async reintentarRechazados() {
    for (const i of await leerTodo()) {
      if (i.rechazo) await guardarItem({ ...i, rechazo: null });
    }
    await contar();
    return this.enviar();
  },

  /** Saca de la cola lo rechazado. Solo por pedido del usuario. */
  async descartarRechazados() {
    for (const i of await leerTodo()) if (i.rechazo) await sacar(i.clave);
    await contar();
  },
};

if (typeof window !== 'undefined') {
  window.addEventListener('online',  () => outbox.enviar());
  window.addEventListener('offline', () => almacen.fijar({ conexion: 'sin_conexion', espera: 'red' }));
}
