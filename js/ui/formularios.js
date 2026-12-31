// Altas y ediciones: establecimiento, lote, parcela, rodeo y elementos del mapa.

import { el, dialogo, avisar, hoy, nro, fecha } from './dom.js';
import { almacen } from '../core/almacen.js';
import { sync, nuevoId } from '../core/sync.js';
import { auth } from '../core/auth.js';
import { eventos } from '../core/eventos.js';
import { importar } from '../geo/importar.js';
import { hectareas } from '../geo/superficie.js';
import { leerSuperficie, problemaDelRodeo, problemaDeLaPesada, problemaDelAncho } from '../core/lectura.js';
import { pesoActual } from '../core/planificacion.js';

const ZONAS = [
  ['semiarido',    'Semiárido central'],
  ['pampa_humeda', 'Pampa húmeda y subhúmeda'],
  ['centro_bsas',  'Centro de Buenos Aires'],
  ['otra',         'Otra'],
];
const ANIOS   = [['malo', 'Malo'], ['normal', 'Normal'], ['bueno', 'Bueno']];
export const METODOS = [['rotativo', 'Rotativo'], ['franja', 'Franja diaria'], ['continuo', 'Continuo']];
const NIVELES = [['tradicional', 'Tradicional'], ['mejorado', 'Mejorado'], ['implantacion', 'Año de implantación']];

function campo(etiqueta, control) {
  return el('label', { clase: 'campo' }, [el('span', { texto: etiqueta }), control]);
}
function entrada(nombre, valor = '', tipo = 'text', extra = {}) {
  return el('input', { name: nombre, value: valor ?? '', type: tipo, ...extra });
}
function lista(nombre, opciones, valor) {
  const s = el('select', { name: nombre });
  for (const [v, t] of opciones) {
    s.append(el('option', { value: v, texto: t, ...(v === valor ? { selected: 'selected' } : {}) }));
  }
  return s;
}
const leer = (raiz, nombre) => raiz.querySelector(`[name="${nombre}"]`)?.value?.trim() ?? '';

/** Valor de un campo numérico: null si está vacío, NaN si no se entiende. */
function leerCampoNumerico(raiz, nombre) {
  const c = raiz.querySelector(`[name="${nombre}"]`);
  if (c.validity?.badInput) return NaN;
  return c.value.trim() === '' ? null : Number(c.value);
}

/** Superficie a mostrar al editar: la cargada a mano manda sobre la del polígono. */
const superficieAMostrar = (existente, haPoligono) =>
  existente?.superficie_manual ? Number(existente.superficie_ha)
    : (haPoligono ?? existente?.superficie_ha ?? null);

/** Lee la superficie del formulario y dice si difiere de la del polígono. */
function superficieDelFormulario(raiz, haPoligono) {
  const { ha, error } = leerSuperficie(leer(raiz, 'superficie'));
  if (error) return { error };
  return { superficie_ha: ha ?? haPoligono,
           superficie_manual: ha !== null && (haPoligono === null || Math.abs(ha - haPoligono) > 0.005) };
}

// ----------------------------------------------------------- establecimiento
/** `cargarCopia`: qué hacer si, en vez de crear uno, se quiere traer lo de otro dispositivo. */
export async function formEstablecimiento(existente = null, cargarCopia = null) {
  const contenido = [
    ...(cargarCopia ? [el('button', { clase: 'btn', type: 'button', texto: 'Traer lo cargado en otro dispositivo', style: 'margin-bottom:12px',
      onclick: e => { e.target.closest('dialog').dispatchEvent(new Event('cancel')); cargarCopia(); } })] : []),
    campo('Nombre', entrada('nombre', existente?.nombre)),
    campo('Zona', lista('zona', ZONAS, existente?.zona ?? 'semiarido')),
    campo('Año climático de la campaña', lista('anio', ANIOS, existente?.anio_climatico ?? 'normal')),
    campo('Notas', el('textarea', { name: 'notas', rows: 2 }, existente?.notas ?? '')),
  ];
  return dialogo({
    titulo: existente ? 'Editar establecimiento' : 'Nuevo establecimiento',
    contenido,
    alAceptar: async raiz => {
      const nombre = leer(raiz, 'nombre');
      if (!nombre) { avisar(raiz, 'Falta el nombre.', true); return false; }
      const fila = {
        id: existente?.id ?? nuevoId(),
        nombre,
        zona: leer(raiz, 'zona'),
        anio_climatico: leer(raiz, 'anio'),
        notas: leer(raiz, 'notas') || null,
        archivado: false,
        creado_por: existente?.creado_por ?? auth.usuario?.id ?? null,
      };
      // Alta con INSERT: un UPSERT exige poder leer la fila, y la membresía que
      // da ese permiso se crea recién después de insertarla.
      await sync.guardar('establecimientos', fila, existente ? 'UPDATE' : 'INSERT');
      return fila;
    },
  });
}

