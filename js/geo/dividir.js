// División de un lote en N parcelas, de igual superficie o de las que se pidan.
//
// Trabaja en un plano local en metros, con origen en el centroide del lote, y
// devuelve GeoJSON en grados. A la escala de un lote el error de la proyección
// es despreciable; las hectáreas que se muestran se miden igual con
// superficie.js, que es geodésico.
//
// Dos repartos:
//   franjas  tiras paralelas, cortadas perpendicularmente al eje largo
//   abanico  gajos que convergen en la aguada
// y un criterio que elige entre los dos según dónde esté la aguada.

const R = 6371008.8;              // radio medio terrestre, igual que superficie.js
const RAD = Math.PI / 180;

// --------------------------------------------------------------- proyección

export function origenDe(anillo) {
  let sx = 0, sy = 0;
  for (const [lon, lat] of anillo) { sx += lon; sy += lat; }
  return [sx / anillo.length, sy / anillo.length];
}
export const aPlano = ([lon0, lat0]) => ([lon, lat]) =>
  [(lon - lon0) * RAD * R * Math.cos(lat0 * RAD), (lat - lat0) * RAD * R];
export const aGrados = ([lon0, lat0]) => ([x, y]) =>
  [lon0 + x / (RAD * R * Math.cos(lat0 * RAD)), lat0 + y / (RAD * R)];

// ------------------------------------------------------------- utilidades

/** Área con signo por la fórmula del agrimensor. Positiva si va antihorario. */
export function areaFirmada(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a / 2;
}
export const area = p => Math.abs(areaFirmada(p));

/** Quita el vértice repetido del cierre y orienta antihorario. */
export function normalizar(p) {
  const q = p.slice();
  if (q.length > 1) {
    const [a, b] = [q[0], q[q.length - 1]];
    if (a[0] === b[0] && a[1] === b[1]) q.pop();
  }
  return areaFirmada(q) < 0 ? q.reverse() : q;
}

/**
 * Recorta un polígono y se queda con el lado donde f(p) >= 0 (Sutherland-
 * Hodgman). f tiene que ser lineal para que el punto de cruce se pueda
 * interpolar; con eso alcanza para semiplanos, que es lo único que usamos.
 */
export function recortar(p, f) {
  const salida = [];
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [A, B] = [p[j], p[i]];
    const [fa, fb] = [f(A), f(B)];
    if (fa >= 0 && fb >= 0) salida.push(B);
    else if (fa >= 0 && fb < 0) salida.push(cruce(A, B, fa, fb));
    else if (fa < 0 && fb >= 0) { salida.push(cruce(A, B, fa, fb)); salida.push(B); }
  }
  return salida;
}
const cruce = (A, B, fa, fb) => {
  const t = fa / (fa - fb);
  return [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])];
};

/**
 * Busca por bisección el parámetro con el que el recorte deja el área pedida.
 * El área recortada crece de forma monótona con el parámetro, así que la
 * bisección converge siempre.
 */
function buscar(areaDe, lo, hi, objetivo, pasos = 60) {
  for (let i = 0; i < pasos; i++) {
    const m = (lo + hi) / 2;
    if (areaDe(m) < objetivo) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

/** Dirección del lado más largo del rectángulo mínimo que envuelve al polígono. */
export function ejeLargo(p) {
  let mejor = { ancho: Infinity, dir: [1, 0] };
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [dx, dy] = [p[i][0] - p[j][0], p[i][1] - p[j][1]];
    const L = Math.hypot(dx, dy);
    if (L < 1e-9) continue;
    const u = [dx / L, dy / L], v = [-u[1], u[0]];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of p) {
      const pu = q[0] * u[0] + q[1] * u[1], pv = q[0] * v[0] + q[1] * v[1];
      if (pu < u0) u0 = pu; if (pu > u1) u1 = pu;
      if (pv < v0) v0 = pv; if (pv > v1) v1 = pv;
    }
    const [lu, lv] = [u1 - u0, v1 - v0];
    const ancho = Math.min(lu, lv);
    if (ancho < mejor.ancho) mejor = { ancho, dir: lu >= lv ? u : v };
  }
  return mejor.dir;
}

