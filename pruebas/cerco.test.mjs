// Cerco interno: qué límites se arman, metros de hilo, varillas y postes.
import { contador } from './apoyo.mjs';
import { dividirLote, aGrados, aPlano, normalizar } from '../js/geo/dividir.js';
import { limitesInternos, materiales, cercoInicial, leerCerco } from '../js/geo/cerco.js';
const c = contador();

const O = [-65.46, -33.68], G = aGrados(O), M = aPlano(O);
const poli = pts => ({ type: 'Polygon', coordinates: [[...pts, pts[0]].map(G)] });
const RECT = poli([[0,0],[1000,0],[1000,400],[0,400]]);
const IRREGULAR = poli([[0,80],[420,0],[900,60],[1080,330],[860,560],[560,500],[330,640],[60,470]]);
const U = poli([[0,0],[900,0],[900,600],[600,600],[600,200],[300,200],[300,600],[0,600]]);
const cerca = (titulo, real, esperado, margen = 0.1) => c.ok(titulo, Math.abs(real - esperado) <= margen, `obtuve ${real}, esperaba ${esperado}`);
const total = r => r.limites.reduce((s, l) => s + l.metros, 0);
const pares = r => r.limites.map(l => l.entre.join('-')).sort().join();
const perimetro = g => { const p = normalizar(g.coordinates[0].map(M));
  return p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0); };
const MOVIL = { entreVarillas: 25 }, SEMI = { entreVarillas: 30, entrePostes: 300, postesEnPuntas: true };
const separaciones = (m, eje) => m.puntos.map(x => M(x.punto)[eje]).sort((a, b) => a - b);

console.log('\n— qué límites se arman —');
{
  const r = limitesInternos(RECT, dividirLote(RECT, 4, { rumbo: 0 }).parcelas);
  c.igual('cuatro franjas llevan tres límites', pares(r), '0-1,1-2,2-3');
  cerca('de 400 m cada uno, contados una vez y sin el alambrado del lote', total(r), 1200);
  // Cada límite interno es lado de dos parcelas; el del lote, de una sola.
  for (const [nombre, geo, o] of [['franjas en un lote irregular', IRREGULAR, { rumbo: 35 }],
    ['superficies distintas', IRREGULAR, { rumbo: 120, proporciones: [1, 4, 2, 3, 2, 5] }],
    ['abanico con la aguada adentro', IRREGULAR, { reparto: 'abanico', aguada: G([500, 280]) }],
    ['abanico con la aguada en el borde', RECT, { reparto: 'abanico', aguada: G([500, 0]) }]]) {
    const { parcelas } = dividirLote(geo, 6, o);
    cerca(`${nombre}: coincide con los perímetros`, total(limitesInternos(geo, parcelas)),
      (parcelas.reduce((s, p) => s + perimetro(p), 0) - perimetro(geo)) / 2, 0.5);
  }
  const u = limitesInternos(U, dividirLote(U, 2, { rumbo: 90 }).parcelas);
  c.igual('en un lote en U el límite va en dos tramos', u.limites.map(l => l.tramos.length), [2]);
  cerca('y no cuenta el hueco del medio', total(u), 600);
  const dos = limitesInternos(IRREGULAR, dividirLote(IRREGULAR, 2, { reparto: 'abanico', aguada: G([500, 280]) }).parcelas);
  c.igual('un abanico de dos es un solo hilo que quiebra en la aguada', dos.limites.map(l => l.tramos.map(t => t.puntos.length)), [[3]]);
  const madre = dividirLote(RECT, 4, { rumbo: 0 }).parcelas[1];
  const sub = limitesInternos(madre, dividirLote(madre, 4, { rumbo: 90 }).parcelas);
  c.igual('en las subparcelas no cuenta el cerco de su parcela', [pares(sub), Math.round(total(sub))], ['0-1,1-2,2-3', 750]);
}

console.log('\n— parcelas dibujadas a mano —');
{
  const casi = limitesInternos(RECT, [poli([[0,0],[500,0],[500,400],[0,400]]), poli([[500.4,0],[1000,0],[1000,400],[500.6,400]])]);
  c.igual('un límite dibujado dos veces casi igual cuenta una', [pares(casi), Math.round(total(casi))], ['0-1', 400]);
  const t = limitesInternos(RECT, [poli([[0,0],[500,0],[500,400],[0,400]]), poli([[500,0],[1000,0],[1000,150],[500,150]]), poli([[500,150],[1000,150],[1000,400],[500,400]])]);
  c.igual('una contra dos: cada tramo con su vecina', t.limites.map(l => [l.entre.join('-'), Math.round(l.metros)]), [['0-1', 150], ['0-2', 250], ['1-2', 500]]);
  const sola = limitesInternos(RECT, [poli([[0,0],[300,0],[300,200],[0,200]])]);
  c.igual('una parcela sola lleva los lados que no tienen alambrado', [pares(sola), Math.round(total(sola)), sola.limites[0].tramos.length], ['0-', 500, 1]);
  c.igual('una que ocupa todo el lote no lleva nada', limitesInternos(RECT, [RECT]).limites, []);
  c.lanza('sin contorno lo dice', () => limitesInternos(null, [RECT]), /Falta el contorno/);
}

