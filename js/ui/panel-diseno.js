// Pantalla de diseño: cómo se reparte el lote, con la vista previa en el mapa.
//
// No calcula ni guarda: muestra lo que recibe y avisa cada cambio. `alCambiar`
// vuelve a dibujar el panel; `alMover` no, porque reemplazar un deslizador
// mientras se arrastra lo suelta.

import { el, nro, fecha } from './dom.js';
import { VEREDICTO, elegirRodeo } from './panel-division.js';
import { nombreRumbo, MAXIMO_PARCELAS } from '../core/diseno.js';

const grados = g => `${Math.round(g) % 180}° · ${nombreRumbo(g)}`;
const aviso = (texto, extra = []) => el('div', { clase: 'aviso-panel' }, [el('span', { texto }), ...extra]);
const boton = (texto, foco, onclick, extra = {}) =>
  el('button', { clase: 'btn chico', type: 'button', texto, 'data-foco': foco, onclick, ...extra });

/**
 * @param {object} ctx
 * @param {object} ctx.lote
 * @param {object} ctx.diseno      lo elegido hasta ahora (core/diseno.js)
 * @param {number|null} ctx.n      cantidad válida, o null
 * @param {object|null} ctx.division  salida de dividirLote
 * @param {string|null} ctx.error  por qué no se pudo dividir
 * @param {number} ctx.rumboPropuesto  el de la app, en grados
 * @param {string} ctx.sugerido    'franjas' o 'abanico'
 * @param {Array}  ctx.aguadas     [{ id, nombre, adentro, metros }], la primera es la propuesta
 * @param {Array}  ctx.ocupadas    parcelas a reemplazar con hacienda adentro
 * @param {object|null} ctx.superficies  salida de repartirSuperficies, o null si son iguales
 * @param {object|null} ctx.cuenta  salida de cuentaPorParcela, con superficies distintas
 * @param {object|null} ctx.rodeo  para elegirRodeo, o null si el lote tiene hacienda
 * @param {string[]} ctx.notas
 * @param {string} [ctx.que]       'parcela' o 'subparcela'
 */
export function panelDiseno(ctx) {
  const { lote, diseno, n, division, aguadas, alCambiar, que = 'parcela' } = ctx;
  const prefijo = diseno.prefijo.trim() || lote.nombre;
  const reparto = diseno.reparto ?? ctx.sugerido;
  const raiz = el('div', { clase: 'division' }, [
    el('h2', { texto: `Dividir ${lote.nombre}`, style: 'margin:0' }),
    cantidad(diseno, n, alCambiar, que),
    el('div', {}, [
      el('div', { clase: 'segmentado', role: 'group', 'aria-label': 'Forma de repartir' },
        [['franjas', 'Franjas'], ['abanico', 'Abanico']].map(([id, texto]) => el('button', {
          type: 'button', clase: 'seg' + (reparto === id ? ' activa' : ''), texto,
          'aria-pressed': String(reparto === id), 'data-foco': `reparto-${id}`,
          ...(id === 'abanico' && !aguadas.length ? { disabled: 'disabled' } : {}),
          onclick: () => alCambiar({ reparto: id }),
        }))),
      el('span', { clase: 'campo-pie', texto: aguadas.length
        ? `La app sugiere ${ctx.sugerido}, por dónde está la aguada. Elegís vos.`
        : 'Para el abanico hace falta una aguada cargada en el mapa.' }),
    ]),
    ...(reparto === 'abanico' ? controlesAbanico(ctx) : controlesFranjas(ctx)),
    ctx.rodeo ? elegirRodeo(ctx.rodeo) : null,
    superficies(ctx),
    el('label', { clase: 'campo' }, [
      el('span', { clase: 'campo-rotulo', texto: `Nombre de las ${que}s` }),
      el('input', { type: 'text', value: diseno.prefijo, 'data-foco': 'prefijo',
        oninput: e => alCambiar({ prefijo: e.target.value }) }),
      el('span', { clase: 'campo-pie', texto: `Se numeran solas: ${que === 'parcela' ? `${prefijo} 1, 2, 3` : `${prefijo}.1, ${prefijo}.2`}…` }),
    ]),
  ]);

  if (ctx.error) raiz.append(aviso(ctx.error));
  raiz.append(...avisosDeHacienda(ctx, 'guardar'));
  const rotas = division?.enPedazos ?? [];
  if (rotas.length) {
    raiz.append(aviso(`${rotas.length === 1 ? `La ${que}` : `Las ${que}s`} ${rotas.map(i => i + 1).join(', ')} ` +
      `${rotas.length === 1 ? 'queda' : 'quedan'} en pedazos separados por la forma ${que === 'parcela' ? 'del lote' : 'de la parcela'}. Probá otra orientación o cantidad.`));
  }
  for (const t of ctx.notas) raiz.append(el('p', { clase: 'nota', texto: t }));
  return raiz;
}