// -------------------------------------------------------------- validación

/** ¿Algún lado del contorno cruza a otro? Tocarse en un vértice no cuenta. */
function seCruza(p) {
  const giro = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = [p[i], p[(i + 1) % n]];
    for (let j = i + 2; j < n; j++) {
      const [c, d] = [p[j], p[(j + 1) % n]];
      if (giro(a, b, c) * giro(a, b, d) < 0 && giro(c, d, a) * giro(c, d, b) < 0) return true;
    }
  }
  return false;
}

/**
 * Contorno del lote en el plano, con las funciones para ir y volver. Si el
 * dibujo no sirve para dividir, lo dice en vez de devolver una cuenta falsa.
 */
function contornoDe(geo) {
  if (!geo) throw new Error('Este lote no tiene el contorno dibujado.');
  if (geo.type === 'MultiPolygon') {
    throw new Error('Este lote tiene varias partes separadas: para dividirlo, cargá cada parte como un lote.');
  }
  const anillo = geo.coordinates?.[0];
  if (!Array.isArray(anillo) || anillo.length < 4) throw new Error('El lote no es un polígono válido.');
  const origen = origenDe(anillo);
  const hacia = aPlano(origen), vuelta = aGrados(origen);
  const p = normalizar(anillo.map(hacia));
  if (seCruza(p)) throw new Error('El contorno del lote se cruza a sí mismo: hay que redibujarlo.');
  if (!(area(p) > 1)) throw new Error('El contorno del lote no encierra superficie: hay que redibujarlo.');
  return { p, hacia, vuelta };
}

// ----------------------------------------------------------------- repartos

/** Qué parte del total queda acumulada antes del corte k. Sin proporciones, partes iguales. */
const acumulado = (n, proporciones) => {
  if (!proporciones) return k => k / n;
  const suma = proporciones.reduce((t, x) => t + x, 0);
  return k => proporciones.slice(0, k).reduce((t, x) => t + x, 0) / suma;
};

/** N tiras cortadas perpendicularmente a `dir`, iguales o según `proporciones`. */
export function franjas(p, n, dir, proporciones = null) {
  const hastaCorte = acumulado(n, proporciones);
  const u = dir ?? ejeLargo(p);
  const proy = q => q[0] * u[0] + q[1] * u[1];
  let lo = Infinity, hi = -Infinity;
  for (const q of p) { const t = proy(q); if (t < lo) lo = t; if (t > hi) hi = t; }
  const total = area(p);
  const areaHasta = t => area(recortar(p, q => t - proy(q)));
  const cortes = [];
  for (let k = 1; k < n; k++) cortes.push(buscar(areaHasta, lo, hi, hastaCorte(k) * total));
  const bordes = [lo - 1, ...cortes, hi + 1];
  return bordes.slice(0, -1).map((a, i) => {
    const b = bordes[i + 1];
    return recortar(recortar(p, q => proy(q) - a), q => b - proy(q));
  });
}

/**
 * N gajos que convergen en `centro`, iguales o según `proporciones`. Se barre desde el ángulo
 * `desde` hasta `hasta`: la vuelta entera si el centro está adentro.
 */