console.log('\n— hilo móvil —');
{
  const r = limitesInternos(RECT, dividirLote(RECT, 4, { rumbo: 0 }).parcelas);
  const m = materiales(r, MOVIL);
  c.igual('1.200 m en tres hilos, varillas cada 25', [Math.round(m.metrosHilo), m.varillas, m.postes], [1200, 45, 0]);
  const uno = materiales({ ...r, limites: r.limites.slice(0, 1) }, MOVIL), y = separaciones(uno, 1);
  c.igual('solo lo que se marca', [Math.round(uno.metros), uno.varillas], [400, 15]);
  c.ok('separadas 25 m, y a 25 m del alambrado', Math.abs(y[0] - 25) < 0.1 && Math.abs(400 - y.at(-1) - 25) < 0.1 && y.every((v, i) => !i || Math.abs(v - y[i - 1] - 25) < 0.1), y.join());
  const de = (alto, o = MOVIL) => { const L = poli([[0,0],[1000,0],[1000,alto],[0,alto]]);
    return materiales(limitesInternos(L, dividirLote(L, 2, { rumbo: 0 }).parcelas), o); };
  c.ok('si no da justo se reparten parejo, sin pasarse', de(240).varillas === 9 && Math.abs(separaciones(de(240), 1)[0] - 24) < 0.1);
  c.igual('unos centímetros de más en el dibujo no suman una varilla', [de(200).varillas, de(200.3).varillas, de(202).varillas], [7, 7, 8]);
  c.igual('un límite más corto que la distancia no lleva varillas', de(20).varillas, 0);
  c.igual('con dos hilos se duplica el hilo, no las varillas', [Math.round(de(400, { ...MOVIL, hilos: 2 }).metrosHilo), de(400, { ...MOVIL, hilos: 2 }).varillas], [800, 15]);
  const ab = limitesInternos(RECT, dividirLote(RECT, 6, { reparto: 'abanico', aguada: G([500, 200]) }).parcelas);
  const v = materiales(ab, MOVIL), centro = v.puntos.filter(x => Math.hypot(M(x.punto)[0] - 500, M(x.punto)[1] - 200) < 2);
  c.igual('en la punta del abanico va una varilla para los seis hilos', [ab.limites.length, centro.length], [6, 1]);
}

console.log('\n— semipermanente —');
{
  const r = limitesInternos(RECT, dividirLote(RECT, 2, { rumbo: 0 }).parcelas);
  const m = materiales(r, SEMI);
  c.igual('400 m: poste en las puntas y uno en el medio, y varillas entre postes', [m.postes, m.varillas], [3, 12]);
  c.igual('sin postes en las puntas', materiales(r, { ...SEMI, postesEnPuntas: false }).postes, 1);
  const y = separaciones(m, 1);
  c.ok('ninguna separación pasa los 30 m', y.every((v, i) => !i || v - y[i - 1] <= 30.01), y.join());
  c.igual('si la varilla y el poste van a la misma distancia, son todos postes', materiales(r, { ...SEMI, entreVarillas: 50, entrePostes: 50 }).varillas, 0);
}

console.log('\n— lo que se escribe —');
{
  const mov = cercoInicial(true), semi = cercoInicial(false);
  c.igual('entre subparcelas arranca con hilo móvil cada 25', leerCerco(mov).opciones, { entreVarillas: 25, entrePostes: null, postesEnPuntas: false, hilos: 1 });
  c.igual('entre parcelas, semipermanente cada 30 y 300', leerCerco(semi).opciones, { entreVarillas: 30, entrePostes: 300, postesEnPuntas: true, hilos: 1 });
  c.igual('acepta coma', leerCerco({ ...mov, varillas: { movil: '12,5' } }).opciones.entreVarillas, 12.5);
  for (const malo of ['', '0', 'veinte']) c.ok(`distancia "${malo}": pide corregirla`, /entre varillas/.test(leerCerco({ ...mov, varillas: { movil: malo } }).error ?? ''));
  c.ok('postes más juntos que varillas: lo avisa', /entre postes/.test(leerCerco({ ...semi, postes: '20' }).error ?? ''));
  c.ok('cero hilos: lo avisa', /cantidad de hilos/.test(leerCerco({ ...mov, hilos: '0' }).error ?? ''));
}

c.terminar();
