// Qué lote se divide y con qué números.
import { loteParaDividir, estadoDeDivision, callejonesDelLote, ocupacionDeLaEpoca, pesoActual, hectareasDelLote,
         descansoObjetivo } from '../js/core/planificacion.js';
import { superficieForrajera } from '../js/geo/dividir.js';
import { hectareas } from '../js/geo/superficie.js';
import { demandaTropa } from '../js/core/forraje.js';
import { contador } from './apoyo.mjs';
const c = contador();

const lotes = [{ id: 'L1', metodo: 'franja' }, { id: 'L2', metodo: 'rotativo' }];
const parcelas = [{ id: 'P1', lote_id: 'L1' }, { id: 'P2', lote_id: 'L2' }];
const perdidas = [{ metodo: 'franja', pct: 10 }, { metodo: 'rotativo', pct: 15 }];

console.log('\n— H-01 · el lote de la parcela elegida —');
c.igual('con dos lotes, sale de la parcela', loteParaDividir({ parcelaId: 'P2', parcelas, lotes })?.id, 'L2');
c.igual('el elegido a mano manda', loteParaDividir({ loteId: 'L1', parcelaId: 'P2', parcelas, lotes })?.id, 'L1');
c.igual('con dos lotes y sin elegir, ninguno', loteParaDividir({ parcelas, lotes }), null);
c.igual('con uno solo, ese', loteParaDividir({ parcelas, lotes: [lotes[0]] })?.id, 'L1');
c.igual('un lote borrado no rompe', loteParaDividir({ loteId: 'X', parcelaId: 'X', parcelas, lotes }), null);

console.log('\n— H-03 · cada lote con sus números —');
const guardados = new Map();
guardados.set('L1', { ...estadoDeDivision(guardados, lotes[0], perdidas), produccion: '2200', remanente: '690' });
c.igual('el lote 1 conserva lo cargado', estadoDeDivision(guardados, lotes[0], perdidas).produccion, '2200');
c.igual('el lote 2 no hereda la producción', estadoDeDivision(guardados, lotes[1], perdidas).produccion, '');
c.igual('ni el remanente', estadoDeDivision(guardados, lotes[1], perdidas).remanente, '');
c.igual('pérdidas del 1: franja', estadoDeDivision(guardados, lotes[0], perdidas).perdidasPct, '10');
c.igual('pérdidas del 2: rotativo', estadoDeDivision(guardados, lotes[1], perdidas).perdidasPct, '15');
guardados.set('L2', { ...estadoDeDivision(guardados, lotes[1], perdidas), perdidasPct: '' });
c.igual('borrar las pérdidas no las repone solas', estadoDeDivision(guardados, lotes[1], perdidas).perdidasPct, '');
c.igual('sin catálogo quedan sin dato, no en cero', estadoDeDivision(new Map(), lotes[0], []).perdidasPct, null);

console.log('\n— P-04 · qué callejones se le miden a un lote —');
const trazo = { type: 'LineString', coordinates: [[0, 0], [1, 1]] };
const elementos = [
  { tipo: 'callejon', lote_id: 'L1', geometria: trazo, ancho_m: '8' },
  { tipo: 'callejon', lote_id: null, geometria: trazo },
  { tipo: 'callejon', lote_id: 'L2', geometria: trazo },
  { tipo: 'alambrado_fijo', lote_id: 'L1', geometria: trazo },
  { tipo: 'callejon', lote_id: 'L1', geometria: null },
];
c.igual('el propio y el general; no el de otro lote, ni un alambrado, ni uno sin dibujar',
  callejonesDelLote(elementos, lotes[0]).map(x => [x.anchoM, x.propio]), [[8, true], [6, false]]);
c.igual('sin callejones, ninguno', callejonesDelLote([], lotes[0]), []);

console.log('\n— P-03 · los días propuestos no vienen escritos —');
c.igual('un lote nuevo no trae días puestos', estadoDeDivision(new Map(), lotes[0], perdidas).diasObjetivo, null);
guardados.set('L1', { ...estadoDeDivision(guardados, lotes[0], perdidas), diasObjetivo: '2' });
c.igual('los que escribís quedan', estadoDeDivision(guardados, lotes[0], perdidas).diasObjetivo, '2');
const epocas = [{ epoca: 'primavera_verano', dias_sugeridos: 3, dias_aviso: 4 }, { epoca: 'otono_invierno', dias_sugeridos: 5, dias_aviso: 7 }];
c.igual('marzo 3, abril 5, septiembre 5, octubre 3',
  [2, 3, 8, 9].map(m => ocupacionDeLaEpoca(epocas, new Date(2026, m, 15)).sugerida), [3, 5, 5, 3]);

