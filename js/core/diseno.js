// Diseño de la división de un lote: las decisiones y las filas que se guardan.
// Funciones puras: la geometría está en geo/dividir.js y la pantalla en
// ui/panel-diseno.js.

import { ofertaAprovechable, demandaRodeo, divisionFija, diasPastoreo, evaluarOcupacion } from './forraje.js';
import { leerNumero } from './lectura.js';
import { fechaLocal } from './derivar.js';

export const MAXIMO_PARCELAS = 100;   // tope de la pantalla, no agronómico

/**
 * null en `reparto` y `rumbo` = lo que propone la app. `superficies` null = todas
 * iguales; si no, lo escrito en cada parcela, y vacío es "lo que quede".
 */
export function disenoInicial(lote, nParcelas) {
  return { loteId: lote.id, n: String(nParcelas), reparto: null, rumbo: null, giro: 0,
           aguadaId: null, superficies: null, prefijo: lote.nombre };
}

/** Cantidad de parcelas escrita, o null si no sirve. */
export function cantidadValida(texto) {
  const n = leerNumero(texto);
  return Number.isInteger(n) && n >= 2 && n <= MAXIMO_PARCELAS ? n : null;
}

/** Rumbo de un alambrado en palabras: corre para los dos lados, así que alcanza con cuatro. */
export function nombreRumbo(grados) {
  return ['N-S', 'NE-SO', 'E-O', 'NO-SE'][Math.round(grados / 45) % 4];
}

/** Al cambiar la cantidad se conservan las superficies ya escritas. */
export const ajustarSuperficies = (superficies, n) =>
  superficies && n ? Array.from({ length: n }, (_, i) => superficies[i] ?? '') : superficies;

const MINIMA = 0.01;   // ha: menos que eso se muestra como 0,00
const dosDecimales = x => x.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Hectáreas de cada parcela a partir de lo escrito. Las vacías se reparten por
 * igual lo que queda. Nunca corrige lo que el usuario escribió: si no cierra
 * con el lote, devuelve { error } y dice por cuánto.
 */
export function repartirSuperficies(textos, haLote) {
  const leidas = textos.map(leerNumero);
  const mala = leidas.findIndex(x => x !== null && !(x >= MINIMA));
  if (mala >= 0) return { error: `La superficie de la parcela ${mala + 1} tiene que ser un número de hectáreas mayor que cero.` };
  const fijadas = leidas.filter(x => x !== null);
  const escrito = fijadas.reduce((t, x) => t + x, 0), queda = haLote - escrito;
  const libres = leidas.length - fijadas.length;
  const suma = `Lo escrito suma ${dosDecimales(escrito)} ha y el lote mide ${dosDecimales(haLote)}`;
  if (!libres) {
    // Escribir con dos decimales deja un resto que no es un error.
    return Math.abs(queda) <= 0.005 * (leidas.length + 1) ? { ha: leidas, escrito, queda: 0, libres }
      : { error: `${suma}: ${queda > 0 ? 'faltan' : 'sobran'} ${dosDecimales(Math.abs(queda))} ha. ` +
                 'Corregilas o dejá una en blanco para que tome lo que queda.' };
  }
  if (queda / libres < MINIMA) return { error: `${suma}: no queda superficie para las que están en blanco.` };
  return { ha: leidas.map(x => x ?? queda / libres), escrito, queda, libres };
}

/** Oferta y demanda con los números cargados en División, o { falta } con el motivo. */
function insumos(estado, tropas, faltaRodeo) {
  const [prod, rem, per] = [estado.produccion, estado.remanente, estado.perdidasPct].map(leerNumero);
  if (prod === null || rem === null || per === null) return { falta: 'falta cargar el forraje en División' };
  if (!tropas.length) return { falta: faltaRodeo ?? 'falta el rodeo' };
  try {
    const ofertaKgMsHa = ofertaAprovechable({ produccionKgMsHa: prod, remanenteKgMsHa: rem, perdidasPct: per });
    if (!(ofertaKgMsHa > 0)) return { falta: 'no hay pasto por encima del remanente' };
    return { ofertaKgMsHa, demandaKgMsDia: demandaRodeo(tropas) };
  } catch (e) { return { falta: e.message }; }
}

/**
 * Días de cada parcela cuando no son iguales. `haForraje` es lo que tiene cada
 * una, ya sin callejón si se descuenta. Mientras el rodeo recorre las otras,
 * cada parcela descansa: la vuelta completa menos sus propios días.
 */
