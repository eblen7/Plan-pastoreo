import { supabase, CONFIGURADO, LLAVE_SESION } from './supabase.js';
import { idb } from './idb.js';

// Último usuario que ingresó en este equipo: solo su identificador. La sesión
// vence a la hora y para renovarla hace falta señal; sin esto, abrir la app en
// el lote dejaba al usuario en la pantalla de ingreso, con sus datos guardados
// en el equipo pero sin poder verlos.
const RECORDADO = 'usuario';
const ESPERA_SESION = 4000;   // ms antes de abrir con lo guardado

let _usuario = null;
const oyentes = new Set();

function avisar() { for (const fn of oyentes) fn(_usuario); }

function fijar(usuario) {
  _usuario = usuario;
  try {
    if (usuario) localStorage.setItem(RECORDADO, JSON.stringify({ id: usuario.id }));
    else localStorage.removeItem(RECORDADO);
  } catch { /* sin almacenamiento local no se recuerda, nada más */ }
}

function recordado() {
  try {
    const u = JSON.parse(localStorage.getItem(RECORDADO));
    return u?.id ? u : null;
  } catch { return null; }
}

export const auth = {
  get usuario() { return _usuario; },

  alCambiar(fn) { oyentes.add(fn); return () => oyentes.delete(fn); },

  async iniciar() {
    if (!CONFIGURADO) return null;

    const previo = recordado();
    let r = null;   // null = no hubo respuesta
    if (!previo) r = await supabase.auth.getSession();
    else if (navigator.onLine) {
      r = await Promise.race([
        supabase.auth.getSession(),
        new Promise(ok => setTimeout(() => ok(null), ESPERA_SESION)),
      ]);
    }
    const sinRespuesta = !r || r.error?.name === 'AuthRetryableFetchError';
    fijar(r?.data?.session?.user ?? (sinRespuesta ? previo : null));

    supabase.auth.onAuthStateChange((evento, sesion) => {
      // Una sesión vacía sin cierre explícito es una renovación que no pudo
      // salir por falta de señal: no se echa al usuario.
      if (sesion?.user) fijar(sesion.user);
      else if (evento === 'SIGNED_OUT') fijar(null);
      else return;
      avisar();
    });
    return _usuario;
  },

  async ingresar(email, clave) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: clave });
    if (error) throw error;
    fijar(data.user);
    avisar();
    return _usuario;
  },

  async registrar(email, clave, nombre) {
    const { data, error } = await supabase.auth.signUp({
      email, password: clave, options: { data: { nombre } },
    });
    if (error) throw error;
    return data;
  },

  /**
   * Cierra la sesión y borra de este equipo los datos y la cola. Sin señal la
   * librería no borra la sesión, o ni contesta: se borra acá, para que el
   * próximo no entre con este usuario.
   */
  async salir() {
    await Promise.race([
      supabase.auth.signOut().catch(() => {}),
      new Promise(ok => setTimeout(ok, ESPERA_SESION)),
    ]);
    await Promise.allSettled([idb.limpiar('cache'), idb.limpiar('pendientes')]);
    try {
      for (const k of [LLAVE_SESION, 'establecimiento']) localStorage.removeItem(k);
    } catch { /* sin almacenamiento local no hay nada que borrar */ }
    fijar(null);
    avisar();
  },
};