console.log('\n— P-07 · el peso de hoy, con la ganancia cargada —');
const novillos = { peso_promedio_kg: 300, peso_fecha: '2026-09-20', ganancia_kg_dia: 0.8, aplicar_ganancia: true };
const el19 = cambios => Math.round(pesoActual({ ...novillos, ...cambios }, '2026-12-19') * 100) / 100;
c.igual('300 kg a 0,8 kg/día, 90 días después: 372 kg', el19({}), 372);
c.igual('como lo manda la base, en texto, también', el19({ peso_promedio_kg: '300', ganancia_kg_dia: '0.80' }), 372);
c.igual('con la casilla destildada queda en 300', el19({ aplicar_ganancia: false }), 300);
c.igual('sin ganancia queda en 300', [el19({ ganancia_kg_dia: 0 }), el19({ ganancia_kg_dia: null })], [300, 300]);
c.igual('el día que se carga, 300', el19({ peso_fecha: '2026-12-19' }), 300);
c.igual('una fecha adelantada no le resta peso', el19({ peso_fecha: '2026-12-25' }), 300);
c.igual('si pierde peso, baja', el19({ ganancia_kg_dia: -0.2 }), 282);
const come = pesoKg => Math.round(demandaTropa({ cabezas: 100, pesoKg, consumoPctPv: 2.9 }));
c.igual('100 novillos: de 870 a 1.079 kg MS/día', [come(300), come(el19({}))], [870, 1079]);

console.log('\n— P-09 · la superficie cargada a mano manda —');
const m = 1 / (Math.PI / 180 * 6371008.8), cosLat = Math.cos(-33.68 * Math.PI / 180);
const en = (x, y) => [-65.46 + x * m / cosLat, -33.68 + y * m];
const dibujo = { type: 'Polygon', coordinates: [[en(0, 0), en(800, 0), en(800, 600), en(0, 600), en(0, 0)]] };
const loteDe = cambios => ({ geometria: dibujo, superficie_ha: 45, superficie_manual: true, ...cambios });
const ha = l => Math.round(hectareasDelLote(l, hectareas) * 100) / 100;
c.igual('dibujo de 48 ha con 45 a mano: 45', ha(loteDe({})), 45);
c.igual('como lo manda la base, en texto, también', ha(loteDe({ superficie_ha: '45.00' })), 45);
c.igual('sin cargar a mano manda el dibujo', ha(loteDe({ superficie_manual: false })), 48);
c.igual('si falta el dato o es cero, el dibujo', [ha(loteDe({ superficie_ha: null })), ha(loteDe({ superficie_ha: 0 }))], [48, 48]);
// Un callejón de 6 m que cruza los 800 m del lote ocupa 0,48 ha, medidas sobre el dibujo.
const conCallejon = (l, descontar = true) => {
  const s = superficieForrajera(l.geometria, [{ eje: [en(0, 300), en(800, 300)], anchoM: 6, propio: true }],
    () => hectareasDelLote(l, hectareas), { descontar });
  return [s.haCallejon, s.haEfectiva].map(v => Math.round(v * 100) / 100);
};
c.igual('el callejón se descuenta de las 45: quedan 44,52', conCallejon(loteDe({})), [0.48, 44.52]);
c.igual('sin descontarlo quedan las 45', conCallejon(loteDe({}), false), [0.48, 45]);

console.log('\n— P-11 · descanso que pide la especie, según el mes —');
// Las filas de descansos_objetivo en supabase/03-catalogo.sql.
const descansos = [['festuca', 3, 4, 35, 50], ['festuca', 5, 7, 50, 70], ['festuca', 8, 2, 25, 35], ['alfalfa', 1, 12, 15, 25],
  ['cebadilla', 1, 12, 21, 42], ['pasto_lloron', 10, 3, 30, 45], ['digitaria', 10, 4, 35, 42]]
  .map(([especie_id, mes_desde, mes_hasta, dias_min, dias_max]) => ({ especie_id, mes_desde, mes_hasta, dias_min, dias_max }));
const pide = (e, m) => { const d = descansoObjetivo(descansos, e, m); return d ? `${d.min}-${d.max}` : null; };
c.igual('festuca, los doce meses', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => pide('festuca', m)),
  ['25-35', '25-35', '35-50', '35-50', '50-70', '50-70', '50-70', '25-35', '25-35', '25-35', '25-35', '25-35']);
