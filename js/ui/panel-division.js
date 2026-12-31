// Pestaña División: los tres modos de entrada y la tabla comparativa.
//
// El módulo no calcula nada por su cuenta: todo pasa por forraje.js y
// dividir.js. Tampoco guarda estado propio más allá de lo que el usuario está
// tocando en el momento; lo que se confirma vuelve por `alAplicar`.

import { el, vaciar, nro } from './dom.js';
import {
  ofertaAprovechable, demandaRodeo, compararDivisiones, divisionFija,
  divisionPorCarga, parcelasParaOcupacion, ErrorForraje,
} from '../core/forraje.js';
import { leerNumero } from '../core/lectura.js';

const VEREDICTO = {
  ok:       { texto: 'Entra',      clase: 'bien'  },
  limite:   { texto: 'Al límite',  clase: 'aviso' },
  excede:   { texto: 'Se pasa',    clase: 'mal'   },
  sin_dato: { texto: 'Sin dato',   clase: 'tenue' },
};

const campo = (etiqueta, control, pie = null) =>
  el('label', { clase: 'campo' }, [
    el('span', { clase: 'campo-rotulo', texto: etiqueta }),
    control,
    pie ? el('span', { clase: 'campo-pie', texto: pie }) : null,
  ]);

// Se guarda el texto tal como se escribe; el número se lee al calcular. Si se
// guardara convertido, el panel redibujado cambiaría "12," por "12." y la
// tecla siguiente daría 125.
const entrada = (nombre, valor, alCambiar, extra = {}) =>
  el('input', {
    type: 'text', inputmode: 'decimal', value: valor ?? '', 'data-foco': nombre, ...extra,
    oninput: e => alCambiar(e.target.value),
  });

/**
 * @param {object} ctx
 * @param {number} ctx.haLote            superficie efectiva, ya con o sin callejón
 * @param {object} ctx.superficie        salida de superficieForrajera
 * @param {object} ctx.estado            { produccion, remanente, perdidasPct, modo, nParcelas, diasObjetivo, cargaKgPvHa, descontarCallejon }
 * @param {Array}  ctx.tropas            tropas con las que se calcula
 * @param {string|null} ctx.faltaRodeo   por qué no hay tropas
 * @param {object|null} ctx.rodeo        para elegirRodeo, o null si el lote tiene hacienda
 * @param {object} ctx.perdidas          fila de perdidas_metodo del método del lote, o undefined
 * @param {object} ctx.ocupacion         { sugerida, aviso } del catálogo, o {}
 * @param {Function} ctx.alCambiar       recibe el estado nuevo
 * @param {Function} ctx.alAplicar       recibe { nParcelas }
 * @param {Function} ctx.alDisenar       abre el diseño en el mapa; recibe { nParcelas }
 */
export function panelDivision(ctx) {
  const raiz = el('div', { clase: 'division' });
  pintar(raiz, ctx);
  return raiz;
}

