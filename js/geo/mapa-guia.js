// Mapa de la guía en el campo: el cerco, lo ya colocado y dónde está la persona.

import { BASES } from './mapa.js';

const COLOR = { falta: '#e8efe9', puesta: '#6fd0a0', salteada: '#e0953c', yo: '#5fb4e0', borde: '#13171a' };
// Más cerca que esto, en la mayoría de los campos no hay foto y sale un cartel gris:
// se agranda la última que existe.
const ULTIMA_FOTO = 17;
const aLeaflet = ([lon, lat]) => [lat, lon];

export class MapaGuia {
  constructor(L, contenedor, base, contornos) {
    this.L = L;
    this.mapa = L.map(contenedor, { zoomControl: false, center: [0, 0], zoom: 16 });
    const b = BASES[base] ?? BASES.satelital;
    L.tileLayer(b.url, { ...b.opciones, ...(b === BASES.satelital ? { maxNativeZoom: ULTIMA_FOTO } : {}) }).addTo(this.mapa);
    for (const g of contornos) L.geoJSON(g, { style: { color: COLOR.falta, weight: 1.5, opacity: 0.7, fill: false, dashArray: '4 4' }, interactive: false }).addTo(this.mapa);
    this.capaCerco = L.layerGroup().addTo(this.mapa);
    this.capaYo = L.layerGroup().addTo(this.mapa);
    this.seguir = true;
    this.tamano = new ResizeObserver(() => this.mapa.invalidateSize({ animate: false }));
    this.tamano.observe(contenedor);
    // Si lo mueve con el dedo no se le corre de abajo, hasta que toque Centrar.
    this.mapa.on('dragstart', () => { this.seguir = false; });
  }

  dibujarCerco(plan, actual, alTocar) {
    const { L } = this;
    this.capaCerco.clearLayers();
    for (const { paradas } of plan.tramos) {
      L.polyline(paradas.map(i => aLeaflet(plan.paradas[i].punto)), { color: COLOR.falta, weight: 3, opacity: 0.8, interactive: false }).addTo(this.capaCerco);
    }
    plan.paradas.forEach((p, i) => {
      const lugar = aLeaflet(p.real ?? p.punto), es = i === actual;
      L.circleMarker(lugar, { radius: es ? 10 : p.tipo === 'poste' ? 6 : 4.5, color: es ? COLOR.salteada : COLOR.borde, weight: es ? 4 : 1.5,
        fillColor: COLOR[p.real ? 'puesta' : p.salteada ? 'salteada' : 'falta'], fillOpacity: 1, interactive: false }).addTo(this.capaCerco);
      L.circleMarker(lugar, { radius: 14, opacity: 0, fillOpacity: 0 }).addTo(this.capaCerco).on('click', () => alTocar(i));
    });
  }

  /** `destino` es [lon, lat]; `rumbo`, para dónde apunta el teléfono, o null. */
  dibujarPosicion(lectura, rumbo, destino) {
    const { L } = this;
    this.capaYo.clearLayers();
    if (!lectura) return;
    const yo = aLeaflet(lectura.punto);
    L.circle(yo, { radius: lectura.precision, color: COLOR.yo, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(this.capaYo);
    if (destino) L.polyline([yo, aLeaflet(destino)], { color: COLOR.yo, weight: 3, dashArray: '6 7', interactive: false }).addTo(this.capaYo);
    const dibujo = rumbo === null ? '<circle r="7"/>' : `<path d="M0 -11 L8 9 L0 4 L-8 9 Z" transform="rotate(${Math.round(rumbo)})"/>`;
    L.marker(yo, { interactive: false, icon: L.divIcon({ className: 'marcador', iconSize: [28, 28],
      html: `<svg viewBox="-14 -14 28 28" width="28" height="28" fill="${COLOR.yo}" stroke="#fff" stroke-width="2" stroke-linejoin="round">${dibujo}</svg>` }) }).addTo(this.capaYo);
    if (this.seguir && destino) this._encuadrar(yo, aLeaflet(destino));
  }

  /** Muestra a la persona y su destino. Se mueve solo cuando hace falta, para no marear. */
  _encuadrar(yo, destino) {
    const clave = String(destino), visible = this.mapa.getBounds().pad(-0.1);
    const separados = this.mapa.latLngToContainerPoint(yo).distanceTo(this.mapa.latLngToContainerPoint(destino));
    const chico = separados < this.mapa.getSize().y / 5 && this.mapa.getZoom() < 18;
    if (clave === this.ultimoDestino && !chico && visible.contains(yo) && visible.contains(destino)) return;
    this.ultimoDestino = clave;
    this.mapa.fitBounds([yo, destino], { padding: [40, 40], maxZoom: 18, animate: false });
  }

  verTodo(plan) { this.mapa.fitBounds(plan.paradas.map(p => aLeaflet(p.punto)), { padding: [24, 24], animate: false }); }
  centrar() { this.seguir = true; this.ultimoDestino = null; }
  cerrar() { this.tamano.disconnect(); this.mapa.remove(); }
}