export function cuentaPorParcela({ estado, haForraje, tropas, faltaRodeo, ocupacion }) {
  const i = insumos(estado, tropas, faltaRodeo);
  if (i.falta) return i;
  const dias = haForraje.map(ha => (ha > 0 ? diasPastoreo({ haParcela: ha, ...i }) : 0));
  const vuelta = dias.reduce((t, d) => t + d, 0);
  return { vuelta, filas: dias.map(d => ({ dias: d, descanso: vuelta - d, veredicto: evaluarOcupacion(d, ocupacion) })) };
}

/**
 * Días de pastoreo y descanso con los números cargados en División. Si falta
 * algo devuelve { falta } con el motivo: para diseñar no hace falta la cuenta.
 */
export function cuentaDelDiseno({ estado, haEfectiva, tropas, faltaRodeo, ocupacion, n }) {
  const i = insumos(estado, tropas, faltaRodeo);
  return i.falta ? i : divisionFija({ haLote: haEfectiva, nParcelas: n, ...i, ocupacion });
}

/** El diseño de las subparcelas de una parcela: el mismo del lote, sobre su contorno. */
export const disenoDeSubparcelas = (lote, madre, nHoy) =>
  ({ ...disenoInicial({ id: lote.id, nombre: madre.nombre }, Math.max(2, nHoy)), madreId: madre.id });

/**
 * Lo que se divide: el lote o, si hay `madre`, esa parcela. Conserva el id del
 * lote porque los números de División y los callejones son los suyos.
 */
export const terrenoADividir = (lote, madre = null) => (madre
  ? { ...lote, nombre: madre.nombre, geometria: madre.geometria,
      superficie_ha: madre.superficie_ha, superficie_manual: madre.superficie_manual } : lote);

/** Lo que la división nueva reemplaza: todo lo del lote o, con `madreId`, solo sus subparcelas. */
export const parcelasVigentes = (parcelas, loteId, madreId = null) =>
  parcelas.filter(p => p.lote_id === loteId && p.activa && (!madreId || p.parcela_madre_id === madreId));

/** Las del lote, sin contar las subparcelas. */
export const sinSubparcelas = parcelas => parcelas.filter(p => !p.parcela_madre_id);

/** Parcelas a reemplazar que todavía tienen hacienda adentro. */
export function conHacienda(viejas, ocupaciones) {
  const ocupadas = new Set(ocupaciones.filter(o => !o.hasta).map(o => o.parcela_id));
  return viejas.filter(p => ocupadas.has(p.id));
}

/**
 * Filas a guardar: las parcelas nuevas y las viejas, archivadas. Las viejas
 * conservan su id, así que sus movimientos siguen en pie.
 */
export function filasDeLaDivision({ lote, madre = null, parcelas, prefijo, viejas, medirHa, nuevoId, usuarioId = null }) {
  const nombre = prefijo.trim() || (madre ?? lote).nombre;
  return {
    nuevas: parcelas.map((geometria, i) => ({
      id: nuevoId(), lote_id: lote.id, establecimiento_id: lote.establecimiento_id,
      nombre: `${nombre}${madre ? '.' : ' '}${i + 1}`, geometria,
      superficie_ha: medirHa(geometria), superficie_manual: false,
      metodo: null, orden: i + 1, activa: true, notas: null, actualizado_por: usuarioId,
      // Solo en las subparcelas: una base sin la migración 07 no conoce la columna.
      ...(madre ? { parcela_madre_id: madre.id } : {}),
    })),
    archivadas: viejas.map(p => ({ ...p, activa: false, actualizado_por: usuarioId })),
  };
}

// ---------------------------------------------------- divisiones anteriores
/**
 * Asiento en el registro de eventos de un cambio de división. La base no guarda
 * qué parcelas formaban una misma división: queda dicho acá, en `datos`.
 */
export function asientoDeDivision({ lote, madre = null, nuevas, archivadas }) {
  const ids = filas => filas.map(p => p.id);
  const cuantas = filas => (madre ? filas : sinSubparcelas(filas)).length;
  const nota = madre && !nuevas.length ? `${madre.nombre}: se quitaron sus ${archivadas.length} subparcelas`
    : `${(madre ?? lote).nombre}: pasó de ${cuantas(archivadas)} a ${cuantas(nuevas)} ${madre ? 'subparcelas' : 'parcelas'}`;
  return { tipo: 'nota', nota, datos: { division: { lote_id: lote.id, ...(madre ? { parcela_id: madre.id } : {}),
                                                    archiva: ids(archivadas), activa: ids(nuevas) } } };
}