export function abanico(p, n, centro, { desde = -Math.PI, hasta = desde + 2 * Math.PI, proporciones = null } = {}) {
  const hastaCorte = acumulado(n, proporciones);
  const total = area(p);
  const rayo = a => [Math.cos(a), Math.sin(a)];
  const ladoIzq = (a) => { const d = rayo(a);
    return q => d[0] * (q[1] - centro[1]) - d[1] * (q[0] - centro[0]); };
  // área barrida desde `desde` hasta el ángulo a
  const barrida = a => {
    if (a >= hasta - 1e-12) return total;
    let trozo = recortar(p, ladoIzq(desde));
    trozo = recortar(trozo, q => -ladoIzq(a)(q));
    // un sector de más de media vuelta no es intersección de dos semiplanos:
    // se parte en dos y se suman
    if (a - desde > Math.PI) {
      const medio = desde + Math.PI;
      const t1 = recortar(recortar(p, ladoIzq(desde)), q => -ladoIzq(medio)(q));
      const t2 = recortar(recortar(p, ladoIzq(medio)), q => -ladoIzq(a)(q));
      return area(t1) + area(t2);
    }
    return area(trozo);
  };
  const angulos = [desde];
  for (let k = 1; k < n; k++)
    angulos.push(buscar(barrida, angulos[k - 1], hasta, hastaCorte(k) * total));
  angulos.push(hasta);
  return angulos.slice(0, -1).map((a, i) => {
    const b = angulos[i + 1];
    if (b - a <= Math.PI + 1e-9)
      return recortar(recortar(p, ladoIzq(a)), q => -ladoIzq(b)(q));
    // Gajo de más de media vuelta: pasa con 2 o 3 parcelas y la aguada corrida.
    // Se recortan sus dos mitades y se unen por el rayo que comparten.
    const m = (a + b) / 2;
    return unirGajos(recortar(recortar(p, ladoIzq(a)), q => -ladoIzq(m)(q)),
                     recortar(recortar(p, ladoIzq(m)), q => -ladoIzq(b)(q)), centro);
  });
}

/** Une dos gajos vecinos que se tocan en `centro` y a lo largo de un rayo. */
function unirGajos(g1, g2, centro) {
  if (g1.length < 3) return g2;
  if (g2.length < 3) return g1;
  const lejos = (q, r) => Math.hypot(q[0] - r[0], q[1] - r[1]);
  const desdeElCentro = g => {
    let k = 0;
    g.forEach((q, i) => { if (lejos(q, centro) < lejos(g[k], centro)) k = i; });
    return [...g.slice(k), ...g.slice(0, k)];
  };
  const [x, y] = [desdeElCentro(g1), desdeElCentro(g2)];
  // x termina donde y empieza después del centro: ese tramo va y vuelve.
  const comparten = lejos(x[x.length - 1], y[1]) < 1e-6;
  return [...x, ...y.slice(comparten ? 2 : 0)];
}

// ------------------------------------------------------ rumbo y ubicación

/** Dirección de corte para que los alambrados corran al rumbo pedido, en grados desde el norte. */
const direccionDeCorte = rumbo => [Math.cos(rumbo * RAD), -Math.sin(rumbo * RAD)];
/** Rumbo, de 0 a 180, de los alambrados que se cortan perpendiculares a `dir`. */
const rumboDe = dir => ((Math.atan2(-dir[1], dir[0]) / RAD) % 180 + 180) % 180;

/** Punto del contorno más cercano a q, con la distancia y el lado al que pertenece. */
export function alContorno(q, p) {
  let mejor = { metros: Infinity };
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [A, B] = [p[j], p[i]], d = [B[0] - A[0], B[1] - A[1]];
    const L2 = d[0] ** 2 + d[1] ** 2;
    if (!L2) continue;
    const t = Math.min(1, Math.max(0, ((q[0] - A[0]) * d[0] + (q[1] - A[1]) * d[1]) / L2));
    const punto = [A[0] + t * d[0], A[1] + t * d[1]];
    const metros = Math.hypot(q[0] - punto[0], q[1] - punto[1]);
    if (metros < mejor.metros) mejor = { metros, punto, lado: d };
  }
  return mejor;
}

/** Dónde está un punto respecto del lote: adentro o afuera, y a cuántos metros del alambrado. */
export function situarEnLote(geo, punto) {
  const { p, hacia } = contornoDe(geo);
  const q = hacia(punto);
  return { adentro: puntoAdentro(q, p), metros: alContorno(q, p).metros };
}

/**
 * Desde qué ángulo barrer el abanico. Con la aguada adentro se arranca hacia el
 * alambrado más cercano, para que ese tramo corto separe el primer gajo del
 * último. Con la aguada en el borde o afuera se barre solo lo que ocupa el lote.
 */