const avisosDeHacienda = ({ ocupadas, alSacar }, para) => ocupadas.map(p =>
  aviso(`Hay hacienda en ${p.nombre}. Para ${para}, registrá primero la salida.`,
    [boton('Registrar salida', `salida-${p.id}`, () => alSacar(p), { style: 'display:flex;margin-top:8px' })]));

const cuantas = (n, que = 'parcela') => (n === 1 ? `1 ${que}` : `${n} ${que}s`);
const tamanos = parcelas => {
  const ha = parcelas.map(p => p.superficie_ha).filter(x => x != null).map(Number);
  return ha.length ? `${entre(ha, 2).replace(/^(?!de )/, 'de ')} ha` : 'sin superficie';
};

/**
 * Las parcelas del lote, para subdividir la que haga falta.
 * @param {Array} filas  [{ p, subparcelas: cuántas tiene hoy }]
 * @param {boolean} sePuede  la base ya tiene el cambio de 07-subparcelas.sql
 */
export function listaSubdividir(filas, sePuede, alElegir) {
  return el('div', { style: 'margin-top:22px' }, [
    el('h3', { clase: 'titulillo', texto: 'Subparcelas (opcional)' }),
    el('p', { clase: 'nota', texto: sePuede
      ? 'Para dividir una parcela por dentro, por ejemplo con un hilo móvil. Tocá la que quieras; las demás no cambian.'
      : 'Para dividir una parcela por dentro falta un cambio en la base de datos: correr supabase/07-subparcelas.sql. ' +
        'Si ya lo corriste, volvé a abrir la app con señal.' }),
    !sePuede ? null : el('ul', { clase: 'lista', style: 'margin-top:10px' }, filas.map(({ p, subparcelas }) => {
      const toca = p.geometria ? {
        tabindex: '0', role: 'button', 'data-foco': `subdividir-${p.id}`,
        onclick: () => alElegir(p),
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alElegir(p); } },
      } : { style: 'cursor:default' };
      return el('li', toca, [
        el('div', { clase: 'titulo' }, [
          el('strong', { texto: p.nombre }),
          el('span', { clase: 'detalle', texto: p.superficie_ha == null ? 'sin superficie' : `${nro(p.superficie_ha, 2)} ha` }),
        ]),
        el('div', { clase: 'detalle', texto: !p.geometria ? 'Sin dibujo: no se puede subdividir'
          : subparcelas ? cuantas(subparcelas, 'subparcela') : 'Sin subdividir' }),
      ]);
    })),
  ]);
}

/** Divisiones que tuvo el lote, o la parcela (core/diseno.js). Tocar una la muestra en el mapa. */
export function listaAnteriores(anteriores, alVer, que = 'parcela') {
  return el('div', { style: 'margin-top:22px' }, [
    el('h3', { clase: 'titulillo', texto: que === 'parcela' ? 'Divisiones anteriores' : 'Subdivisiones anteriores' }),
    el('p', { clase: 'nota', texto: 'Tocá una para verla en el mapa. Nada cambia hasta que la recuperes.' }),
    el('ul', { clase: 'lista', style: 'margin-top:10px' }, anteriores.map(a => {
      const nombres = a.parcelas.map(p => p.nombre);
      return el('li', {
        tabindex: '0', role: 'button', 'data-foco': `anterior-${a.parcelas[0].id}`,
        onclick: () => alVer(a),
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alVer(a); } },
      }, [
        el('div', { clase: 'titulo' }, [
          el('strong', { texto: cuantas(nombres.length, que) }),
          el('span', { clase: 'detalle', texto: tamanos(a.parcelas) }),
        ]),
        el('div', { clase: 'detalle', texto: a.fecha ? `Se usó hasta el ${fecha(a.fecha)}` : 'Sin fecha' }),
        el('div', { clase: 'detalle', texto: nombres.slice(0, 6).join(', ') + (nombres.length > 6 ? '…' : '') }),
      ]);
    })),
  ]);
}

