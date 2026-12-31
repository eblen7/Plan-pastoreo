// Reglas de la cola de cambios pendientes. Funciones puras: no tocan la red ni
// la base local, solo deciden qué hacer con lo que contestó el servidor.

/**
 * Por qué un cambio que falló tiene que seguir esperando en la cola.
 *   'red'       no llegó al servidor
 *   'sesion'    llegó sin sesión válida: entra cuando el usuario vuelva a ingresar
 *   'servidor'  el servidor está caído o sobrecargado
 *   null        lo rechazó de forma definitiva: insistir no lo arregla
 */
export function motivoDeEspera(falla, enLinea = true) {
  if (!enLinea) return 'red';
  const estado = Number(falla?.status) || 0;
  const codigo = String(falla?.code ?? '');
  if (estado === 401 || /^PGRST30/.test(codigo)) return 'sesion';
  if (estado >= 500 || [408, 425, 429].includes(estado)) return 'servidor';
  if (estado) return null;
  // Sin estado HTTP ni código no hubo respuesta: cada navegador nombra distinto
  // ese corte ("Failed to fetch", "Load failed"), así que no se mira el texto.
  return codigo ? null : 'red';
}

/** Por qué el servidor no aceptó un cambio, dicho para quien lo cargó. */
export function explicarRechazo(codigo) {
  return ({
    42501: 'no tenés permiso para hacer este cambio',
    23503: 'depende de otro dato que no está en el servidor',
    23502: 'le falta un dato obligatorio',
    23514: 'tiene un valor fuera de lo permitido',
    '22P02': 'tiene un valor con formato inválido',
  })[codigo] ?? 'el servidor no lo aceptó';
}

/**
 * Qué preguntar antes de salir: salir borra la cola, y sin señal no se puede
 * volver a entrar. null si no hay nada que avisar.
 */
export function avisoDeSalida(pendientes, rechazados, haySenal = true) {
  const n = pendientes + rechazados;
  const cambios = n ? `Hay ${n} cambio(s) sin mandar. Si salís ahora se pierden. ` : '';
  const senal = haySenal ? ''
    : n ? 'Además estás sin señal: no vas a poder volver a entrar hasta tenerla. '
        : 'Estás sin señal. Si salís ahora, no vas a poder volver a entrar hasta tener señal. ';
  return cambios || senal ? `${cambios}${senal}¿Salís igual?` : null;
}

/**
 * Pone los cambios que todavía no se mandaron por encima de lo que trajo el
 * servidor. Sin esto, lo cargado sin señal desaparece de la pantalla al
 * recargar y el usuario lo vuelve a cargar.
 */
export function superponer(tabla, filas, cola, establecimientoId = null) {
  const porId = new Map(filas.map(f => [f.id, f]));
  for (const { tabla: t, operacion, fila } of cola) {
    if (t !== tabla) continue;
    if (establecimientoId && fila.establecimiento_id !== establecimientoId) continue;
    if (operacion === 'DELETE') porId.delete(fila.id);
    else porId.set(fila.id, { ...porId.get(fila.id), ...fila });
  }
  return [...porId.values()];
}
