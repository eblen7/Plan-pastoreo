// Sin servidor: todo queda en el dispositivo, sin ingreso.
import { cargar, leer, contador, IDB, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
const c = contador();
ponerEnLinea(false); ponerAlmacenLocal();      // nada de esto necesita señal
console.error = () => {};
const IMITA = { 'js/core/idb.js': IDB, 'js/modo.js': 'export const CON_SERVIDOR = false;' };
const servidor = await cargar('js/core/supabase.js', IMITA);     // el verdadero, con el config.js que haya
const { almacen } = await cargar('js/core/almacen.js', IMITA);
const { sync } = await cargar('js/core/sync.js', IMITA);
const { local } = await cargar('js/core/local.js', IMITA);
const { eventos } = await cargar('js/core/eventos.js', IMITA);
const { CATALOGO } = await cargar('js/core/catalogo.js', IMITA);
const G = globalThis.__idb;
const TABLAS = ['lotes', 'parcelas', 'rodeos', 'elementos', 'eventos', 'ajustes_parametro'];

/** Como cerrar la app y volver a abrirla: solo queda lo que está en el dispositivo. */
async function reabrir(id) {
  almacen.fijar({ activo: null, establecimientos: [], ...Object.fromEntries(TABLAS.map(t => [t, []])) });
  const r = await sync.cargarEstablecimientos();
  if (id) await sync.abrirEstablecimiento(id);
  return r;
}

console.log('\n— Sin Supabase —');
await servidor.conectar();
c.igual('no se conecta, aunque config.js tenga las credenciales', [servidor.CONFIGURADO, servidor.supabase], [false, null]);

console.log('\n— La primera vez —');
let r = await reabrir();
c.igual('sin nada cargado lo confirma, para ofrecer crear el campo', [r.filas, r.confirmada], [[], true]);
await sync.cargarCatalogo();
c.igual('el catálogo está sin haber tenido señal', almacen.estado.catalogo.especies.length, 34);

console.log('\n— Lo cargado sigue al volver a abrir —');
const E = { establecimiento_id: 'E1' };
await sync.guardar('establecimientos', { id: 'E2', nombre: 'Zanjón', archivado: false }, 'INSERT');
await sync.guardar('establecimientos', { id: 'E1', nombre: 'Ámbar', archivado: false }, 'INSERT');
await sync.abrirEstablecimiento('E1');
await sync.guardar('lotes', { id: 'L1', ...E, nombre: 'Lote 1', archivado: false });
await sync.guardar('lotes', { id: 'L2', establecimiento_id: 'E2', nombre: 'De otro campo', archivado: false });
await sync.guardar('parcelas', { id: 'P1', ...E, lote_id: 'L1', nombre: 'A1', activa: true });
await sync.guardar('parcelas', { id: 'P2', ...E, lote_id: 'L1', nombre: 'A2', activa: true });
await sync.guardar('rodeos', { id: 'R1', ...E, nombre: 'Vacas', cabezas: 80, archivado: false });
await sync.guardar('elementos', { id: 'X1', ...E, tipo: 'aguada', activo: true });
await sync.guardar('elementos', { id: 'X2', ...E, tipo: 'alambrado_electrico', activo: true, datos: { armado: { paradas: [{ real: [1, 2] }] } } });
await eventos.mover('R1', 'P1');
r = await reabrir('E1');
c.igual('los establecimientos, por nombre', r.filas.map(e => e.nombre), ['Ámbar', 'Zanjón']);
c.igual('lotes, parcelas, rodeos y elementos', ['lotes', 'parcelas', 'rodeos', 'elementos'].map(t => almacen.estado[t].length), [1, 2, 1, 2]);
c.igual('el rodeo sigue en su parcela', eventos.parcelaDeRodeo('R1'), 'P1');
c.igual('y las varillas marcadas en el campo', almacen.porId('elementos', 'X2').datos.armado.paradas[0].real, [1, 2]);
c.igual('no se mezcla lo de otro establecimiento', almacen.estado.lotes.map(l => l.id), ['L1']);

console.log('\n— Correcciones —');
await sync.guardar('lotes', { id: 'L1', nombre: 'Corregido' });
await sync.guardar('elementos', { ...almacen.porId('elementos', 'X1'), activo: false });
await eventos.mover('R1', 'P2');
await reabrir('E1');
c.igual('cambiar un dato no borra los demás', [almacen.porId('lotes', 'L1').nombre, almacen.porId('lotes', 'L1').establecimiento_id], ['Corregido', 'E1']);
c.igual('lo que se quitó del mapa no vuelve', almacen.estado.elementos.map(e => e.id), ['X2']);
c.igual('el movimiento queda registrado entero', [eventos.parcelaDeRodeo('R1'), almacen.estado.eventos.length], ['P2', 3]);
await sync.recargar('E1');
c.igual('nada queda esperando a un servidor', [G.pendientes.size, G.cache.size, almacen.estado.pendientes], [0, 0, 0]);

console.log('\n— Si el dispositivo no puede guardar —');
G.falla = 'QuotaExceededError';
await sync.guardar('parcelas', { id: 'P3', ...E, lote_id: 'L1', nombre: 'A3', activa: true });
c.igual('avisa, y lo cargado se sigue viendo', [almacen.estado.sinGuardar, almacen.porId('parcelas', 'P3')?.nombre], [1, 'A3']);
G.falla = null;
await sync.cargarEstablecimientos(); await sync.recargar('E1');
c.igual('volver a leer no lo pierde', almacen.porId('parcelas', 'P3')?.nombre, 'A3');
await local.reintentar();
c.igual('al reintentar se va el aviso', almacen.estado.sinGuardar, 0);
G.falla = 'QuotaExceededError'; await sync.guardar('parcelas', { id: 'P4', ...E, lote_id: 'L1', nombre: 'A4', activa: true });
G.falla = null; await sync.guardar('parcelas', { id: 'P5', ...E, lote_id: 'L1', nombre: 'A5', activa: true });
await reabrir('E1');
c.igual('el próximo cambio lleva también los que faltaban', almacen.estado.parcelas.map(p => p.nombre), ['A1', 'A2', 'A3', 'A4', 'A5']);

G.falla = 'InvalidStateError';
r = await reabrir();
c.igual('si no se puede leer, no se toma por un campo vacío', [r.confirmada, almacen.estado.sinLeer], [false, true]);
G.falla = null; await reabrir();
c.igual('cuando se puede, el aviso se va', almacen.estado.sinLeer, false);

console.log('\n— Copia para otro dispositivo —');
{
  const { armarCopia, leerCopia, compararCopia, contarFilas, nombreDeCopia } = await cargar('js/core/copia.js', IMITA);
  const pasar = async () => leerCopia(armarCopia(await local.todo(), new Date(2026, 11, 30, 18)));
  await reabrir('E1');
  const antes = JSON.stringify(almacen.estado), copia = await pasar();
  const contenido = new Map(G.datos);
  c.igual('el nombre lleva la fecha', nombreDeCopia('2026-12-30'), 'manejo-pastoril-2026-12-30.json');
  c.igual('cuenta lo que lleva, sin lo quitado', contarFilas(copia.filas),
    '2 establecimientos, 2 lotes, 5 parcelas, 1 rodeo, 1 elemento del mapa y 3 movimientos y mediciones');

  G.datos.clear();                                                  // un teléfono nuevo
  let q = compararCopia(await local.todo(), copia.filas);
  c.igual('en uno vacío entra todo', [q.nuevas.length, q.cambian.length, q.quedan], [contenido.size, 0, 0]);
  await local.sumar(q.nuevas); await reabrir('E1');
  c.ok('y se ve igual que en el primero', JSON.stringify(almacen.estado) === antes);
  c.igual('con las varillas y el rodeo en su lugar', [almacen.porId('elementos', 'X2').datos.armado.paradas[0].real, eventos.parcelaDeRodeo('R1')], [[1, 2], 'P2']);
  q = compararCopia(await local.todo(), copia.filas);
  c.igual('cargarla dos veces no repite nada', [q.nuevas.length, q.cambian.length, q.quedan], [0, 0, 0]);

  // En el teléfono se corrige el lote, se quita una parcela y se marca un movimiento.
  const compu = new Map(G.datos), Reloj = Date.now;
  Date.now = () => Reloj() + 60000;
  await sync.guardar('lotes', { id: 'L1', nombre: 'Corregido en el teléfono' });
  await sync.guardar('parcelas', { ...almacen.porId('parcelas', 'P5'), activa: false });
  await eventos.mover('R1', 'P1');
  const vuelta = await pasar();
  G.datos.clear(); for (const [k, v] of compu) G.datos.set(k, v);    // la computadora, que mientras tanto cambió otra
  await reabrir('E1');
  await sync.guardar('parcelas', { id: 'P2', nombre: 'Cambiada en la compu' });
  Date.now = Reloj;
  q = compararCopia(await local.todo(), vuelta.filas);
  c.igual('al volver: entra lo nuevo y lo corregido, y queda lo posterior', [q.nuevas.length, q.cambian.length, q.quedan], [2, 2, 1]);
  await local.sumar([...q.nuevas, ...q.cambian]); await reabrir('E1');
  c.igual('queda lo último de cada lado', [almacen.porId('lotes', 'L1').nombre, almacen.porId('parcelas', 'P2').nombre, almacen.porId('parcelas', 'P5').activa, eventos.parcelaDeRodeo('R1')],
    ['Corregido en el teléfono', 'Cambiada en la compu', false, 'P1']);

  const previo = JSON.stringify([...G.datos]); G.falla = 'QuotaExceededError'; let fallo = false;
  try { await local.sumar([{ tabla: 'lotes', fila: { id: 'L9', establecimiento_id: 'E1' }, t: 1 }]); } catch { fallo = true; }
  G.falla = null;
  c.igual('si no hay lugar avisa y no cambia nada', [fallo, JSON.stringify([...G.datos]) === previo], [true, true]);

  const con = o => () => leerCopia(JSON.stringify({ app: 'manejo-pastoril', version: 1, fecha: '2026-12-30T00:00:00Z', filas: [], ...o }));
  c.lanza('un archivo cortado no se carga', () => leerCopia(armarCopia(copia.filas, new Date()).slice(0, -40)), /incompleto/);
  c.lanza('otro JSON, como un GeoJSON, tampoco', () => leerCopia('{"type":"FeatureCollection","features":[]}'), /no es una copia/);
  c.lanza('ni una de una versión futura', con({ version: 2 }), /más nueva/);
  c.lanza('una fila sin identificar anula toda la copia', con({ filas: [...copia.filas, { tabla: 'lotes', fila: { establecimiento_id: 'E1' } }] }), /dañada/);
  c.lanza('una tabla desconocida, también', con({ filas: [{ tabla: 'usuarios', fila: { id: '1', establecimiento_id: 'E1' } }] }), /dañada/);
}

console.log('\n— El catálogo es el de supabase/ —');
{
  const sql = (await leer('supabase/03-catalogo.sql')).replace(/^\s*--.*$/gm, '');
  let filasLeidas = 0; const distintas = [], cantidades = {};
  for (const m of sql.matchAll(/insert into (\w+) \(([^)]+)\) values/g)) {
    const columnas = m[2].split(',').map(x => x.trim());
    const valor = /\s*(?:'((?:[^']|'')*)'|array\[([^\]]*)\]::numeric\[\]|(null|true|false|-?[\d.]+))\s*([,)])/y;
    const abre = /[\s,]*\(/y;
    cantidades[m[1]] ??= 0;
    for (let i = m.index + m[0].length; ;) {
      abre.lastIndex = i;
      if (!abre.test(sql)) break;
      const fila = [];
      for (valor.lastIndex = abre.lastIndex; ;) {
        const v = valor.exec(sql);
        if (!v) throw new Error(`${m[1]}: no se entiende la fila ${cantidades[m[1]] + 1}`);
        fila.push(v[1] !== undefined ? v[1].replace(/''/g, "'") : JSON.parse(v[2] !== undefined ? `[${v[2]}]` : v[3]));
        if (v[4] === ')') break;
      }
      i = valor.lastIndex;
      cantidades[m[1]]++; filasLeidas++;
      if (!CATALOGO[m[1]]?.some(x => columnas.every((k, j) => JSON.stringify(x[k]) === JSON.stringify(fila[j])))) {
        distintas.push(`${m[1]}: ${fila.slice(0, 3).join(', ')}`);
      }
    }
  }
  c.igual('cada fila del SQL está igual', distintas, []);
  c.igual('y no hay ninguna de más', Object.entries(CATALOGO).map(([t, f]) => [t, f.length]).sort(), Object.entries(cantidades).sort());
  c.igual('son 182 filas', filasLeidas, 182);
  const factor = Number((await leer('supabase/06-factor-ternero.sql')).match(/set factor_ternero = ([\d.]+)/)[1]);
  c.ok('el ternero al pie, con el valor de 06', CATALOGO.categorias_animales.every(x => x.factor_ternero === (x.sumar_ternero ? factor : null)));
}

c.terminar();