c.igual('alfalfa igual todo el año', [pide('alfalfa', 1), pide('alfalfa', 7), pide('alfalfa', 12)], ['15-25', '15-25', '15-25']);
c.igual('llorón: de octubre a marzo sí, en invierno sin dato',
  [9, 10, 12, 3, 4, 7].map(m => pide('pasto_lloron', m)), [null, '30-45', '30-45', '30-45', null, null]);
c.igual('mijo perenne no está en el catálogo: sin dato', pide('mijo_perenne', 12), null);
c.igual('un lote sin especie, sin dato', pide(null, 12), null);
c.igual('sin catálogo bajado, sin dato', descansoObjetivo(undefined, 'festuca', 12), null);

console.log('\n— P-16 · al corregir el método del lote cambian las pérdidas propuestas —');
{
  const { divisionParaGuardar = e => e } = await import('../js/core/planificacion.js');
  const g = new Map(), rotativo = { id: 'L9', metodo: 'rotativo' }, franja = { id: 'L9', metodo: 'franja' };
  const escribir = (lote, cambio) => g.set('L9', divisionParaGuardar({ ...estadoDeDivision(g, lote, perdidas), ...cambio }, lote, perdidas));
  escribir(rotativo, { produccion: '2200' });
  c.igual('con la producción escrita, sigue proponiendo 15', estadoDeDivision(g, rotativo, perdidas).perdidasPct, '15');
  c.igual('pasa a franja: propone 10, no deja el 15 viejo', estadoDeDivision(g, franja, perdidas).perdidasPct, '10');
  c.igual('y la producción escrita se conserva', estadoDeDivision(g, franja, perdidas).produccion, '2200');
  escribir(rotativo, { perdidasPct: '12' });
  c.igual('unas pérdidas escritas por vos no cambian con el método', estadoDeDivision(g, franja, perdidas).perdidasPct, '12');
  escribir(rotativo, { perdidasPct: '' });
  c.igual('ni se reponen si las borraste', estadoDeDivision(g, franja, perdidas).perdidasPct, '');
}

console.log('\n— con qué rodeo se calcula un lote —');
{
  const { rodeosParaLaCuenta } = await import('../js/core/planificacion.js');
  const categorias = [{ id: 'vaca', consumo_pct_pv: '2.7', peso_defecto_kg: 420, sumar_ternero: true, factor_ternero: '1.3' }, { id: 'novillo', consumo_pct_pv: 3 }];
  const V = { id: 'V', categoria_id: 'vaca', cabezas: 100 }, N = { id: 'N', categoria_id: 'novillo', cabezas: 50, peso_promedio_kg: 300 };
  const con = (presentes, elegidos, rodeos = [V, N]) => rodeosParaLaCuenta({ rodeos, presentes: new Set(presentes), elegidos, categorias, hoyISO: '2026-12-29' });
  c.igual('con hacienda adentro, manda la que está', con(['V'], ['N']).ids, ['V']);
  c.igual('y lo que no cargaste sale de su categoría', con(['V']).tropas, [{ cabezas: 100, pesoKg: 420, consumoPctPv: 2.7, sumarTernero: true, factorTernero: 1.3 }]);
  c.igual('vacío, vale el que elegiste', [con([], ['N']).adentro, con([], ['N']).ids], [false, ['N']]);
  c.igual('vacío y sin elegir, no elige solo aunque haya uno', [con([], undefined, [V]).tropas, con([], undefined, [V]).falta], [[], 'elegí con qué rodeo calcular']);
  c.igual('los que salieron juntos se siguen contando juntos', con([], ['V', 'N']).ids, ['V', 'N']);
  c.igual('uno archivado después de elegirlo ya no cuenta', con([], ['N'], [V, { ...N, archivado: true }]).ids, []);
  c.igual('si se corrige el rodeo, cambia la cuenta', con([], ['N'], [{ ...N, cabezas: 80 }]).tropas[0].cabezas, 80);
  const vacio = { ...N, cabezas: 0 };
  c.igual('sin cabezas no sirve para calcular', con([], ['N'], [V, vacio]).opciones.map(o => o.sirve), [true, false]);
  c.ok('si está adentro y le faltan datos, dice eso', /le faltan cabezas o peso/.test(con(['N'], [], [V, vacio]).falta));
  c.ok('sin rodeos cargados, dice eso', /no hay un rodeo cargado/.test(con([], [], []).falta));
}

c.terminar();
