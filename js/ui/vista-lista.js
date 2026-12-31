// Lista de parcelas ordenada por urgencia. Es la pantalla principal en celular.
// También las listas de lotes y de rodeos, para corregir lo cargado.

import { el, nro, fecha, hoy } from './dom.js';
import { almacen } from '../core/almacen.js';
import { eventos } from '../core/eventos.js';
import { pesoActual } from '../core/planificacion.js';
import { METODOS } from './formularios.js';

const ORDEN = { en_pastoreo: 0, en_descanso: 1, sin_registro: 2 };

export function vistaLista(alElegir) {
  const parcelas = eventos.parcelasEnUso();
  if (!parcelas.length) {
    return el('p', { clase: 'detalle', texto: 'Todavía no hay parcelas. Dibujá una sobre el mapa o importá un archivo.' });
  }

  const filas = parcelas.map(p => ({ p, est: eventos.estadoParcela(p.id) }));
  filas.sort((a, b) => {
    const d = ORDEN[a.est.estado] - ORDEN[b.est.estado];
    if (d) return d;
    if (a.est.estado === 'en_pastoreo') return b.est.dias_ocupacion - a.est.dias_ocupacion;
    if (a.est.estado === 'en_descanso') return b.est.dias_descanso - a.est.dias_descanso;
    return a.p.nombre.localeCompare(b.p.nombre);
  });

  const ul = el('ul', { clase: 'lista' });
  for (const { p, est } of filas) {
    const lote = almacen.porId('lotes', p.lote_id);
    const madre = p.parcela_madre_id && almacen.porId('parcelas', p.parcela_madre_id);
    const rodeos = est.rodeos.map(id => almacen.porId('rodeos', id)).filter(Boolean);
    const detalle =
      est.estado === 'en_pastoreo'
        ? `${rodeos.map(r => r.nombre).join(', ') || 'Rodeo'} · ${est.dias_ocupacion} día(s) adentro`
        : est.estado === 'en_descanso'
          ? `Descansando hace ${est.dias_descanso} día(s) · salió el ${fecha(est.ultima_salida)}`
          : 'Sin movimientos registrados';

    ul.append(el('li', {
      tabindex: '0', role: 'button', 'data-foco': `parcela-${p.id}`,
      onclick: () => alElegir(p.id),
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alElegir(p.id); } },
    }, [
      el('div', { clase: 'titulo' }, [
        el('strong', { texto: p.nombre }),
        el('span', { clase: `chip ${est.estado}`,
          texto: est.estado === 'en_pastoreo' ? 'En pastoreo'
               : est.estado === 'en_descanso' ? 'Descanso' : 'Sin uso' }),
      ]),
      el('div', { clase: 'detalle', texto: `${madre ? 'Subparcela de ' + madre.nombre : lote?.nombre ?? '—'} · ${nro(p.superficie_ha, 1)} ha` }),
      el('div', { clase: 'detalle', texto: detalle }),
    ]));
  }
  return ul;
}

/** Lotes por nombre, con lo que se usa en las cuentas. */
export function listaLotes(alElegir) {
  const lotes = almacen.de('lotes').filter(l => !l.archivado)
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!lotes.length) return el('p', { clase: 'detalle', texto: 'Todavía no hay lotes. Dibujá uno sobre el mapa o importá un archivo.' });

  const especies = almacen.estado.catalogo?.especies ?? [];
  return el('ul', { clase: 'lista' }, lotes.map(l => el('li', {
    tabindex: '0', role: 'button', 'data-foco': `lote-${l.id}`,
    onclick: () => alElegir(l),
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alElegir(l); } },
  }, [
    el('div', { clase: 'titulo' }, [
      el('strong', { texto: l.nombre }),
      el('span', { clase: 'detalle', texto: `${nro(l.superficie_ha, 1)} ha${l.superficie_manual ? ' (cargada a mano)' : ''}` }),
    ]),
    el('div', { clase: 'detalle', texto: [
      especies.find(x => x.id === l.especie_id)?.nombre_comun ?? 'Sin especie',
      METODOS.find(([id]) => id === l.metodo)?.[1],
    ].filter(Boolean).join(' · ') }),
  ])));
}

/** Rodeos por nombre, con el peso que usa la cuenta y de dónde sale. */
export function listaRodeos(alElegir) {
  const rodeos = almacen.de('rodeos').filter(r => !r.archivado)
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!rodeos.length) return el('p', { clase: 'detalle', texto: 'Todavía no hay rodeos cargados.' });

  const categorias = almacen.estado.catalogo?.categorias_animales ?? [];
  return el('ul', { clase: 'lista' }, rodeos.map(r => {
    const c = categorias.find(x => x.id === r.categoria_id);
    const donde = almacen.porId('parcelas', eventos.parcelaDeRodeo(r.id));
    const [cargado, hoyPesa] = [Number(r.peso_promedio_kg), pesoActual(r, hoy())];
    const peso = hoyPesa === cargado
      ? `${nro(cargado, 0)} kg, cargados el ${fecha(r.peso_fecha)}`
      : `${nro(hoyPesa, 0)} kg hoy · ${nro(cargado, 0)} kg cargados el ${fecha(r.peso_fecha)}`;
    return el('li', {
      tabindex: '0', role: 'button', 'data-foco': `rodeo-${r.id}`,
      onclick: () => alElegir(r),
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alElegir(r); } },
    }, [
      el('div', { clase: 'titulo' }, [
        el('strong', { texto: r.nombre }),
        el('span', { clase: 'detalle', texto: `${nro(r.cabezas, 0)} cab.` }),
      ]),
      el('div', { clase: 'detalle', texto: [c?.nombre, c?.estado].filter(Boolean).join(' · ') || 'Sin categoría' }),
      el('div', { clase: 'detalle', texto: peso }),
      el('div', { clase: 'detalle', texto: donde ? `En ${donde.nombre}` : 'Sin ubicar' }),
    ]);
  }));
}