function pintar(raiz, ctx) {
  const { estado, superficie, tropas, ocupacion, alCambiar, alAplicar } = ctx;
  const set = cambios => alCambiar({ ...estado, ...cambios });
  vaciar(raiz);

  // --------------------------------------------------- superficie y callejón
  raiz.append(bloqueSuperficie(superficie, estado, set));

  // Se puede diseñar sin los números del forraje. Arranca con la división que
  // esté marcada en la tabla, o con lo último que se escribió.
  let marcada = null;
  raiz.append(el('button', { clase: 'btn principal', type: 'button', texto: 'Diseñar en el mapa',
    'data-foco': 'disenar',
    onclick: () => ctx.alDisenar({ nParcelas: marcada ?? leerNumero(estado.nParcelas) ?? 8 }) }));

  // ------------------------------------------------------------ el forraje
  const prod = leerNumero(estado.produccion);
  const rem  = leerNumero(estado.remanente);
  const per  = leerNumero(estado.perdidasPct);

  raiz.append(
    el('h3', { clase: 'titulillo', texto: 'Forraje' }),
    campo('Producción estimada (kg MS/ha)',
      entrada('produccion', estado.produccion, v => set({ produccion: v }), { clase: 'destacado' }),
      'La cargás vos, a partir de lo que mediste o estimaste.'),
    campo('Remanente objetivo (kg MS/ha)',
      entrada('remanente', estado.remanente, v => set({ remanente: v }))),
    campo('Pérdidas del método (%)',
      entrada('perdidas', estado.perdidasPct, v => set({ perdidasPct: v })),
      `Pisoteo, bosteo y rechazo. ${respaldo(ctx.perdidas, per)}`.trim()),
  );

  if (ctx.rodeo) raiz.append(elegirRodeo(ctx.rodeo));

  // Un campo vacío es un dato que falta, no un cero.
  const faltan = [['la producción', prod], ['el remanente objetivo', rem], ['las pérdidas', per]]
    .filter(([, v]) => v === null).map(([nombre]) => nombre);
  let oferta = null, errOferta = null;
  if (faltan.length) {
    errOferta = `Falta cargar ${faltan.join(' y ')}. Si el valor es cero, escribí 0.`;
  } else {
    try { oferta = ofertaAprovechable({ produccionKgMsHa: prod, remanenteKgMsHa: rem, perdidasPct: per }); }
    catch (e) { errOferta = e instanceof ErrorForraje ? e.message : 'Revisá los números del forraje.'; }
    if (oferta === 0) {
      errOferta = 'El remanente objetivo es igual o mayor que la producción: no hay pasto para repartir.';
    }
  }

  // ------------------------------------------------------------- la demanda
  let demanda = null, errDemanda = null;
  try { demanda = demandaRodeo(tropas); }
  catch { errDemanda = `Para calcular la división, ${ctx.faltaRodeo ?? 'falta el rodeo'}.`; }

  raiz.append(resumenCifras({ superficie, oferta, demanda, ocupacion, descanso: ctx.descanso }));

  if (errOferta || errDemanda) {
    raiz.append(el('p', { clase: 'aviso-panel', texto: errOferta || errDemanda }));
    return;
  }

  // --------------------------------------------------------------- los modos
  raiz.append(
    el('h3', { clase: 'titulillo', texto: 'Cómo dividir el lote' }),
    selectorModo(estado.modo, modo => set({ modo })),
  );

  const base = { haLote: superficie.haEfectiva, ofertaKgMsHa: oferta,
                 demandaKgMsDia: demanda, ocupacion };
  try {
    const marcar = n => { marcada = n; };
    if (estado.modo === 'fijo')        raiz.append(...modoFijo(estado, base, set, alAplicar, marcar));
    else if (estado.modo === 'carga')  raiz.append(...modoCarga(estado, base, set, alAplicar, marcar, tropas));
    else                               raiz.append(...modoComparar(estado, base, alAplicar, marcar));
  } catch (e) {
    raiz.append(el('p', { clase: 'aviso-panel',
      texto: e instanceof ErrorForraje ? e.message : 'No se pudo calcular la división.' }));
  }
}

// ------------------------------------------------------------------ bloques

/** Con el lote vacío, con qué rodeo hacer la cuenta. `elegidos` puede traer varios si salieron juntos. */
export function elegirRodeo({ opciones, elegidos, alElegir }) {
  const marca = si => (si ? { selected: 'selected' } : {});
  const juntos = elegidos.length > 1;
  return campo('Rodeo para la cuenta', el('select', { 'data-foco': 'rodeo-cuenta',
    onchange: e => alElegir(e.target.value === 'juntos' ? elegidos : e.target.value ? [e.target.value] : []) }, [
    el('option', { value: '', texto: 'Elegí un rodeo', ...marca(!elegidos.length) }),
    juntos ? el('option', { value: 'juntos', ...marca(true),
      texto: opciones.filter(o => elegidos.includes(o.id)).map(o => o.nombre).join(' + ') }) : null,
    ...opciones.map(o => el('option', { value: o.id, texto: o.sirve ? o.texto : `${o.texto} · faltan cabezas o peso`,
      ...(o.sirve ? {} : { disabled: 'disabled' }), ...marca(!juntos && elegidos[0] === o.id) })),
  ]), 'El lote está vacío. Se usa solo para calcular: el rodeo no se mueve de donde está.');
}

/** De dónde sale el número que se está usando y cuánto se le puede creer. */
function respaldo(fila, valor) {
  if (!Number.isFinite(valor)) return '';
  if (!fila || Number(fila.pct) !== valor) return 'Valor cargado por vos.';
  return `Viene ${fila.tipo_respaldo === 'supuesto' ? 'de un supuesto del' : 'del'} catálogo, ` +
         `confianza ${fila.confianza}, ` +
         (fila.fuente_codigo ? `fuente ${fila.fuente_codigo}.` : 'sin fuente citada.');
}

