// La cola de cambios: nada se pierde sin que el usuario lo sepa.
// Motivo: con la sesión vencida, el servidor caído o Safari, el cambio se
// borraba de la cola y quedaba en pantalla como si se hubiera guardado.
import { cargar, contador, pausa, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
const c = contador();
ponerEnLinea(true); ponerAlmacenLocal();
const IMITA = { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE };
const { motivoDeEspera, superponer, avisoDeSalida } = await cargar('js/core/cola.js', IMITA);
const { almacen } = await cargar('js/core/almacen.js', IMITA);
const { outbox } = await cargar('js/core/outbox.js', IMITA);
const S = globalThis.__servidor, cola = globalThis.__idb.pendientes;
console.error = () => {};
const BIEN = () => ({ data: [{ id: 'x' }], error: null, status: 201 });
const falla = (status, code = '', message = 'x') => () => ({ data: null, error: { code, message }, status });
const mandarUno = async (atender, tabla = 'lotes', op = 'UPSERT') => {
  S.atender = atender; S.pedidos.length = 0;
  await outbox.encolar(tabla, op, { id: 'f' + Math.random(), nombre: 'Lote 1' }); await pausa(15);
};
const limpiar = async () => { S.atender = BIEN; await outbox.enviar(); await outbox.descartarRechazados(); };

console.log('\n— H-04 · qué falla espera y cuál no —');
c.igual('sesión vencida espera', motivoDeEspera({ status: 401, code: '42501' }), 'sesion');
c.igual('token vencido espera', motivoDeEspera({ code: 'PGRST301' }), 'sesion');
c.igual('503 espera', motivoDeEspera({ status: 503 }), 'servidor');
c.igual('corte en Chrome espera', motivoDeEspera({ status: 0, message: 'Failed to fetch' }), 'red');
c.igual('corte en Safari espera', motivoDeEspera({ status: 0, message: 'Load failed' }), 'red');
c.igual('sin señal espera siempre', motivoDeEspera({ status: 403 }, false), 'red');
c.igual('sin permiso es definitivo', motivoDeEspera({ status: 403, code: '42501' }), null);

console.log('\n— H-04 · la cola de verdad —');
for (const [nombre, f, motivo] of [['sesión vencida', falla(401, '42501'), 'sesion'],
  ['servidor caído', falla(503), 'servidor'], ['Safari sin señal', falla(0, '', 'Load failed'), 'red']]) {
  await mandarUno(f);
  c.igual(`${nombre}: el cambio queda en la cola`, [cola.size, almacen.estado.espera], [1, motivo]);
  S.atender = BIEN; await outbox.enviar();
  c.igual(`${nombre}: sale cuando se arregla`, [cola.size, almacen.estado.conexion], [0, 'en_linea']);
}

console.log('\n— H-04 · el rechazo se ve —');
await mandarUno(falla(403, '42501'));
c.igual('queda apartado y con el motivo', [almacen.estado.pendientes, almacen.estado.rechazados.length,
  almacen.estado.rechazados[0]?.motivo], [0, 1, 'no tenés permiso para hacer este cambio']);
await mandarUno(BIEN);
c.igual('no frena a los que siguen', [almacen.estado.pendientes, almacen.estado.rechazados.length], [0, 1]);
S.atender = BIEN; await outbox.reintentarRechazados(); await pausa(10);
c.igual('se puede reintentar', cola.size, 0);

console.log('\n— H-04 · orden y reintentos repetidos —');
S.atender = falla(503);
for (let i = 0; i < 12; i++) await outbox.encolar('lotes', 'UPSERT', { id: 'n' + i });
await pausa(10); S.pedidos.length = 0; S.atender = BIEN; await outbox.enviar();
c.igual('salen en el orden en que se cargaron', S.pedidos.map(p => p.fila.id).join(), [...Array(12)].map((_, i) => 'n' + i).join());
await mandarUno(BIEN, 'eventos');
c.igual('un evento repetido se ignora, no se modifica', S.pedidos[0].opciones?.ignoreDuplicates, true);
S.atender = () => new Promise(r => setTimeout(() => r(BIEN()), 20)); S.pedidos.length = 0;
await outbox.encolar('lotes', 'UPSERT', { id: 'a' }); await outbox.encolar('lotes', 'UPSERT', { id: 'b' }); await pausa(80);
c.igual('lo que entra durante un envío también sale', [cola.size, S.pedidos.length], [0, 2]);

console.log('\n— H-53 · alta de establecimiento —');
await mandarUno(BIEN, 'establecimientos', 'INSERT');
c.igual('se inserta, sin pedir lectura', [S.pedidos[0].op, S.pedidos[0].select], ['insert', undefined]);
await mandarUno(falla(409, '23505'), 'establecimientos', 'INSERT');
c.igual('si ya había llegado, no es un error', [cola.size, almacen.estado.rechazados.length], [0, 0]);
await mandarUno(() => ({ data: [], error: null, status: 200 }), 'establecimientos', 'UPDATE');
c.igual('editar sin permiso (0 filas) se informa', almacen.estado.rechazados.length, 1);
await limpiar();

console.log('\n— H-12 · lo pendiente sigue a la vista —');
const base = [{ id: 1, nombre: 'viejo', ha: 5 }, { id: 2, nombre: 'b' }];
const pend = [{ tabla: 'lotes', operacion: 'UPSERT', fila: { id: 1, nombre: 'nuevo' } },
  { tabla: 'lotes', operacion: 'UPSERT', fila: { id: 3, nombre: 'c' } },
  { tabla: 'lotes', operacion: 'DELETE', fila: { id: 2 } }, { tabla: 'rodeos', operacion: 'UPSERT', fila: { id: 9 } }];
c.igual('cambia, agrega y borra sobre lo del servidor', superponer('lotes', base, pend),
  [{ id: 1, nombre: 'nuevo', ha: 5 }, { id: 3, nombre: 'c' }]);

console.log('\n— P-10 · aviso antes de salir —');
c.igual('sin nada pendiente no pregunta', avisoDeSalida?.(0, 0), null);
c.igual('cuenta los que esperan y los rechazados', avisoDeSalida?.(2, 1),
  'Hay 3 cambio(s) sin mandar. Si salís ahora se pierden. ¿Salís igual?');
c.igual('sin señal avisa que no se puede volver a entrar', avisoDeSalida?.(0, 0, false),
  'Estás sin señal. Si salís ahora, no vas a poder volver a entrar hasta tener señal. ¿Salís igual?');
c.igual('sin señal y con cambios dice las dos cosas', avisoDeSalida?.(1, 0, false),
  'Hay 1 cambio(s) sin mandar. Si salís ahora se pierden. Además estás sin señal: no vas a poder volver a entrar hasta tenerla. ¿Salís igual?');

c.terminar();
