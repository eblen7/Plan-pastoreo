// Qué lote se está dividiendo y con qué números. Funciones puras.

/** Descanso que pide la especie en ese mes, o null si el catálogo no lo tiene. */
export function descansoObjetivo(filas = [], especieId, mes) {
  const f = filas.find(x => x.especie_id === especieId &&
    (x.mes_desde <= x.mes_hasta ? mes >= x.mes_desde && mes <= x.mes_hasta
                                : mes >= x.mes_desde || mes <= x.mes_hasta));
  return f ? { min: Number(f.dias_min), max: Number(f.dias_max) } : null;
}

/** Peso de hoy: el cargado más la ganancia por los días que pasaron, si se pidió. */
export function pesoActual(rodeo, hoyISO) {
  const peso = Number(rodeo.peso_promedio_kg);
  if (!rodeo.aplicar_ganancia || !rodeo.peso_fecha) return peso;
  const dias = Math.round((Date.parse(hoyISO) - Date.parse(rodeo.peso_fecha)) / 864e5);
  return peso + Number(rodeo.ganancia_kg_dia ?? 0) * Math.max(0, dias);
}

/**
 * Lo que come un rodeo, o null si le faltan cabezas, peso o consumo. El rodeo
 * puede pisar los valores de su categoría: el que conoce su hacienda es el usuario.
 */
export function tropaDelRodeo(r, categorias = [], hoyISO) {
  const c = categorias.find(x => x.id === r.categoria_id);
  const pct = r.consumo_pct_pv_override ?? c?.consumo_pct_pv;
  const peso = pesoActual({ ...r, peso_promedio_kg: r.peso_promedio_kg ?? c?.peso_defecto_kg }, hoyISO);
  if (!(pct > 0) || !(peso > 0) || !(r.cabezas > 0)) return null;
  return {
    cabezas: r.cabezas, pesoKg: peso, consumoPctPv: Number(pct),
    sumarTernero: r.sumar_ternero ?? !!c?.sumar_ternero,
    ...(c?.factor_ternero ? { factorTernero: Number(c.factor_ternero) } : {}),
  };
}

/**
 * Con qué rodeos se calculan los días de un lote. Mandan los que están adentro;
 * solo si está vacío valen los que eligió el usuario, que no se mueven de donde
 * están. Nunca elige uno por su cuenta: sin elección devuelve `falta`.
 */
export function rodeosParaLaCuenta({ rodeos = [], presentes, elegidos = [], categorias, hoyISO }) {
  const todos = rodeos.filter(r => !r.archivado).map(rodeo => ({ rodeo, tropa: tropaDelRodeo(rodeo, categorias, hoyISO) }));
  const deAdentro = todos.filter(x => presentes.has(x.rodeo.id));
  const adentro = deAdentro.length > 0;
  const usados = (adentro ? deAdentro : todos.filter(x => elegidos.includes(x.rodeo.id))).filter(x => x.tropa);
  return {
    adentro, ids: usados.map(x => x.rodeo.id), tropas: usados.map(x => x.tropa),
    opciones: todos.map(x => ({ rodeo: x.rodeo, sirve: !!x.tropa })),
    falta: usados.length ? null
      : adentro ? 'al rodeo que está en el lote le faltan cabezas o peso'
      : todos.some(x => x.tropa) ? 'elegí con qué rodeo calcular'
      : 'no hay un rodeo cargado con cabezas y peso',
  };
}

/**
 * La ocupación máxima del catálogo va por época del año, no por especie.
 * Hemisferio sur: de octubre a marzo es primavera-verano.
 */
export function ocupacionDeLaEpoca(filas = [], fecha = new Date()) {
  const m = fecha.getMonth() + 1;
  const epoca = (m >= 10 || m <= 3) ? 'primavera_verano' : 'otono_invierno';
  const f = filas.find(x => x.epoca === epoca);
  return f ? { sugerida: Number(f.dias_sugeridos), aviso: Number(f.dias_aviso), epoca } : {};
}

/** Estado inicial de la pestaña División. null = el usuario todavía no lo tocó. */
const INICIAL = {
  produccion: '', remanente: '', perdidasPct: null,
  modo: 'comparar', nParcelas: null, diasObjetivo: null,   // null = los de la época
  cargaKgPvHa: '', descontarCallejon: true,
};

/**
 * Lote sobre el que trabaja División: el que se eligió a mano, el de la parcela
 * seleccionada o, si hay uno solo, ese. Con varios y sin elegir devuelve null.
 */
export function loteParaDividir({ loteId = null, parcelaId = null, parcelas = [], lotes = [] }) {
  const elegido = loteId && lotes.find(l => l.id === loteId);
  if (elegido) return elegido;
  const parcela = parcelaId && parcelas.find(p => p.id === parcelaId);
  if (parcela) return lotes.find(l => l.id === parcela.lote_id) ?? null;
  return lotes.length === 1 ? lotes[0] : null;
}

/** Hectáreas del lote: las cargadas a mano mandan sobre las del dibujo. */
export function hectareasDelLote(lote, medirHa) {
  const aMano = lote.superficie_manual ? Number(lote.superficie_ha) : 0;
  return aMano > 0 ? aMano : medirHa(lote.geometria);
}

/**
 * Callejones que pueden quitarle superficie a un lote: los suyos y los de todo
 * el establecimiento. Cuánto de cada uno cae adentro lo mide la geometría.
 */
export function callejonesDelLote(elementos = [], lote) {
  return elementos
    .filter(x => x.tipo === 'callejon' && (!x.lote_id || x.lote_id === lote.id)
              && x.geometria?.type === 'LineString')
    .map(x => ({ eje: x.geometria.coordinates, anchoM: Number(x.ancho_m ?? 6), propio: !!x.lote_id }));
}

/**
 * Números de División de un lote. Cada lote tiene los suyos: la producción y el
 * remanente de uno no valen para otro. Mientras no se toquen las pérdidas,
 * salen del catálogo según el método de ese lote.
 */
export function estadoDeDivision(guardados, lote, perdidasMetodo = []) {
  const e = { ...INICIAL, ...guardados.get(lote.id) };
  if (e.perdidasPct === null) e.perdidasPct = perdidasDelMetodo(lote, perdidasMetodo);
  return e;
}

const perdidasDelMetodo = (lote, filas) => {
  const fila = filas.find(x => x.metodo === lote.metodo);
  return fila ? String(fila.pct) : null;
};

/**
 * Lo que se guarda de División. Las pérdidas propuestas no se guardan como si las
 * hubiera escrito el usuario: si cambia el método del lote, tienen que cambiar.
 */
export function divisionParaGuardar(estado, lote, perdidasMetodo = []) {
  return estado.perdidasPct === perdidasDelMetodo(lote, perdidasMetodo) ? { ...estado, perdidasPct: null } : estado;
}