function bloqueSuperficie(s, estado, set) {
  const hay = s.haCallejon > 0;
  const comoCae = { adentro: 'entero dentro del lote', parcial: 'en parte dentro del lote',
                    afuera: 'por fuera del lote', sin_callejon: null }[s.tramo];
  const caja = el('div', { clase: 'caja-superficie' }, [
    el('div', { clase: 'cifra-grande' }, [
      el('b', { texto: nro(s.haEfectiva, 2) }),
      el('span', { texto: 'ha a dividir' }),
    ]),
  ]);
  if (s.tramo === 'sin_callejon') {
    caja.append(el('p', { clase: 'nota', texto: 'No hay callejón cargado en este lote.' }));
    return caja;
  }
  caja.append(el('p', { clase: 'nota',
    texto: hay
      ? `El callejón corre ${comoCae} y ocupa ${nro(s.haCallejon, 2)} ha.`
      : `El callejón corre ${comoCae}, así que no le quita superficie.` }));
  if (hay) {
    caja.append(el('label', { clase: 'interruptor' }, [
      el('input', { type: 'checkbox', 'data-foco': 'callejon', ...(estado.descontarCallejon ? { checked: 'checked' } : {}),
        onchange: e => set({ descontarCallejon: e.target.checked }) }),
      el('span', { texto: 'Descontar el callejón de la superficie' }),
    ]));
    caja.append(el('p', { clase: 'nota tenue',
      texto: estado.descontarCallejon
        ? `Se divide sobre ${nro(s.haForraje, 2)} ha de forraje.`
        : `Se divide sobre las ${nro(s.haLote, 2)} ha del lote entero.` }));
  }
  return caja;
}

function resumenCifras({ superficie, oferta, demanda, ocupacion, descanso }) {
  const fila = (r, v) => el('div', { clase: 'fila-dato' }, [
    el('dt', { texto: r }), el('dd', { texto: v }),
  ]);
  return el('dl', { clase: 'datos' }, [
    fila('Oferta aprovechable', oferta == null ? '—' : `${nro(oferta, 0)} kg MS/ha`),
    fila('Total a repartir', oferta == null ? '—'
      : `${nro(superficie.haEfectiva * oferta, 0)} kg MS`),
    fila('Demanda del rodeo', demanda == null ? '—' : `${nro(demanda, 0)} kg MS/día`),
    fila('Ocupación sugerida', ocupacion?.sugerida == null
      ? 'sin dato' : `hasta ${nro(ocupacion.sugerida, 0)} días`),
    fila('Descanso que pide la especie', descanso
      ? `${descanso.min} a ${descanso.max} días` : 'sin dato'),
  ]);
}

function selectorModo(modo, alElegir) {
  const opciones = [['comparar', 'Comparar'], ['fijo', 'N.º fijo'], ['carga', 'Carga objetivo']];
  return el('div', { clase: 'segmentado', role: 'tablist' },
    opciones.map(([id, texto]) => el('button', {
      type: 'button', role: 'tab', 'aria-selected': String(modo === id),
      clase: 'seg' + (modo === id ? ' activa' : ''), texto, 'data-foco': `modo-${id}`,
      onclick: () => alElegir(id),
    })));
}

function tabla(filas, alElegir, destacada) {
  const th = (t, der) => el('th', { texto: t, ...(der ? { clase: 'der' } : {}) });
  const cuerpo = filas.map(f => {
    const v = VEREDICTO[f.veredicto] ?? VEREDICTO.sin_dato;
    const tr = el('tr', {
      clase: (f.parcelas === destacada ? 'elegida ' : '') + v.clase,
      tabindex: '0', role: 'button', 'data-foco': `fila-${f.parcelas}`,
      'aria-label': `${f.parcelas} parcelas de ${nro(f.haParcela, 2)} hectáreas, ` +
                    `${nro(f.diasOcupacion, 1)} días de pastoreo`,
      onclick: () => alElegir(f.parcelas),
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alElegir(f.parcelas); } },
    }, [
      el('td', { texto: String(f.parcelas) }),
      el('td', { clase: 'der', texto: nro(f.haParcela, 2) }),
      el('td', { clase: 'der', texto: nro(f.diasOcupacion, 1) }),
      el('td', { clase: 'der', texto: nro(f.descanso, 0) + ' d' }),
      el('td', { clase: 'veredicto', texto: v.texto }),
    ]);
    return tr;
  });
  return el('table', { clase: 'tabla-division' }, [
    el('thead', {}, el('tr', {}, [th('Parcelas'), th('ha c/u', true), th('Días', true),
                                   th('Descanso', true), th('')])),
    el('tbody', {}, cuerpo),
  ]);
}

