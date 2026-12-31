// Derivación del estado a partir del registro de eventos.
// Funciones puras, sin dependencias: lo que está acá es lo que decide qué
// parcela está ocupada, hace cuántos días y cuánto lleva descansando.

export function dias(desdeISO, hastaISO) {
  const a = new Date(String(desdeISO).slice(0, 10) + 'T00:00:00Z');
  const b = new Date(String(hastaISO).slice(0, 10) + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

/** Fecha del almanaque donde está el usuario. La hora UTC adelanta un día desde las 21. */
export function fechaLocal(momento = new Date()) {
  const dos = n => String(n).padStart(2, '0');
  return `${momento.getFullYear()}-${dos(momento.getMonth() + 1)}-${dos(momento.getDate())}`;
}

/** Saca los eventos anulados y las anulaciones, y ordena por fecha. */
export function vigentes(eventos) {
  const anulados = new Set(
    eventos.filter(e => e.tipo === 'anulacion' && e.anula_evento_id).map(e => e.anula_evento_id));
  return eventos
    .filter(e => e.tipo !== 'anulacion' && !anulados.has(e.id))
    .sort((a, b) => (a.fecha === b.fecha
      ? String(a.creado_en ?? '').localeCompare(String(b.creado_en ?? ''))
      : String(a.fecha).localeCompare(String(b.fecha))));
}

/**
 * Aparea cada entrada con su salida. hasta = null quiere decir que el rodeo
 * todavía está adentro. Se aparea por parcela y rodeo a la vez, así dos rodeos
 * en la misma parcela no se mezclan.
 */
export function ocupaciones(eventos) {
  const movimientos = vigentes(eventos).filter(e => e.tipo === 'entrada' || e.tipo === 'salida');
  const abiertas = new Map();
  const salida = [];
  for (const e of movimientos) {
    const llave = `${e.parcela_id}|${e.rodeo_id}`;
    if (e.tipo === 'entrada') {
      if (!abiertas.has(llave)) abiertas.set(llave, e);
    } else {
      const entrada = abiertas.get(llave);
      if (entrada) {
        salida.push({ parcela_id: e.parcela_id, rodeo_id: e.rodeo_id,
                      desde: entrada.fecha, hasta: e.fecha });
        abiertas.delete(llave);
      }
    }
  }
  for (const entrada of abiertas.values()) {
    salida.push({ parcela_id: entrada.parcela_id, rodeo_id: entrada.rodeo_id,
                  desde: entrada.fecha, hasta: null });
  }
  return salida;
}

const VACIO = { estado: 'sin_registro', rodeos: [], fecha_ingreso: null,
                dias_ocupacion: null, ultima_salida: null, dias_descanso: null };

/** Subparcelas en uso de una parcela. */
export const subparcelasDe = (parcelas, id) => parcelas.filter(p => p.activa && p.parcela_madre_id === id);

/**
 * Parcelas adonde entra la hacienda: la que está subdividida les deja el lugar a
 * sus subparcelas, salvo que le haya quedado un rodeo adentro (`ocupadas`).
 */
export function parcelasEnUso(parcelas, ocupadas = new Set()) {
  const divididas = new Set(parcelas.filter(p => p.activa && p.parcela_madre_id).map(p => p.parcela_madre_id));
  return parcelas.filter(p => p.activa && (!divididas.has(p.id) || ocupadas.has(p.id)));
}

/**
 * Parcelas que comparten el suelo con esta, cuyos movimientos también valen para
 * su descanso. Para una parcela, todas las subparcelas que tuvo. Para una
 * subparcela, su parcela y las de subdivisiones anteriores: como no se sabe qué
 * parte de ellas pisa, vale la salida más reciente, que es lo prudente.
 */
export function emparentadas(parcelas, parcelaId) {
  const p = parcelas.find(x => x.id === parcelaId);
  const madre = p?.parcela_madre_id;
  if (!madre) return parcelas.filter(x => x.parcela_madre_id === parcelaId).map(x => x.id);
  if (!p.activa) return [];
  return [madre, ...parcelas.filter(x => x.parcela_madre_id === madre && !x.activa).map(x => x.id)];
}

/** `heredado: true` cuando lo que manda no es de esta parcela sino de una emparentada. */
export function estadoParcela(eventos, parcelaId, hoyISO, parientes = []) {
  const valen = new Set([parcelaId, ...parientes]);
  const propias = ocupaciones(eventos).filter(o => valen.has(o.parcela_id));
  const abiertas = propias.filter(o => !o.hasta);
  const cerradas = propias.filter(o => o.hasta);
  const heredado = si => (si ? { heredado: true } : {});

  if (abiertas.length) {
    const primera = abiertas.reduce((a, b) => (a.desde <= b.desde ? a : b));
    return {
      estado: 'en_pastoreo',
      rodeos: abiertas.map(o => o.rodeo_id),
      fecha_ingreso: primera.desde,
      dias_ocupacion: dias(primera.desde, hoyISO),
      ultima_salida: null,
      dias_descanso: null,
      ...heredado(!abiertas.some(o => o.parcela_id === parcelaId)),
    };
  }
  if (cerradas.length) {
    const ultima = cerradas.reduce((a, b) => (a.hasta >= b.hasta ? a : b));
    return {
      estado: 'en_descanso',
      rodeos: [],
      fecha_ingreso: null,
      dias_ocupacion: null,
      ultima_salida: ultima.hasta,
      dias_descanso: dias(ultima.hasta, hoyISO),
      ...heredado(!cerradas.some(o => o.parcela_id === parcelaId && o.hasta === ultima.hasta)),
    };
  }
  return { ...VACIO };
}

export function parcelaDeRodeo(eventos, rodeoId) {
  const abierta = ocupaciones(eventos).find(o => o.rodeo_id === rodeoId && !o.hasta);
  return abierta ? abierta.parcela_id : null;
}

const dmy = iso => String(iso).slice(0, 10).split('-').reverse().join('/');

/**
 * Por qué no se puede mover un rodeo en esa fecha, o null si se puede. Una fecha
 * anterior a su último movimiento lo deja en dos parcelas a la vez.
 */
export function motivoMovimientoInvalido(eventos, { rodeoId, destino, fecha, hoyISO }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha ?? ''))) return 'Falta la fecha del movimiento.';
  if (fecha > hoyISO) return 'La fecha no puede ser posterior a hoy.';
  const propias = ocupaciones(eventos).filter(o => o.rodeo_id === rodeoId);
  const abierta = propias.find(o => !o.hasta);
  if (abierta?.parcela_id === destino) return 'Ese rodeo ya está en esa parcela.';
  if (abierta && fecha < abierta.desde) {
    return `El rodeo entró donde está el ${dmy(abierta.desde)}: no puede salir antes.`;
  }
  const ultima = propias.filter(o => o.hasta).map(o => o.hasta).sort().at(-1);
  if (!abierta && ultima && fecha < ultima) {
    return `El último movimiento de este rodeo es del ${dmy(ultima)}: cargá una fecha igual o posterior.`;
  }
  return null;
}

