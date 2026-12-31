// Abrir la app a campo: sesión vencida, sin señal o con mala señal.
// Motivo: sin señal y con la sesión vencida (vence a la hora) la app esperaba
// 25 segundos y mostraba la pantalla de ingreso.
import { cargar, contador, pausa, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
const c = contador();
ponerEnLinea(true); ponerAlmacenLocal();
const ventana = {};   // lo que escuchan los módulos en window
globalThis.window = { addEventListener: (e, f) => (ventana[e] ??= []).push(f) };
const IMITA = { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE };
const { auth } = await cargar('js/core/auth.js', IMITA);
const { almacen } = await cargar('js/core/almacen.js', IMITA);
const { sync } = await cargar('js/core/sync.js', IMITA);
const { eventos } = await cargar('js/core/eventos.js', IMITA);
const S = globalThis.__servidor;
console.error = () => {};
const CON = { data: { session: { user: { id: 'u1' } } }, error: null };
const NINGUNA = { data: { session: null }, error: null };
const SIN_RED = { data: { session: null }, error: { name: 'AuthRetryableFetchError' } };

console.log('\n— H-05 · sesión —');
S.sesion = NINGUNA;
c.igual('equipo nuevo sin sesión: pide ingresar', await auth.iniciar(), null);
S.sesion = CON; await auth.iniciar();
c.igual('con sesión: entra', auth.usuario?.id, 'u1');
S.sesion = SIN_RED; await auth.iniciar();
c.igual('vencida y sin respuesta: entra con lo guardado', auth.usuario?.id, 'u1');
ponerEnLinea(false); S.sesion = () => new Promise(() => {});
const t = Date.now(); await auth.iniciar();
c.ok('sin señal no espera', Date.now() - t < 500 && auth.usuario?.id === 'u1');
let avisos = 0; auth.alCambiar(() => avisos++);
S.avisarSesion('INITIAL_SESSION', null);
c.igual('una renovación fallida no echa al usuario', [auth.usuario?.id, avisos], ['u1', 0]);
S.sesion = NINGUNA; S.avisarSesion('SIGNED_OUT', null);
c.igual('cerrar sesión sí', [auth.usuario, avisos], [null, 1]);
c.igual('y no queda recordado', await auth.iniciar(), null);

console.log('\n— H-05 · lista de establecimientos —');
ponerEnLinea(true); S.sesion = CON; await auth.iniciar();
S.atender = () => ({ data: [{ id: 'E1', nombre: 'La Prueba' }], error: null, status: 200 });
let r = await sync.cargarEstablecimientos();
c.igual('con señal viene del servidor', [r.filas.length, r.confirmada], [1, true]);
ponerEnLinea(false);
r = await sync.cargarEstablecimientos();
c.igual('sin señal sale de la copia, sin confirmar', [r.filas[0]?.nombre, r.confirmada], ['La Prueba', false]);
ponerEnLinea(true); S.sesion = NINGUNA; S.atender = () => ({ data: [], error: null, status: 200 });
r = await sync.cargarEstablecimientos();
c.igual('sin sesión, una lista vacía no vale', [r.filas.length, r.confirmada], [1, false]);

console.log('\n— H-06 · el establecimiento recién creado no desaparece —');
S.sesion = CON; S.atender = p => (p.op === 'select' ? { data: [], error: null, status: 200 }
  : { data: null, error: { code: '' }, status: 503 });
globalThis.__idb.cache.clear();
await sync.guardar('establecimientos', { id: 'E9', nombre: 'Nuevo' }, 'INSERT');
r = await sync.cargarEstablecimientos();
c.igual('sigue en la lista aunque no haya llegado', r.filas.map(f => f.id), ['E9']);

console.log('\n— H-05 · sin sesión no se vacía la pantalla —');
almacen.fijar({ activo: 'E1', lotes: [{ id: 'L1', establecimiento_id: 'E1' }] });
S.sesion = NINGUNA; S.atender = () => ({ data: [], error: null, status: 200 });
await sync.recargar('E1');
c.igual('los lotes guardados siguen', almacen.estado.lotes.length, 1);

console.log('\n— H-12 y H-21 · recargar sin perder nada —');
globalThis.__idb.pendientes.clear(); S.sesion = CON;
almacen.fijar({ activo: 'E1', eventos: [] });
const muchos = [...Array(2500)].map((_, i) => ({ id: 'e' + i, establecimiento_id: 'E1' }));
S.atender = p => {
  if (p.op !== 'select') return { data: null, error: { code: '' }, status: 503 };
  if (p.tabla !== 'eventos') return { data: [], error: null, status: 200, count: 0 };
  const [a, b] = p.range?.[0] ?? [0, 1e9];           // el servidor corta en 1.000 sin avisar
  return { data: muchos.slice(a, Math.min(b + 1, a + 1000)), error: null, status: 200, count: muchos.length };
};
await sync.guardar('eventos', { id: 'propio', establecimiento_id: 'E1', tipo: 'entrada' });
let siempre = true; const soltar = almacen.suscribir(e => { if (!e.eventos.some(x => x.id === 'propio')) siempre = false; });
await sync.recargar('E1'); soltar();
c.igual('llegan los 2.500 movimientos, no 1.000', almacen.estado.eventos.length, 2501);
c.ok('lo cargado sin mandar nunca deja de verse', siempre);
S.atender = p => p.tabla === 'lotes' ? { data: null, error: { code: '' }, status: 503 } : { data: [], error: null, status: 200, count: 0 };
almacen.fijar({ lotes: [{ id: 'L1', establecimiento_id: 'E1' }] });
await sync.recargar('E1');
c.igual('si una tabla falla, se conserva y se avisa', [almacen.estado.lotes.length, almacen.estado.espera], [1, 'servidor']);

console.log('\n— P-12 · los movimientos de hace más de un año también bajan —');
{
  globalThis.__idb.pendientes.clear();
  const hace = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const ev = (id, tipo, dias, parcela_id, rodeo_id) => ({ id, tipo, fecha: hace(dias), parcela_id, rodeo_id, establecimiento_id: 'E1' });
  let historia = [ev('a', 'entrada', 400, 'P1', 'R1'),
    ev('b', 'entrada', 500, 'P2', 'R2'), ev('c', 'salida', 450, 'P2', 'R2'),
    ev('d', 'entrada', 380, 'P3', 'R3'), ev('e', 'salida', 20, 'P3', 'R3')];
  // Como el servidor: respeta el tope de fecha si se lo piden, y corta en 1.000.
  S.atender = p => {
    if (p.tabla !== 'eventos') return { data: [], error: null, status: 200, count: 0 };
    const filas = historia.filter(x => (p.gte ?? []).every(([k, v]) => x[k] >= v) && (p.eq ?? []).every(([k, v]) => x[k] === v));
    const [a, b] = p.range?.[0] ?? [0, 1e9];
    return { data: filas.slice(a, Math.min(b + 1, a + 1000)), error: null, status: 200, count: filas.length };
  };
  almacen.fijar({ activo: 'E1', eventos: [] });
  await sync.recargar('E1');
  c.igual('un rodeo que entró hace 400 días y no salió sigue en su parcela', eventos.parcelaDeRodeo('R1'), 'P1');
  c.igual('y la parcela figura en pastoreo', eventos.estadoParcela('P1').estado, 'en_pastoreo');
  c.igual('una salida de hace 450 días cuenta como descanso, no como "sin uso"', eventos.estadoParcela('P2').estado, 'en_descanso');
  c.igual('la que entró hace más de un año y salió hace 20 días, también', eventos.estadoParcela('P3').estado, 'en_descanso');
  historia = [...historia, ev('ajeno', 'entrada', 400, 'P9', 'R9')].map((x, i, l) => i === l.length - 1 ? { ...x, establecimiento_id: 'E2' } : x)
    .concat([...Array(3200)].map((_, i) => ev('v' + i, 'nota', 370 + i % 900, 'P4', null)));
  await sync.recargar('E1');
  c.igual('con 3.200 movimientos viejos llegan todos, y ninguno de otro campo',
    [almacen.estado.eventos.length, almacen.estado.eventos.some(x => x.establecimiento_id === 'E2')], [3205, false]);
}

console.log('\n— H-32 · al volver la señal se ve lo que cargaron otros —');
globalThis.__idb.pendientes.clear();
S.atender = p => p.tabla === 'lotes'
  ? { data: [{ id: 'L1', establecimiento_id: 'E1', nombre: 'Cambiado por otro' }], error: null, status: 200, count: 1 }
  : { data: [], error: null, status: 200, count: 0 };
ventana.online.forEach(f => f()); await pausa(30);
c.igual('baja el cambio ajeno', almacen.estado.lotes[0]?.nombre, 'Cambiado por otro');

console.log('\n— H-14 y H-15 · mover un rodeo, de punta a punta —');
{
  // Son las 22 h del 18 en el campo; en hora universal ya es 19.
  const Reloj = Date;
  globalThis.Date = class extends Reloj {
    constructor(...a) { a.length ? super(...a) : super(2026, 11, 18, 22, 0); }
    toISOString() { return '2026-12-19T01:00:00.000Z'; }
  };
  almacen.fijar({ activo: 'E1', eventos: [] });
  await eventos.mover('R1', 'P1');
  c.igual('a las 22 h la entrada queda con la fecha de hoy', almacen.estado.eventos.map(e => e.fecha), ['2026-12-18']);
  let motivo = ''; try { await eventos.mover('R1', 'P2', '2026-12-10'); } catch (e) { motivo = e.message; }
  c.ok('salir antes de haber entrado se rechaza', /no puede salir antes/.test(motivo), motivo || 'lo aceptó');
  c.igual('y no queda nada a medias', almacen.estado.eventos.length, 1);
  globalThis.Date = Reloj;
}

console.log('\n— P-10 · al salir no queda nada en el equipo —');
{
  const { cache, pendientes } = globalThis.__idb, LLAVE = 'sb-prueba-auth-token';
  const cargarEquipo = async () => {
    ponerEnLinea(true); S.sesion = CON; await auth.iniciar();
    cache.clear(); pendientes.clear();
    cache.set('est:E1', { lotes: [{ id: 'L1' }] }); cache.set('establecimientos', { usuarioId: 'u1', filas: [] });
    pendientes.set('1', { clave: '1', tabla: 'lotes', operacion: 'UPSERT', fila: { id: 'L1' } });
    localStorage.setItem(LLAVE, 'sesion'); localStorage.setItem('establecimiento', 'E1'); localStorage.setItem('tema', 'claro');
  };
  const queda = () => [cache.size, pendientes.size, localStorage.getItem(LLAVE), localStorage.getItem('establecimiento'),
    localStorage.getItem('usuario'), auth.usuario];
  const NADA = [0, 0, null, null, null, null];

  await cargarEquipo(); S.avisarSesion('SIGNED_OUT', null);
  c.igual('si la sesión se cae sola, no se borra nada', [cache.size, pendientes.size], [2, 1]);

  // Como la librería: con respuesta del servidor, borra ella la sesión.
  await cargarEquipo(); S.cerrar = () => { localStorage.removeItem(LLAVE); return { error: null }; };
  await auth.salir();
  c.igual('con señal: se borran los datos y la cola', queda(), NADA);
  c.igual('el tema elegido queda', localStorage.getItem('tema'), 'claro');

  // Sin señal la librería contesta con error y deja la sesión guardada.
  await cargarEquipo(); S.cerrar = () => ({ error: { name: 'AuthRetryableFetchError' } });
  await auth.salir();
  c.igual('sin señal: tampoco queda la sesión', queda(), NADA);

  // Sin señal y con la sesión vencida, la librería no contesta.
  await cargarEquipo(); S.cerrar = () => new Promise(() => {});
  const salio = await Promise.race([auth.salir().then(() => true), pausa(6000)]);
  c.igual('si no contesta nadie, sale igual', [salio, ...queda()], [true, ...NADA]);
  S.cerrar = null;
}

c.terminar();