// Sin asiento, dos archivadas con menos de esto entre una y otra se toman como
// del mismo guardado: salen de la cola una atrás de la otra.
const SEGUIDAS_MS = 60000;

/**
 * Divisiones que tuvo el lote, de la más reciente a la más vieja. Cada parcela
 * archivada está en una sola: la última en la que se usó. `segura` = false
 * cuando no hay asiento y se agruparon por la hora en que se archivaron. Con
 * `madreId`, las subdivisiones que tuvo esa parcela. Las del lote traen aparte,
 * en `subparcelas`, las que estaban en uso.
 */
export function divisionesAnteriores({ parcelas, eventos, loteId, madreId = null }) {
  const sueltas = new Map(parcelas.filter(p => p.lote_id === loteId && !p.activa).map(p => [p.id, p]));
  const grupos = [];
  const asientos = eventos.filter(e => Array.isArray(e.datos?.division?.archiva))
    .map(e => ({ e, momento: Date.parse(e.creado_en) || 0 })).sort((a, b) => b.momento - a.momento);
  for (const { e, momento } of asientos) {
    const juntas = e.datos.division.archiva.map(id => sueltas.get(id)).filter(Boolean);
    for (const p of juntas) sueltas.delete(p.id);
    if ((e.datos.division.parcela_id ?? null) !== madreId) continue;
    const cabezas = madreId ? juntas : sinSubparcelas(juntas);
    if (cabezas.length) grupos.push({ parcelas: cabezas, momento, fecha: e.fecha, segura: true,
      subparcelas: juntas.filter(p => !cabezas.includes(p)) });
  }
  let ultimo = null;
  const resto = [...sueltas.values()].filter(p => (p.parcela_madre_id ?? null) === madreId).map(p => ({ p, momento: Date.parse(p.actualizado_en) || 0 }))
    .sort((a, b) => a.momento - b.momento);
  for (const { p, momento } of resto) {
    if (!ultimo || momento - ultimo.momento > SEGUIDAS_MS) {
      grupos.push(ultimo = { parcelas: [], subparcelas: [], fecha: momento ? fechaLocal(new Date(momento)) : null, segura: false });
    }
    ultimo.parcelas.push(p);
    ultimo.momento = momento;
  }
  const porOrden = (a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es', { numeric: true });
  for (const g of grupos) g.parcelas.sort(porOrden);
  return grupos.sort((a, b) => b.momento - a.momento);
}

/**
 * Si el lote se pastoreó con otras parcelas después de archivar esta división,
 * { hasta } de lo último (null = todavía hay hacienda). Si no, null. Importa
 * porque el descanso de cada parcela se cuenta con sus propios movimientos.
 */
export function pastoreoPosterior({ anterior, parcelas, ocupaciones, loteId }) {
  const suyas = new Set([...anterior.parcelas, ...anterior.subparcelas ?? []].map(p => p.id));
  const otras = new Set(parcelas.filter(p => p.lote_id === loteId && !suyas.has(p.id)).map(p => p.id));
  const despues = ocupaciones.filter(o => otras.has(o.parcela_id) && (!o.hasta || !anterior.fecha || o.hasta >= anterior.fecha));
  if (!despues.length) return null;
  return { hasta: despues.some(o => !o.hasta) ? null : despues.map(o => o.hasta).sort().at(-1) };
}

/** Nombres para el mapa, sin las palabras con que empiezan todos: en un celular se pisan. */
export function nombresCortos(nombres) {
  let partes = nombres.map(n => n.trim().split(/\s+/));
  while (partes.length > 1 && partes.every(p => p.length > 1 && p[0] === partes[0][0])) partes = partes.map(p => p.slice(1));
  return partes.map(p => p.join(' '));
}

/** Filas para volver a una división anterior: vuelve con sus ids, así que con sus movimientos. */
export const filasParaRecuperar = ({ anterior, viejas, usuarioId = null }) => ({
  nuevas: [...anterior.parcelas, ...anterior.subparcelas ?? []].map(p => ({ ...p, activa: true, actualizado_por: usuarioId })),
  archivadas: viejas.map(p => ({ ...p, activa: false, actualizado_por: usuarioId })),
});