/** Por qué no se puede registrar la salida de esos rodeos en esa fecha, o null si se puede. */
export function motivoSalidaInvalida(eventos, { parcelaId, rodeoIds, fecha, hoyISO }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha ?? ''))) return 'Falta la fecha de salida.';
  if (fecha > hoyISO) return 'La fecha no puede ser posterior a hoy.';
  const adentro = ocupaciones(eventos)
    .filter(o => !o.hasta && o.parcela_id === parcelaId && rodeoIds.includes(o.rodeo_id));
  if (adentro.length < rodeoIds.length) return 'La salida ya estaba registrada. Cancelá y volvé a mirar la parcela.';
  const entro = adentro.map(o => o.desde).sort().at(-1);
  if (fecha < entro) {
    return `${adentro.length > 1 ? 'Uno de los rodeos' : 'El rodeo'} entró el ${dmy(entro)}: no puede salir antes.`;
  }
  return null;
}

const sinEvento = (eventos, id) => [...eventos, { tipo: 'anulacion', anula_evento_id: id }];

/**
 * Por qué no se puede anular un movimiento, o null si se puede. Anular la salida
 * de un rodeo que después entró a otro lado lo dejaría en dos parcelas a la vez.
 */
export function motivoAnulacionInvalida(eventos, id, nombreDe = () => 'otra parcela') {
  const orden = vigentes(eventos);
  const e = orden.find(x => x.id === id);
  if (!e) return 'Ese movimiento ya estaba anulado.';
  if (e.tipo !== 'salida') return null;
  const del = lista => ocupaciones(lista).filter(o => o.rodeo_id === e.rodeo_id);
  const antes = del(eventos);
  const reabierta = del(sinEvento(eventos, id)).find(o => o.parcela_id === e.parcela_id &&
    !antes.some(a => a.parcela_id === o.parcela_id && a.desde === o.desde && a.hasta === o.hasta));
  if (!reabierta) return null;                 // era una salida suelta: no cambia nada
  // Lo que hizo ese rodeo desde la salida hasta la que ahora cerraría la entrada.
  const siguen = orden.slice(orden.indexOf(e) + 1).filter(x => x.rodeo_id === e.rodeo_id);
  const cierre = siguen.findIndex(x => x.tipo === 'salida' && x.parcela_id === e.parcela_id);
  const traba = (cierre < 0 ? siguen : siguen.slice(0, cierre)).filter(x => x.tipo === 'entrada').at(-1) ??
    // Cargada antes que la salida, pero con la misma fecha.
    orden.find(x => x.tipo === 'entrada' && x.rodeo_id === e.rodeo_id && x.fecha === e.fecha &&
      x.parcela_id !== e.parcela_id && antes.some(o => o.parcela_id === x.parcela_id && o.desde === x.fecha && o.hasta !== x.fecha));
  return traba ? `Después de esa salida, el rodeo entró a ${nombreDe(traba.parcela_id)} el ${dmy(traba.fecha)}. ` +
    'Anulá primero esa entrada: si no, quedaría en dos parcelas a la vez.' : null;
}