/**
 * Una división anterior, antes de recuperarla.
 * @param {object} ctx
 * @param {object} ctx.lote
 * @param {object} ctx.anterior   una de divisionesAnteriores
 * @param {Map}    ctx.salidas    id de parcela -> fecha de su última salida
 * @param {object|null} ctx.despues  salida de pastoreoPosterior
 * @param {number} ctx.vigentes   cuántas parcelas tiene hoy el lote
 * @param {Array}  ctx.ocupadas   parcelas de hoy con hacienda adentro
 */
export function panelAnterior(ctx) {
  const { lote, anterior, salidas, despues, vigentes, que = 'parcela' } = ctx;
  const nota = texto => el('p', { clase: 'nota', texto });
  const adentro = p => (anterior.subparcelas ?? []).filter(s => s.parcela_madre_id === p.id).length;
  return el('div', { clase: 'division' }, [
    el('h2', { texto: `${que === 'parcela' ? 'División' : 'Subdivisión'} anterior de ${lote.nombre}`, style: 'margin:0' }),
    anterior.fecha ? nota(`Se usó hasta el ${fecha(anterior.fecha)}.`) : null,
    ...avisosDeHacienda(ctx, 'recuperarla'),
    anterior.segura ? null : aviso('De esta división no quedó anotado qué parcelas la formaban: la app las juntó ' +
      'por la hora en que se archivaron. Antes de recuperarla, fijate en el mapa que no falte ni sobre ninguna.'),
    despues ? aviso(`Después el lote se pastoreó con otra división${despues.hasta ? `, hasta el ${fecha(despues.hasta)}` : ' y todavía tiene hacienda'}. ` +
      'El descanso de estas parcelas se cuenta desde su propia última salida y no incluye ese pastoreo: van a figurar más descansadas de lo que están.') : null,
    el('ul', { clase: 'lista' }, anterior.parcelas.map(p => el('li', { style: 'cursor:default' }, [
      el('div', { clase: 'titulo' }, [
        el('strong', { texto: p.nombre }),
        el('span', { clase: 'detalle', texto: p.superficie_ha == null ? 'sin superficie' : `${nro(p.superficie_ha, 2)} ha` }),
      ]),
      el('div', { clase: 'detalle', texto: salidas.has(p.id) ? `Última salida: ${fecha(salidas.get(p.id))}` : 'Sin pastoreos terminados' }),
      adentro(p) ? el('div', { clase: 'detalle', texto: `Vuelve con sus ${cuantas(adentro(p), 'subparcela')}`.replace('sus 1', 'su') }) : null,
      p.geometria ? null : el('div', { clase: 'detalle', texto: 'Sin dibujo: no se ve en el mapa' }),
    ]))),
    que === 'parcela' ? null : nota('Si después de esta subdivisión la parcela se pastoreó de otra forma, el descanso de cada subparcela cuenta también esa salida.'),
    vigentes ? nota(`Al recuperarla se ${vigentes === 1 ? `archiva la ${que}` : `archivan las ${vigentes} ${que}s`} que ${que === 'parcela' ? 'el lote' : 'la parcela'} tiene hoy. ` +
      'Sus movimientos no se borran, y también vas a poder volver a esa división.') : null,
  ]);
}