function barridoDesde(centro, p, giro) {
  const { metros, punto, lado } = alContorno(centro, p);
  const enBorde = metros < 1e-6;
  // p va antihorario: a la derecha de cada lado está el afuera.
  const haciaBorde = enBorde ? Math.atan2(-lado[0], lado[1])
                             : Math.atan2(punto[1] - centro[1], punto[0] - centro[0]);
  if (!enBorde && puntoAdentro(centro, p)) return { desde: haciaBorde + giro * RAD };
  const lejosDelLote = enBorde ? haciaBorde : haciaBorde + Math.PI;
  let lo = Infinity, hi = -Infinity;
  for (const q of p) {
    if (Math.hypot(q[0] - centro[0], q[1] - centro[1]) < 1e-6) continue;
    const a = Math.atan2(q[1] - centro[1], q[0] - centro[0]) - lejosDelLote;
    const v = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return { desde: lejosDelLote + lo, hasta: lejosDelLote + hi };
}

/**
 * ¿La parcela quedó en pedazos? El recorte los deja unidos por una línea que va
 * y vuelve sobre el corte: dos lados encimados en sentidos opuestos.
 */
export function enPedazos(p) {
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i], p[(i + 1) % p.length]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.1) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const largo = q => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1];
    const aparte = q => Math.abs((q[0] - a[0]) * u[1] - (q[1] - a[1]) * u[0]);
    for (let j = i + 1; j < p.length; j++) {
      const [c, d] = [p[j], p[(j + 1) % p.length]];
      if (aparte(c) > 0.01 || aparte(d) > 0.01 || largo(c) <= largo(d)) continue;
      if (Math.min(L, largo(c)) - Math.max(0, largo(d)) > 0.1) return true;
    }
  }
  return false;
}

// ------------------------------------------------------- criterio y fachada

/**
 * Elige el reparto. Si la aguada está adentro y cerca del centro, conviene el
 * abanico: todas las parcelas tocan el agua y no hace falta callejón. Si está
 * en un borde, afuera, o no hay, van franjas con el callejón por el costado.
 */
export function elegirReparto(p, aguada) {
  if (!aguada) return 'franjas';
  const c = [0, 0];
  for (const q of p) { c[0] += q[0] / p.length; c[1] += q[1] / p.length; }
  let radio = 0;
  for (const q of p) radio = Math.max(radio, Math.hypot(q[0] - c[0], q[1] - c[1]));
  const adentro = area(recortar(p, () => 1)) > 0 && puntoAdentro(aguada, p);
  const d = Math.hypot(aguada[0] - c[0], aguada[1] - c[1]);
  return (adentro && d < 0.35 * radio) ? 'abanico' : 'franjas';
}

