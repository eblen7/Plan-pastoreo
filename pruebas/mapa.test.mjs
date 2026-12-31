// Lo que viene de un archivo ajeno se muestra como texto, nunca se ejecuta.
import { cargar, leer, contador, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
const c = contador();
ponerEnLinea(true); ponerAlmacenLocal();
const IMITA = { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE };
const { almacen } = await cargar('js/core/almacen.js', IMITA);
const { Mapa } = await cargar('js/geo/mapa.js', IMITA);
const { marcador } = await cargar('js/ui/iconos.js', IMITA);

const MALO = '<img src=x onerror="alert(1)">';
const carteles = [];
const capa = () => { const x = { addTo: () => x, on: () => x, clearLayers() {}, bringToBack() {},
  bindTooltip: t => { carteles.push(t); return x; } }; return x; };
const L = { map: () => ({ getZoom: () => 15, removeLayer() {} }), control: { zoom: capa }, tileLayer: capa,
  layerGroup: capa, geoJSON: capa, marker: capa, divIcon: o => o };
const cuadrado = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };

console.log('\n— H-20 · nombres y colores ajenos —');
almacen.fijar({ activo: 'E', parcelas: [{ id: 'P', nombre: MALO, geometria: cuadrado, activa: true }],
  elementos: [{ id: 'A', tipo: 'aguada', nombre: MALO, geometria: { type: 'Point', coordinates: [0, 0] }, activo: true }],
  rodeos: [{ id: 'R', nombre: MALO, cabezas: 10 }],
  eventos: [{ id: 'e', tipo: 'entrada', fecha: '2026-12-01', parcela_id: 'P', rodeo_id: 'R' }] });
new Mapa(L, null).dibujarTodo();
c.igual('se rotulan parcela, aguada y rodeo', carteles.length, 3);
c.ok('ninguno lleva una etiqueta viva', carteles.length && carteles.every(t => !t.includes('<')), carteles.join('\n'));
c.ok('un color válido se respeta', marcador('rodeo', 28, '#aa3300').includes('color:#aa3300'));
c.ok('un color con código se descarta', !marcador('rodeo', 28, 'red">' + MALO).includes('onerror'));

console.log('\n— el cerco que se arma —');
{
  const dibujadas = [], linea = { type: 'MultiLineString', coordinates: [[[0, 0], [1, 1]]] };
  const m = new Mapa({ ...L, geoJSON: g => { dibujadas.push(g); return capa(); } }, null);
  const con = (paradas, activo = true) => { almacen.fijar({ elementos: [{ id: 'C', tipo: 'alambrado_electrico', geometria: linea, activo, datos: { armado: { paradas } } }] });
    dibujadas.length = 0; m.dibujarElementos(); return dibujadas.length; };
  c.igual('planeado no se dibuja, porque todavía no está', con([{ punto: [0, 0] }]), 0);
  c.igual('con algo puesto, sí', con([{ punto: [0, 0], real: [0, 0] }]), 1);
  c.igual('quitado, no', con([{ punto: [0, 0], real: [0, 0] }], false), 0);
}

console.log('\n— el rodeo late en el mapa —');
for (const [zoom, alto] of [['de cerca', 30], ['de lejos', 14]]) {
  c.ok(`el rodeo late, ${zoom}`, marcador('rodeo', alto).includes('class="latido"'));
  c.ok(`la aguada queda quieta, ${zoom}`, !marcador('aguada', alto).includes('latido'));
}
c.ok('el latido hereda el color del rodeo', /color:#aa3300"><span class="latido">/.test(marcador('rodeo', 28, '#aa3300')));
const estilos = await leer('css/componentes.css');
c.ok('la hoja de estilos lo anima', /\.latido svg \{[^}]*animation: pulso/.test(estilos) && estilos.includes('@keyframes pulso'));
c.ok('sin halo: late solo el ícono', !/\.latido::(before|after)/.test(estilos));
c.ok('y se queda quieto si el equipo pide menos movimiento', /prefers-reduced-motion: reduce\) \{ \.latido svg \{ animation: none/.test(estilos));

console.log('\n— los lotes quedan en la parte del mapa que se ve —');
{
  let pedido = null, alto = 0;
  const m = new Mapa({ ...L, map: () => ({ getZoom: () => 15, removeLayer() {}, getSize: () => ({ x: 390, y: alto }),
    fitBounds: (_, o) => { pedido = o.padding; } }) }, null);
  const margen = px => { alto = px; m.encuadrar(); return pedido; };
  c.igual('en la computadora, el margen de siempre', margen(850), [40, 40]);
  c.ok('en la franja del celular los lotes usan casi todo', margen(141)[1] * 2 <= 0.3 * 141, `margen ${pedido}`);
  c.ok('con casi nada de mapa a la vista, el margen entra', margen(15)[1] * 2 < 15, `margen ${pedido}`);
  const celular = estilos.slice(estilos.indexOf('@media (max-width: 860px)'));
  const panel = /aside\.panel \{[^}]*height: (\d+)dvh/.exec(celular)?.[1];
  c.ok('el mapa termina donde empieza el panel', !!panel && celular.includes(`.envoltorio-mapa { margin-bottom: calc(${panel}dvh - 16px); }`));
  c.ok('y al dibujar ocupa todo', celular.includes('.cuerpo.dibujando .envoltorio-mapa { margin-bottom: 0; }'));
}

c.terminar();