// ---------------------------------------------------------------------- lote
export async function formLote(existente = null, geometria = null) {
  const especies = almacen.estado.catalogo?.especies ?? [];
  const opcEspecies = [['', 'Sin definir'],
    ...[...especies].sort((a, b) => a.orden - b.orden).map(e => [e.id, e.nombre_comun])];
  const geo = geometria ?? existente?.geometria ?? null;
  const haPoligono = geo ? hectareas(geo) : null;
  const ha = superficieAMostrar(existente, haPoligono);

  const contenido = [
    campo('Nombre', entrada('nombre', existente?.nombre)),
    campo('Especie forrajera', lista('especie', opcEspecies, existente?.especie_id ?? '')),
    el('p', { clase: 'aviso', texto: 'La especie se define en el lote: todas sus parcelas la comparten.' }),
    el('div', { clase: 'fila' }, [
      campo('Nivel de manejo', lista('nivel', NIVELES, existente?.nivel ?? 'tradicional')),
      campo('Método de pastoreo', lista('metodo', METODOS, existente?.metodo ?? 'rotativo')),
    ]),
    campo('Superficie (ha)', entrada('superficie', ha != null ? nro(ha, 2) : '', 'text',
      { placeholder: geo ? 'calculada del polígono' : '' })),
    ...(existente && geo ? [el('p', { clase: 'aviso', texto: `El dibujo mide ${nro(haPoligono, 2)} ha. ` +
      'Si escribís otra superficie, División usa la tuya; si la dejás vacía, vuelve a la del dibujo.' })] : []),
    campo('Notas', el('textarea', { name: 'notas', rows: 2 }, existente?.notas ?? '')),
  ];

  return dialogo({
    titulo: existente ? 'Editar lote' : 'Nuevo lote',
    contenido,
    alAceptar: async raiz => {
      const nombre = leer(raiz, 'nombre');
      if (!nombre) { avisar(raiz, 'Falta el nombre.', true); return false; }
      const sup = superficieDelFormulario(raiz, haPoligono);
      if (sup.error) { avisar(raiz, sup.error, true); return false; }
      const fila = {
        id: existente?.id ?? nuevoId(),
        establecimiento_id: almacen.estado.activo,
        nombre,
        especie_id: leer(raiz, 'especie') || null,
        nivel: leer(raiz, 'nivel'),
        metodo: leer(raiz, 'metodo'),
        geometria: geo,
        ...sup,
        notas: leer(raiz, 'notas') || null,
        archivado: false,
        actualizado_por: auth.usuario?.id ?? null,
      };
      await sync.guardar('lotes', fila);
      return fila;
    },
  });
}

