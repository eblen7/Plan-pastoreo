// Cerco interno de una división: qué límites hay que armar, cuántos metros de
// hilo llevan y dónde van las varillas y los postes.
//
// Los lados que caen sobre el contorno no cuentan, porque ahí ya hay alambrado:
// el del lote o, para las subparcelas, el de su parcela. El límite entre dos
// vecinas cuenta una sola vez.

import { origenDe, aPlano, aGrados, normalizar, puntoAdentro, alContorno, cruceSegmentos } from './dividir.js';
import { leerNumero } from '../core/lectura.js';

// Dos límites a menos de esto son el mismo. La división de la app los deja
// exactos; hace falta para las parcelas dibujadas o corregidas a mano.
const TOLERANCIA_M = 1;

/**
 * Distancias de inicio, en metros. Todas se pueden cambiar en la pantalla.
 *   movil: 25 la pidió el usuario; coincide con Bavera, UNRC 2009, hilo con carretel.
 *   semi:  propuesta aceptada por el usuario el 29/12/2026. Varilla cada 30 y poste
 *          cada 300, entre lo que dan Bavera (25 a 30 y 150 a 300) y Tec-Metal 2002
 *          (30 a 35, con esquinero cada 300).
 */
export const CERCOS = {
  movil: { nombre: 'Hilo móvil', varillas: 25 },
  semi: { nombre: 'Semipermanente', varillas: 30, postes: 300 },
};

const anillosDe = geo => (geo?.type === 'MultiPolygon' ? geo.coordinates.map(c => c[0])
  : geo?.type === 'Polygon' ? [geo.coordinates[0]] : []);
const metrosEntre = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const cercaDe = (q, anillos) => Math.min(Infinity, ...anillos.map(p => alContorno(q, p).metros));

/**
 * @param {object} terreno     contorno que ya tiene alambrado, en grados
 * @param {object[]} parcelas  polígonos en grados
 * @returns {{limites: Array<{entre:[number, number|null], metros:number,
 *            tramos:Array<{puntos:Array, metros:number, sueltas:[boolean,boolean]}>}>, vuelta:Function}}
 *   `entre` son las posiciones de las dos parcelas, o null si del otro lado no hay
 *   ninguna. `puntos` está en metros y `vuelta` lo pasa a grados. `sueltas` marca las
 *   puntas que no llegan al contorno, como las de un abanico en la aguada.
 */
export function limitesInternos(terreno, parcelas) {
  const borde = anillosDe(terreno);
  if (!borde.length) throw new Error('Falta el contorno dibujado para saber qué límites hay que armar.');
  const origen = origenDe(borde[0]);
  const plano = a => normalizar(a.map(aPlano(origen)));
  const contorno = borde.map(plano), dibujos = parcelas.map(g => anillosDe(g).map(plano));
  const vertices = [...contorno, ...dibujos.flat()].flat();
  const segmentos = new Map();      // 'i-j' -> pedazos sueltos

  dibujos.forEach((anillos, i) => anillos.forEach(p => p.forEach((A, k) => {
    const B = p[(k + 1) % p.length], L = metrosEntre(A, B);
    if (L < 1e-6) return;
    const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    // Se corta donde puede cambiar de vecina, de alambrado o salir del contorno.
    const cortes = [0, 1];
    for (const v of vertices) {
      const d = [v[0] - A[0], v[1] - A[1]];
      const t = (d[0] * u[0] + d[1] * u[1]) / L;
      if (t > 0 && t < 1 && Math.abs(d[0] * u[1] - d[1] * u[0]) < TOLERANCIA_M) cortes.push(t);
    }
    for (const c of contorno) c.forEach((C, m) => {
      const t = cruceSegmentos(A, B, C, c[(m + 1) % c.length]);
      if (t !== null) cortes.push(t);
    });
    cortes.sort((x, y) => x - y);
    const en = t => [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])];
    for (let m = 1; m < cortes.length; m++) {
      const [t0, t1] = [cortes[m - 1], cortes[m]];
      if ((t1 - t0) * L < 1e-6) continue;
      const medio = en((t0 + t1) / 2);
      if (cercaDe(medio, contorno) < TOLERANCIA_M || !contorno.some(c => puntoAdentro(medio, c))) continue;
      let vecina = null, aCuanto = TOLERANCIA_M;
      dibujos.forEach((d, j) => {
        const x = j === i ? Infinity : cercaDe(medio, d);
        if (x < aCuanto) { vecina = j; aCuanto = x; }
      });
      if (vecina !== null && vecina < i) continue;      // ya se contó desde la otra
      const clave = `${i}-${vecina}`;
      if (!segmentos.has(clave)) segmentos.set(clave, { entre: [i, vecina], pedazos: [] });
      segmentos.get(clave).pedazos.push([en(t0), en(t1)]);
    }
  })));

  const limites = [...segmentos.values()].map(({ entre, pedazos }) => {
    const tramos = unir(pedazos).map(puntos => ({ puntos, metros: largo(puntos),
      sueltas: [puntos[0], puntos.at(-1)].map(q => cercaDe(q, contorno) >= TOLERANCIA_M) }))
      .filter(t => t.metros >= TOLERANCIA_M);
    return { entre, tramos, metros: tramos.reduce((s, t) => s + t.metros, 0) };
  }).filter(l => l.tramos.length);
  return { limites, vuelta: aGrados(origen) };
}

const largo = puntos => puntos.slice(1).reduce((s, q, i) => s + metrosEntre(puntos[i], q), 0);

