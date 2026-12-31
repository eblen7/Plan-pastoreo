// Motor de cálculo forrajero. Funciones puras, sin dependencias: todo lo que
// entra son números y todo lo que sale son números o un error explícito.
//
// Los coeficientes NO viven acá: vienen del catálogo (tablas especies,
// remanentes_objetivo, perdidas_metodo, categorias_animales, ocupacion_maxima).
// Este módulo solo los combina. Si un dato falta o no es válido, lanza
// ErrorForraje con el motivo, en vez de suponer un valor o devolver NaN.

const num = v => typeof v === 'number' && Number.isFinite(v);

class ErrorForraje extends Error {}
const exigir = (cond, msg) => { if (!cond) throw new ErrorForraje(msg); };

// --------------------------------------------------------------------- oferta

/**
 * Oferta aprovechable por hectárea.
 * Se descuenta primero el remanente objetivo (lo que debe quedar en pie para
 * que la planta rebrote) y después el porcentaje de pérdidas del método de
 * pastoreo (pisoteo, bosteo, rechazo). Son dos descuentos distintos y se
 * aplican los dos.
 */
export function ofertaAprovechable({ produccionKgMsHa, remanenteKgMsHa = 0, perdidasPct = 0 }) {
  exigir(num(produccionKgMsHa) && produccionKgMsHa >= 0, 'La producción tiene que ser un número de kg MS/ha.');
  exigir(num(remanenteKgMsHa) && remanenteKgMsHa >= 0, 'El remanente tiene que ser un número de kg MS/ha.');
  exigir(num(perdidasPct) && perdidasPct >= 0 && perdidasPct < 100, 'Las pérdidas van entre 0 y 100 %.');
  const enPie = Math.max(0, produccionKgMsHa - remanenteKgMsHa);
  return enPie * (1 - perdidasPct / 100);
}

export function ofertaLote({ ha, ...resto }) {
  exigir(num(ha) && ha > 0, 'La superficie del lote tiene que ser mayor que cero.');
  return ha * ofertaAprovechable(resto);
}

// -------------------------------------------------------------------- demanda

/**
 * Demanda diaria de una tropa homogénea, por consumo potencial.
 * El consumo se expresa como porcentaje del peso vivo, que es lo que vacía la
 * parcela. El requerimiento del NRC es otra cosa y no se usa acá.
 * factorTernero multiplica cuando la categoría lleva ternero al pie: el ternero
 * no está incluido en el porcentaje de la madre. Sale de categorias_animales;
 * el 1.19 queda de reserva para la base que no tenga 06-factor-ternero.sql.
 */
export function demandaTropa({ cabezas, pesoKg, consumoPctPv, sumarTernero = false, factorTernero = 1.19 }) {
  exigir(Number.isInteger(cabezas) && cabezas > 0, 'Las cabezas tienen que ser un entero mayor que cero.');
  exigir(num(pesoKg) && pesoKg > 0, 'El peso promedio tiene que ser mayor que cero.');
  exigir(num(consumoPctPv) && consumoPctPv > 0 && consumoPctPv < 6, 'El consumo va entre 0 y 6 % del peso vivo.');
  exigir(num(factorTernero) && factorTernero >= 1, 'El factor del ternero no puede ser menor que 1.');
  const base = cabezas * pesoKg * (consumoPctPv / 100);
  return sumarTernero ? base * factorTernero : base;
}

/** Demanda de un rodeo con varias tropas. */
export function demandaRodeo(tropas) {
  exigir(Array.isArray(tropas) && tropas.length > 0, 'Hace falta al menos una tropa.');
  return tropas.reduce((t, x) => t + demandaTropa(x), 0);
}

/**
 * Demanda a partir de una carga objetivo en kg de peso vivo por hectárea.
 * Es la vía limpia: el peso vivo se convierte a consumo con el mismo porcentaje
 * que usa demandaTropa, sin pasar por el equivalente vaca.
 */
export function demandaDesdeCargaPv({ ha, cargaKgPvHa, consumoPctPv, sumarTernero = false, factorTernero = 1.19 }) {
  exigir(num(ha) && ha > 0, 'La superficie tiene que ser mayor que cero.');
  exigir(num(cargaKgPvHa) && cargaKgPvHa > 0, 'La carga tiene que ser mayor que cero.');
  exigir(num(consumoPctPv) && consumoPctPv > 0 && consumoPctPv < 6, 'El consumo va entre 0 y 6 % del peso vivo.');
  const base = ha * cargaKgPvHa * (consumoPctPv / 100);
  return sumarTernero ? base * factorTernero : base;
}

/**
 * Demanda a partir de una carga en equivalentes vaca.
 * ATENCIÓN: el EV es una unidad de energía y el consumo potencial es otra cosa,
 * así que la conversión no es directa y la relación kg MS por EV cambia según la
 * categoría de la que se la derive. Por eso kgMsPorEv es obligatorio y quien
 * llama tiene que decir de dónde lo sacó.
 */
export function demandaDesdeEV({ ev, kgMsPorEv }) {
  exigir(num(ev) && ev > 0, 'Los equivalentes vaca tienen que ser mayores que cero.');
  exigir(num(kgMsPorEv) && kgMsPorEv > 0,
    'Falta los kg MS por equivalente vaca. El EV es energía, no consumo: hay que derivarlo de una categoría concreta.');
  return ev * kgMsPorEv;
}