export function puntoAdentro([x, y], p) {
  let dentro = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/**
 * Divide un lote de GeoJSON en n parcelas.
 * @param {{type:string, coordinates:Array}} geo  Polygon en grados
 * @param {number} n
 * @param {{aguada?: [number,number], reparto?: 'franjas'|'abanico', rumbo?: number, giro?: number,
 *         proporciones?: number[]}} opciones
 *        sin `reparto` ni `rumbo`, los propone la app. `rumbo` es hacia dónde corren
 *        los alambrados de las franjas, en grados desde el norte; `giro`, cuántos
 *        grados se gira el abanico, y solo cuenta con la aguada adentro. `proporciones`,
 *        una por parcela, da superficies distintas; pueden ser hectáreas
 * @returns {{reparto:string, sugerido:string, rumbo:number, enPedazos:number[],
 *            parcelas:Array<{type:'Polygon',coordinates:Array}>}}
 */
export function dividirLote(geo, n, { aguada = null, reparto = null, rumbo = null, giro = 0, proporciones = null } = {}) {
  if (!Number.isInteger(n) || n < 2) throw new Error('Hacen falta al menos 2 parcelas.');
  if (proporciones && (proporciones.length !== n || !proporciones.every(x => x > 0))) {
    throw new Error('Cada parcela tiene que tener una superficie mayor que cero.');
  }
  const { p, hacia, vuelta } = contornoDe(geo);
  const ag = aguada ? hacia(aguada) : null;
  const sugerido = elegirReparto(p, ag);
  const modo = reparto ?? sugerido;
  if (modo === 'abanico' && !ag) throw new Error('Para repartir en abanico hace falta una aguada.');

  // El eje largo puede apuntar para cualquiera de los dos lados: se pasa por el
  // rumbo para que la parcela 1 no cambie de punta al mover la orientación.
  const dir = direccionDeCorte(rumbo ?? rumboDe(ejeLargo(p)));
  const crudas = modo === 'abanico'
    ? abanico(p, n, ag, { ...barridoDesde(ag, p, giro), proporciones })
    : franjas(p, n, dir, proporciones);
  const partes = crudas.filter(t => t.length >= 3 && area(t) > 1);       // descarta astillas
  const total = area(p), hastaCorte = acumulado(n, proporciones);
  const pedida = i => (hastaCorte(i + 1) - hastaCorte(i)) * total;
  if (modo === 'abanico' && crudas.some((t, i) => Math.abs(area(t) - pedida(i)) > 0.001 * total / n)) {
    throw new Error('Desde esa aguada el lote no se puede repartir en abanico. Usá franjas o elegí otra.');
  }

  return {
    reparto: modo,
    sugerido,
    rumbo: rumboDe(dir),
    enPedazos: partes.flatMap((t, i) => (enPedazos(t) ? [i] : [])),
    parcelas: partes
      .map(t => ({ type: 'Polygon', coordinates: [[...t.map(vuelta), vuelta(t[0])]] })),
  };
}

// ------------------------------------------------------------- el callejón
//
// El callejón puede caer entero afuera del lote, entero adentro, o cruzarlo en
// parte. Solo el tramo que cae adentro le quita superficie forrajera: afuera no
// descuenta nada. Se mide recortando el eje del callejón contra el polígono y
// multiplicando el largo que queda adentro por el ancho de la traza.

/**
 * Largo de un tramo de callejón que cae adentro, contando las dos mitades de su
 * ancho por separado: si corre sobre el alambrado, solo una ocupa el lote.
 */
function largoPorMitades(a, b, p, anchoM) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!L) return 0;
  const n = [-(b[1] - a[1]) / L * anchoM / 4, (b[0] - a[0]) / L * anchoM / 4];
  const correr = (q, s) => [q[0] + s * n[0], q[1] + s * n[1]];
  return (largoDentro(correr(a, 1), correr(b, 1), p) + largoDentro(correr(a, -1), correr(b, -1), p)) / 2;
}

/** Parte de un segmento que cae dentro del polígono, en metros. */
export function largoDentro(a, b, p) {
  // Se corta el segmento en cada cruce con un lado y se mide tramo por tramo,
  // mirando si el punto medio de cada tramo cae adentro. Así no importa cuántas
  // veces entre y salga.
  const cortes = [0, 1];
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const t = cruceSegmentos(a, b, p[j], p[i]);
    if (t !== null) cortes.push(t);
  }
  cortes.sort((x, y) => x - y);
  const en = t => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let dentro = 0;
  for (let k = 0; k < cortes.length - 1; k++) {
    const [t0, t1] = [cortes[k], cortes[k + 1]];
    if (t1 - t0 < 1e-12) continue;
    if (puntoAdentro(en((t0 + t1) / 2), p)) dentro += (t1 - t0) * L;
  }
  return dentro;
}

/** En qué parte de a-b, de 0 a 1, lo cruza c-d; null si no se cruzan. */
export function cruceSegmentos(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;              // paralelos
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return (t > 0 && t < 1 && u >= 0 && u <= 1) ? t : null;
}