/** Encadena pedazos seguidos y saca los vértices que quedan en línea recta. */
function unir(pedazos) {
  const faltan = pedazos.slice(), tramos = [];
  const pegados = (a, b) => metrosEntre(a, b) < 0.01;
  while (faltan.length) {
    const t = faltan.shift();
    for (let sigue = true; sigue;) {
      sigue = false;
      for (let i = 0; i < faltan.length; i++) {
        const [a, b] = faltan[i];
        if (pegados(t.at(-1), a)) t.push(b);
        else if (pegados(b, t[0])) t.unshift(a);
        else continue;
        faltan.splice(i, 1);
        sigue = true;
        break;
      }
    }
    tramos.push(t.filter((q, i) => {
      if (!i || i === t.length - 1) return true;
      const [a, b] = [t[i - 1], t[i + 1]], L = metrosEntre(a, b);
      return L < 0.01 || Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / L > 0.05;
    }));
  }
  return tramos;
}

/**
 * Varillas y postes de los límites elegidos. Se reparten parejo, sin pasar la
 * distancia pedida: 240 m con varillas cada 25 llevan 9, a 24 m una de otra.
 * En cada quiebre y en cada punta suelta va una sola, aunque la compartan varios
 * hilos. Contra el alambrado existente el hilo se ata, salvo que se pidan postes.
 *
 * @param {{entreVarillas:number, entrePostes:number|null, postesEnPuntas:boolean, hilos:number}} o
 *        sin `entrePostes` todo es varilla
 * @returns {{metros:number, metrosHilo:number, varillas:number, postes:number,
 *            puntos:Array<{tipo:'varilla'|'poste', punto:[number,number]}>,
 *            paradas:Array<{tipo:'varilla'|'poste'|'atar', punto:[number,number]}>,
 *            tramos:Array<{limite:number, paradas:number[]}>}}
 *   `paradas` suma a los puntos dónde se ata el hilo. `tramos` da su orden sobre cada
 *   hilo; una punta que comparten varios hilos es la misma parada en todos.
 */
export function materiales({ limites, vuelta }, { entreVarillas, entrePostes = null, postesEnPuntas = false, hilos = 1 }) {
  const paradas = [], nudos = [], tramos = [];
  const firme = entrePostes ? 'poste' : 'varilla';
  const partes = (metros, cada) => Math.max(1, Math.ceil(metros / cada - 1e-6));
  const nudo = (q, tipo) => {
    let n = nudos.find(x => metrosEntre(x.q, q) < TOLERANCIA_M);
    if (!n) {
      nudos.push(n = { q, i: paradas.length });
      paradas.push({ tipo, punto: vuelta(q) });
    } else if (tipo !== 'atar') paradas[n.i].tipo = tipo;
    return n.i;
  };
  limites.forEach((l, limite) => l.tramos.forEach(({ puntos: p, sueltas }) => {
    const fila = [];
    tramos.push({ limite, paradas: fila });
    p.forEach((q, i) => {
      const punta = i === 0 ? 0 : i === p.length - 1 ? 1 : null;
      fila.push(nudo(q, punta === null || sueltas[punta] || (entrePostes && postesEnPuntas) ? firme : 'atar'));
      if (punta === 1) return;
      const b = p[i + 1], L = metrosEntre(q, b);
      // Se cuenta sobre los metros enteros que se muestran: el dibujo no da para más.
      const m = Math.round(L), conPoste = entrePostes ? partes(m, entrePostes) : 1;
      const porPoste = partes(m / conPoste, entreVarillas), total = conPoste * porPoste;
      for (let k = 1; k < total; k++) {
        const t = k / total;
        fila.push(paradas.length);
        paradas.push({ tipo: k % porPoste ? 'varilla' : firme, punto: vuelta([q[0] + t * (b[0] - q[0]), q[1] + t * (b[1] - q[1])]) });
      }
    });
  }));
  const puntos = paradas.filter(x => x.tipo !== 'atar');
  const metros = limites.reduce((s, l) => s + l.metros, 0);
  const cuantos = tipo => puntos.filter(x => x.tipo === tipo).length;
  return { metros, metrosHilo: metros * hilos, varillas: cuantos('varilla'), postes: cuantos('poste'), puntos, paradas, tramos };
}

/** Lo que se propone al abrir: entre parcelas, semipermanente; entre subparcelas, hilo móvil. */
export const cercoInicial = esSubdivision => ({
  tipo: esSubdivision ? 'movil' : 'semi',
  varillas: { movil: String(CERCOS.movil.varillas), semi: String(CERCOS.semi.varillas) },
  postes: String(CERCOS.semi.postes), puntas: true, hilos: '1', sacados: [],
});

/** Lo escrito en la pantalla, listo para `materiales`, o qué hay que corregir. */
export function leerCerco({ tipo, varillas, postes, puntas, hilos }) {
  const semi = tipo === 'semi';
  const [entreVarillas, entrePostes, n] = [leerNumero(varillas[tipo]), semi ? leerNumero(postes) : null, leerNumero(hilos)];
  const error = !(entreVarillas >= 1) ? 'La distancia entre varillas tiene que ser un número de metros, de 1 en adelante.'
    : semi && !(entrePostes >= entreVarillas) ? 'La distancia entre postes no puede ser menor que la distancia entre varillas.'
    : !(Number.isInteger(n) && n >= 1) ? 'La cantidad de hilos tiene que ser un número entero, de 1 en adelante.' : null;
  return error ? { error, opciones: null } : { error: null, opciones: { entreVarillas, entrePostes, postesEnPuntas: semi && puntas, hilos: n } };
}
