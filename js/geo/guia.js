// Guía para armar un cerco en el campo: a qué punto ir, hacia dónde y cuándo se
// llegó. No toca la pantalla ni los sensores: recibe lecturas y devuelve qué mostrar.
//
// El plan se guarda con el cerco. Cada parada tiene el lugar calculado (`punto`) y,
// cuando se coloca, el lugar donde quedó de verdad (`real`).

import { distancia } from './superficie.js';

/** Radios de aviso que se pueden elegir, en metros. Los pidió el usuario. */
export const RADIOS = [5, 10];
/** Con más error que este se avisa que la señal es floja. */
export const PRECISION_FLOJA_M = 15;

const LEJOS_M = 30;               // colocar a más de esto pide confirmar
const MISMO_LUGAR_M = 1;          // dos paradas a menos de esto son la misma
const EN_VEHICULO_MS = 2;         // unos 7 km/h: ahí la chapa desvía la brújula
const CAMINANDO_MS = 0.7;         // por debajo, el GPS no sabe para dónde se va

const grados = r => r * 180 / Math.PI, rad = g => g * Math.PI / 180;
const enVuelta = g => ((g % 360) + 360) % 360;
const redondo = ([lon, lat]) => [+lon.toFixed(7), +lat.toFixed(7)];     // 1 cm

// ------------------------------------------------------------------- plan
/**
 * @param {object} o
 * @param {string} o.terreno   id del lote o de la parcela subdividida
 * @param {object} o.eleccion  lo elegido en la pantalla del cerco
 * @param {Array}  o.limites   [{ id, nombre }] que se van a armar
 * @param {object} o.cuenta    salida de `materiales`
 */
export const planDeArmado = ({ terreno, eleccion, limites, cuenta }) => ({
  terreno, eleccion,
  limites: limites.map(({ id, nombre }) => ({ id, nombre })),
  tramos: cuenta.tramos,
  paradas: cuenta.paradas.map(({ tipo, punto }) => ({ tipo, punto: redondo(punto) })),
});

/** Pasa a un plan nuevo lo ya colocado que cae en el mismo lugar. `perdidas`: lo que no. */
export function heredar(plan, viejo) {
  const paradas = plan.paradas.slice(), usadas = new Set();
  let perdidas = 0;
  for (const v of viejo?.paradas ?? []) {
    const i = paradas.findIndex((p, k) => !usadas.has(k) && p.tipo === v.tipo && distancia(p.punto, v.punto) < MISMO_LUGAR_M);
    if (i < 0) { if (v.real) perdidas++; continue; }
    usadas.add(i);
    paradas[i] = { ...v, punto: paradas[i].punto };
  }
  return { plan: { ...plan, paradas }, perdidas };
}

/** Une dos copias del mismo plan: en cada parada vale lo último que se marcó. */
export function fusionar(propio, otro) {
  if (!otro || otro.terreno !== propio.terreno || otro.paradas?.length !== propio.paradas.length ||
      otro.paradas.some((p, i) => distancia(p.punto, propio.paradas[i].punto) >= MISMO_LUGAR_M)) return propio;
  return { ...propio, paradas: propio.paradas.map((p, i) => ((otro.paradas[i].t ?? 0) > (p.t ?? 0) ? otro.paradas[i] : p)) };
}

const conParada = (plan, i, nueva) => ({ ...plan, paradas: plan.paradas.map((p, k) => (k === i ? nueva : p)) });
const limpia = ({ tipo, punto }) => ({ tipo, punto });

/** `t` son milisegundos: sirve para saber qué marca es la última. */
export const colocar = (plan, i, { punto, precision, t }) =>
  conParada(plan, i, { ...limpia(plan.paradas[i]), real: redondo(punto), precision: Math.round(precision * 10) / 10, t });
export const saltear = (plan, i, t) => conParada(plan, i, { ...limpia(plan.paradas[i]), salteada: true, t });
export const deshacer = (plan, i, t) => conParada(plan, i, { ...limpia(plan.paradas[i]), t });

/** La última que se colocó o se salteó, o null. */
export function ultimaMarcada(plan) {
  let mejor = null;
  plan.paradas.forEach((p, i) => {
    if ((p.real || p.salteada) && (mejor === null || p.t > plan.paradas[mejor].t)) mejor = i;
  });
  return mejor;
}

export function avance({ paradas }) {
  const puestas = paradas.filter(p => p.real).length, salteadas = paradas.filter(p => p.salteada).length;
  return { total: paradas.length, puestas, salteadas, faltan: paradas.length - puestas - salteadas };
}

// ------------------------------------------------------------- a dónde ir
/**
 * Próxima parada, o null si no queda ninguna. Primero se termina el hilo en el que se
 * está, avanzando hacia la vecina; después se empieza por la punta más cercana de otro.
 * @param {number|null} ultima      parada recién marcada
 * @param {number[]|null} posicion  [lon, lat] donde está la persona
 * @param {boolean} salteadas       volver también a las salteadas
 */