const avisoDato = texto => el('p', { clase: 'aviso-panel', texto });

// -------------------------------------------------------------- los 3 modos

function modoComparar(estado, base, alAplicar, marcar) {
  const filas = compararDivisiones({ ...base, opciones: estado.opciones ?? [4, 6, 8, 10, 12] });
  const elegida = leerNumero(estado.nParcelas) ?? filas.find(f => f.veredicto === 'ok')?.parcelas;
  marcar(elegida ?? null);
  return [
    el('p', { clase: 'nota', texto: 'Tocá una fila para elegir esa división y abrila con Diseñar en el mapa.' }),
    tabla(filas, n => alAplicar({ nParcelas: n }), elegida),
  ];
}

function modoFijo(estado, base, set, alAplicar, marcar) {
  const escrito = estado.nParcelas ?? 8;
  const n = leerNumero(escrito);
  const control = campo('Cantidad de parcelas',
    entrada('nParcelas', String(escrito), v => set({ nParcelas: v }), { inputmode: 'numeric' }));
  if (!Number.isInteger(n) || n < 2) return [control, avisoDato('Escribí cuántas parcelas: un número entero, de 2 en adelante.')];
  const f = divisionFija({ ...base, nParcelas: n });
  marcar(n);
  return [
    control,
    tabla([f], () => alAplicar({ nParcelas: n }), n),
  ];
}

function modoCarga(estado, base, set, alAplicar, marcar, tropas) {
  // Con varias tropas se mantiene la proporción del rodeo: peso medio por cabeza
  // y consumo medio por kilo, con el ternero ya incluido.
  const cabezas = tropas.reduce((t, x) => t + x.cabezas, 0);
  const pv = tropas.reduce((t, x) => t + x.cabezas * x.pesoKg, 0);
  const t0 = cabezas ? { pesoKg: pv / cabezas, consumoPctPv: (100 * base.demandaKgMsDia) / pv } : {};
  const carga = leerNumero(estado.cargaKgPvHa);
  const propuestos = String(base.ocupacion?.sugerida ?? '');
  const dias  = leerNumero(estado.diasObjetivo ?? propuestos);
  const campos = [
    campo('Carga objetivo (kg de peso vivo por ha)',
      entrada('carga', estado.cargaKgPvHa, v => set({ cargaKgPvHa: v })),
      'En kilos de peso vivo, no en equivalentes vaca: el EV es energía y la conversión depende de la categoría.'),
    campo('Días de pastoreo que buscás',
      entrada('dias', estado.diasObjetivo ?? propuestos, v => set({ diasObjetivo: v }))),
  ];
  if (carga === null || !t0.pesoKg) return campos;
  if (!(carga > 0)) return [...campos, avisoDato('La carga tiene que ser un número mayor que cero.')];
  if (!(dias > 0)) return [...campos, avisoDato('Escribí cuántos días de pastoreo buscás, más de cero.')];
  const r = divisionPorCarga({
    haLote: base.haLote, ofertaKgMsHa: base.ofertaKgMsHa, ocupacion: base.ocupacion,
    cargaKgPvHa: carga, consumoPctPv: t0.consumoPctPv, pesoKg: t0.pesoKg,
    diasObjetivo: dias,
  });
  marcar(r.parcelas);
  return [
    ...campos,
    el('p', { clase: 'nota',
      texto: `A esa carga entran ${nro(r.cabezas, 0)} cabezas de ${nro(t0.pesoKg, 0)} kg, ` +
             `que comen ${nro(r.demandaKgMsDia, 0)} kg MS por día.` }),
    tabla([r], () => alAplicar({ nParcelas: r.parcelas }), r.parcelas),
  ];
}

export { VEREDICTO };