/** Todas iguales, o una fila por parcela. Lo que se deja en blanco se reparte lo que queda. */
function superficies({ diseno, n, superficies: s, cuenta, division, alCambiar, que = 'parcela' }) {
  const distintas = diseno.superficies !== null;
  const caja = el('div', {}, [
    el('span', { clase: 'campo-rotulo', texto: `Superficie de cada ${que}` }),
    el('div', { clase: 'segmentado', role: 'group', 'aria-label': `Superficie de cada ${que}` },
      [['iguales', 'Iguales', false], ['distintas', 'Distintas', true]].map(([id, texto, si]) => el('button', {
        type: 'button', clase: 'seg' + (distintas === si ? ' activa' : ''), texto,
        'aria-pressed': String(distintas === si), 'data-foco': `superficie-${id}`,
        onclick: () => { if (distintas !== si) alCambiar({ superficies: si ? Array(n ?? 2).fill('') : null }); },
      }))),
  ]);
  if (!distintas || n === null) return caja;
  caja.append(el('span', { clase: 'campo-pie',
    texto: 'Escribí las hectáreas que quieras fijar. Las que dejes en blanco se reparten lo que queda.' }));
  const escribir = (i, v) => alCambiar({ superficies: diseno.superficies.map((x, k) => (k === i ? v : x)) });
  caja.append(el('div', { clase: 'por-parcela' }, diseno.superficies.map((texto, i) => {
    const f = division && cuenta?.filas?.[i];
    const v = f && VEREDICTO[f.veredicto];
    return el('label', {}, [
      el('b', { texto: String(i + 1) }),
      el('input', { type: 'text', inputmode: 'decimal', value: texto, 'data-foco': `ha-${i}`,
        'aria-label': `Hectáreas de la ${que} ${i + 1}`, placeholder: s?.ha ? nro(s.ha[i], 2) : '',
        oninput: e => escribir(i, e.target.value) }),
      el('span', { texto: 'ha' }),
      el('span', { clase: 'dias', texto: f ? `${nro(f.dias, 1)} días` : '' }),
      el('span', { clase: `veredicto ${v?.clase ?? ''}`, texto: f && f.veredicto !== 'sin_dato' ? v.texto : '' }),
    ]);
  })));
  if (s?.ha && s.escrito > 0) {
    caja.append(el('p', { clase: 'nota', texto: s.libres
      ? `Fijaste ${nro(s.escrito, 2)} ha. Quedan ${nro(s.queda, 2)} para ${s.libres === 1 ? 'la que está' : `las ${s.libres} que están`} en blanco.`
      : `Fijaste las ${nro(s.escrito, 2)} ha ${que === 'parcela' ? 'del lote' : 'de la parcela'}.` }));
  }
  return caja;
}

function cantidad(diseno, n, alCambiar, que) {
  const sumar = d => alCambiar({ n: String(Math.min(MAXIMO_PARCELAS, Math.max(2, (n ?? 2) + d))) });
  return el('div', { clase: 'campo' }, [
    el('span', { clase: 'campo-rotulo', texto: `Cantidad de ${que}s` }),
    el('div', { clase: 'paso' }, [
      boton('−', 'menos', () => sumar(-1), { 'aria-label': `Una ${que} menos` }),
      el('input', { type: 'text', inputmode: 'numeric', value: diseno.n, 'data-foco': 'cantidad',
        'aria-label': `Cantidad de ${que}s`, oninput: e => alCambiar({ n: e.target.value }) }),
      boton('+', 'mas', () => sumar(1), { 'aria-label': `Una ${que} más` }),
    ]),
  ]);
}

/** Deslizador que actualiza su lectura en el lugar y recién al soltarlo redibuja el panel. */
function deslizador({ rotulo, foco, valor, max, leer, clave }, { alMover, alCambiar }) {
  const lectura = el('b', { texto: leer(valor) });
  return el('label', { clase: 'campo' }, [
    el('span', { clase: 'campo-rotulo' }, [`${rotulo}: `, lectura]),
    el('input', { type: 'range', clase: 'deslizador', min: 0, max, step: 1, value: Math.round(valor) % (max + 1),
      'data-foco': foco,
      oninput: e => { const v = Number(e.target.value); lectura.textContent = leer(v); alMover({ [clave]: v }); },
      onchange: e => alCambiar({ [clave]: Number(e.target.value) }) }),
  ]);
}

