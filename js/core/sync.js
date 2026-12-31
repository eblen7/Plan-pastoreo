// Carga inicial, escritura y escucha en vivo. Sin servidor (js/modo.js) todo
// sale de este dispositivo y queda en él.

import { supabase, CONFIGURADO } from './supabase.js';
import { almacen, TABLAS } from './almacen.js';
import { outbox } from './outbox.js';
import { auth } from './auth.js';
import { superponer } from './cola.js';
import { local } from './local.js';
import { CATALOGO } from './catalogo.js';
import { VERSION_CATALOGO } from '../config.js';

let canal = null;
const ESPERA_SESION = 6000;   // ms para saber si hay sesión antes de seguir con lo guardado

const TABLAS_CATALOGO = [
  'fuentes', 'especies', 'remanentes_objetivo', 'descansos_objetivo',
  'ocupacion_maxima', 'perdidas_metodo', 'categorias_animales',
  'tasas_crecimiento', 'curvas_altura_biomasa',
];

const PAGINA = 1000;

/** Lo guardado en el dispositivo, o null si el navegador no lo deja leer. */
async function leerLocal() {
  try {
    const de = await local.leer();
    if (almacen.estado.sinLeer) almacen.fijar({ sinLeer: false });
    return de;
  } catch (e) {
    console.error('No se pudo leer lo guardado en el dispositivo', e);
    almacen.fijar({ sinLeer: true });
    return null;
  }
}

/**
 * Trae todas las filas de una consulta. El servidor corta cada respuesta en un
 * máximo de filas sin avisar: se pide el total y se sigue hasta completarlo.
 */
async function traerTodo(armar) {
  const filas = [];
  for (;;) {
    const { data, error, count } = await armar().order('id').range(filas.length, filas.length + PAGINA - 1);
    if (error) return { error };
    filas.push(...(data || []));
    if (!data?.length || filas.length >= (count ?? Infinity)) return { data: filas };
  }
}

