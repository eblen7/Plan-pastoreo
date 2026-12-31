// Cerco y materiales: qué hilos se van a armar y cuánto hace falta. No calcula:
// muestra lo que recibe y avisa cada cambio.

import { el, nro } from './dom.js';
import { CERCOS } from '../geo/cerco.js';

const cuantos = (n, uno, varios) => `${nro(n, 0)} ${n === 1 ? uno : varios}`;

/** Divisiones con cerco para armar. `filas`: [{ id, titulo, detalle }]. */
export function listaCercos(filas, alElegir) {
  return el('div', { style: 'margin-top:22px' }, [
    el('h3', { clase: 'titulillo', texto: 'Cerco y materiales' }),
    el('p', { clase: 'nota', texto: 'Metros de hilo, varillas y postes para armar los límites de adentro.' }),
    el('ul', { clase: 'lista', style: 'margin-top:10px' }, filas.map(f => el('li', {
      tabindex: '0', role: 'button', 'data-foco': `cerco-${f.id}`,
      onclick: () => alElegir(f),
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alElegir(f); } },
    }, [
      el('strong', { texto: f.titulo }),
      el('div', { clase: 'detalle', texto: f.detalle }),
    ]))),
  ]);
}

/**
 * @param {object} ctx
 * @param {string} ctx.titulo
 * @param {object} ctx.estado     lo elegido (cercoInicial en geo/cerco.js)
 * @param {Array}  ctx.limites    [{ id, nombre, metros, elegido }]
 * @param {string|null} ctx.error
 * @param {string[]} ctx.notas
 * @param {object|null} ctx.armado  { texto, alQuitar } si ya se empezó a armar
 */
export function panelCerco({ titulo, estado, limites, error, notas, armado = null, alCambiar }) {
  const semi = estado.tipo === 'semi';
  const metros = (rotulo, foco, valor, cambiar, pie = null) => el('label', { clase: 'campo' }, [
    el('span', { clase: 'campo-rotulo', texto: rotulo }),
    el('input', { type: 'text', inputmode: 'decimal', value: valor, 'data-foco': foco, oninput: e => cambiar(e.target.value) }),
    pie ? el('span', { clase: 'campo-pie', texto: pie }) : null,
  ]);
  const casilla = (texto, foco, si, cambiar, derecha = null) => el('label', { clase: 'interruptor' }, [
    el('input', { type: 'checkbox', 'data-foco': foco, ...(si ? { checked: 'checked' } : {}), onchange: e => cambiar(e.target.checked) }),
    el('span', { texto, style: 'flex:1' }),
    derecha ? el('span', { clase: 'detalle', texto: derecha }) : null,
  ]);
  const marcar = (id, si) => alCambiar({ sacados: si ? estado.sacados.filter(x => x !== id) : [...estado.sacados, id] });
  const todos = limites.every(l => l.elegido);

  const raiz = el('div', { clase: 'division' }, [
    el('h2', { texto: titulo, style: 'margin:0' }),
    armado ? el('div', { clase: 'aviso', style: 'margin:0' }, [
      el('div', { texto: armado.texto }),
      el('button', { clase: 'btn chico', type: 'button', style: 'margin-top:8px', 'data-foco': 'cerco-quitar', texto: 'Quitar del mapa', onclick: armado.alQuitar }),
    ]) : null,
    el('div', { clase: 'segmentado', role: 'group', 'aria-label': 'Tipo de cerco' },
      Object.entries(CERCOS).map(([id, c]) => el('button', {
        type: 'button', clase: 'seg' + (estado.tipo === id ? ' activa' : ''), texto: c.nombre,
        'aria-pressed': String(estado.tipo === id), 'data-foco': `cerco-tipo-${id}`,
        onclick: () => alCambiar({ tipo: id }),
      }))),
    metros('Distancia entre varillas (m)', 'cerco-varillas', estado.varillas[estado.tipo],
      v => alCambiar({ varillas: { ...estado.varillas, [estado.tipo]: v } })),
    semi ? metros('Distancia entre postes (m)', 'cerco-postes', estado.postes, v => alCambiar({ postes: v }),
      'Las distancias son una propuesta, a partir de Bavera (UNRC, 2009) y Tec-Metal (2002). Cambialas por las que uses.') : null,
    semi ? casilla('Un poste en cada punta, contra el alambrado que ya está', 'cerco-puntas', estado.puntas, puntas => alCambiar({ puntas })) : null,
    metros('Cantidad de hilos', 'cerco-hilos', estado.hilos, hilos => alCambiar({ hilos })),
  ]);
  if (error) raiz.append(el('div', { clase: 'aviso-panel', texto: error }));
  if (limites.length) {
    raiz.append(el('div', {}, [
      el('span', { clase: 'campo-rotulo', texto: 'Límites que vas a armar' }),
      ...limites.map(l => casilla(l.nombre, `limite-${l.id}`, l.elegido, si => marcar(l.id, si), `${nro(l.metros, 0)} m`)),
      limites.length < 2 ? null : el('button', { clase: 'btn chico', type: 'button', style: 'margin-top:10px', 'data-foco': 'cerco-todos',
        texto: todos ? 'Desmarcar todos' : 'Marcar todos',
        onclick: () => alCambiar({ sacados: todos ? limites.map(l => l.id) : [] }) }),
      el('span', { clase: 'campo-pie', texto: 'También podés tocar el límite en el mapa.' }),
    ]));
  }
  for (const t of notas) raiz.append(el('p', { clase: 'nota', texto: t }));
  return raiz;
}

/**
 * Pie fijo con lo que hay que llevar. `m` es la salida de `materiales`, o null.
 * `armar` es { texto, alArmar } y abre la guía en el campo.
 */
export function resultadoCerco(m, alVolver, armar = null) {
  return [
    el('div', { clase: 'cifra' }, m
      ? [el('b', { texto: `${nro(m.metrosHilo, 0)} m` }), el('span', { texto: 'de hilo' })]
      : [el('b', { texto: '—' }), el('span', { texto: 'todavía no hay cerco para calcular' })]),
    m ? el('div', { clase: 'nota', style: 'margin:-6px 0 11px', texto: cuantos(m.varillas, 'varilla', 'varillas') +
      (m.conPostes ? ` · ${cuantos(m.postes, 'poste', 'postes')}` : '') +
      (m.metrosHilo > m.metros ? ` · ${nro(m.metros, 0)} m de cerco` : '') }) : null,
    el('div', { clase: 'acciones' }, [
      el('button', { clase: 'btn', type: 'button', texto: 'Volver', onclick: alVolver }),
      m && armar ? el('button', { clase: 'btn principal', type: 'button', texto: armar.texto, onclick: armar.alArmar }) : null,
    ]),
  ];
}