// ------------------------------------------------------------------- parcela
export async function formParcela(loteId, existente = null, geometria = null) {
  // Una subparcela va con su parcela, y la que tiene subparcelas, con ellas: no cambian de lote.
  const atada = existente && (existente.parcela_madre_id ||
    almacen.de('parcelas').some(p => p.parcela_madre_id === existente.id));
  const lotes = almacen.de('lotes').filter(l => !atada || l.id === existente.lote_id);
  const geo = geometria ?? existente?.geometria ?? null;
  const haPoligono = geo ? hectareas(geo) : null;
  const ha = superficieAMostrar(existente, haPoligono);

  const contenido = [
    campo('Lote', lista('lote', lotes.map(l => [l.id, l.nombre]), existente?.lote_id ?? loteId)),
    campo('Nombre', entrada('nombre', existente?.nombre ?? '')),
    campo('Superficie (ha)', entrada('superficie', ha != null ? nro(ha, 2) : '')),
    campo('Método de pastoreo', lista('metodo',
      [['', 'Hereda del lote'], ...METODOS], existente?.metodo ?? '')),
    campo('Notas', el('textarea', { name: 'notas', rows: 2 }, existente?.notas ?? '')),
  ];

  return dialogo({
    titulo: existente ? 'Editar parcela' : 'Nueva parcela',
    contenido,
    alAceptar: async raiz => {
      const nombre = leer(raiz, 'nombre');
      const lote   = leer(raiz, 'lote');
      if (!nombre) { avisar(raiz, 'Falta el nombre.', true); return false; }
      if (!lote)   { avisar(raiz, 'Hay que crear un lote primero.', true); return false; }
      const sup = superficieDelFormulario(raiz, haPoligono);
      if (sup.error) { avisar(raiz, sup.error, true); return false; }
      const fila = {
        id: existente?.id ?? nuevoId(),
        lote_id: lote,
        establecimiento_id: almacen.estado.activo,
        nombre,
        geometria: geo,
        ...sup,
        metodo: leer(raiz, 'metodo') || null,
        orden: existente?.orden ?? almacen.de('parcelas').filter(p => p.lote_id === lote).length + 1,
        activa: true,
        notas: leer(raiz, 'notas') || null,
        actualizado_por: auth.usuario?.id ?? null,
      };
      await sync.guardar('parcelas', fila);
      return fila;
    },
  });
}

