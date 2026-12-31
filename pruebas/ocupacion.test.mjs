// Aviso de ocupación de la ficha de parcela: sale del catálogo y va por época.
// Motivo: la ficha avisaba pasado 1 día en franja y 4 en el resto, todo el año,
// y División usaba otros números para el mismo lote (P-02, H-09).
import { cargar, contador, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
const c = contador();
ponerEnLinea(false); ponerAlmacenLocal();
const IMITA = { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE };

// Reloj fijo: la época y los días de ocupación dependen de la fecha de hoy.
const Reloj = Date;
let ahora = new Reloj(2026, 0, 15, 12);
globalThis.Date = class extends Reloj {
  constructor(...a) { super(...(a.length ? a : [ahora.getTime()])); }
  static now() { return ahora.getTime(); }
};

class Nodo {
  constructor() { this.hijos = []; this.textContent = ''; }
  setAttribute() {} addEventListener() {}
  append(...h) { this.hijos.push(...h); }
  texto() { return [this.textContent, ...this.hijos.map(h => (h.texto ? h.texto() : h.textContent))].join(' '); }
}
globalThis.document = { createElement: () => new Nodo(), createTextNode: t => ({ textContent: t }) };

const { almacen } = await cargar('js/core/almacen.js', IMITA);
const { panelParcela } = await cargar('js/ui/panel-parcela.js', IMITA);
// Las dos filas de ocupacion_maxima en 03-catalogo.sql.
const OCUPACION = [{ epoca: 'primavera_verano', dias_sugeridos: 3, dias_aviso: 4 },
                   { epoca: 'otono_invierno', dias_sugeridos: 5, dias_aviso: 7 }];

/** ¿La ficha avisa con un rodeo que entró hace `dias`? */
function avisa(hoy, dias, { metodo = null, ocupacion = OCUPACION } = {}) {
  ahora = new Reloj(...hoy, 12);
  const i = new Reloj(hoy[0], hoy[1], hoy[2] - dias, 12);
  const entrada = [i.getFullYear(), i.getMonth() + 1, i.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  almacen.fijar({ catalogo: { especies: [], ocupacion_maxima: ocupacion },
    lotes: [{ id: 'L1', nombre: 'Lote', metodo: 'rotativo' }],
    parcelas: [{ id: 'P1', lote_id: 'L1', nombre: 'A1', superficie_ha: 12, activa: true, metodo }],
    rodeos: [{ id: 'R1', nombre: 'Vacas', cabezas: 100 }],
    eventos: [{ id: 'E1', tipo: 'entrada', fecha: entrada, parcela_id: 'P1', rodeo_id: 'R1', creado_en: entrada + 'T12:00:00Z' }] });
  const t = panelParcela('P1').texto();
  if (!t.includes(`hace ${dias} día(s)`)) throw new Error('la ficha no muestra ' + dias + ' días: ' + t);
  return t.includes(`${dias} días de ocupación`);
}

console.log('\n— P-02 · primavera-verano: avisa pasados los 4 días —');
c.igual('enero, 4 días: no', avisa([2026, 0, 15], 4), false);
c.igual('enero, 5 días: sí', avisa([2026, 0, 15], 5), true);

console.log('\n— P-02 · otoño-invierno: avisa pasados los 7 —');
c.igual('julio, 5 días: no', avisa([2026, 6, 15], 5), false);
c.igual('julio, 7 días: no', avisa([2026, 6, 15], 7), false);
c.igual('julio, 8 días: sí', avisa([2026, 6, 15], 8), true);

console.log('\n— P-02 · el cambio de época —');
c.igual('31 de marzo, 5 días: todavía verano, avisa', avisa([2026, 2, 31], 5), true);
c.igual('1 de abril, 5 días: ya otoño, no avisa', avisa([2026, 3, 1], 5), false);
c.igual('30 de septiembre, 5 días: no avisa', avisa([2026, 8, 30], 5), false);
c.igual('1 de octubre, 5 días: avisa', avisa([2026, 9, 1], 5), true);

console.log('\n— P-02 · franja y catálogo —');
c.igual('franja en enero, 2 días: no avisa', avisa([2026, 0, 15], 2, { metodo: 'franja' }), false);
c.igual('franja en enero, 5 días: sí', avisa([2026, 0, 15], 5, { metodo: 'franja' }), true);
c.igual('si el catálogo dice 6, manda 6', avisa([2026, 0, 15], 6, { ocupacion: [{ ...OCUPACION[0], dias_aviso: 6 }] }), false);

console.log('\n— subparcelas en la ficha —');
{
  const P = (id, extra) => ({ id, lote_id: 'L1', nombre: id, superficie_ha: 6, activa: true, geometria: {}, orden: 1, parcela_madre_id: null, ...extra });
  const mov = (id, tipo, fecha, parcela_id) => ({ id, tipo, fecha, parcela_id, rodeo_id: 'R1', creado_en: fecha + 'T12:00:00Z' });
  ahora = new Reloj(2026, 0, 15, 12);
  almacen.fijar({ parcelas: [P('Bajo'), P('Bajo.1', { parcela_madre_id: 'Bajo' }), P('Bajo.2', { parcela_madre_id: 'Bajo', orden: 2 }), P('Alto')],
    eventos: [mov('1', 'entrada', '2026-01-01', 'Bajo'), mov('2', 'salida', '2026-01-05', 'Bajo'), mov('3', 'entrada', '2026-01-10', 'Bajo.1')] });
  const f = id => panelParcela(id, { subdividir() {}, seleccionar() {} }).texto();
  const [madre, uno, dos, alto] = ['Bajo', 'Bajo.1', 'Bajo.2', 'Alto'].map(f);
  c.ok('la parcela muestra sus subparcelas', madre.includes('Dividida en 2 subparcelas') && madre.includes('Bajo.2'), madre);
  c.ok('y no deja mover hacienda ni redibujar por encima', !madre.includes('Mover un rodeo') && !madre.includes('Redibujar') && !madre.includes('Registrar salida'));
  c.ok('la subparcela dice de cuál es, y tiene sus acciones', uno.includes('Subparcela de Bajo') && uno.includes('Mover un rodeo') && uno.includes('Registrar salida') && uno.includes('Cambiar subparcelas'));
  c.ok('la que no se usó aclara de dónde sale su descanso', dos.includes('10 día(s)') && dos.includes('Es la última salida de Bajo'), dos);
  c.ok('una parcela común ofrece dividirse', alto.includes('Dividir en subparcelas') && !alto.includes('Subparcela de'));
  const conCerco = id => panelParcela(id, { verCerco() {} }).texto().includes('Cerco y materiales');
  c.igual('el cerco se ve desde la parcela subdividida y sus subparcelas', ['Bajo', 'Bajo.1', 'Alto'].map(conCerco), [true, true, false]);
  c.ok('sin el cambio en la base no lo ofrece', !panelParcela('Alto', {}).texto().includes('subparcelas'));
}

c.terminar();
