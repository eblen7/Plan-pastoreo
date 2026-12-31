// Guía para armar el cerco: orden de las varillas, rumbo, llegada y lo que se guarda.
import { contador, cargar, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
import { dividirLote, aGrados, aPlano } from '../js/geo/dividir.js';
import { limitesInternos, materiales } from '../js/geo/cerco.js';
import * as g from '../js/geo/guia.js';
const c = contador();

const O = [-65.46, -33.68], G = aGrados(O), M = aPlano(O);
const poli = pts => ({ type: 'Polygon', coordinates: [[...pts, pts[0]].map(G)] });
const RECT = poli([[0,0],[1000,0],[1000,400],[0,400]]);
const MOVIL = { entreVarillas: 25 };
const plan = (geo, n, o, opciones = MOVIL, cuales = null) => {
  const { limites, vuelta } = limitesInternos(geo, dividirLote(geo, n, o).parcelas);
  const usar = limites.filter((_, i) => !cuales || cuales.includes(i)).map(l => ({ ...l, id: l.entre.join('_'), nombre: l.entre.map(x => 'A' + (x + 1)).join(' – ') }));
  return g.planDeArmado({ terreno: 'L', eleccion: {}, limites: usar, cuenta: materiales({ limites: usar, vuelta }, opciones) });
};
const xy = (p, i) => M(p.paradas[i].punto).map(Math.round);
let reloj = 1000;
const poner = (p, i, corrida = [0, 0]) => { const [x, y] = M(p.paradas[i].punto);
  return g.colocar(p, i, { punto: G([x + corrida[0], y + corrida[1]]), precision: 4, t: ++reloj }); };
const recorrer = (p, desde) => { const orden = [];
  for (let i = g.siguiente(p, { posicion: desde }); i !== null; i = g.siguiente(p, { ultima: i })) { orden.push(i); p = poner(p, i); }
  return { p, orden }; };

console.log('\n— el plan —');
{
  const p = plan(RECT, 4, { rumbo: 0 });
  c.igual('45 varillas y las 6 puntas donde se ata el hilo', [p.paradas.filter(x => x.tipo === 'varilla').length, p.paradas.filter(x => x.tipo === 'atar').length], [45, 6]);
  c.ok('cada hilo empieza y termina atado', p.tramos.every(t => t.paradas.length === 17 && [t.paradas[0], t.paradas.at(-1)].every(i => p.paradas[i].tipo === 'atar')));
  const semi = plan(RECT, 2, { rumbo: 0 }, { entreVarillas: 30, entrePostes: 300, postesEnPuntas: true });
  c.igual('con poste en las puntas no hay que atar', semi.paradas.filter(x => x.tipo === 'atar').length, 0);
  const ab = plan(RECT, 6, { reparto: 'abanico', aguada: G([500, 200]) });
  const centro = ab.paradas.findIndex((_, i) => ab.tramos.every(t => t.paradas.includes(i)));
  c.ok('en el abanico la varilla de la punta es una sola para los seis hilos', centro >= 0 && ab.paradas[centro].tipo === 'varilla');
  c.igual('y dice a qué límites pertenece', g.limitesDe(ab, centro).length, 6);
}

console.log('\n— en qué orden —');
{
  const p = plan(RECT, 4, { rumbo: 0 });
  const { orden, p: fin } = recorrer(p, G([260, 410]));
  c.igual('empieza por la punta más cercana a donde estás', xy(p, orden[0]), [250, 400]);
  c.ok('sigue de a una, sin saltos de más de 25 m sobre el hilo', orden.slice(1, 17).every((i, k) => Math.abs(Math.abs(xy(p, i)[1] - xy(p, orden[k])[1]) - 25) <= 1), orden.slice(0, 17).map(i => xy(p, i)).join(' '));
  c.igual('termina un hilo y empieza el otro por la punta que queda cerca', [xy(p, orden[16]), xy(p, orden[17]), xy(p, orden[33]), xy(p, orden[34])], [[250, 0], [500, 0], [500, 400], [750, 400]]);
  c.igual('pasa una vez por cada una', [orden.length, new Set(orden).size], [51, 51]);
  c.igual('y al final no queda ninguna', [g.avance(fin).faltan, g.siguiente(fin, {})], [0, null]);
  const medio = p.tramos[0].paradas[8], q = recorrer(poner(p, medio), null);
  c.igual('si arrancás por el medio también las completa', g.avance(q.p).puestas, 51);
  const s = g.saltear(p, orden[1], ++reloj);
  c.igual('la salteada no se vuelve a ofrecer', g.siguiente(poner(s, orden[0]), { ultima: orden[0] }), orden[2]);
  c.igual('salvo que lo pidas', g.siguiente(poner(s, orden[0]), { ultima: orden[0], salteadas: true }), orden[1]);
  const ab = plan(RECT, 6, { reparto: 'abanico', aguada: G([500, 200]) });
  c.igual('en un abanico tampoco repite', new Set(recorrer(ab, G([0, 0])).orden).size, ab.paradas.length);
}

console.log('\n— marcar, deshacer y retomar —');
{
  const p = plan(RECT, 2, { rumbo: 0 }), [a, b] = p.tramos[0].paradas;
  let q = poner(poner(p, a), b, [1.5, -1]);
  const r = M(q.paradas[b].real), t = M(q.paradas[b].punto);
  c.ok('guarda dónde quedó de verdad, sin perder dónde iba', Math.abs(r[0] - t[0] - 1.5) < 0.05 && Math.abs(r[1] - t[1] + 1) < 0.05);
  c.igual('cuenta lo hecho', g.avance(q), { total: 17, puestas: 2, salteadas: 0, faltan: 15 });
  c.igual('la última es la que se deshace', g.ultimaMarcada(q), b);
  q = g.deshacer(q, b, ++reloj);
  c.igual('y vuelve a faltar', [g.avance(q).puestas, q.paradas[b].real, g.ultimaMarcada(q)], [1, undefined, a]);
  const igual = g.heredar(plan(RECT, 2, { rumbo: 0 }), poner(q, b));
  c.igual('al volver a abrir el mismo cerco no se pierde nada', [g.avance(igual.plan).puestas, igual.perdidas], [2, 0]);
  const tres = plan(RECT, 4, { rumbo: 0 }, MOVIL, [0]), hecho = recorrer(tres, G([250, 0])).p;
  const mas = g.heredar(plan(RECT, 4, { rumbo: 0 }), hecho);
  c.igual('al sumar otros hilos queda lo que ya estaba', [g.avance(mas.plan).puestas, mas.perdidas, mas.plan.paradas.length], [17, 0, 51]);
  const otro = g.heredar(plan(RECT, 4, { rumbo: 0 }, { entreVarillas: 40 }, [0]), hecho);
  c.ok('al cambiar la distancia avisa cuántas no coinciden', otro.perdidas > 0 && otro.perdidas + g.avance(otro.plan).puestas === 17, JSON.stringify([otro.perdidas, g.avance(otro.plan)]));
}

console.log('\n— dos copias del mismo cerco —');
{
  const p = plan(RECT, 2, { rumbo: 0 }), [a, b, d] = p.tramos[0].paradas;
  const vieja = poner(p, a), nueva = poner(vieja, b);
  c.igual('una copia atrasada no borra lo último', g.avance(g.fusionar(nueva, vieja)).puestas, 2);
  c.igual('lo que marcó otro teléfono se suma', g.avance(g.fusionar(nueva, poner(vieja, d))).puestas, 3);
  c.igual('lo deshecho no reaparece', g.avance(g.fusionar(g.deshacer(nueva, b, ++reloj), nueva)).puestas, 1);
  c.ok('un plan distinto no se mezcla', g.fusionar(nueva, poner(plan(RECT, 2, { rumbo: 90 }), 0)) === nueva && g.fusionar(nueva, undefined) === nueva);
  c.igual('sobrevive al guardado', g.avance(g.fusionar(JSON.parse(JSON.stringify(nueva)), nueva)).puestas, 2);
}

console.log('\n— rumbo —');
{
  const de = (x, y) => Math.round(g.rumbo(O, G([x, y])));
  c.igual('norte, este, sur y oeste', [de(0, 100) % 360, de(100, 0), de(0, -100), de(-100, 0)], [0, 90, 180, 270]);
  c.igual('en letras', [0, 44, 100, 200, 350].map(g.cardinal), ['N', 'NE', 'E', 'S', 'N']);
  c.igual('la vuelta corta al cruzar el norte', [g.diferencia(10, 350), g.diferencia(350, 10)], [20, -20]);
  c.igual('en palabras', [3, 40, -90, 175].map(g.haciaDonde), ['Derecho', 'Un poco a la derecha', 'A la izquierda', 'Atrás tuyo']);
  c.igual('iPhone', g.leerBrujula({ webkitCompassHeading: 90, webkitCompassAccuracy: 10 }), 90);
  c.igual('iPhone acostado', g.leerBrujula({ webkitCompassHeading: 300, webkitCompassAccuracy: 10 }, 90), 30);
  c.igual('iPhone sin calibrar: no muestra un rumbo cualquiera', g.leerBrujula({ webkitCompassHeading: 90, webkitCompassAccuracy: -1 }), null);
  c.igual('Android con norte', g.leerBrujula({ type: 'deviceorientationabsolute', alpha: 90 }), 270);
  c.igual('un giro que no está referido al norte no sirve', g.leerBrujula({ type: 'deviceorientation', alpha: 90, absolute: false }), null);
  c.ok('suaviza sin dar la vuelta larga', Math.abs(g.suavizar(350, 10) - 357) < 0.01 && g.suavizar(null, 80) === 80);
  const b = { h: 10, t: 9500 }, lenta = { h: 80, v: 1.2, t: 9500 }, rapida = { h: 80, v: 4, t: 9500 };
  c.igual('a pie manda la brújula; en la camioneta, hacia dónde va', [g.rumboDelTelefono(b, lenta, 10000), g.rumboDelTelefono(b, rapida, 10000)], [10, 80]);
  c.igual('sin brújula, a pie vale el movimiento; quieto, nada', [g.rumboDelTelefono(null, lenta, 10000), g.rumboDelTelefono(null, { ...lenta, v: 0.2 }, 10000)], [80, null]);
  c.igual('una lectura vieja no cuenta', g.rumboDelTelefono(b, rapida, 60000), null);
}

console.log('\n— llegar —');
{
  c.igual('avisa al entrar al radio', [g.enZona(false, 10.1, 10), g.enZona(false, 9.9, 10)], [false, true]);
  c.igual('y no titila en el borde', [g.enZona(true, 12, 10), g.enZona(true, 18, 10)], [true, false]);
  const p = plan(RECT, 2, { rumbo: 0 }), juntas = plan(RECT, 2, { rumbo: 0 }, { entreVarillas: 10 });
  const [, b] = p.tramos[0].paradas;
  c.igual('con varillas cada 25, el radio de 10 queda en 10', g.radioUtil(p, b, 10), 10);
  c.ok('con varillas cada 10 baja a la mitad, para no avisar parado en la anterior', Math.abs(g.radioUtil(juntas, juntas.tramos[0].paradas[1], 10) - 5) < 0.05);
  c.igual('sin ninguna puesta no hay desde dónde medir', g.desdeLaAnterior(p, b), null);
  c.igual('dice a cuántos metros va de la anterior', Math.round(g.desdeLaAnterior(poner(p, p.tramos[0].paradas[0]), b)), 25);
  const l = (x, precision, t) => ({ punto: G([x, 0]), precision, t });
  const quieto = [l(0, 12, 1000), l(1, 4, 2000), l(1.5, 9, 3000)].reduce(g.sumarLectura, []);
  c.igual('toma la lectura más precisa de los últimos segundos', g.mejorLectura(quieto, 3200).precision, 4);
  c.igual('pero no una de antes de caminar', g.mejorLectura(g.sumarLectura(quieto, l(20, 9, 4000)), 4100).precision, 9);
  c.igual('ni una vieja', [g.mejorLectura(quieto, 60000), g.mejorLectura([], 1)], [null, null]);
}

console.log('\n— el teléfono —');
{
  const definir = (n, value) => Object.defineProperty(globalThis, n, { value, configurable: true, writable: true });
  ponerEnLinea(true); ponerAlmacenLocal();
  const oyentes = new Set(), seguidos = new Set(), hecho = [], frenar = [];
  const oye = { addEventListener: e => oyentes.add(e), removeEventListener: e => oyentes.delete(e) };
  let permiso = async () => 'granted', avisoGps = null, n = 0;
  definir('document', { ...oye, visibilityState: 'visible' });
  definir('screen', { orientation: { angle: 0 } });
  const nodo = { connect() {}, start() { hecho.push('tono'); }, stop() {}, frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } };
  definir('window', { ...oye, DeviceOrientationEvent: { requestPermission: () => { hecho.push('permiso'); return permiso(); } },
    AudioContext: class { constructor() { hecho.push('sonido'); this.currentTime = 0; } resume() {} createOscillator() { return nodo; } createGain() { return nodo; } async close() { frenar.push('sonido'); } } });
  definir('navigator', { onLine: true, audioSession: { type: 'auto' },
    geolocation: { watchPosition: (bien, mal) => { avisoGps = { bien, mal }; seguidos.add(++n); return n; }, clearWatch: i => seguidos.delete(i) },
    wakeLock: { request: async () => ({ release: async () => { frenar.push('pantalla'); } }) } });
  const { Sensores } = await cargar('js/ui/sensores.js');
  const vistos = [], s = new Sensores({ alUbicar: (...a) => vistos.push(a), alOrientar() {}, alFallar: t => vistos.push(t) });
  const listo = s.iniciar();
  c.igual('pide la brújula y habilita el sonido dentro del mismo toque', hecho, ['sonido', 'permiso']);
  c.igual('suena aunque esté puesta la tecla de silencio', navigator.audioSession.type, 'playback');
  c.igual('arranca', [await listo, seguidos.size, oyentes.has('deviceorientation')], [{ brujula: true, pantalla: true }, 1, true]);
  avisoGps.bien({ coords: { longitude: -65, latitude: -33, accuracy: 4, heading: null, speed: null } });
  c.igual('quieto, el GPS no da dirección', [vistos[0][0].punto, vistos[0][1]], [[-65, -33], null]);
  avisoGps.mal({ code: 1 });
  c.ok('sin permiso de ubicación dice dónde activarlo', /Ajustes > Privacidad/.test(vistos[1]));
  hecho.length = 0; s.avisar();
  c.ok('el aviso suena, y no se rompe si el teléfono no vibra', hecho.includes('tono'));
  s.parar(); await null;
  c.igual('al cerrar corta el GPS, el sonido y la pantalla encendida', [seguidos.size, oyentes.size, frenar.sort(), navigator.audioSession.type], [0, 0, ['pantalla', 'sonido'], 'auto']);
  permiso = async () => { throw new Error('NotAllowedError'); };
  const sin = new Sensores({ alUbicar() {}, alOrientar() {}, alFallar() {} });
  c.igual('sin brújula guía igual, con el GPS', [(await sin.iniciar()).brujula, seguidos.size], [false, 1]);
  sin.parar();
  let contestar; permiso = () => new Promise(ok => { contestar = ok; });
  const tarde = new Sensores({ alUbicar() {}, alOrientar() {}, alFallar() {} }), espera = tarde.iniciar();
  tarde.parar(); contestar('granted'); await espera;
  c.igual('si se cierra mientras pregunta, el GPS no queda prendido', [seguidos.size, oyentes.size], [0, 0]);
  const { loQueLleva } = await cargar('js/ui/guia-campo.js', { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE });
  const de = (v, p, a) => loQueLleva([...Array(v).fill({ tipo: 'varilla' }), ...Array(p).fill({ tipo: 'poste' }), ...Array(a).fill({ tipo: 'atar' })]);
  c.igual('dice qué llevar', [de(45, 3, 6), de(1, 0, 1), de(7, 0, 0)], ['45 varillas, 3 postes y 6 lugares donde atar el hilo', '1 varilla y 1 lugar donde atar el hilo', '7 varillas']);
}

c.terminar();