// --------------------------------------------------------------------- rodeo
export async function formRodeo(existente = null) {
  const categorias = almacen.estado.catalogo?.categorias_animales ?? [];
  const opc = [...categorias].sort((a, b) => a.orden - b.orden)
    .map(c => [c.id, c.estado ? `${c.nombre} · ${c.estado}` : c.nombre]);
  const cat0 = categorias.find(c => c.id === (existente?.categoria_id ?? 'vaca_cria_vacia'));
  const peso0 = entrada('peso',
    existente?.peso_promedio_kg ?? cat0?.peso_defecto_kg ?? 420, 'number', { min: 1, step: 1 });
  const ternero0 = el('input', { type: 'checkbox', name: 'ternero',
    ...(existente?.sumar_ternero ? { checked: 'checked' } : {}) });

  // El peso y su fecha van juntos: la ganancia se cuenta desde esa fecha. Con un
  // peso nuevo y la fecha vieja, los días que ya pasaron se sumarían dos veces.
  const fechaVieja = String(existente?.peso_fecha ?? hoy()).slice(0, 10);
  const pesada = existente && entrada('peso_fecha', fechaVieja, 'date', { max: hoy() });
  if (pesada) peso0.addEventListener('input', () => {
    pesada.value = Number(peso0.value) === Number(existente.peso_promedio_kg) ? fechaVieja : hoy();
  });

  const contenido = [
    campo('Nombre', entrada('nombre', existente?.nombre)),
    campo('Categoría', lista('categoria', opc, existente?.categoria_id ?? 'vaca_cria_vacia')),
    el('div', { clase: 'fila' }, [
      campo('Cabezas', entrada('cabezas', existente?.cabezas ?? 0, 'number', { min: 0, step: 1 })),
      campo('Peso promedio (kg)', peso0),
    ]),
    ...(existente ? [
      campo('Fecha de la pesada', pesada),
      el('p', { clase: 'aviso', texto: `Con la ganancia cargada, hoy pesan ${nro(pesoActual(existente, hoy()), 0)} kg. ` +
        'Si cambiás el peso, la fecha pasa a hoy: corregila si pesaste otro día.' }),
    ] : []),
    el('div', { clase: 'fila' }, [
      campo('Ganancia objetivo (kg/día)', entrada('ganancia', existente?.ganancia_kg_dia ?? 0, 'number', { step: 0.05 })),
      campo('Color', entrada('color', existente?.color ?? '#e07b3c', 'color')),
    ]),
    el('label', { clase: 'campo' }, [
      el('input', { type: 'checkbox', name: 'ganancia_on',
        ...(existente?.aplicar_ganancia ?? true ? { checked: 'checked' } : {}) }),
      ' Actualizar el peso con la ganancia objetivo',
    ]),
    el('label', { clase: 'campo' }, [
      ternero0,
      ' Sumar 19 % por el ternero al pie',
    ]),
  ];

  // Al cambiar de categoría se proponen su peso y su ternero al pie. Se pueden corregir.
  // En un rodeo ya cargado el peso no se toca: el que vale es el de la pesada.
  contenido[1].querySelector('select').addEventListener('change', e => {
    const c = categorias.find(x => x.id === e.target.value);
    if (!c) return;
    if (!existente) peso0.value = c.peso_defecto_kg;
    ternero0.checked = c.sumar_ternero;
  });

  return dialogo({
    titulo: existente ? 'Editar rodeo' : 'Nuevo rodeo',
    contenido,
    alAceptar: async raiz => {
      const nombre = leer(raiz, 'nombre');
      if (!nombre) { avisar(raiz, 'Falta el nombre.', true); return false; }
      const cabezas = leerCampoNumerico(raiz, 'cabezas');
      const peso = leerCampoNumerico(raiz, 'peso');
      const ganancia = leerCampoNumerico(raiz, 'ganancia') ?? 0;
      const pesoFecha = existente ? leer(raiz, 'peso_fecha') : hoy();
      const problema = problemaDelRodeo({ cabezas, peso, ganancia }) ?? problemaDeLaPesada(pesoFecha, hoy());
      if (problema) { avisar(raiz, problema, true); return false; }
      const fila = {
        id: existente?.id ?? nuevoId(),
        establecimiento_id: almacen.estado.activo,
        nombre,
        categoria_id: leer(raiz, 'categoria'),
        cabezas,
        peso_promedio_kg: peso,
        peso_fecha: pesoFecha,
        ganancia_kg_dia: ganancia,
        aplicar_ganancia: raiz.querySelector('[name="ganancia_on"]').checked,
        sumar_ternero: raiz.querySelector('[name="ternero"]').checked,
        color: leer(raiz, 'color') || '#e07b3c',
        archivado: false,
        actualizado_por: auth.usuario?.id ?? null,
      };
      await sync.guardar('rodeos', fila);
      return fila;
    },
  });
}

// -------------------------------------------------------------------- salida
/** Pregunta qué día salieron los rodeos que están en la parcela y lo registra. */
export async function formSalida(parcela) {
  const adentro = eventos.ocupaciones().filter(o => !o.hasta && o.parcela_id === parcela.id);
  return dialogo({
    titulo: `Salida de ${parcela.nombre}`,
    aceptar: 'Registrar salida',
    contenido: [
      el('ul', { clase: 'lista' }, adentro.map(o => {
        const r = almacen.porId('rodeos', o.rodeo_id);
        return el('li', { style: 'cursor:default' }, [
          el('strong', { texto: r ? `${r.nombre} (${r.cabezas} cab.)` : 'Rodeo' }),
          el('div', { clase: 'detalle', texto: `Entró el ${fecha(o.desde)}` }),
        ]);
      })),
      campo('Fecha real de salida', entrada('fecha', hoy(), 'date', { max: hoy() })),
      el('p', { clase: 'aviso', texto: 'El descanso de la parcela se cuenta desde esta fecha.' }),
    ],
    alAceptar: async raiz => {
      await eventos.sacar(parcela.id, adentro.map(o => o.rodeo_id), leer(raiz, 'fecha'));
      return true;
    },
  });
}

