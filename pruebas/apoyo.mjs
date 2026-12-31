// Apoyo de las pruebas. No es una prueba: correr.sh solo ejecuta *.test.mjs.
//
// Permite probar módulos que importan Supabase o IndexedDB sin tener ninguno de
// los dos: se lee el archivo real y se le cambian esas importaciones por
// imitaciones en memoria. Funciona igual en Node que en un navegador.

const enNode = !!globalThis.process?.versions?.node;

/** Texto de un archivo del proyecto, con la ruta desde la raíz. */
export async function leer(ruta) {
  const url = new URL('../' + ruta, import.meta.url);
  if (enNode) return (await import('node:fs/promises')).readFile(url, 'utf8');
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
  return r.text();
}

const aUrl = codigo => {
  let s = '';
  for (const b of new TextEncoder().encode(codigo)) s += String.fromCharCode(b);
  return 'data:text/javascript;base64,' + btoa(s);
};
const normalizar = (base, relativa) =>
  new URL(relativa, 'http://raiz/' + base).pathname.slice(1);

const armados = new Map();
async function armar(ruta, imitaciones) {
  if (armados.has(ruta)) return armados.get(ruta);
  if (imitaciones[ruta]) { armados.set(ruta, aUrl(imitaciones[ruta])); return armados.get(ruta); }
  let t = await leer(ruta);
  const usos = [...t.matchAll(/(?:from|import)\s*\(?\s*(['"])(\.[^'"]+)\1/g)].map(m => m[2]);
  for (const rel of new Set(usos)) {
    const url = await armar(normalizar(ruta, rel), imitaciones);
    t = t.replaceAll(`'${rel}'`, `'${url}'`);
  }
  armados.set(ruta, aUrl(t));
  return armados.get(ruta);
}

/** Importa un módulo del proyecto con algunas dependencias imitadas. */
export async function cargar(ruta, imitaciones = {}) {
  return import(await armar(ruta, imitaciones));
}

// ------------------------------------------------------------- imitaciones

globalThis.__idb = { cache: new Map(), pendientes: new Map(), datos: new Map() };
export const IDB = `
  const m = globalThis.__idb;
  export const idb = {
    leer: async (a, k) => structuredClone(m[a].get(k)),
    escribir: async (a, k, v) => { m[a].set(k, structuredClone(v)); },
    escribirVarios: async (a, pares) => { if (m.falla) throw new Error(m.falla); for (const [k, v] of pares) m[a].set(k, structuredClone(v)); },
    borrar: async (a, k) => { m[a].delete(k); },
    todos: async a => { if (m.falla) throw new Error(m.falla); return [...m[a].values()].map(v => structuredClone(v)); },
    limpiar: async a => { m[a].clear(); },
  };
  export const hayIndexedDB = true;`;

/**
 * Servidor imitado. `globalThis.__servidor.atender(pedido)` contesta
 * { data, error, status, count }; `sesion` es lo que devuelve getSession.
 */
globalThis.__servidor = { atender: () => ({ data: [], error: null, status: 200 }),
                          sesion: { data: { session: { user: { id: 'u1' } } }, error: null },
                          pedidos: [], avisarSesion: () => {} };
export const SUPABASE = `
  const S = globalThis.__servidor;
  const consulta = tabla => {
    const p = { tabla, op: 'select' };
    const o = new Proxy({}, { get: (_, k) => k === 'then'
      ? (bien, mal) => Promise.resolve().then(() => { S.pedidos.push(p); return S.atender(p); }).then(bien, mal)
      : (...a) => {
          if (['insert', 'update', 'upsert', 'delete'].includes(k)) { p.op = k; p.fila = a[0]; p.opciones = a[1]; }
          else (p[k] ??= []).push(a);
          return o;
        } });
    return o;
  };
  export const CONFIGURADO = true;
  export const LLAVE_SESION = 'sb-prueba-auth-token';
  export const supabase = {
    from: consulta,
    auth: { getSession: async () => typeof S.sesion === 'function' ? S.sesion() : S.sesion,
            onAuthStateChange: fn => { S.avisarSesion = fn; }, signOut: async () => S.cerrar?.() },
    channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
    removeChannel: () => {},
  };`;

const definir = (nombre, value) =>
  Object.defineProperty(globalThis, nombre, { value, configurable: true, writable: true });
export const ponerEnLinea = si => definir('navigator', { onLine: si });
export function ponerAlmacenLocal() {
  const m = new Map();
  definir('localStorage', { getItem: k => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } });
}

// ---------------------------------------------------------------- contador

export function contador() {
  let n = 0, malos = 0;
  return {
    ok(titulo, condicion, detalle = '') {
      n++;
      if (condicion) console.log('  ok     ' + titulo);
      else { malos++; console.log('  FALLA  ' + titulo + (detalle === '' ? '' : '\n         ' + detalle)); }
    },
    igual(titulo, real, esperado) {
      const [a, b] = [JSON.stringify(real), JSON.stringify(esperado)];
      this.ok(titulo, a === b || Object.is(real, esperado), `obtuve ${a ?? real}, esperaba ${b ?? esperado}`);
    },
    lanza(titulo, fn, patron) {
      let m = null;
      try { fn(); } catch (e) { m = e.message; }
      this.ok(titulo, m !== null && patron.test(m), m === null ? 'no avisó' : m);
    },
    terminar() {
      console.log(`\n${n - malos}/${n} comprobaciones correctas`);
      process.exit(malos ? 1 : 0);
    },
  };
}
export const pausa = ms => new Promise(r => setTimeout(r, ms));