function controlesFranjas(ctx) {
  const { diseno, rumboPropuesto, alCambiar } = ctx;
  const aLoLargo = (Math.round(rumboPropuesto) + 90) % 180;
  const marcado = si => ({ 'aria-pressed': String(si), clase: 'btn chico' + (si ? ' principal' : '') });
  return [
    deslizador({ rotulo: 'Los alambrados corren', foco: 'rumbo', clave: 'rumbo', max: 179,
      valor: diseno.rumbo ?? rumboPropuesto, leer: grados }, ctx),
    el('div', { clase: 'fila' }, [
      boton('A lo ancho', 'a-lo-ancho', () => alCambiar({ rumbo: null }), marcado(diseno.rumbo === null)),
      boton('A lo largo', 'a-lo-largo', () => alCambiar({ rumbo: aLoLargo }), marcado(diseno.rumbo === aLoLargo)),
    ]),
  ];
}

function controlesAbanico(ctx) {
  const { diseno, aguadas, alCambiar } = ctx;
  const elegida = aguadas.find(a => a.id === diseno.aguadaId) ?? aguadas[0];
  if (!elegida) return [];
  const donde = a => (a.adentro ? 'adentro del lote' : `afuera, a ${nro(a.metros, 0)} m`);
  const nodos = [el('label', { clase: 'campo' }, [
    el('span', { clase: 'campo-rotulo', texto: 'Aguada desde donde se abre' }),
    el('select', { 'data-foco': 'aguada', onchange: e => alCambiar({ aguadaId: e.target.value, giro: 0 }) },
      aguadas.map(a => el('option', { value: a.id, texto: `${a.nombre} (${donde(a)})`,
        ...(a.id === elegida.id ? { selected: 'selected' } : {}) }))),
  ])];
  if (elegida.adentro) {
    nodos.push(deslizador({ rotulo: 'Girar el abanico', foco: 'giro', clave: 'giro', max: 359,
      valor: diseno.giro, leer: g => `${Math.round(g)}°` }, ctx));
  } else {
    nodos.push(el('p', { clase: 'nota',
      texto: 'La aguada quedó marcada fuera del lote: las parcelas apuntan hacia ella, pero no la tocan.' }));
  }
  return nodos;
}

/** "de 4,00 a 12,00", o un solo número si los dos se ven iguales. */
const entre = (valores, dec) => {
  const [a, b] = [nro(Math.min(...valores), dec), nro(Math.max(...valores), dec)];
  return a === b ? a : `de ${a} a ${b}`;
};

/**
 * Pie fijo: qué queda y los dos botones. `cuenta` trae `filas` si las parcelas
 * son distintas; sin definir, no se habla de días. En las subparcelas no se
 * habla de descanso: depende también de las otras parcelas del lote. `cerco` son
 * los metros de límites internos.
 */
export function resultadoDiseno({ n, division, haParcelas, cuenta, puedeGuardar, alGuardar, alCancelar, aceptar = 'Guardar', que = 'parcela', cerco = null }) {
  const sub = que !== 'parcela';
  const dias = !cuenta || cuenta.falta
    ? `Días de pastoreo: sin dato${cuenta?.falta ? ` (${cuenta.falta})` : ''}`
    : cuenta.filas
      ? `${entre(cuenta.filas.map(f => f.dias), 1)} días de pastoreo · ${sub ? 'toda la parcela' : 'vuelta completa'} en ${nro(cuenta.vuelta, sub ? 1 : 0)}`
    : `${nro(cuenta.diasOcupacion, 1)} días de pastoreo · ${sub ? `toda la parcela en ${nro(cuenta.diasOcupacion * n, 1)}` : `${nro(cuenta.descanso, 0)} de descanso`}`;
  return [
    el('div', { clase: 'cifra' }, division
      ? [el('b', { texto: cuantas(n, que) }), el('span', { texto: `${entre(haParcelas, 2).replace(/^(?!de )/, 'de ')} ha` +
          (cerco ? ` · ${nro(cerco, 0)} m de cerco` : '') })]
      : [el('b', { texto: '—' }), el('span', { texto: 'todavía no hay una división para mostrar' })]),
    division && cuenta !== undefined ? el('div', { clase: 'nota', style: 'margin:-6px 0 11px', texto: dias }) : null,
    el('div', { clase: 'acciones' }, [
      el('button', { clase: 'btn', type: 'button', texto: 'Cancelar', onclick: alCancelar }),
      el('button', { clase: 'btn principal', type: 'button', texto: aceptar, onclick: alGuardar,
        ...(puedeGuardar ? {} : { disabled: 'disabled' }) }),
    ]),
  ];
}