// ------------------------------------------------------------------- anular
/** Muestra cómo queda todo si se anula una entrada o una salida, y pide confirmación. */
export async function formAnular(evento) {
  const nombreDe = id => almacen.porId('parcelas', id)?.nombre ?? 'la parcela';
  const parcela = nombreDe(evento.parcela_id);
  const rodeo = almacen.porId('rodeos', evento.rodeo_id)?.nombre ?? 'El rodeo';
  const traba = eventos.motivoParaNoAnular(evento.id);
  return dialogo({
    titulo: evento.tipo === 'entrada' ? 'Anular una entrada' : 'Anular una salida',
    aceptar: 'Anular',
    cancelar: 'Volver',
    contenido: [
      ...(traba ? [el('div', { clase: 'aviso error', role: 'alert', 'data-mensaje': '', texto: traba })] : []),
      el('ul', { clase: 'lista' }, el('li', { style: 'cursor:default' }, [
        el('strong', { texto: `${evento.tipo === 'entrada' ? 'Entrada a' : 'Salida de'} ${parcela}` }),
        el('div', { clase: 'detalle', texto: `${rodeo} · ${fecha(evento.fecha)}` }),
      ])),
      ...(traba ? [] : consecuencias(evento, parcela, rodeo, nombreDe).map(t => el('p', { clase: 'aviso', texto: t }))),
    ],
    alAceptar: () => eventos.anular(evento.id),
  });
}

function consecuencias(evento, parcela, rodeo, nombreDe) {
  const q = eventos.siSeAnula(evento.id);
  const estado = { en_pastoreo: `en pastoreo desde el ${fecha(q.parcela.fecha_ingreso)}`,
                   en_descanso: `en descanso desde el ${fecha(q.parcela.ultima_salida)}`,
                   sin_registro: 'sin registro' }[q.parcela.estado];
  return [
    `Así queda: ${parcela}, ${estado}. ${rodeo}, ${q.rodeoEn ? 'en ' + nombreDe(q.rodeoEn) : 'sin ubicar'}.`,
    q.venia && `Si en realidad nunca salió de ${nombreDe(q.venia.parcela_id)}, anulá también su salida del ` +
      `${fecha(q.venia.fecha)} desde la ficha de esa parcela.`,
    q.salidaSuelta && `La salida del ${fecha(q.salidaSuelta)} se queda sin su entrada y no cuenta, ` +
      'salvo que vuelvas a cargar una entrada anterior a esa fecha.',
    'No se borra: queda en el registro como anulado. Para volver atrás hay que cargarlo de nuevo.',
  ].filter(Boolean);
}

// ---------------------------------------------------------- elemento de mapa
const TIPOS_PUNTO = [['aguada', 'Aguada'], ['bebedero', 'Bebedero'],
                     ['tranquera', 'Tranquera'], ['manga_corral', 'Manga o corral']];
const TIPOS_LINEA = [['callejon', 'Callejón'], ['alambrado_fijo', 'Alambrado fijo'],
                     ['alambrado_electrico', 'Alambrado eléctrico']];
const FUENTES_AGUADA = [['molino', 'Molino'], ['perforacion', 'Perforación con bomba'],
                        ['represa', 'Represa'], ['tajamar', 'Tajamar'], ['arroyo', 'Arroyo o laguna']];

export async function formElemento(geometria, existente = null) {
  const esLinea = geometria?.type === 'LineString' || existente?.geometria?.type === 'LineString';
  const tipos = esLinea ? TIPOS_LINEA : TIPOS_PUNTO;
  const lotes = [['', 'Todo el establecimiento'], ...almacen.de('lotes').map(l => [l.id, l.nombre])];

  const contenido = [
    campo('Tipo', lista('tipo', tipos, existente?.tipo ?? tipos[0][0])),
    campo('Nombre', entrada('nombre', existente?.nombre ?? '')),
    campo('Lote', lista('lote', lotes, existente?.lote_id ?? '')),
    ...(esLinea ? [campo('Ancho en metros (solo callejón)',
      entrada('ancho', existente?.ancho_m ?? '', 'number', { min: 0, step: 0.5 }))] : []),
    ...(esLinea ? [] : [campo('Fuente', lista('fuente', [['', 'Sin especificar'], ...FUENTES_AGUADA],
      existente?.datos?.fuente ?? ''))]),
    campo('Notas', el('textarea', { name: 'notas', rows: 2 }, existente?.notas ?? '')),
  ];

  return dialogo({
    titulo: existente ? 'Editar elemento' : (esLinea ? 'Nuevo callejón o alambrado' : 'Nueva aguada o punto'),
    contenido,
    alAceptar: async raiz => {
      const ancho = leer(raiz, 'tipo') === 'callejon' ? leerCampoNumerico(raiz, 'ancho') : null;
      const problema = leer(raiz, 'tipo') === 'callejon' ? problemaDelAncho(ancho) : null;
      if (problema) { avisar(raiz, problema, true); return false; }
      const fila = {
        id: existente?.id ?? nuevoId(),
        establecimiento_id: almacen.estado.activo,
        lote_id: leer(raiz, 'lote') || null,
        tipo: leer(raiz, 'tipo'),
        nombre: leer(raiz, 'nombre') || null,
        geometria: geometria ?? existente.geometria,
        ...(esLinea ? { ancho_m: ancho } : {}),
        datos: esLinea ? (existente?.datos ?? {}) : { ...(existente?.datos ?? {}), fuente: leer(raiz, 'fuente') || null },
        activo: true,
        notas: leer(raiz, 'notas') || null,
        actualizado_por: auth.usuario?.id ?? null,
      };
      await sync.guardar('elementos', fila);
      return fila;
    },
  });
}