export function siguiente(plan, { ultima = null, posicion = null, salteadas = false } = {}) {
  const pendiente = i => !plan.paradas[i].real && (salteadas || !plan.paradas[i].salteada);
  const mejor = (lista, medida) => lista.reduce((m, i) => (m === null || medida(i) < medida(m) ? i : m), null);
  if (ultima !== null) {
    const vecinas = new Map();      // parada -> a cuántos lugares está sobre el hilo
    for (const { paradas } of plan.tramos) {
      paradas.forEach((x, desde) => { if (x === ultima) paradas.forEach((i, k) => {
        if (pendiente(i)) vecinas.set(i, Math.min(vecinas.get(i) ?? Infinity, Math.abs(k - desde)));
      }); });
    }
    if (vecinas.size) return mejor([...vecinas.keys()], i => vecinas.get(i));
  }
  const puntas = plan.tramos.flatMap(({ paradas }) => { const f = paradas.filter(pendiente); return f.length ? [f[0], f.at(-1)] : []; });
  const desde = posicion ?? plan.paradas[ultima]?.punto ?? null;
  return mejor(puntas, i => (desde ? distancia(desde, plan.paradas[i].punto) : 0));
}

const vecinasDe = (plan, i) => plan.tramos.flatMap(({ paradas }) =>
  paradas.flatMap((x, k) => (x === i ? [paradas[k - 1], paradas[k + 1]] : []))).filter(x => x !== undefined && x !== i);

/** Nunca más de la mitad de lo que hay hasta la vecina: si no, avisaría parado en la anterior. */
export function radioUtil(plan, i, radio) {
  const d = Math.min(Infinity, ...vecinasDe(plan, i).map(v => distancia(plan.paradas[v].punto, plan.paradas[i].punto)));
  return Math.min(radio, d / 2);
}

/** Metros calculados desde la vecina ya colocada, para poder contarlos a pasos. */
export function desdeLaAnterior(plan, i) {
  const puestas = vecinasDe(plan, i).filter(v => plan.paradas[v].real).sort((a, b) => plan.paradas[b].t - plan.paradas[a].t);
  return puestas.length ? distancia(plan.paradas[puestas[0]].punto, plan.paradas[i].punto) : null;
}

/** Nombre de los límites a los que pertenece una parada. */
export const limitesDe = (plan, i) => [...new Set(plan.tramos.filter(t => t.paradas.includes(i)).map(t => plan.limites[t.limite]?.nombre))].filter(Boolean);

// ------------------------------------------------------------------ rumbo
/** Rumbo en grados desde el norte, de un punto [lon, lat] a otro. */
export function rumbo(a, b) {
  const [la, lb] = [rad(a[1]), rad(b[1])], d = rad(b[0] - a[0]);
  return enVuelta(grados(Math.atan2(Math.sin(d) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(d))));
}

/** Diferencia más corta entre dos rumbos, de -180 a 180. Positivo es a la derecha. */
export const diferencia = (hacia, desde) => enVuelta(hacia - desde + 180) - 180;

export const cardinal = g => ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(enVuelta(g) / 45) % 8];

/** Qué hacer con lo que marca la flecha, en palabras. */
export function haciaDonde(dif) {
  const d = Math.abs(dif);
  if (d <= 15) return 'Derecho';
  if (d >= 150) return 'Atrás tuyo';
  return `${d <= 50 ? 'Un poco a' : 'A'} la ${dif > 0 ? 'derecha' : 'izquierda'}`;
}

/**
 * Rumbo de la brújula a partir del aviso del teléfono, o null si no sirve.
 * El iPhone lo da directo. Los demás dan el giro al revés, y solo vale si está
 * referido al norte.
 */
export function leerBrujula(e, giroPantalla = 0) {
  if (Number.isFinite(e.webkitCompassHeading)) {
    return e.webkitCompassAccuracy < 0 ? null : enVuelta(e.webkitCompassHeading + giroPantalla);
  }
  const alNorte = e.type === 'deviceorientationabsolute' || e.absolute === true;
  return alNorte && Number.isFinite(e.alpha) ? enVuelta(360 - e.alpha + giroPantalla) : null;
}

/** La brújula tiembla: cada lectura mueve la aguja solo una parte. */
export const suavizar = (antes, ahora) => (antes === null ? ahora : enVuelta(antes + diferencia(ahora, antes) * 0.35));

/**
 * Para dónde apunta el teléfono. En la camioneta vale la dirección en que se mueve;
 * a pie, la brújula. Sin brújula, a pie también vale el movimiento.
 * @param {{h:number, t:number}|null} brujula
 * @param {{h:number, v:number, t:number}|null} marcha  dirección y velocidad (m/s) del GPS
 */
export function rumboDelTelefono(brujula, marcha, ahora) {
  const reciente = (x, ms) => x && ahora - x.t < ms;
  if (reciente(marcha, 3000) && marcha.v > EN_VEHICULO_MS) return marcha.h;
  if (reciente(brujula, 3000)) return brujula.h;
  return reciente(marcha, 5000) && marcha.v > CAMINANDO_MS ? marcha.h : null;
}

// --------------------------------------------------------------- posición
/** Suma una lectura del GPS { punto, precision, t } y deja las de los últimos segundos. */
export const sumarLectura = (lecturas, nueva) => [...lecturas.filter(l => nueva.t - l.t <= 5000), nueva];

/** La más precisa de los últimos segundos, sin contar las de antes de moverse. */
export function mejorLectura(lecturas, ahora) {
  const ultima = lecturas.at(-1);
  if (!ultima || ahora - ultima.t > 20000) return null;
  return lecturas.filter(l => ahora - l.t <= 5000 && distancia(l.punto, ultima.punto) <= 3)
    .reduce((m, l) => (l.precision < m.precision ? l : m), ultima);
}

/** Entra con el radio y sale un poco más lejos, para que el aviso no titile en el borde. */
export const enZona = (estaba, metros, radio) => metros <= (estaba ? radio * 1.5 + 2 : radio);

export const quedaLejos = metros => metros > LEJOS_M;