/**
 * Superficie del callejón que cae dentro del lote, en m².
 * @param {Array<[number,number]>} eje  vértices del eje, en el plano local
 * @param {Array<[number,number]>} p    anillo del lote, en el plano local
 * @param {number} anchoM               ancho de la traza en metros
 */
export function areaCallejonDentro(eje, p, anchoM) {
  if (!Array.isArray(eje) || eje.length < 2) return 0;
  if (!(anchoM > 0)) throw new Error('El ancho del callejón tiene que ser mayor que cero.');
  let largo = 0;
  for (let i = 1; i < eje.length; i++) largo += largoDentro(eje[i - 1], eje[i], p);
  return largo * anchoM;
}

/** Hectáreas de callejón que caen dentro de una parcela. `callejones`: { eje, anchoM }, en grados. */
export function haCallejonEn(geo, callejones) {
  const anillo = geo.coordinates[0], hacia = aPlano(origenDe(anillo));
  const p = normalizar(anillo.map(hacia));
  let m2 = 0;
  for (const c of callejones) {
    const e = c.eje.map(hacia);
    for (let i = 1; i < e.length; i++) m2 += largoPorMitades(e[i - 1], e[i], p, c.anchoM) * c.anchoM;
  }
  return m2 / 10000;
}

/**
 * Hectáreas de forraje del lote, con el callejón descontado o no.
 *
 * `descontar` existe porque es una decisión del usuario, no un hecho: hay quien
 * tiene el callejón hecho hace años y lo considera parte del lote, y hay quien
 * quiere la cuenta sobre el forraje real. Devuelve siempre las dos cifras y
 * marca en `descontado` cuál se usó, para que la pantalla pueda decirlo.
 *
 * @param {{type:string,coordinates:Array}} geo   lote en grados
 * @param {object|object[]|null} callejon  uno o varios { eje, anchoM, propio }, con
 *        el eje en grados. propio: false es el de todo el establecimiento
 * @param {(geo:object)=>number} medirHa          medidor geodésico
 * @param {{descontar?:boolean}} opciones
 * @returns {{haLote:number, haCallejon:number, haForraje:number, haEfectiva:number,
 *            descontado:boolean, tramo:'afuera'|'parcial'|'adentro'|'sin_callejon'}}
 */
export function superficieForrajera(geo, callejon = null, medirHa, { descontar = true } = {}) {
  const { p, hacia } = contornoDe(geo);
  const haLote = medirHa(geo);
  // Uno o varios. El que es de todo el campo y no toca este lote no cuenta.
  const ejes = [].concat(callejon ?? []).filter(c => c?.eje?.length).map(c => {
    if (!(c.anchoM > 0)) throw new Error('El ancho del callejón tiene que ser mayor que cero.');
    let total = 0, adentro = 0;
    const e = c.eje.map(hacia);
    for (let i = 1; i < e.length; i++) {
      total += Math.hypot(e[i][0] - e[i - 1][0], e[i][1] - e[i - 1][1]);
      adentro += largoPorMitades(e[i - 1], e[i], p, c.anchoM);
    }
    return { total, adentro, ha: (adentro * c.anchoM) / 10000, propio: c.propio !== false };
  }).filter(c => c.propio || c.adentro > 0);
  if (!ejes.length)
    return { haLote, haCallejon: 0, haForraje: haLote, haEfectiva: haLote,
             descontado: false, tramo: 'sin_callejon' };

  const sumar = k => ejes.reduce((t, c) => t + c[k], 0);
  const largoTotal = sumar('total'), largoAdentro = sumar('adentro'), haCallejon = sumar('ha');
  const frac = largoTotal > 0 ? largoAdentro / largoTotal : 0;
  const tramo = !(haCallejon > 0) ? 'afuera' : frac > 0.99 ? 'adentro' : 'parcial';
  const haForraje = Math.max(0, haLote - haCallejon);
  return { haLote, haCallejon, haForraje,
           haEfectiva: descontar ? haForraje : haLote,
           descontado: descontar && haCallejon > 0, tramo };
}