// ----------------------------------------------------------------- importar
export async function formImportar() {
  const archivo = el('input', { type: 'file', name: 'archivo', accept: '.geojson,.json,.kml' });
  const destino = lista('destino', [['lotes', 'Como lotes'], ['parcelas', 'Como parcelas']], 'lotes');
  const loteDest = lista('lote', [['', '—'], ...almacen.de('lotes').map(l => [l.id, l.nombre])], '');
  const vista = el('div', { clase: 'detalle' });
  let piezas = [];

  archivo.addEventListener('change', async () => {
    const f = archivo.files[0];
    if (!f) return;
    try {
      const leido = importar(f.name, await f.text());
      piezas = leido.piezas;
      // Como texto y no como HTML: los nombres vienen de un archivo ajeno.
      vista.textContent = piezas.length
        ? `${piezas.length} geometría(s): ` +
          piezas.slice(0, 8).map(p => `${p.nombre} (${nro(p.hectareas, 1)} ha)`).join(', ') +
          (piezas.length > 8 ? '…' : '')
        : 'El archivo no trajo ningún polígono.';
      if (leido.ignoradas) vista.textContent += ` Quedan afuera ${leido.ignoradas} que no son polígonos.`;
    } catch (e) {
      piezas = [];
      vista.textContent = 'No se pudo leer: ' + e.message;
    }
  });

  return dialogo({
    titulo: 'Importar GeoJSON o KML',
    aceptar: 'Importar',
    contenido: [
      campo('Archivo', archivo),
      campo('Crear', destino),
      campo('Dentro del lote (solo si creás parcelas)', loteDest),
      vista,
      el('p', { clase: 'aviso', texto: 'Los archivos de Auravant y QGIS vienen en estos formatos. Si el KML trae varias geometrías en un mismo marcador, se importan juntas.' }),
    ],
    alAceptar: async raiz => {
      if (!piezas.length) { avisar(raiz, 'Todavía no hay nada para importar.', true); return false; }
      const comoLotes = leer(raiz, 'destino') === 'lotes';
      const lote = leer(raiz, 'lote');
      if (!comoLotes && !lote) { avisar(raiz, 'Elegí en qué lote van las parcelas.', true); return false; }

      for (const p of piezas) {
        const base = {
          id: nuevoId(),
          establecimiento_id: almacen.estado.activo,
          nombre: p.nombre,
          geometria: p.geometria,
          superficie_ha: p.hectareas || null,
          superficie_manual: false,
          notas: null,
          actualizado_por: auth.usuario?.id ?? null,
        };
        if (comoLotes) {
          await sync.guardar('lotes', { ...base, especie_id: null, nivel: 'tradicional',
                                        metodo: 'rotativo', archivado: false });
        } else {
          await sync.guardar('parcelas', { ...base, lote_id: lote, metodo: null,
                                           orden: 0, activa: true });
        }
      }
      return piezas.length;
    },
  });
}
