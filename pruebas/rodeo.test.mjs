// Formulario de rodeo: la categoría propone su peso y el 19 % del ternero al pie.
// Motivo: la casilla quedaba sin tildar y la demanda de una vaca con ternero
// salía 16 % corta (P-01, H-08).
import { cargar, contador, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
const c = contador();
ponerEnLinea(false); ponerAlmacenLocal();
const IMITA = { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE };

// DOM mínimo: lo justo para abrir el diálogo, elegir y guardar.
class Nodo {
  constructor(tag) { Object.assign(this, { tag, hijos: [], attrs: {}, oyentes: {} }); }
  set className(v) { this.attrs.class = v; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(e, f) { this.oyentes[e] = f; }
  append(...h) { this.hijos.push(...h); }
  prepend(...h) { this.hijos.unshift(...h); }
  remove() {} showModal() {} close() {}
  *todos() { for (const h of this.hijos) if (h instanceof Nodo) { yield h; yield* h.todos(); } }
  querySelector(s) {
    const n = s.match(/^\[name="(.+)"\]$/)?.[1];
    return [...this.todos()].find(h => (n ? h.attrs.name === n : h.tag === s)) ?? null;
  }
  get value() {
    if (this._valor !== undefined) return this._valor;
    if (this.tag === 'textarea') return this.hijos.map(h => h.textContent).join('');
    if (this.tag !== 'select') return this.attrs.value ?? '';
    return (this.hijos.find(o => 'selected' in o.attrs) ?? this.hijos[0])?.attrs.value ?? '';
  }
  set value(v) { this._valor = String(v); }
  get checked() { return this._tildada ?? 'checked' in this.attrs; }
  set checked(v) { this._tildada = !!v; }
}
globalThis.document = { createElement: t => new Nodo(t), createTextNode: t => ({ textContent: t }), body: new Nodo('body') };

const { almacen } = await cargar('js/core/almacen.js', IMITA);
const { formRodeo, formElemento } = await cargar('js/ui/formularios.js', IMITA);
const { listaRodeos = () => new Nodo('ul') } = await cargar('js/ui/vista-lista.js', IMITA);
const { fechaLocal } = await cargar('js/core/derivar.js');
const { pesoActual } = await cargar('js/core/planificacion.js');
const { demandaTropa } = await cargar('js/core/forraje.js');
// Tres filas de 03-catalogo.sql, con sus valores.
almacen.fijar({ activo: 'E1', catalogo: { categorias_animales: [
  { id: 'vaca_cria_vacia', nombre: 'Vaca de cría', orden: 10, peso_defecto_kg: 420, consumo_pct_pv: 2.2, sumar_ternero: false },
  { id: 'vaca_cria_lactancia', nombre: 'Vaca de cría', orden: 30, peso_defecto_kg: 420, consumo_pct_pv: 2.7, sumar_ternero: true },
  { id: 'toro', nombre: 'Toro', orden: 90, peso_defecto_kg: 700, consumo_pct_pv: 2.2, sumar_ternero: false },
] } });

function abrir(existente) {
  const fin = formRodeo(existente);
  const d = document.body.hijos.at(-1);
  const ver = n => d.querySelector(`[name="${n}"]`);
  return {
    ver,
    estado: () => [ver('peso').value, ver('ternero').checked],
    elegir(id) { const s = ver('categoria'); s.value = id; s.oyentes.change?.({ target: s }); },
    guardar() { [...d.todos()].find(n => /principal/.test(n.attrs.class)).oyentes.click(); return fin; },
  };
}

console.log('\n— P-01 · la categoría propone peso y ternero —');
let f = abrir();
c.igual('abre con vaca vacía: 420 kg, sin ternero', f.estado(), ['420', false]);
f.elegir('vaca_cria_lactancia');
c.igual('con ternero al pie: tilda el 19 %', f.estado(), ['420', true]);
f.elegir('toro');
c.igual('toro: 700 kg y destilda', f.estado(), ['700', false]);

f = abrir(); f.ver('nombre').value = 'Cría'; f.ver('cabezas').value = 100;
f.elegir('vaca_cria_lactancia');
let fila = await f.guardar();
c.igual('se guarda con el ternero', [fila.categoria_id, fila.peso_promedio_kg, fila.sumar_ternero], ['vaca_cria_lactancia', 420, true]);
const kg = demandaTropa({ cabezas: fila.cabezas, pesoKg: fila.peso_promedio_kg, consumoPctPv: 2.7, sumarTernero: fila.sumar_ternero });
c.igual('100 vacas de 420 kg: 1.349 kg MS/día', Math.round(kg), 1349);

console.log('\n— P-01 · lo que corrige el usuario manda —');
f = abrir(); f.ver('nombre').value = 'Cría'; f.ver('cabezas').value = 100;
f.elegir('vaca_cria_lactancia'); f.ver('peso').value = 450; f.ver('ternero').checked = false;
fila = await f.guardar();
c.igual('450 kg y sin ternero, como lo dejó', [fila.peso_promedio_kg, fila.sumar_ternero], [450, false]);
f = abrir({ id: 'R1', nombre: 'Viejo', categoria_id: 'vaca_cria_lactancia', cabezas: 50, peso_promedio_kg: 390, sumar_ternero: false });
c.igual('abrir un rodeo guardado no le cambia nada', f.estado(), ['390', false]);

console.log('\n— P-16 · corregir un rodeo cargado —');
const HOY = fechaLocal(), HACE90 = fechaLocal(new Date(Date.now() - 90 * 864e5)), AYER = fechaLocal(new Date(Date.now() - 864e5));
const NOVILLOS = { id: 'R2', establecimiento_id: 'E1', nombre: 'Novillos', categoria_id: 'vaca_cria_vacia', cabezas: 100,
  peso_promedio_kg: 300, peso_fecha: HACE90, ganancia_kg_dia: 0.8, aplicar_ganancia: true, sumar_ternero: false,
  consumo_pct_pv_override: 3, notas: 'compra de marzo' };
const abrirCargado = () => { almacen.fijar({ rodeos: [{ ...NOVILLOS }] }); return abrir(almacen.porId('rodeos', 'R2')); };
const pesar = (f, kg) => { const p = f.ver('peso'); p.value = kg; p.oyentes.input?.({ target: p }); };
const fechar = (f, dia) => { if (f.ver('peso_fecha')) f.ver('peso_fecha').value = dia; };

f = abrirCargado(); f.ver('nombre').value = 'Novillos 2025';
fila = await f.guardar();
c.igual('cambiar el nombre no toca el peso ni su fecha', [fila.nombre, fila.peso_promedio_kg, fila.peso_fecha], ['Novillos 2025', 300, HACE90]);
c.igual('ni lo que el formulario no muestra', [almacen.porId('rodeos', 'R2').consumo_pct_pv_override, almacen.porId('rodeos', 'R2').notas], [3, 'compra de marzo']);

f = abrirCargado(); pesar(f, 365);
fila = await f.guardar();
c.igual('una pesada nueva guarda la fecha de hoy', [fila.id, fila.peso_promedio_kg, fila.peso_fecha], ['R2', 365, HOY]);
c.igual('y no vuelve a sumar los 90 días', pesoActual(fila, HOY), 365);

f = abrirCargado(); pesar(f, 365); pesar(f, 300);
c.igual('si volvés al peso que tenía, vuelve su fecha', f.ver('peso_fecha')?.value, HACE90);
f = abrirCargado(); pesar(f, 360); fechar(f, AYER);
c.igual('se puede poner la fecha en que pesaste', (await f.guardar()).peso_fecha, AYER);
for (const [t, dia] of [['vacía', ''], ['futura', '2999-01-01']]) {
  f = abrirCargado(); pesar(f, 360); fechar(f, dia);
  const r = await Promise.race([f.guardar(), new Promise(listo => setTimeout(() => listo('sigue abierto'), 30))]);
  c.igual(`con la fecha ${t} no guarda`, r, 'sigue abierto');
}

f = abrirCargado(); f.elegir('vaca_cria_lactancia');
c.igual('otra categoría propone el ternero, pero no pisa el peso', f.estado(), ['300', true]);
c.ok('un rodeo nuevo no pide fecha de pesada', !abrir().ver('peso_fecha'));

console.log('\n— P-16 · la lista de rodeos —');
const textos = n => [n, ...n.todos()].map(x => x.textContent).filter(Boolean);
almacen.fijar({
  parcelas: [{ id: 'P1', establecimiento_id: 'E1', nombre: 'A1' }],
  eventos: [{ id: 'V1', establecimiento_id: 'E1', tipo: 'entrada', fecha: HACE90, parcela_id: 'P1', rodeo_id: 'R2', creado_en: HACE90 }],
  rodeos: [{ ...NOVILLOS }, { ...NOVILLOS, id: 'R1', nombre: 'Cría', peso_promedio_kg: 420, ganancia_kg_dia: 0 },
           { ...NOVILLOS, id: 'R3', nombre: 'Ajeno', establecimiento_id: 'E2' }] });
let tocado = null;
const ul = listaRodeos(r => { tocado = r.id; }), [cria, novillos] = ul.hijos.map(textos);
c.igual('los del establecimiento, por nombre', ul.hijos.map(li => textos(li)[0]), ['Cría', 'Novillos']);
c.ok('muestra el peso de hoy y de dónde sale', novillos.some(x => x.startsWith('372 kg hoy · 300 kg cargados el')), novillos.join(' | '));
c.ok('sin ganancia muestra solo el cargado', cria.some(x => x.startsWith('420 kg, cargados el')), cria.join(' | '));
c.igual('dice dónde está cada uno', [cria.at(-1), novillos.at(-1)], ['Sin ubicar', 'En A1']);
ul.hijos[1].oyentes.click();
c.igual('tocarlo lo abre', tocado, 'R2');
ul.hijos[0].oyentes.keydown({ key: 'Enter', preventDefault() {} });
c.igual('con Enter también', tocado, 'R1');
almacen.fijar({ rodeos: [] });
c.ok('sin rodeos lo dice', textos(listaRodeos(() => {})).some(x => x.includes('Todavía no hay rodeos')));

console.log('\n— P-13 · el ancho del callejón se pide —');
{
  const linea = { type: 'LineString', coordinates: [[-65.46, -33.68], [-65.45, -33.68]] };
  const { callejonesDelLote } = await cargar('js/core/planificacion.js');
  const elemento = (geo, existente = null) => {
    const fin = formElemento(geo, existente), d = document.body.hijos.at(-1);
    const ver = n => d.querySelector(`[name="${n}"]`);
    const boton = [...d.todos()].find(n => /principal/.test(n.attrs.class));
    let listo = false; fin.then(() => { listo = true; });
    return { ver, poner(n, v) { const x = ver(n); if (x) x.value = v; return this; },
      async guardar() { await boton.oyentes.click(); await new Promise(r => setTimeout(r, 5)); return listo ? fin : 'sigue abierto'; } };
  };
  const nuevo = elemento(linea);
  c.igual('un callejón nuevo abre con el ancho vacío, sin proponer 6', nuevo.ver('ancho')?.value, '');
  c.igual('sin ancho no se guarda', await nuevo.guardar(), 'sigue abierto');
  c.igual('con cero, tampoco', await nuevo.poner('ancho', '0').guardar(), 'sigue abierto');
  c.igual('ni con un ancho negativo', await nuevo.poner('ancho', '-4').guardar(), 'sigue abierto');
  const guardado = await nuevo.poner('ancho', '4').guardar();
  c.igual('con 4 m se guarda', guardado.ancho_m, 4);
  c.igual('y División usa esos 4 m, no 6', callejonesDelLote([guardado], { id: 'L1' })[0].anchoM, 4);
  const viejo = elemento(linea, { ...guardado, ancho_m: null, nombre: 'Viejo' });
  c.igual('uno viejo sin ancho lo pide al corregirlo', [viejo.ver('ancho')?.value, await viejo.guardar()], ['', 'sigue abierto']);
  const conAncho = elemento(linea, { ...guardado, ancho_m: '8' });
  c.igual('al corregir uno que lo tiene, lo muestra', conAncho.ver('ancho')?.value, '8');
  const alambrado = await elemento(linea).poner('tipo', 'alambrado_fijo').guardar();
  c.igual('un alambrado no pide ancho', [alambrado.tipo, alambrado.ancho_m ?? null], ['alambrado_fijo', null]);
  const aguada = elemento({ type: 'Point', coordinates: [-65.46, -33.68] });
  c.igual('una aguada no lo muestra ni lo manda', [aguada.ver('ancho'), 'ancho_m' in await aguada.guardar()], [null, false]);
}

console.log('\n— P-16 · la fecha real de salida —');
{
  const { panelParcela } = await cargar('js/ui/panel-parcela.js', IMITA);
  const { eventos } = await cargar('js/core/eventos.js', IMITA);
  const hace = n => fechaLocal(new Date(Date.now() - n * 864e5));
  const ev = (id, dias, parcela_id, rodeo_id) => ({ id, establecimiento_id: 'E1', tipo: 'entrada', fecha: hace(dias), parcela_id, rodeo_id, creado_en: hace(dias) });
  const salidas = () => almacen.estado.eventos.filter(e => e.tipo === 'salida').map(e => [e.rodeo_id, e.fecha]);
  /** Toca "Registrar salida" en la ficha de P1 y devuelve el diálogo que se abre, si se abre. */
  const tocar = async (...movimientos) => {
    almacen.fijar({ eventos: movimientos, lotes: [], rodeos: [{ ...NOVILLOS }, { ...NOVILLOS, id: 'R1', nombre: 'Cría' }],
      parcelas: [{ id: 'P1', establecimiento_id: 'E1', nombre: 'A1' }, { id: 'P2', establecimiento_id: 'E1', nombre: 'B1' }] });
    const antes = document.body.hijos.length; let refrescos = 0;
    [...panelParcela('P1', { refrescar: () => refrescos++ }).todos()].find(n => n.textContent === 'Registrar salida').oyentes.click();
    await new Promise(r => setTimeout(r, 5));
    const d = document.body.hijos.length > antes ? document.body.hijos.at(-1) : new Nodo('nada');
    const boton = t => [...d.todos()].find(n => n.tag === 'button' && n.textContent === t);
    return { d, ver: () => d.querySelector('[name="fecha"]'), refrescos: () => refrescos,
      async apretar(t, dia) {
        if (dia !== undefined && this.ver()) this.ver().value = dia;
        await boton(t)?.oyentes.click(); await new Promise(r => setTimeout(r, 5)); return this; },
      mensaje: () => [...d.todos()].filter(n => 'data-mensaje' in n.attrs).map(n => n.textContent)[0] };
  };
  const UNO = () => ev('V1', 10, 'P1', 'R2');

  let s = await tocar(UNO());
  c.igual('el botón pregunta antes de registrar', salidas(), []);
  c.igual('con la fecha de hoy ya puesta', s.ver()?.value, HOY);
  c.ok('y dice quién sale y cuándo entró', textos(s.d).some(x => x === 'Novillos (100 cab.)') && textos(s.d).some(x => x.startsWith('Entró el ')), textos(s.d).join(' | '));
  await s.apretar('Cancelar');
  c.igual('si cancelás, no registra nada', [salidas(), s.refrescos()], [[], 0]);

  s = await (await tocar(UNO())).apretar('Registrar salida');
  c.igual('aceptar sin tocar registra hoy', [salidas(), s.refrescos()], [[['R2', HOY]], 1]);
  await (await tocar(UNO())).apretar('Registrar salida', hace(2));
  c.igual('si salió hace dos días, queda esa fecha', salidas(), [['R2', hace(2)]]);
  c.igual('y el descanso ya lleva 2 días', eventos.estadoParcela('P1').dias_descanso, 2);
  await (await tocar(UNO())).apretar('Registrar salida', hace(10));
  c.igual('puede salir el mismo día que entró', eventos.estadoParcela('P1').dias_descanso, 10);

  for (const [t, dia, patron] of [['vacía', '', /Falta la fecha/], ['futura', '2999-01-01', /posterior a hoy/], ['anterior a la entrada', hace(11), /no puede salir antes/]]) {
    s = await (await tocar(UNO())).apretar('Registrar salida', dia);
    c.ok(`con la fecha ${t} avisa y no registra`, patron.test(s.mensaje()) && !salidas().length, `${s.mensaje()} ${JSON.stringify(salidas())}`);
  }

  await (await tocar(UNO(), ev('V2', 5, 'P1', 'R1'))).apretar('Registrar salida', hace(1));
  c.igual('con dos rodeos salen los dos, con la misma fecha', salidas().sort(), [['R1', hace(1)], ['R2', hace(1)]]);
  s = await (await tocar(UNO(), ev('V2', 5, 'P1', 'R1'))).apretar('Registrar salida', hace(7));
  c.ok('si uno todavía no había entrado, no sale ninguno', /Uno de los rodeos/.test(s.mensaje()) && !salidas().length, `${s.mensaje()} ${JSON.stringify(salidas())}`);

  await (await tocar(ev('V1', 400, 'P1', 'R2'), ev('V2', 30, 'P2', 'R2'))).apretar('Registrar salida', hace(30));
  c.igual('una entrada vieja sin cerrar se cierra con su fecha', [eventos.parcelaDeRodeo('R2'), eventos.estadoParcela('P1').dias_descanso], ['P2', 30]);

  s = await tocar(UNO());
  almacen.fijar({ eventos: [UNO(), { ...UNO(), id: 'V9', tipo: 'salida', fecha: hace(3) }] });
  await s.apretar('Registrar salida');
  c.igual('si otro la registró mientras tanto, no la repite', salidas(), [['R2', hace(3)]]);
}

console.log('\n— P-16 · anular un movimiento mal cargado —');
{
  const { panelParcela } = await cargar('js/ui/panel-parcela.js', IMITA);
  const { eventos } = await cargar('js/core/eventos.js', IMITA);
  const hace = n => fechaLocal(new Date(Date.now() - n * 864e5));
  const dmy = n => hace(n).split('-').reverse().join('/');
  let k = 0;
  const ev = (tipo, dias, parcela_id = 'P1') => ({ id: 'M' + ++k, establecimiento_id: 'E1', tipo, fecha: hace(dias), parcela_id, rodeo_id: 'R2', creado_en: hace(dias) + 'T10:00:' + String(k % 60).padStart(2, '0') });
  const poner = (...m) => almacen.fijar({ eventos: m, lotes: [], rodeos: [{ ...NOVILLOS }],
    parcelas: [{ id: 'P1', establecimiento_id: 'E1', nombre: 'A1' }, { id: 'P2', establecimiento_id: 'E1', nombre: 'B1' }] });
  const anuladas = () => almacen.estado.eventos.filter(e => e.tipo === 'anulacion').length;
  const como = p => { const e = eventos.estadoParcela(p); return [e.estado, e.dias_ocupacion ?? e.dias_descanso]; };
  const donde = () => eventos.parcelaDeRodeo('R2');
  /** Toca Anular en la ficha y devuelve el diálogo, si se abre. */
  const tocar = async (parcela, tipo, dias) => {
    const antes = document.body.hijos.length; let refrescos = 0;
    const b = [...panelParcela(parcela, { refrescar: () => refrescos++ }).todos()].find(n => n.attrs['aria-label'] === `Anular la ${tipo} del ${dmy(dias)}`);
    b?.oyentes.click(); await new Promise(r => setTimeout(r, 5));
    const d = document.body.hijos.length > antes ? document.body.hijos.at(-1) : new Nodo('nada');
    return { hay: !!b, refrescos: () => refrescos, texto: () => textos(d).join(' | '),
      async apretar(t) { await [...d.todos()].find(n => n.tag === 'button' && n.textContent === t)?.oyentes.click();
        await new Promise(r => setTimeout(r, 5)); return this; } };
  };

  poner(ev('entrada', 10), ev('salida', 2));
  let a = await tocar('P1', 'salida', 2);
  c.igual('pregunta antes de anular', [a.hay, /Así queda: A1, en pastoreo desde el/.test(a.texto()), anuladas()], [true, true, 0]);
  await a.apretar('Volver');
  c.igual('si volvés, no anula nada', [a.hay, anuladas(), a.refrescos()], [true, 0, 0]);
  await (a = await tocar('P1', 'salida', 2)).apretar('Anular');
  c.igual('anulada la salida, el rodeo sigue adentro desde su entrada', [como('P1'), donde(), a.refrescos()], [['en_pastoreo', 10], 'P1', 1]);
  c.igual('el movimiento no se borra: quedan los tres en el registro', almacen.estado.eventos.map(e => e.tipo), ['entrada', 'salida', 'anulacion']);
  c.ok('y ya no aparece en la ficha', a.hay && !(await tocar('P1', 'salida', 2)).hay);
  await eventos.sacar('P1', ['R2'], hace(4)).catch(() => {});   // sin anular, no deja
  c.igual('se vuelve a cargar con la fecha correcta', como('P1'), ['en_descanso', 4]);

  poner(ev('entrada', 10), ev('salida', 3), ev('entrada', 3, 'P2'));
  a = await (await tocar('P1', 'salida', 3)).apretar('Anular');
  c.ok('si después entró a otra parcela, no deja y dice cuál', a.texto().includes(`entró a B1 el ${dmy(3)}. Anulá primero`), a.texto());
  c.igual('y no queda en dos parcelas', [anuladas(), como('P1')[0], donde()], [0, 'en_descanso', 'P2']);
  a = await tocar('P2', 'entrada', 3);
  c.ok('al anular la entrada avisa que queda sin ubicar y de dónde venía', /Novillos, sin ubicar/.test(a.texto()) && /nunca salió de A1/.test(a.texto()), a.texto());
  await a.apretar('Anular');
  c.igual('B1 queda como si no hubiera entrado', [como('P2')[0], donde()], ['sin_registro', null]);
  await (await tocar('P1', 'salida', 3)).apretar('Anular');
  c.igual('y ahora sí se anula la salida: vuelve a A1', [como('P1'), donde()], [['en_pastoreo', 10], 'P1']);

  poner(ev('entrada', 20), ev('salida', 15), ev('entrada', 5));
  await (a = await tocar('P1', 'salida', 15)).apretar('Anular');
  c.igual('si volvió a entrar a la misma, tampoco deja', [/entró a A1/.test(a.texto()), anuladas(), como('P1')], [true, 0, ['en_pastoreo', 5]]);

  poner(ev('entrada', 10), ev('salida', 2));
  a = await tocar('P1', 'entrada', 10);
  c.ok('al anular una entrada cerrada avisa que su salida queda suelta', a.texto().includes(`La salida del ${dmy(2)} se queda sin su entrada`), a.texto());
  await a.apretar('Anular');
  c.igual('la parcela queda sin registro', [a.hay, como('P1')[0]], [true, 'sin_registro']);
  await eventos.mover('R2', 'P1', hace(8)).catch(() => {});
  c.igual('con la entrada corregida, la salida vuelve a contar', como('P1'), ['en_descanso', 2]);

  poner(ev('entrada', 10), ev('salida', 3), ev('entrada', 3, 'P2'), ev('salida', 3, 'P2'));
  a = await (await tocar('P1', 'salida', 3)).apretar('Anular');
  c.igual('si entró y salió de la otra el mismo día, tampoco deja', [/entró a B1/.test(a.texto()), anuladas()], [true, 0]);
  poner(ev('entrada', 400), ev('entrada', 30, 'P2'), ev('salida', 30));
  a = await (await tocar('P1', 'salida', 30)).apretar('Anular');
  c.igual('ni si la otra entrada es del mismo día y se cargó antes', [/entró a B1/.test(a.texto()), anuladas()], [true, 0]);

  poner(ev('salida', 2));
  await (await tocar('P1', 'salida', 2)).apretar('Anular');
  c.igual('una salida suelta también se puede anular', anuladas(), 1);

  poner(ev('entrada', 400), ev('entrada', 30, 'P2'), ev('salida', 0));
  await (await tocar('P1', 'salida', 0)).apretar('Anular');
  c.igual('una salida posterior a la otra entrada se puede anular', [anuladas(), como('P1')], [1, ['en_pastoreo', 400]]);

  poner(ev('entrada', 10), ev('salida', 2));
  a = await tocar('P1', 'salida', 2);
  await eventos.anular(almacen.estado.eventos[1].id).catch(() => {});
  await a.apretar('Anular');
  c.igual('si otro la anuló mientras tanto, avisa y no la repite', [/ya estaba anulado/.test(a.texto()), anuladas()], [true, 1]);
}

console.log('\n— P-16 · corregir un lote cargado —');
{
  const { formLote } = await cargar('js/ui/formularios.js', IMITA);
  const { listaLotes = () => new Nodo('ul') } = await cargar('js/ui/vista-lista.js', IMITA);
  const { hectareas } = await cargar('js/geo/superficie.js');
  const geometria = { type: 'Polygon', coordinates: [[[-65.46, -33.68], [-65.45, -33.68], [-65.45, -33.675], [-65.46, -33.675], [-65.46, -33.68]]] };
  const dibujo = hectareas(geometria), comoTexto = n => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const LOTE = { id: 'L1', establecimiento_id: 'E1', nombre: 'Bajo', especie_id: 'festuca', nivel: 'mejorado', metodo: 'franja', geometria,
    superficie_ha: dibujo, superficie_manual: false, notas: 'salitroso', archivado: false, creado_en: '2025-03-01' };
  almacen.fijar({ catalogo: { ...almacen.estado.catalogo, especies: [{ id: 'festuca', nombre_comun: 'Festuca alta', orden: 1 }, { id: 'alfalfa', nombre_comun: 'Alfalfa', orden: 2 }] } });
  const abrirLote = (cambios = {}) => {
    almacen.fijar({ lotes: [{ ...LOTE, ...cambios }] });
    const fin = formLote(almacen.porId('lotes', 'L1')), d = document.body.hijos.at(-1);
    let listo = false; fin.then(() => { listo = true; });
    return { d, ver: n => d.querySelector(`[name="${n}"]`), poner(n, v) { this.ver(n).value = v; return this; },
      async guardar() { await [...d.todos()].find(n => /principal/.test(n.attrs.class)).oyentes.click(); await new Promise(r => setTimeout(r, 5)); return listo ? almacen.porId('lotes', 'L1') : 'sigue abierto'; } };
  };
  const sup = l => [Math.round(l.superficie_ha * 100) / 100, l.superficie_manual];

  let l = await abrirLote().guardar();
  c.igual('abrir y guardar no cambia nada', [l.id, l.nombre, l.especie_id, l.nivel, l.metodo, l.notas, l.creado_en, l.geometria === geometria || JSON.stringify(l.geometria) === JSON.stringify(geometria), sup(l)],
    ['L1', 'Bajo', 'festuca', 'mejorado', 'franja', 'salitroso', '2025-03-01', true, [Math.round(dibujo * 100) / 100, false]]);
  l = await abrirLote().poner('nombre', 'Bajo norte').poner('especie', 'alfalfa').poner('metodo', 'rotativo').guardar();
  c.igual('se corrigen nombre, especie y método', [l.nombre, l.especie_id, l.metodo, l.nivel], ['Bajo norte', 'alfalfa', 'rotativo', 'mejorado']);
  l = await abrirLote().poner('superficie', '48,6').guardar();
  c.igual('una superficie escrita queda como cargada a mano', sup(l), [48.6, true]);
  const malo = abrirLote({ superficie_ha: 486, superficie_manual: true });
  c.igual('una mal cargada se ve como está', malo.ver('superficie').value, '486,00');
  c.ok('y el formulario dice cuánto mide el dibujo', textos(malo.d).some(t => t.includes(`El dibujo mide ${comoTexto(dibujo)} ha`)), textos(malo.d).join(' | '));
  c.igual('al vaciarla vuelve a la del dibujo', sup(await malo.poner('superficie', '').guardar()), [Math.round(dibujo * 100) / 100, false]);
  c.igual('cambiar el nombre no toca la cargada a mano', sup(await abrirLote({ superficie_ha: 45, superficie_manual: true }).poner('nombre', 'Otro').guardar()), [45, true]);
  c.igual('una superficie de más de mil no se achica', sup(await abrirLote({ superficie_ha: 1250.5, superficie_manual: true }).guardar()), [1250.5, true]);
  for (const [t, n, v] of [['sin nombre', 'nombre', ''], ['con superficie cero', 'superficie', '0'], ['con letras en la superficie', 'superficie', 'cuarenta']]) {
    c.igual(`${t} no guarda`, [await abrirLote().poner(n, v).guardar(), almacen.porId('lotes', 'L1').nombre], ['sigue abierto', 'Bajo']);
  }

  almacen.fijar({ lotes: [{ ...LOTE }, { ...LOTE, id: 'L2', nombre: 'Alto', especie_id: null, metodo: 'continuo', superficie_ha: 45, superficie_manual: true }, { ...LOTE, id: 'L3', establecimiento_id: 'E2' }] });
  let tocadoL = null;
  const lista = listaLotes(x => { tocadoL = x.id; }), filas = lista.hijos.map(textos);
  c.igual('la lista muestra los del establecimiento, por nombre', filas.map(f => f[0]), ['Alto', 'Bajo']);
  c.igual('con superficie, especie y método', filas[0]?.slice(1), ['45,0 ha (cargada a mano)', 'Sin especie · Continuo']);
  c.igual('y sin aclarar nada si es la del dibujo', filas[1]?.at(-1), 'Festuca alta · Franja diaria');
  lista.hijos[1]?.oyentes.click();
  c.igual('tocarlo lo abre', tocadoL, 'L1');
  lista.hijos[0]?.oyentes.keydown({ key: 'Enter', preventDefault() {} });
  c.igual('con Enter también', tocadoL, 'L2');
  almacen.fijar({ lotes: [] });
  c.ok('sin lotes lo dice', textos(listaLotes(() => {})).some(t => t.includes('Todavía no hay lotes')));
}

c.terminar();
