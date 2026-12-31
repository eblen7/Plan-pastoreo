// Panel lateral de una parcela: estado, superficie, aguada y acciones.

import { el, nro, fecha } from './dom.js';
import { almacen } from '../core/almacen.js';
import { eventos } from '../core/eventos.js';
import { ocupacionDeLaEpoca } from '../core/planificacion.js';
import { subparcelasDe } from '../core/derivar.js';
import { formParcela, formSalida, formAnular } from './formularios.js';

const NOMBRE_ESTADO = {
  en_pastoreo: 'En pastoreo',
  en_descanso: 'En descanso',
  sin_registro: 'Sin registro',
};

export function panelParcela(parcelaId, acciones = {}) {
  const p = almacen.porId('parcelas', parcelaId);
  if (!p) return el('p', { texto: 'La parcela ya no está.' });

  const lote = almacen.porId('lotes', p.lote_id);
  const est = eventos.estadoParcela(parcelaId);
  const madre = p.parcela_madre_id ? almacen.porId('parcelas', p.parcela_madre_id) : null;
  const subparcelas = subparcelasDe(almacen.de('parcelas'), parcelaId);
  const oferta = eventos.ultimaOferta(parcelaId);
  const especie = (almacen.estado.catalogo?.especies ?? []).find(e => e.id === lote?.especie_id);
  const aguada = acciones.aguadaMasCercana ? acciones.aguadaMasCercana(p) : null;

  const nodos = [
    el('div', { clase: 'titulo' }, [
      el('h2', { texto: p.nombre }),
      el('span', { clase: `chip ${est.estado}`, texto: NOMBRE_ESTADO[est.estado] }),
    ]),
    el('p', { clase: 'detalle', texto:
      `${madre ? `Subparcela de ${madre.nombre} · ` : ''}${lote?.nombre ?? 'Sin lote'}${especie ? ' · ' + especie.nombre_comun : ''} · ${nro(p.superficie_ha, 1)} ha` +
      (p.superficie_manual ? ' (cargada a mano)' : '') }),
  ];

  // --------------------------------------------------------------- estado
  const datos = el('ul', { clase: 'lista' });
  if (est.estado === 'en_pastoreo') {
    const rodeos = est.rodeos.map(id => almacen.porId('rodeos', id)).filter(Boolean);
    datos.append(renglon('Rodeo', rodeos.map(r => `${r.nombre} (${r.cabezas} cab.)`).join(', ') || '—'));
    datos.append(renglon('Entró', `${fecha(est.fecha_ingreso)} · hace ${est.dias_ocupacion} día(s)`));
    const { aviso } = ocupacionDeLaEpoca(almacen.estado.catalogo?.ocupacion_maxima);
    if (aviso != null && est.dias_ocupacion > aviso) {
      datos.append(renglon('Aviso',
        el('span', { clase: 'chip amarillo', texto: `${est.dias_ocupacion} días de ocupación` })));
    }
  } else if (est.estado === 'en_descanso') {
    datos.append(renglon('Última salida', fecha(est.ultima_salida)));
    datos.append(renglon('Descanso', `${est.dias_descanso} día(s)`));
    if (est.heredado && madre) {
      datos.append(el('li', { style: 'cursor:default' }, el('span', { clase: 'detalle',
        texto: `Es la última salida de ${madre.nombre}: esta subparcela todavía no se pastoreó por separado, o se pastoreó antes que eso.` })));
    }
  } else {
    datos.append(renglon('Historial', 'Todavía no hay entradas ni salidas.'));
  }

  datos.append(renglon('Oferta medida', oferta
    ? `${nro(oferta.datos?.kg_ms_ha, 0)} kg MS/ha · ${fecha(oferta.fecha)}`
    : 'Sin medición'));

  if (aguada) {
    datos.append(renglon('Aguada más cercana',
      `${aguada.elemento.nombre || 'Aguada'} · ${nro(aguada.metros, 0)} m`));
  }
  nodos.push(datos);

  if (subparcelas.length) {
    nodos.push(el('h3', { texto: `Dividida en ${subparcelas.length} subparcelas` }),
      el('p', { clase: 'detalle', texto: 'La hacienda entra y sale de cada una. Tocá la que quieras.' }),
      el('ul', { clase: 'lista' }, [...subparcelas].sort((a, b) => a.orden - b.orden).map(s => {
        const e = eventos.estadoParcela(s.id);
        const ver = () => acciones.seleccionar && acciones.seleccionar(s.id);
        return el('li', { tabindex: '0', role: 'button', 'data-foco': `subparcela-${s.id}`, onclick: ver,
          onkeydown: x => { if (x.key === 'Enter' || x.key === ' ') { x.preventDefault(); ver(); } } }, [
          el('div', { clase: 'titulo' }, [
            el('strong', { texto: s.nombre }),
            el('span', { clase: `chip ${e.estado}`, texto: NOMBRE_ESTADO[e.estado] }),
          ]),
          el('div', { clase: 'detalle', texto: `${nro(s.superficie_ha, 1)} ha` }),
        ]);
      })));
  }

  // -------------------------------------------------------------- acciones
  const botones = el('div', { clase: 'fila', style: 'flex-wrap:wrap;gap:8px;margin-top:4px' });

  const rodeos = almacen.de('rodeos');
  if (rodeos.length && !subparcelas.length) {
    botones.append(el('button', {
      clase: 'btn principal', type: 'button', texto: 'Mover un rodeo acá',
      onclick: () => acciones.moverRodeo && acciones.moverRodeo(parcelaId),
    }));
  }
  if (est.estado === 'en_pastoreo' && !est.heredado) {
    botones.append(el('button', {
      clase: 'btn', type: 'button', texto: 'Registrar salida',
      onclick: async () => { if (await formSalida(p)) acciones.refrescar && acciones.refrescar(); },
    }));
  }
  botones.append(el('button', {
    clase: 'btn chico', type: 'button', texto: 'Editar',
    onclick: async () => { await formParcela(p.lote_id, p); acciones.refrescar && acciones.refrescar(); },
  }));
  // Mover el contorno de una subdividida dejaría a las subparcelas afuera o cortas.
  if (!subparcelas.length) botones.append(el('button', {
    clase: 'btn chico', type: 'button', texto: 'Redibujar',
    onclick: () => acciones.redibujar && acciones.redibujar(parcelaId),
  }));
  if (acciones.subdividir && (madre ?? p).geometria) botones.append(el('button', {
    clase: 'btn chico', type: 'button', texto: madre || subparcelas.length ? 'Cambiar subparcelas' : 'Dividir en subparcelas',
    onclick: () => acciones.subdividir((madre ?? p).id),
  }));
  if (acciones.verCerco && (madre || subparcelas.length)) botones.append(el('button', {
    clase: 'btn chico', type: 'button', texto: 'Cerco y materiales', onclick: () => acciones.verCerco((madre ?? p).id),
  }));
  if (madre && acciones.seleccionar) botones.append(el('button', {
    clase: 'btn chico', type: 'button', texto: `Ver ${madre.nombre}`, onclick: () => acciones.seleccionar(madre.id),
  }));
  nodos.push(botones);

  // ------------------------------------------------------------- historial
  // En la parcela se ve también lo que pasó en sus subparcelas, que cuenta para su descanso.
  const suyas = new Map(almacen.de('parcelas').filter(x => x.parcela_madre_id === parcelaId).map(x => [x.id, x]));
  const historia = eventos.vigentes().filter(e => e.parcela_id === parcelaId || suyas.has(e.parcela_id)).slice(-12).reverse();
  if (historia.length) {
    nodos.push(el('h3', { texto: 'Últimos movimientos', style: 'margin-top:18px' }));
    const ul = el('ul', { clase: 'lista' });
    for (const e of historia) {
      const r = e.rodeo_id ? almacen.porId('rodeos', e.rodeo_id) : null;
      const sub = suyas.get(e.parcela_id);
      const quien = [r?.nombre, sub?.nombre].filter(Boolean).join(' · ');
      ul.append(el('li', {}, [
        el('div', { clase: 'titulo' }, [
          el('strong', { texto: etiquetaEvento(e) }),
          el('span', { clase: 'detalle', texto: fecha(e.fecha) }),
        ]),
        esMovimiento(e) ? el('div', { clase: 'titulo' }, [
          el('span', { clase: 'detalle', texto: quien }),
          sub && !sub.activa ? null : el('button', { clase: 'btn chico', type: 'button', texto: 'Anular',
            'aria-label': `Anular la ${e.tipo} del ${fecha(e.fecha)}`,
            onclick: async () => { if (await formAnular(e)) acciones.refrescar && acciones.refrescar(); } }),
        ]) : quien ? el('div', { clase: 'detalle', texto: quien }) : null,
      ]));
    }
    nodos.push(ul);
  }

  return el('div', {}, nodos);
}

function renglon(etiqueta, valor) {
  return el('li', { style: 'cursor:default' }, [
    el('div', { clase: 'titulo' }, [
      el('span', { clase: 'detalle', texto: etiqueta }),
      typeof valor === 'string' ? el('strong', { texto: valor }) : valor,
    ]),
  ]);
}

const esMovimiento = e => e.tipo === 'entrada' || e.tipo === 'salida';

function etiquetaEvento(e) {
  return ({
    entrada: 'Entrada', salida: 'Salida',
    medicion_oferta: 'Medición de oferta', medicion_remanente: 'Medición de remanente',
    observacion: 'Observación', piso: 'Estado del piso', nota: 'Nota',
    cambio_cabezas: 'Cambio de cabezas',
  })[e.tipo] ?? e.tipo;
}
