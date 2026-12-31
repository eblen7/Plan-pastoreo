// Superficie, distancia y punto en polígono.
// H-28: antes mostraba los valores y el esperado, pero no podía fallar.
import { hectareas, distancia, dentro, centroide, longitud, caja } from '../js/geo/superficie.js';
import { contador } from './apoyo.mjs';
const c = contador();
const cerca = (t, real, esperado, tol) =>
  c.ok(`${t}: ${real.toFixed(2)} (esperado ~${esperado})`, Math.abs(real - esperado) <= tol);

const lat = -33.68, lon = -65.46;
const dLat = 1000 / 110574;
const dLon = 1000 / (111320 * Math.cos(lat * Math.PI / 180));
const punto = (x, y) => [lon + x * dLon, lat + y * dLat];
const anillo = (x0, y0, x1, y1) =>
  [punto(x0, y0), punto(x1, y0), punto(x1, y1), punto(x0, y1), punto(x0, y0)];
const cuadrado = { type: 'Polygon', coordinates: [anillo(0, 0, 1, 1)] };
const conAgujero = { type: 'Polygon', coordinates: [anillo(0, 0, 1, 1), anillo(0.2, 0.2, 0.4, 0.4)] };
const doble = { type: 'MultiPolygon', coordinates: [[anillo(0, 0, 1, 1)], [anillo(2, 0, 3, 1)]] };

console.log('\n— superficie —');
cerca('cuadrado de 1 km', hectareas(cuadrado), 100, 1);
cerca('con un agujero de 200 x 200 m', hectareas(conAgujero), 96, 1);
cerca('dos cuadrados en un MultiPolygon', hectareas(doble), 200, 2);
c.igual('envuelto en un Feature da lo mismo',
  hectareas({ type: 'Feature', geometry: cuadrado, properties: {} }), hectareas(cuadrado));
c.igual('sin geometría es cero', hectareas(null), 0);

console.log('\n— distancia y largo —');
cerca('1 km hacia el norte, en metros', distancia(punto(0, 0), punto(0, 1)), 1000, 10);
cerca('línea de dos tramos de 1 km', longitud({ type: 'LineString',
  coordinates: [punto(0, 0), punto(0, 1), punto(1, 1)] }), 2000, 20);

console.log('\n— adentro y afuera —');
c.igual('punto adentro', dentro(punto(0.5, 0.5), cuadrado), true);
c.igual('punto afuera', dentro(punto(-1, 0), cuadrado), false);
c.igual('punto en el agujero', dentro(punto(0.3, 0.3), conAgujero), false);

console.log('\n— centro y caja —');
const [cx, cy] = centroide(cuadrado);
c.ok('el centro cae dentro del cuadrado', dentro([cx, cy], cuadrado));
c.igual('la caja va de esquina a esquina', caja(cuadrado), [...punto(0, 0), ...punto(1, 1)]);

c.terminar();