export const sync = {
  /** El catálogo es chico y cambia poco: se cachea con una marca de versión. */
  async cargarCatalogo() {
    if (!CONFIGURADO) { almacen.fijar({ catalogo: CATALOGO }); return; }
    if (await almacen.restaurarCatalogo(VERSION_CATALOGO)) return;
    if (!navigator.onLine) return;

    const catalogo = {};
    const fallaron = [];
    await Promise.all(TABLAS_CATALOGO.map(async t => {
      const { data, error } = await supabase.from(t).select('*');
      if (error) { fallaron.push(`${t}: ${error.message}`); catalogo[t] = []; }
      else catalogo[t] = data || [];
    }));

    // No guardar un catálogo incompleto: si se cachea vacío, restaurarCatalogo
    // lo da por bueno en cada arranque y la app queda sin especies para
    // siempre. Mejor quedarse sin caché y reintentar en el próximo arranque.
    if (fallaron.length) {
      console.error('Catálogo incompleto, no se cachea:', fallaron.join(' | '));
      almacen.fijar({ catalogo });
      return { ok: false, fallaron };
    }
    await almacen.guardarCatalogo(catalogo, VERSION_CATALOGO);
    return { ok: true, fallaron: [] };
  },

  /**
   * ¿Se puede leer del servidor? Sin sesión la base no da error: devuelve listas
   * vacías, y tomarlas por buenas borraría de la pantalla lo que hay guardado.
   */
  async hayServidor() {
    if (!CONFIGURADO || !navigator.onLine) return false;
    const r = await Promise.race([
      supabase.auth.getSession(),
      new Promise(ok => setTimeout(() => ok(null), ESPERA_SESION)),
    ]);
    return !!r?.data?.session;
  },

  /**
   * `confirmada` dice si la lista la dio el servidor. Si no, salió de la copia
   * guardada, y que esté vacía no significa que el usuario no tenga campos.
   */
  async cargarEstablecimientos() {
    if (!CONFIGURADO) {
      const de = await leerLocal();
      const filas = de?.('establecimientos').filter(e => !e.archivado)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) ?? [];
      almacen.fijar({ establecimientos: filas });
      return { filas, confirmada: !!de };
    }
    const usuarioId = auth.usuario?.id;
    const antes = await outbox.pendientes();
    let filas = null;
    if (await this.hayServidor()) {
      const { data, error } = await supabase
        .from('establecimientos').select('*')
        .eq('archivado', false).order('nombre');
      if (error) console.error(error);
      else {
        filas = data || [];
        await almacen.guardarEstablecimientos(filas, usuarioId);
      }
    }
    const confirmada = filas !== null;
    filas ??= await almacen.restaurarEstablecimientos(usuarioId);
    filas = superponer('establecimientos', filas, [...antes, ...await outbox.pendientes()]);
    almacen.fijar({ establecimientos: filas });
    return { filas, confirmada };
  },

  /** Caché primero para que la pantalla aparezca ya, red después. */
  async abrirEstablecimiento(id) {
    almacen.fijar({ activo: id });
    if (!CONFIGURADO) return this.recargar(id);
    await almacen.restaurarCache(id);
    await this.recargar(id);
    this.escuchar(id);
    outbox.enviar();
  },

  /** Trae los datos del establecimiento, sin tocar la selección. */
  async recargar(id) {
    if (!CONFIGURADO) {
      const de = await leerLocal();
      if (!de) return;
      const suyas = tabla => de(tabla).filter(f => f.establecimiento_id === id && !f.archivado);
      const tablas = Object.fromEntries(TABLAS.map(t => [t, suyas(t)]));
      almacen.fijar({ ...tablas, elementos: tablas.elementos.filter(e => e.activo !== false) });
      return;
    }
    if (!(await this.hayServidor())) {
      almacen.fijar({ conexion: 'sin_conexion' });
      return;
    }
    almacen.fijar({ conexion: 'sincronizando' });

    const de = tabla => supabase.from(tabla).select('*', { count: 'exact' }).eq('establecimiento_id', id);
    const consultas = {
      lotes:              () => de('lotes').eq('archivado', false),
      parcelas:           () => de('parcelas'),
      rodeos:             () => de('rodeos').eq('archivado', false),
      elementos:          () => de('elementos').eq('activo', true),
      // Todos, sin tope de fecha: un rodeo puede haber entrado hace más de un año.
      eventos:            () => de('eventos'),
      ajustes_parametro:  () => de('ajustes_parametro'),
    };

    // La cola se mira antes y después: un cambio puede salir mientras se lee.
    const antes = await outbox.pendientes();
    const resultados = await Promise.all(
      Object.entries(consultas).map(async ([tabla, armar]) => [tabla, await traerTodo(armar)]));
    if (almacen.estado.activo !== id) return;   // cambió de establecimiento mientras tanto
    const cola = [...antes, ...await outbox.pendientes()];

    const tablas = {};
    let fallo = false;
    for (const [tabla, { data, error }] of resultados) {
      if (error) { console.error(tabla, error); fallo = true; continue; }
      tablas[tabla] = superponer(tabla, data, cola, id);
    }
    almacen.fijar({ ...tablas, ...(fallo ? { conexion: 'sin_conexion', espera: 'servidor' }
                                         : { conexion: 'en_linea', espera: null }) });
    await almacen.guardarCache(id);
  },

  /** Un canal por establecimiento. RLS se sigue aplicando a cada mensaje. */
  escuchar(id) {
    if (!CONFIGURADO) return;
    if (canal) { supabase.removeChannel(canal); canal = null; }

    canal = supabase.channel(`est:${id}`);
    for (const tabla of TABLAS) {
      canal.on('postgres_changes',
        { event: '*', schema: 'public', table: tabla, filter: `establecimiento_id=eq.${id}` },
        carga => {
          const fila = carga.eventType === 'DELETE' ? carga.old : carga.new;
          almacen.aplicar(tabla, carga.eventType, fila);
          almacen.guardarCache(id);
        });
    }
    canal.subscribe();
  },

  dejarDeEscuchar() {
    if (canal) { supabase.removeChannel(canal); canal = null; }
  },

  /**
   * Única puerta de escritura: aplica en pantalla primero y guarda después.
   * `fila` tiene que traer id generado en el cliente para que el reintento
   * sea idempotente.
   */
  async guardar(tabla, fila, operacion = 'UPSERT') {
    almacen.aplicar(tabla, operacion === 'DELETE' ? 'DELETE' : 'UPSERT', fila);
    if (!CONFIGURADO) return local.guardar(tabla, almacen.porId(tabla, fila.id));
    if (almacen.estado.activo) almacen.guardarCache(almacen.estado.activo);
    await outbox.encolar(tabla, operacion, fila);
  },
};

// Al volver la señal: primero sale lo propio, después se baja lo que cargaron
// otros durante el corte. El canal en vivo no manda lo que pasó mientras no estaba.
if (typeof window !== 'undefined') {
  window.addEventListener('online', async () => {
    if (!CONFIGURADO) return;
    await outbox.enviar();
    if (almacen.estado.activo) await sync.recargar(almacen.estado.activo);
  });
}

export function nuevoId() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
