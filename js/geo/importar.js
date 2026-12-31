// Importación de GeoJSON y KML. Devuelve siempre una lista de
// { nombre, geometria, hectareas } con geometría GeoJSON en EPSG:4326.

import { hectareas } from './superficie.js';

export function desdeGeoJSON(texto) {
  const json = typeof texto === 'string' ? JSON.parse(texto) : texto;
  const salida = [];
  const agregar = (geometria, props = {}) => {
    if (!geometria) return;
    const nombre = props.nombre || props.name || props.Name || props.NOMBRE ||
                   props.lote || props.Lote || props.parcela || null;
    salida.push({ nombre, geometria, propiedades: props });
  };
  if (json.type === 'FeatureCollection') {
    for (const f of json.features || []) agregar(f.geometry, f.properties || {});
  } else if (json.type === 'Feature') {
    agregar(json.geometry, json.properties || {});
  } else if (json.type === 'GeometryCollection') {
    for (const g of json.geometries || []) agregar(g);
  } else {
    agregar(json);
  }
  return salida;
}

// --------------------------------------------------------------------- KML
// Ojo con los espacios de nombres: muchos KML vienen con prefijo (<kml:Placemark>)
// y ahí querySelector('Placemark') no encuentra nada. Por eso se busca por
// localName, que ignora el prefijo.

function hijos(nodo, nombre) {
  const salida = [];
  const todos = nodo.getElementsByTagName('*');
  for (const el of todos) if (el.localName === nombre) salida.push(el);
  return salida;
}

function primerHijo(nodo, nombre) {
  return hijos(nodo, nombre)[0] || null;
}

/** "lon,lat,alt lon,lat,alt ..." -> [[lon,lat], ...] */
export function leerCoordenadas(texto) {
  return String(texto).trim().split(/\s+/).filter(Boolean).map(par => {
    const partes = par.split(',');
    return [Number(partes[0]), Number(partes[1])];
  }).filter(c => Number.isFinite(c[0]) && Number.isFinite(c[1]));
}

/** Un anillo de polígono tiene que cerrar en el mismo punto donde empieza. */
export function cerrarAnillo(anillo) {
  if (anillo.length > 2) {
    const a = anillo[0], b = anillo[anillo.length - 1];
    if (a[0] !== b[0] || a[1] !== b[1]) anillo.push([a[0], a[1]]);
  }
  return anillo;
}

function geometriaDe(nodo) {
  const t = nodo.localName;
  if (t === 'Polygon') {
    const anillos = [];
    const ext = primerHijo(nodo, 'outerBoundaryIs');
    const cExt = ext && primerHijo(ext, 'coordinates');
    if (cExt) anillos.push(cerrarAnillo(leerCoordenadas(cExt.textContent)));
    for (const inner of hijos(nodo, 'innerBoundaryIs')) {
      const c = primerHijo(inner, 'coordinates');
      if (c) anillos.push(cerrarAnillo(leerCoordenadas(c.textContent)));
    }
    return anillos.length && anillos[0].length >= 4 ? { type: 'Polygon', coordinates: anillos } : null;
  }
  if (t === 'LineString' || t === 'LinearRing') {
    const c = primerHijo(nodo, 'coordinates');
    const puntos = c ? leerCoordenadas(c.textContent) : [];
    return puntos.length >= 2 ? { type: 'LineString', coordinates: puntos } : null;
  }
  if (t === 'Point') {
    const c = primerHijo(nodo, 'coordinates');
    const p = c ? leerCoordenadas(c.textContent)[0] : null;
    return p ? { type: 'Point', coordinates: p } : null;
  }
  return null;
}

export function desdeKML(texto) {
  const doc = new DOMParser().parseFromString(texto, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('El KML no se pudo leer.');

  const salida = [];
  for (const pm of hijos(doc.documentElement, 'Placemark')) {
    const nodoNombre = primerHijo(pm, 'name');
    const nombre = nodoNombre ? nodoNombre.textContent.trim() : null;

    // Un Polygon dentro de un MultiGeometry ya aparece en esta búsqueda, así que
    // no hace falta recorrer el MultiGeometry aparte.
    const geos = [];
    for (const etiqueta of ['Polygon', 'LineString', 'Point']) {
      for (const n of hijos(pm, etiqueta)) {
        const g = geometriaDe(n);
        if (g) geos.push(g);
      }
    }

    if (geos.length === 1) {
      salida.push({ nombre, geometria: geos[0], propiedades: {} });
    } else if (geos.length > 1) {
      const todosPoligonos = geos.every(g => g.type === 'Polygon');
      if (todosPoligonos) {
        salida.push({ nombre, propiedades: {},
          geometria: { type: 'MultiPolygon', coordinates: geos.map(g => g.coordinates) } });
      } else {
        geos.forEach((g, i) => salida.push({
          nombre: nombre ? `${nombre} ${i + 1}` : null, geometria: g, propiedades: {} }));
      }
    }
  }
  return salida;
}

/** Deja los polígonos con sus anillos cerrados; null si no es un polígono usable. */
function soloPoligonos(g) {
  const cerrar = poli => poli.map(a => cerrarAnillo(a.map(p => [p[0], p[1]])));
  const sirve = poli => poli.length > 0 && poli[0].length >= 4;
  if (g?.type === 'Polygon' && Array.isArray(g.coordinates)) {
    const coordinates = cerrar(g.coordinates);
    return sirve(coordinates) ? { type: 'Polygon', coordinates } : null;
  }
  if (g?.type === 'MultiPolygon' && Array.isArray(g.coordinates)) {
    const coordinates = g.coordinates.map(cerrar).filter(sirve);
    return coordinates.length ? { type: 'MultiPolygon', coordinates } : null;
  }
  return null;
}

/** Un archivo en metros (UTM, Gauss-Krüger, POSGAR) da superficies disparatadas. */
function exigirGrados(geometria) {
  const poligonos = geometria.type === 'Polygon' ? [geometria.coordinates] : geometria.coordinates;
  for (const [lon, lat] of poligonos.flat(2)) {
    if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) {
      throw new Error('las coordenadas no están en grados. Volvé a exportarlo en WGS84 (EPSG:4326).');
    }
  }
}

/**
 * Detecta el formato por la extensión y, si no alcanza, por el contenido.
 * Devuelve los polígonos, que es lo único que puede ser un lote o una parcela,
 * y cuántas otras geometrías quedaron afuera.
 */
export function importar(nombreArchivo, texto) {
  const ext = (nombreArchivo.split('.').pop() || '').toLowerCase();
  let piezas;
  if (ext === 'kml') piezas = desdeKML(texto);
  else if (ext === 'geojson' || ext === 'json') piezas = desdeGeoJSON(texto);
  else piezas = texto.trim().startsWith('<') ? desdeKML(texto) : desdeGeoJSON(texto);

  const utiles = piezas.map(p => ({ ...p, geometria: soloPoligonos(p.geometria) }))
    .filter(p => p.geometria);
  for (const p of utiles) exigirGrados(p.geometria);
  return {
    ignoradas: piezas.length - utiles.length,
    piezas: utiles.map((p, i) => ({
      ...p,
      nombre: String(p.nombre || `Importado ${i + 1}`),
      hectareas: hectareas(p.geometria),
    })),
  };
}
