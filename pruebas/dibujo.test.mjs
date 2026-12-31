// El editor de polígonos, con un mapa imitado: 1 grado = 1.000 píxeles.
import { EditorPoligono } from '../js/geo/dibujo.js';
import { contador, pausa } from './apoyo.mjs';
const c = contador();

const teclas = [];
globalThis.document = { addEventListener: (_, f) => teclas.push(f),
  removeEventListener: (_, f) => { const i = teclas.indexOf(f); if (i >= 0) teclas.splice(i, 1); } };
const capa = () => { const x = { addTo: () => x, setLatLngs: () => x, on: () => x }; return x; };
const L = { layerGroup: () => ({ addTo() { return this; }, clearLayers() {}, removeLayer() {} }),
  polygon: capa, polyline: capa, marker: capa, divIcon: o => o, latLng: (lat, lng) => ({ lat, lng }) };
const oyentes = {};
const mapa = { on: (e, f) => { oyentes[e] = f; }, off: e => { delete oyentes[e]; },
  getContainer: () => ({ style: {} }), doubleClickZoom: { enable() {}, disable() {} },
  latLngToContainerPoint: p => ({ x: p.lng * 1000, y: p.lat * 1000 }) };
const editor = new EditorPoligono(L, mapa);
const clic = (lng, lat) => oyentes.click({ latlng: { lat, lng } });
const tecla = key => [...teclas].forEach(f => f({ key }));
const resultado = async promesa => { let r = 'no terminó'; promesa.then(x => { r = x; }); await pausa(1); return r; };

console.log('\n— H-18 · callejón recto —');
{
  const p = editor.dibujar({ linea: true });
  clic(0, 0); clic(1, 0); tecla('Enter');
  c.igual('con dos puntos termina y es una línea', await resultado(p),
    { type: 'LineString', coordinates: [[0, 0], [1, 0]] });
}
{
  const p = editor.dibujar({ linea: true });
  clic(0, 0); tecla('Enter');
  c.igual('con un punto no alcanza', await resultado(p), 'no terminó');
  editor.cancelar();
}
{
  const p = editor.dibujar();
  clic(0, 0); clic(1, 0); tecla('Enter');
  c.igual('un lote sigue pidiendo tres vértices', await resultado(p), 'no terminó');
  editor.cancelar();
}

console.log('\n— H-18 · el doble clic no repite el vértice —');
{
  const p = editor.dibujar();
  clic(0, 0); clic(1, 0); clic(1, 1); clic(0, 1); clic(0.002, 1); oyentes.dblclick();
  c.igual('cuatro clics y doble clic: cuatro vértices', (await resultado(p))?.coordinates?.[0].length, 5);
}
{
  const p = editor.dibujar({ linea: true });
  clic(0, 0); clic(1, 0); clic(1, 0); oyentes.dblclick();
  c.igual('en una línea tampoco', (await resultado(p))?.coordinates?.length, 2);
}

console.log('\n— H-30 · redibujar no borra lo que no se toca —');
{
  const cuad = (x, y, l) => [[x, y], [x + l, y], [x + l, y + l], [x, y + l], [x, y]];
  const dos = { type: 'MultiPolygon', coordinates: [[cuad(0, 0, 1)], [cuad(5, 5, 1)]] };
  let p = editor.editar(dos); editor.guardarEdicion();
  c.igual('un lote de dos partes conserva las dos', await resultado(p), dos);
  const laguna = { type: 'Polygon', coordinates: [cuad(0, 0, 9), cuad(2, 2, 1)] };
  p = editor.editar(laguna); editor.guardarEdicion();
  c.igual('una laguna sigue descontada', await resultado(p), laguna);
  p = editor.dibujar(); clic(0, 0); clic(1, 0); clic(1, 1); tecla('Enter');
  c.igual('y un dibujo nuevo no hereda nada', (await resultado(p)).coordinates.length, 1);
}

c.terminar();