/** kg MS por EV derivados de una categoría del catálogo, para no inventarlo. */
export function kgMsPorEvDeCategoria({ pesoKg, consumoPctPv, ev, sumarTernero = false, factorTernero = 1.19 }) {
  exigir(num(ev) && ev > 0, 'La categoría no tiene equivalente vaca cargado.');
  const kgDia = demandaTropa({ cabezas: 1, pesoKg, consumoPctPv, sumarTernero, factorTernero });
  return kgDia / ev;
}

// ------------------------------------------------------------------- pastoreo

/** Días que una parcela sostiene al rodeo antes de llegar al remanente. */
export function diasPastoreo({ haParcela, ofertaKgMsHa, demandaKgMsDia }) {
  exigir(num(haParcela) && haParcela > 0, 'La parcela tiene que tener superficie.');
  exigir(num(ofertaKgMsHa) && ofertaKgMsHa >= 0, 'La oferta no puede ser negativa.');
  exigir(num(demandaKgMsDia) && demandaKgMsDia > 0, 'La demanda tiene que ser mayor que cero.');
  return (haParcela * ofertaKgMsHa) / demandaKgMsDia;
}

/**
 * Descanso que logra una parcela en una rotación de n parcelas.
 * Mientras el rodeo recorre las otras n-1, esta descansa.
 */
export function descansoLogrado({ nParcelas, diasOcupacion }) {
  exigir(Number.isInteger(nParcelas) && nParcelas >= 2, 'Hacen falta al menos 2 parcelas para que haya rotación.');
  exigir(num(diasOcupacion) && diasOcupacion > 0, 'La ocupación tiene que ser mayor que cero.');
  return (nParcelas - 1) * diasOcupacion;
}

/**
 * Cuántas parcelas hacen falta para que cada una dure COMO MUCHO los días
 * pedidos. Va hacia arriba a propósito: redondear al más cercano puede devolver
 * una división que excede el objetivo, que es justo lo que hay que evitar
 * cuando el objetivo es un máximo sanitario o de rebrote.
 */
export function parcelasParaOcupacion({ haLote, ofertaKgMsHa, demandaKgMsDia, diasObjetivo }) {
  exigir(num(diasObjetivo) && diasObjetivo > 0, 'Los días objetivo tienen que ser mayores que cero.');
  const diasLoteEntero = diasPastoreo({ haParcela: haLote, ofertaKgMsHa, demandaKgMsDia });
  return Math.max(2, Math.ceil(diasLoteEntero / diasObjetivo - 1e-9));
}

/** Semáforo de la ocupación contra el máximo sugerido del catálogo. */
export function evaluarOcupacion(dias, { sugerida = null, aviso = null } = {}) {
  if (!num(dias)) return 'sin_dato';
  if (!num(sugerida)) return 'sin_dato';
  if (dias <= sugerida) return 'ok';
  if (num(aviso) && dias <= aviso) return 'limite';
  return 'excede';
}

// ----------------------------------------------------- los tres modos de uso

/** Modo 1: tabla comparativa sobre una lista de divisiones posibles. */
export function compararDivisiones({ haLote, ofertaKgMsHa, demandaKgMsDia,
                                     opciones = [4, 6, 8, 10, 12], ocupacion = {} }) {
  exigir(num(haLote) && haLote > 0, 'El lote tiene que tener superficie.');
  exigir(Array.isArray(opciones) && opciones.length > 0, 'Hace falta al menos una opción.');
  return opciones.map(n => {
    exigir(Number.isInteger(n) && n >= 2, `Opción inválida: ${n}. Mínimo 2 parcelas.`);
    const haParcela = haLote / n;
    const dias = diasPastoreo({ haParcela, ofertaKgMsHa, demandaKgMsDia });
    return {
      parcelas: n,
      haParcela,
      diasOcupacion: dias,
      descanso: descansoLogrado({ nParcelas: n, diasOcupacion: dias }),
      veredicto: evaluarOcupacion(dias, ocupacion),
    };
  });
}

/** Modo 2: el usuario fija la cantidad de parcelas. */
export function divisionFija({ haLote, nParcelas, ofertaKgMsHa, demandaKgMsDia, ocupacion = {} }) {
  const [fila] = compararDivisiones({ haLote, ofertaKgMsHa, demandaKgMsDia,
                                      opciones: [nParcelas], ocupacion });
  return fila;
}

/**
 * Modo 3: carga objetivo. Devuelve la hacienda que sostiene el lote a esa carga
 * y la división que resulta para los días de ocupación pedidos.
 */
export function divisionPorCarga({ haLote, cargaKgPvHa, consumoPctPv, pesoKg,
                                   sumarTernero = false, factorTernero = 1.19,
                                   ofertaKgMsHa, diasObjetivo, ocupacion = {} }) {
  exigir(num(pesoKg) && pesoKg > 0, 'Hace falta el peso promedio para pasar de carga a cabezas.');
  const demandaKgMsDia = demandaDesdeCargaPv({ ha: haLote, cargaKgPvHa, consumoPctPv, sumarTernero, factorTernero });
  const n = parcelasParaOcupacion({ haLote, ofertaKgMsHa, demandaKgMsDia, diasObjetivo });
  return {
    cabezas: Math.round((haLote * cargaKgPvHa) / pesoKg),
    demandaKgMsDia,
    ...divisionFija({ haLote, nParcelas: n, ofertaKgMsHa, demandaKgMsDia, ocupacion }),
  };
}

export { ErrorForraje };