/** Cómo quedan la parcela y el rodeo si se anula ese movimiento. No cambia nada. */
export function siSeAnula(eventos, id, hoyISO, parientes = []) {
  const e = eventos.find(x => x.id === id);
  const despues = sinEvento(eventos, id);
  const rodeoEn = parcelaDeRodeo(despues, e.rodeo_id);
  const cerrada = e.tipo === 'entrada' && ocupaciones(eventos).find(o => o.hasta &&
    o.parcela_id === e.parcela_id && o.rodeo_id === e.rodeo_id && o.desde === e.fecha);
  return {
    parcela: estadoParcela(despues, e.parcela_id, hoyISO, parientes),
    rodeoEn,
    /** Fecha de la salida que se queda sin su entrada. */
    salidaSuelta: cerrada ? cerrada.hasta : null,
    /** De dónde salió el mismo día en que entró acá, si ahora queda sin ubicar. */
    venia: e.tipo === 'entrada' && !rodeoEn ? vigentes(eventos).filter(x => x.tipo === 'salida' &&
      x.rodeo_id === e.rodeo_id && x.parcela_id !== e.parcela_id && x.fecha === e.fecha).at(-1) ?? null : null,
  };
}

export function ultimaOferta(eventos, parcelaId) {
  const ms = vigentes(eventos).filter(e => e.parcela_id === parcelaId && e.tipo === 'medicion_oferta');
  return ms.length ? ms[ms.length - 1] : null;
}
