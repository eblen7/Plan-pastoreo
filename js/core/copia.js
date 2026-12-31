// Copia de los datos en un archivo, para guardarla o pasarla a otro dispositivo.
// Lógica pura: no toca la pantalla ni la base.
//
// Cada fila viaja como { tabla, fila, t }. `t` es cuándo se guardó por última vez
// y decide cuál queda si la misma fila está en los dos lados.

const APP = 'manejo-pastoril', VERSION = 1;

const NOMBRES = [
  ['establecimientos', 'establecimiento', 'establecimientos'], ['lotes', 'lote', 'lotes'],
  ['parcelas', 'parcela', 'parcelas'], ['rodeos', 'rodeo', 'rodeos'],
  ['elementos', 'elemento del mapa', 'elementos del mapa'], ['eventos', 'movimiento o medición', 'movimientos y mediciones'],
  ['ajustes_parametro', 'ajuste', 'ajustes'],
];
const TABLAS = NOMBRES.map(([t]) => t);

const clave = x => `${x.tabla}/${x.fila.id}`;

export const armarCopia = (filas, cuando) =>
  JSON.stringify({ app: APP, version: VERSION, fecha: cuando.toISOString(), filas });

/** `dia` es la fecha del lugar, AAAA-MM-DD. */
export const nombreDeCopia = dia => `${APP}-${dia}.json`;

/** Lee el archivo entero o no lee nada: media copia sería peor que ninguna. */
export function leerCopia(texto) {
  let c;
  try { c = JSON.parse(texto); } catch { throw new Error('El archivo no es una copia de esta app, o está incompleto.'); }
  if (c?.app !== APP || !Array.isArray(c.filas)) throw new Error('El archivo no es una copia de esta app.');
  if (!(c.version <= VERSION)) throw new Error('La copia es de una versión más nueva. Actualizá la app en este dispositivo.');
  const vistas = new Set();
  const filas = c.filas.map(x => {
    const sirve = TABLAS.includes(x?.tabla) && typeof x.fila?.id === 'string' && x.fila.id &&
      (x.tabla === 'establecimientos' || typeof x.fila.establecimiento_id === 'string') && !vistas.has(clave(x));
    if (!sirve) throw new Error('La copia está dañada. No se cargó nada.');
    vistas.add(clave(x));
    return { tabla: x.tabla, fila: x.fila, t: Number.isFinite(x.t) ? x.t : 0 };
  });
  return { fecha: new Date(c.fecha), filas };
}

/** Igual contenido, sin importar el orden en que se guardó cada dato. */
const ordenado = v => Array.isArray(v) ? v.map(ordenado)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenado(v[k])])) : v;
const iguales = (a, b) => JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b));

/**
 * Qué pasa al cargar la copia sobre lo que hay. No borra nada.
 * @returns {{nuevas: Array, cambian: Array, quedan: number}}
 *   nuevas: no estaban · cambian: las de la copia son posteriores
 *   quedan: distintas, pero lo de este dispositivo es posterior
 */
export function compararCopia(propias, ajenas) {
  const mias = new Map(propias.map(x => [clave(x), x])), r = { nuevas: [], cambian: [], quedan: 0 };
  for (const x of ajenas) {
    const mia = mias.get(clave(x));
    if (!mia) r.nuevas.push(x);
    else if (iguales(mia.fila, x.fila)) continue;
    else if (x.t > (mia.t ?? 0)) r.cambian.push(x);
    else r.quedan++;
  }
  return r;
}

/** «1 establecimiento, 2 lotes y 8 parcelas». Lo archivado va en la copia pero no se cuenta. */
export function contarFilas(filas) {
  const vivas = filas.filter(({ fila: f }) => !f.archivado && f.activa !== false && f.activo !== false);
  const partes = NOMBRES.map(([t, uno, varios]) => [vivas.filter(x => x.tabla === t).length, uno, varios])
    .filter(([n]) => n).map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0] ?? 'nada';
}
