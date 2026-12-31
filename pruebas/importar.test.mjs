// Lectura de GeoJSON y de coordenadas KML.
// H-28: antes mostraba los valores y el esperado, pero no podía fallar.
import { leerCoordenadas, cerrarAnillo, importar } from '../js/geo/importar.js';
import { hectareas } from '../js/geo/superficie.js';
import { contador } from './apoyo.mjs';
const c = contador();

console.log('\n— coordenadas KML —');
const coords = leerCoordenadas(`
  -65.4600,-33.6800,0 -65.4492,-33.6800,0
  -65.4492,-33.6710,0 -65.4600,-33.6710,0`);
c.igual('lee las cuatro', coords.length, 4);
c.igual('longitud primero, latitud después', coords[0], [-65.46, -33.68]);
c.igual('ignora la altitud', leerCoordenadas('-65.46,-33.68,250')[0].length, 2);
c.igual('descarta lo que no es número', leerCoordenadas('a,b -65,-33').length, 1);

console.log('\n— anillos —');
const anillo = cerrarAnillo([...coords]);
c.igual('lo cierra en el punto inicial', [anillo.length, anillo[4]], [5, anillo[0]]);
c.igual('si ya cierra no agrega otro', cerrarAnillo([...anillo]).length, 5);
const ha = hectareas({ type: 'Polygon', coordinates: [anillo] });
c.ok(`mide unas 100 ha (dio ${ha.toFixed(1)})`, Math.abs(ha - 100) < 1);

console.log('\n— H-31 · solo polígonos en grados —');
const de = geometria => JSON.stringify({ type: 'FeatureCollection', features: [].concat(geometria)
  .map(geometry => ({ type: 'Feature', properties: { nombre: 'x' }, geometry })) });
const poligono = { type: 'Polygon', coordinates: [anillo] };
const abierto = { type: 'Polygon', coordinates: [anillo.slice(0, -1)] };
const mezcla = importar('a.geojson', de([poligono, { type: 'Point', coordinates: [0, 0] },
  { type: 'LineString', coordinates: [[0, 0], [1, 1]] }, null]));
c.igual('deja el polígono y cuenta lo que queda afuera', [mezcla.piezas?.length, mezcla.ignoradas], [1, 2]);
c.igual('cierra un contorno abierto', importar('a.geojson', de(abierto)).piezas?.[0].geometria.coordinates[0].length, 5);
const utm = { type: 'Polygon', coordinates: [[[643000, 6271000], [644000, 6271000], [644000, 6272000], [643000, 6271000]]] };
c.lanza('en metros avisa en vez de dar millones de hectáreas', () => importar('a.geojson', de(utm)), /WGS84/);
c.igual('un JSON que no es un mapa no trae nada', importar('a.json', '{"hola":1}').piezas?.length, 0);

c.terminar();
