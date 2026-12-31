// Diseño de la división sobre el mapa: orientación, abanico, qué se guarda.
import { cargar, leer, contador, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
import { dividirLote, haCallejonEn, superficieForrajera, situarEnLote, enPedazos, aGrados, aPlano, area, normalizar } from '../js/geo/dividir.js';
import { hectareas } from '../js/geo/superficie.js';
import { ocupaciones, estadoParcela, emparentadas } from '../js/core/derivar.js';
import {
  disenoInicial, cantidadValida, nombreRumbo, cuentaDelDiseno, cuentaPorParcela, repartirSuperficies, ajustarSuperficies, parcelasVigentes, conHacienda, filasDeLaDivision,
  asientoDeDivision, divisionesAnteriores, pastoreoPosterior, filasParaRecuperar, nombresCortos,
  sinSubparcelas, disenoDeSubparcelas, terrenoADividir,
} from '../js/core/diseno.js';
const c = contador();

const O = [-65.46, -33.68];
const G = aGrados(O), M = aPlano(O);
const lote = pts => ({ type: 'Polygon', coordinates: [[...pts, pts[0]].map(G)] });
const IRREGULAR = lote([[0,80],[420,0],[900,60],[1080,330],[860,560],[560,500],[330,640],[60,470]]);
const RECT = lote([[0,0],[1000,0],[1000,400],[0,400]]);
const U = lote([[0,0],[900,0],[900,600],[600,600],[600,200],[300,200],[300,600],[0,600]]);
const plano = g => normalizar(g.coordinates[0].map(M));
const iguales = (r, geo, n) => r.parcelas.length === n &&
  r.parcelas.every(p => Math.abs(area(plano(p)) * n / area(plano(geo)) - 1) < 1e-4);
const lados = g => { const p = plano(g); return p.map((a, i) => { const b = p[(i + 1) % p.length];
  return { rumbo: ((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI) % 180 + 180) % 180,
           largo: Math.hypot(b[0] - a[0], b[1] - a[1]) }; }); };
const hayLadoAl = (g, rumbo) => lados(g).some(l => l.largo > 5 &&
  Math.min(Math.abs(l.rumbo - rumbo), 180 - Math.abs(l.rumbo - rumbo)) < 0.01);

console.log('\n— franjas con la orientación que se elija —');
{
  c.igual('sin elegir, un lote acostado se corta con alambrados norte-sur', Math.round(dividirLote(RECT, 4).rumbo) % 180, 0);
  for (const rumbo of [0, 35, 90, 145]) {
    const r = dividirLote(IRREGULAR, 6, { rumbo });
    c.ok(`a ${rumbo}°: seis parcelas iguales`, iguales(r, IRREGULAR, 6));
    c.ok(`a ${rumbo}°: los alambrados corren a ${rumbo}°`, r.parcelas.every(p => hayLadoAl(p, rumbo)));
    c.ok(`a ${rumbo}°: devuelve el rumbo usado`, Math.abs(((r.rumbo - rumbo) % 180 + 180) % 180) < 1e-6 || Math.abs(((r.rumbo - rumbo) % 180 + 180) % 180 - 180) < 1e-6, r.rumbo);
  }
  c.igual('nombres de los rumbos', [0, 44, 90, 135, 179].map(nombreRumbo), ['N-S', 'NE-SO', 'E-O', 'NO-SE', 'N-S']);
}

console.log('\n— abanico desde la aguada —');
{
  const en = (geo, xy, n, giro = 0) => dividirLote(geo, n, { aguada: G(xy), reparto: 'abanico', giro });
  const toca = (p, xy) => situarEnLote(p, G(xy)).metros < 0.05;
  for (const [nombre, geo, xy] of [['en el medio', IRREGULAR, [500, 280]], ['pegada al alambrado, adentro', RECT, [500, 3]],
    ['justo sobre el alambrado', RECT, [500, 0]], ['en un esquinero', RECT, [0, 0]]]) {
    for (const n of [2, 3, 6]) {
      const r = en(geo, xy, n);
      c.ok(`${nombre}, ${n} parcelas: iguales, enteras y todas tocan el agua`,
        iguales(r, geo, n) && !r.enPedazos.length && r.parcelas.every(p => toca(p, xy)));
    }
  }
  for (const n of [2, 3, 6]) {
    const r = en(RECT, [500, -20], n);
    c.ok(`afuera, a 20 m, ${n} parcelas: iguales y enteras`, iguales(r, RECT, n) && !r.enPedazos.length);
  }
  const [a, b] = [en(IRREGULAR, [500, 280], 5), en(IRREGULAR, [500, 280], 5, 40)];
  c.ok('girarlo mueve los límites y siguen iguales', iguales(b, IRREGULAR, 5) &&
    JSON.stringify(a.parcelas) !== JSON.stringify(b.parcelas));
  c.ok('en el hueco de un lote en U, se abre hacia el lote', iguales(en(U, [450, 210], 4), U, 4));
  c.lanza('si queda encerrada entre dos puntas, lo dice', () => en(U, [310, 400], 4), /no se puede repartir en abanico/);
  c.igual('la forma sugerida no cambia por elegir otra', dividirLote(RECT, 4, { aguada: G([500, 200]), reparto: 'franjas' }).sugerido, 'abanico');
}

console.log('\n— dónde está la aguada —');
{
  const d = (xy) => { const r = situarEnLote(RECT, G(xy)); return [r.adentro, Math.round(r.metros)]; };
  c.igual('adentro, a 100 m del alambrado', d([500, 100]), [true, 100]);
  c.igual('afuera, a 30 m', d([500, -30]), [false, 30]);
}

console.log('\n— parcelas en pedazos —');
{
  c.igual('lote en U cortado de este a oeste: solo la de las dos puntas', dividirLote(U, 3, { rumbo: 90 }).enPedazos, [0]);
  c.igual('el irregular no tiene ninguna', dividirLote(IRREGULAR, 6).enPedazos, []);
  c.ok('un cuadrado está entero', !enPedazos([[0,0],[10,0],[10,10],[0,10]]));
}

console.log('\n— superficies distintas: el corte —');
{
  const total = hectareas(IRREGULAR), pedidas = [4, 6, 8, 10, 12, total - 40];
  const mide = r => r.parcelas.map(p => hectareas(p));
  const clava = (r, ped) => r.parcelas.length === ped.length && mide(r).every((h, i) => Math.abs(h - ped[i]) < 0.005);
  for (const rumbo of [null, 35, 90]) {
    const r = dividirLote(IRREGULAR, 6, { rumbo, proporciones: pedidas });
    c.ok(`franjas ${rumbo === null ? 'a lo ancho' : `a ${rumbo}°`}: cada una mide lo pedido`, clava(r, pedidas), mide(r));
  }
  for (const [nombre, xy] of [['en el medio', [500, 280]], ['afuera, a 30 m', [500, -60]]]) {
    const r = dividirLote(IRREGULAR, 6, { aguada: G(xy), reparto: 'abanico', proporciones: pedidas });
    c.ok(`abanico, aguada ${nombre}: cada una mide lo pedido`, clava(r, pedidas), mide(r));
  }
  const grande = [total - 6, 2, 4];
  c.ok('abanico con una que ocupa casi todo', clava(dividirLote(IRREGULAR, 3, { aguada: G([500, 280]), reparto: 'abanico', proporciones: grande }), grande));
  c.igual('proporciones iguales dan lo mismo que sin ellas', dividirLote(IRREGULAR, 4, { proporciones: [3, 3, 3, 3] }).parcelas, dividirLote(IRREGULAR, 4).parcelas);
  c.lanza('una en cero avisa', () => dividirLote(IRREGULAR, 3, { proporciones: [1, 0, 2] }), /mayor que cero/);
  c.lanza('si no hay una por parcela avisa', () => dividirLote(IRREGULAR, 3, { proporciones: [1, 2] }), /mayor que cero/);
  // La 1 tiene que quedar en la misma punta al tocar la orientación.
  for (const [nombre, geo] of [['irregular', IRREGULAR], ['acostado', RECT]]) {
    const auto = dividirLote(geo, 3, { proporciones: [1, 2, 3] });
    const a_mano = dividirLote(geo, 3, { proporciones: [1, 2, 3], rumbo: auto.rumbo });
    c.ok(`${nombre}: tocar la orientación no cambia la punta donde empieza`, mide(auto).every((h, i) => Math.abs(h - mide(a_mano)[i]) < 0.001)
      && Math.abs(auto.parcelas[0].coordinates[0][0][0] - a_mano.parcelas[0].coordinates[0][0][0]) < 1e-6);
  }
}

console.log('\n— superficies distintas: lo que se escribe —');
{
  const r = (t, ha = 48) => repartirSuperficies(t, ha);
  c.igual('en blanco, todas iguales', r(['', '', '', '']).ha, [12, 12, 12, 12]);
  c.igual('las que quedan en blanco se reparten lo que sobra', r(['10', '', '5,5', '']).ha, [10, 16.25, 5.5, 16.25]);
  c.igual('y dice cuánto', [r(['10', '', '5,5', '']).escrito, r(['10', '', '5,5', '']).queda, r(['10', '', '5,5', '']).libres], [15.5, 32.5, 2]);
  c.igual('todas escritas y cierran', r(['20', '28']).ha, [20, 28]);
  c.ok('un resto de redondeo no molesta', !!r(['16,27', '16,27', '16,27'], 48.8137).ha);
  c.ok('si faltan, dice cuántas', /faltan 3,00 ha/.test(r(['20', '25']).error), r(['20', '25']).error);
  c.ok('si sobran, dice cuántas', /sobran 2,00 ha/.test(r(['20', '30']).error), r(['20', '30']).error);
  c.ok('si no queda para las en blanco, lo dice', /no queda superficie/.test(r(['20', '28', '']).error));
  for (const mal of ['0', '-3', 'abc']) c.ok(`"${mal}" avisa en qué parcela`, /parcela 2 /.test(r(['', mal, '']).error), r(['', mal, '']).error);
  c.igual('al sumar parcelas no se pierde lo escrito', ajustarSuperficies(['4', '', '6'], 5), ['4', '', '6', '', '']);
  c.igual('al sacar, se va la última', ajustarSuperficies(['4', '', '6'], 2), ['4', '']);
  c.igual('con la cantidad a medio escribir, no se toca', ajustarSuperficies(['4', '5'], null), ['4', '5']);
}

console.log('\n— superficies distintas: los días —');
{
  const estado = { produccion: '3200', remanente: '1200', perdidasPct: '15' };
  const tropas = [{ cabezas: 280, pesoKg: 430, consumoPctPv: 2.7, sumarTernero: true }];
  const con = (haForraje, e = {}, t = tropas) => cuentaPorParcela({ estado: { ...estado, ...e }, haForraje, tropas: t, ocupacion: { sugerida: 3, aviso: 4 } });
  // 1.700 kg MS/ha contra 3.868,5 por día: 0,4394 días por hectárea.
  const r = con([4, 8, 12]);
  c.igual('cada una según su superficie', r.filas.map(f => f.dias.toFixed(2)), ['1.76', '3.52', '5.27']);
  c.igual('con el veredicto del catálogo', r.filas.map(f => f.veredicto), ['ok', 'limite', 'excede']);
  c.igual('descansa mientras se recorren las otras', r.filas.map(f => f.descanso.toFixed(2)), ['8.79', '7.03', '5.27']);
  const iguales8 = con(Array(8).fill(48.12 / 8)), fija = cuentaDelDiseno({ estado, haEfectiva: 48.12, tropas, ocupacion: { sugerida: 3, aviso: 4 }, n: 8 });
  c.ok('con todas iguales da lo mismo que División', Math.abs(iguales8.filas[0].dias - fija.diasOcupacion) < 1e-9 && Math.abs(iguales8.filas[0].descanso - fija.descanso) < 1e-9);
  c.ok('sin forraje o sin rodeo no inventa', /forraje/.test(con([4], { produccion: '' }).falta) && /rodeo/.test(con([4], {}, []).falta));

  // Un callejón oeste-este por el medio del lote: a cada parcela, lo suyo.
  const cal = [{ eje: [[0, 200], [1000, 200]].map(G), anchoM: 10 }];
  const parcelas = dividirLote(RECT, 3, { proporciones: [1, 2, 7] }).parcelas;
  const ha = parcelas.map(p => haCallejonEn(p, cal));
  c.igual('a cada parcela se le descuenta el callejón que la cruza', ha.map(x => x.toFixed(2)), ['0.10', '0.20', '0.70']);
  const sup = superficieForrajera(RECT, cal, hectareas);
  c.ok('y suma lo que descuenta el lote', Math.abs(ha.reduce((t, x) => t + x, 0) - sup.haCallejon) < 1e-3);
  c.igual('si corre por otra parcela, no le descuenta', haCallejonEn(parcelas[0], [{ eje: [[500, 0], [500, 400]].map(G), anchoM: 10 }]), 0);
}

console.log('\n— cuántas parcelas —');
c.igual('lo que se acepta', ['2', '6', '100', ' 8 '].map(cantidadValida), [2, 6, 100, 8]);
c.igual('lo que no', ['', '1', '0', '2,5', 'abc', '101', '-4'].map(cantidadValida), Array(7).fill(null));

console.log('\n— los días salen de División —');
{
  const estado = { produccion: '3200', remanente: '1200', perdidasPct: '15' };
  const tropas = [{ cabezas: 280, pesoKg: 430, consumoPctPv: 2.7, sumarTernero: true }];
  const con = (cambios = {}, t = tropas) => cuentaDelDiseno({ estado: { ...estado, ...cambios },
    haEfectiva: 48.12, tropas: t, ocupacion: { sugerida: 3, aviso: 4 }, n: 8 });
  // 48,12 / 8 x 1.700 / 3.868,5 = 2,64 días
  c.igual('con todo cargado', [con().diasOcupacion.toFixed(2), con().veredicto], ['2.64', 'ok']);
  c.ok('sin forraje no inventa', /forraje/.test(con({ produccion: '' }).falta));
  c.ok('sin rodeo no inventa', /rodeo/.test(con({}, []).falta));
  c.igual('y dice el motivo que corresponde', cuentaDelDiseno({ estado: { produccion: '3200', remanente: '1200', perdidasPct: '15' }, haEfectiva: 48, tropas: [], faltaRodeo: 'elegí con qué rodeo calcular', n: 4 }).falta, 'elegí con qué rodeo calcular');
  c.ok('sin pasto lo dice', /remanente/.test(con({ produccion: '1200' }).falta));
}

console.log('\n— qué se guarda —');
{
  const L = { id: 'L', nombre: 'La Loma', establecimiento_id: 'E' };
  const vieja = { id: 'v1', lote_id: 'L', nombre: 'Vieja', activa: true, superficie_ha: 20, notas: 'x' };
  const todas = [vieja, { id: 'v2', lote_id: 'L', activa: false }, { id: 'o', lote_id: 'OTRO', activa: true }];
  const viejas = parcelasVigentes(todas, 'L');
  c.igual('reemplaza solo las vigentes de ese lote', viejas.map(p => p.id), ['v1']);
  let k = 0;
  const armar = prefijo => filasDeLaDivision({ lote: L, parcelas: dividirLote(IRREGULAR, 6).parcelas, prefijo, viejas,
    medirHa: hectareas, nuevoId: () => 'n' + ++k, usuarioId: 'u' });
  const { nuevas, archivadas } = armar(disenoInicial(L, 6).prefijo);
  c.igual('nombres numerados', nuevas.map(p => p.nombre).join(), 'La Loma 1,La Loma 2,La Loma 3,La Loma 4,La Loma 5,La Loma 6');
  c.ok('cada una con su dibujo, su lote y su superficie', nuevas.every((p, i) => p.geometria.type === 'Polygon' && p.lote_id === 'L'
    && p.establecimiento_id === 'E' && p.activa && p.orden === i + 1 && !p.superficie_manual && Math.abs(p.superficie_ha - 8.13) < 0.01));
  c.ok('suman el lote', Math.abs(nuevas.reduce((t, p) => t + p.superficie_ha, 0) - hectareas(IRREGULAR)) < 0.01);
  c.igual('ids distintos', new Set(nuevas.map(p => p.id)).size, 6);
  c.igual('la vieja se archiva con su mismo id y sus datos', archivadas, [{ ...vieja, activa: false, actualizado_por: 'u' }]);
  c.igual('sin nombre usa el del lote', armar('  ').nuevas[0].nombre, 'La Loma 1');
  const ev = (id, tipo, fecha) => ({ id, tipo, fecha, parcela_id: 'v1', rodeo_id: 'R', creado_en: fecha });
  c.igual('con hacienda adentro, traba', conHacienda(viejas, ocupaciones([ev('1', 'entrada', '2026-12-01')])).map(p => p.id), ['v1']);
  c.igual('con la salida registrada, no', conHacienda(viejas, ocupaciones([ev('1', 'entrada', '2026-12-01'), ev('2', 'salida', '2026-12-05')])), []);
}

console.log('\n— volver a una división anterior —');
{
  const lote = { id: 'L', nombre: 'La Loma', establecimiento_id: 'E' };
  const P = (id, activa, extra = {}) => ({ id, lote_id: 'L', nombre: id, orden: Number(id.slice(1)), activa, notas: 'nota de ' + id, ...extra });
  // Base de juguete: aplica cada cambio como lo hace la app y deja el asiento.
  let parcelas = [P('A1', true), P('A2', true), P('X1', false, { lote_id: 'otro' })], eventos = [], reloj = 0;
  const aplicar = ({ nuevas, archivadas }) => {
    const hora = `2026-12-${String(10 + ++reloj).padStart(2, '0')}T12:00:00.000Z`;
    eventos.push({ id: 'e' + reloj, fecha: hora.slice(0, 10), creado_en: hora, ...asientoDeDivision({ lote, nuevas, archivadas }) });
    const m = new Map(parcelas.map(p => [p.id, p]));
    for (const p of [...archivadas, ...nuevas]) m.set(p.id, p);
    parcelas = [...m.values()];
  };
  const activas = () => parcelasVigentes(parcelas, 'L');
  const dividir = ids => aplicar({ nuevas: ids.map(i => P(i, true)), archivadas: activas().map(p => ({ ...p, activa: false })) });
  const ver = () => divisionesAnteriores({ parcelas, eventos, loteId: 'L' }).map(a => a.parcelas.map(p => p.id).join('+'));
  c.igual('sin divisiones viejas, ninguna', ver(), []);
  dividir(['B1', 'B2', 'B3']); dividir(['C1']);
  c.igual('una por cada división, la más reciente primero', ver(), ['B1+B2+B3', 'A1+A2']);
  c.igual('con la fecha hasta la que se usó', divisionesAnteriores({ parcelas, eventos, loteId: 'L' }).map(a => [a.fecha, a.segura]), [['2026-12-12', true], ['2026-12-11', true]]);
  const A = divisionesAnteriores({ parcelas, eventos, loteId: 'L' })[1];
  const filas = filasParaRecuperar({ anterior: A, viejas: activas(), usuarioId: 'u' });
  c.igual('vuelven con su mismo id y sus datos', filas.nuevas[0], { ...P('A1', true), actualizado_por: 'u' });
  aplicar(filas);
  c.igual('recuperar A deja activa solo A', activas().map(p => p.id), ['A1', 'A2']);
  c.igual('y ahora se puede volver a C o a B', ver(), ['C1', 'B1+B2+B3']);
  dividir(['D1', 'D2']);
  c.igual('una archivada dos veces figura una sola vez', ver(), ['A1+A2', 'C1', 'B1+B2+B3']);
  c.igual('las de otro lote no se mezclan', divisionesAnteriores({ parcelas, eventos, loteId: 'otro' }).map(a => a.parcelas.length), [1]);
  const as = asientoDeDivision({ lote, nuevas: [P('B1', true)], archivadas: [P('A1', false), P('A2', false)] });
  c.igual('el asiento es una nota y no mueve hacienda', [as.tipo, ocupaciones([{ id: 'z', fecha: '2026-12-10', ...as }]).length], ['nota', 0]);

  c.igual('en el mapa, sin lo que repiten todas', nombresCortos(['Lote 1 1', 'Lote 1 2', 'Lote 1 10']), ['1', '2', '10']);
  c.igual('las que no repiten quedan enteras', [nombresCortos(['A1', 'A2']), nombresCortos(['La Loma 1']), nombresCortos(['Bajo', 'Bajo chico'])], [['A1', 'A2'], ['La Loma 1'], ['Bajo', 'Bajo chico']]);

  // Archivadas antes de que existiera el asiento.
  const h = (id, hora) => P(id, false, { actualizado_en: hora });
  const sin = divisionesAnteriores({ eventos: [], loteId: 'L', parcelas: [h('A10', '2026-11-01T15:00:02Z'), h('A2', '2026-11-01T15:00:01Z'), h('B1', '2026-11-20T15:00:00Z')] });
  c.igual('sin asiento se juntan por la hora, y se avisa', sin.map(a => [a.parcelas.map(p => p.id).join('+'), a.segura, a.fecha]), [['B1', false, '2026-11-20'], ['A2+A10', false, '2026-11-01']]);

  const oc = (parcela_id, desde, hasta) => ({ parcela_id, rodeo_id: 'R', desde, hasta });
  const post = lista => pastoreoPosterior({ anterior: { parcelas: [P('A1', false)], fecha: '2026-12-10' }, parcelas: [P('A1', false), P('B1', true)], ocupaciones: lista, loteId: 'L' });
  c.igual('sin pastoreo posterior no avisa', post([oc('A1', '2026-12-01', '2026-12-08')]), null);
  c.igual('uno anterior con otras parcelas, tampoco', post([oc('B1', '2026-11-01', '2026-11-05')]), null);
  c.igual('si se pastoreó con otra división, dice hasta cuándo', post([oc('B1', '2026-12-12', '2026-12-15'), oc('B1', '2026-12-18', '2026-12-20')]), { hasta: '2026-12-20' });
  c.igual('si todavía hay hacienda, también', post([oc('B1', '2026-12-12', null)]), { hasta: null });
}

console.log('\n— subparcelas —');
{
  const L = { id: 'L', nombre: 'La Loma', establecimiento_id: 'E', geometria: IRREGULAR, superficie_manual: true, superficie_ha: 99 };
  const M1 = { id: 'M1', nombre: 'La Loma 1', lote_id: 'L', establecimiento_id: 'E', geometria: RECT, superficie_ha: 40, superficie_manual: false, orden: 1, activa: true };
  const M2 = { ...M1, id: 'M2', nombre: 'La Loma 2', orden: 2 };
  const d = disenoDeSubparcelas(L, M1, 0);
  c.igual('arranca con 2, sobre la parcela y con su nombre', [d.n, d.loteId, d.madreId, d.prefijo], ['2', 'L', 'M1', 'La Loma 1']);
  c.igual('si ya tenía, con las que tenía', disenoDeSubparcelas(L, M1, 5).n, '5');
  const t = terrenoADividir(L, M1);
  c.igual('se divide la parcela, con los números del lote', [t.id, t.nombre, t.geometria === RECT, t.superficie_manual, t.superficie_ha], ['L', 'La Loma 1', true, false, 40]);
  c.ok('sin parcela, se divide el lote', terrenoADividir(L) === L);

  let cuenta = 0, bd = [M1, M2], reloj = 0, eventos = [];
  const nuevoId = () => 's' + ++cuenta;
  const vig = madreId => parcelasVigentes(bd, 'L', madreId);
  const aplicar = ({ nuevas, archivadas }, madre = null) => {
    if (archivadas.length) eventos.push({ id: 'e' + ++reloj, fecha: `2026-12-${10 + reloj}`, creado_en: `2026-12-${10 + reloj}T12:00:00Z`, ...asientoDeDivision({ lote: L, madre, nuevas, archivadas }) });
    const m = new Map(bd.map(p => [p.id, p]));
    for (const p of [...archivadas, ...nuevas]) m.set(p.id, { ...m.get(p.id), ...p });
    bd = [...m.values()];
  };
  const sub = (madre, n) => { const f = filasDeLaDivision({ lote: L, madre, parcelas: dividirLote(madre.geometria, n).parcelas, prefijo: madre.nombre,
    viejas: vig(madre.id), medirHa: hectareas, nuevoId }); aplicar(f, madre); return f; };
  const activas = () => vig().map(p => p.id).sort().join();
  const antes = (madreId = null) => divisionesAnteriores({ parcelas: bd, eventos, loteId: 'L', madreId }).map(a => a.parcelas.map(p => p.id).join('+'));

  const f = sub(M1, 4);
  c.igual('se llaman como la parcela, con punto', f.nuevas.map(p => p.nombre), ['La Loma 1.1', 'La Loma 1.2', 'La Loma 1.3', 'La Loma 1.4']);
  c.igual('quedan atadas a su parcela y a su lote', [f.nuevas[0].parcela_madre_id, f.nuevas[0].lote_id], ['M1', 'L']);
  c.ok('suman lo que mide la parcela', Math.abs(f.nuevas.reduce((s, p) => s + p.superficie_ha, 0) - hectareas(RECT)) < 1e-6);
  c.igual('la parcela sigue activa, y la otra no se toca', activas(), 'M1,M2,s1,s2,s3,s4');
  c.ok('una división común no manda la columna nueva a la base', !('parcela_madre_id' in filasDeLaDivision({ lote: L, parcelas: [RECT], prefijo: '', viejas: [], medirHa: hectareas, nuevoId: () => 'x' }).nuevas[0]));
  c.igual('las del lote se cuentan sin las subparcelas', sinSubparcelas(vig()).map(p => p.id), ['M1', 'M2']);

  sub(M1, 2);
  c.igual('cambiar la subdivisión archiva solo las subparcelas viejas', activas(), 'M1,M2,s5,s6');
  c.igual('y se puede volver a la anterior', antes('M1'), ['s1+s2+s3+s4']);
  c.igual('no aparece entre las divisiones del lote', antes(), []);
  c.igual('ni entre las de otra parcela', antes('M2'), []);
  c.ok('el asiento lo dice', eventos.at(-1).nota === 'La Loma 1: pasó de 4 a 2 subparcelas');
  aplicar({ nuevas: [], archivadas: vig('M1').map(p => ({ ...p, activa: false })) }, M1);
  c.igual('quitarlas deja la parcela entera', activas(), 'M1,M2');
  c.igual('con las dos subdivisiones para recuperar', [antes('M1'), eventos.at(-1).nota], [['s5+s6', 's1+s2+s3+s4'], 'La Loma 1: se quitaron sus 2 subparcelas']);
  aplicar(filasParaRecuperar({ anterior: divisionesAnteriores({ parcelas: bd, eventos, loteId: 'L', madreId: 'M1' })[0], viejas: vig('M1') }), M1);
  c.igual('recuperada', activas(), 'M1,M2,s5,s6');

  // Se divide el lote de nuevo: se va todo, y vuelve todo.
  const N = { ...M1, id: 'N', nombre: 'Nueva' };
  aplicar({ nuevas: [N], archivadas: vig().map(p => ({ ...p, activa: false })) });
  c.igual('dividir el lote archiva parcelas y subparcelas', activas(), 'N');
  c.ok('pero cuenta las parcelas', eventos.at(-1).nota === 'La Loma: pasó de 2 a 1 parcelas');
  const vieja = divisionesAnteriores({ parcelas: bd, eventos, loteId: 'L' });
  c.igual('la división anterior trae aparte las subparcelas en uso', vieja.map(a => [a.parcelas.map(p => p.id), a.subparcelas.map(p => p.id)]), [[['M1', 'M2'], ['s5', 's6']]]);
  aplicar(filasParaRecuperar({ anterior: vieja[0], viejas: vig() }));
  c.igual('al recuperarla vuelven las dos cosas', activas(), 'M1,M2,s5,s6');
  c.igual('y la subdivisión más vieja sigue disponible', antes('M1'), ['s1+s2+s3+s4']);

  const E = [{ id: 'a', tipo: 'entrada', fecha: '2026-12-01', parcela_id: 's5', rodeo_id: 'R' }, { id: 'b', tipo: 'salida', fecha: '2026-12-04', parcela_id: 's5', rodeo_id: 'R' }];
  sub(M1, 3);
  const nueva = vig('M1')[0].id;
  c.igual('las nuevas arrancan con la última salida de la parcela', estadoParcela(E, nueva, '2026-12-29', emparentadas(bd, nueva)).ultima_salida, '2026-12-04');
}

console.log('\n— el mapa —');
{
  ponerEnLinea(true); ponerAlmacenLocal();
  const IMITA = { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE };
  const { almacen } = await cargar('js/core/almacen.js', IMITA);
  const { Mapa } = await cargar('js/geo/mapa.js', IMITA);
  let carteles = [], encuadre = null;
  const capa = () => { const x = { addTo: () => x, on: () => x, clearLayers() {}, bringToBack() {},
    bindTooltip: t => { carteles.push(t); return x; } }; return x; };
  const L = { map: () => ({ getZoom: () => 15, removeLayer() {}, getSize: () => ({ x: 800, y: 600 }),
    fitBounds: b => { encuadre = b; } }), control: { zoom: capa }, tileLayer: capa,
    layerGroup: capa, geoJSON: capa, marker: capa, divIcon: o => o };
  const LEJOS = lote([[3000,0],[3400,0],[3400,400],[3000,400]]);
  almacen.fijar({ activo: 'E', lotes: [{ id: 'L', geometria: IRREGULAR }], parcelas: [
    { id: 'p1', lote_id: 'L', nombre: 'Vieja', geometria: IRREGULAR, activa: true },
    { id: 'p2', lote_id: 'X', nombre: 'Vecina', geometria: RECT, activa: true },
    { id: 'p3', lote_id: 'X', nombre: 'Archivada', geometria: LEJOS, activa: false }] });
  const m = new Mapa(L, null);
  m.mostrarDiseno('L', dividirLote(IRREGULAR, 3).parcelas);
  c.igual('muestra las propuestas numeradas y esconde las del lote', carteles, ['Vecina', '1', '2', '3']);
  carteles = []; m.mostrarDiseno('L', [RECT], ['<b>A1</b>']);
  c.igual('una división anterior se ve con sus nombres', carteles, ['&lt;b&gt;A1&lt;/b&gt;']);
  carteles = []; m.dibujarParcelas();
  c.igual('un dato que llega de otro equipo no las trae de vuelta', carteles, ['Vecina']);
  carteles = []; m.mostrarDiseno(null);
  c.igual('al terminar vuelven', carteles, ['Vieja', 'Vecina']);
  c.igual('"Estoy acá" no encuentra una archivada', m.parcelaEnPunto(G([3200, 200])), null);
  almacen.fijar({ parcelas: [{ id: 'p1', lote_id: 'L', nombre: 'Uno', geometria: IRREGULAR, activa: true },
    { id: 'p2', lote_id: 'L', nombre: 'Dos', geometria: LEJOS, activa: true },
    ...dividirLote(LEJOS, 2).parcelas.map((geometria, i) => ({ id: 's' + i, lote_id: 'L', parcela_madre_id: 'p2', nombre: `Dos.${i + 1}`, geometria, activa: true }))] });
  carteles = []; m.dibujarParcelas();
  c.igual('una parcela subdividida se ve por sus subparcelas', carteles, ['Uno', 'Dos.1', 'Dos.2']);
  c.ok('"Estoy acá" da la subparcela', /^Dos\./.test(m.parcelaEnPunto(G([3050, 200]))?.nombre ?? ''));
  carteles = []; m.mostrarDiseno('L', dividirLote(LEJOS, 3).parcelas, null, 'p2');
  c.igual('al diseñarlas se siguen viendo las otras parcelas del lote', carteles, ['Uno', '1', '2', '3']);
  carteles = []; m.mostrarDiseno(null);
  c.igual('y al terminar vuelve todo', carteles, ['Uno', 'Dos.1', 'Dos.2']);
  {
    const tocables = [], puntos = [], tocados = [];
    L.geoJSON = (g, o) => { const x = { addTo: () => x, bindTooltip: () => x, on: (e, f) => { tocables.push(f); return x; } }; return x; };
    L.circleMarker = (p, o) => { puntos.push([p.map(v => +v.toFixed(1)).join(), o.radius]); return { addTo() {} }; };
    m.mostrarCerco([{ id: 'x', elegido: true, lineas: [{}] }, { id: 'y', elegido: false, lineas: [{}, {}] }],
      [{ tipo: 'varilla', punto: [-65.4, -33.6] }, { tipo: 'poste', punto: [-65.5, -33.7] }], id => tocados.push(id));
    tocables.forEach(f => f());
    c.igual('el cerco se puede tocar, también el que no está marcado', tocados, ['x', 'y', 'y']);
    c.ok('varillas y postes van en su lugar, el poste más grande', puntos[0][0] === '-33.6,-65.4' && puntos[1][1] > puntos[0][1]);
  }
  m.encuadrar(RECT);
  c.ok('se puede encuadrar un solo lote', encuadre && Math.abs(encuadre[1][1] - G([1000, 0])[0]) < 1e-9);
  const css = await leer('css/componentes.css');
  const alto = /\.cuerpo\.disenando aside\.panel \{ height: (\d+)dvh/.exec(css)?.[1];
  c.ok('en el celular el mapa termina donde empieza el panel de diseño',
    !!alto && css.includes(`.cuerpo.disenando .envoltorio-mapa { margin-bottom: calc(${alto}dvh - 16px); }`));
}

c.terminar();
