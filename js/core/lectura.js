// Lectura de lo que el usuario escribe a mano. Funciones puras, sin DOM.

/**
 * Pasa a número lo que se escribió en un campo, a la manera argentina.
 *   "12,5" y "12.5" -> 12.5     "2.500" -> 2500     "1.250,5" -> 1250.5
 * El punto seguido de tres cifras separa miles; si no, es decimal.
 * Devuelve null si el campo está vacío y NaN si no es un número: quien llama
 * tiene que distinguirlos, porque un dato que falta no es un cero.
 */
export function leerNumero(texto) {
  if (typeof texto === 'number') return texto;
  const t = String(texto ?? '').replace(/\s/g, '');
  if (t === '') return null;
  let n = t;
  if (t.includes(',')) {
    if (t.includes('.') && !/^-?\d{1,3}(\.\d{3})+,\d*$/.test(t)) return NaN;
    n = t.replace(/\./g, '').replace(',', '.');
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
    n = t.replace(/\./g, '');
  }
  return /^-?(\d+\.?\d*|\.\d+)$/.test(n) ? Number(n) : NaN;
}

/** Superficie escrita en un formulario. Vacía vale: la pone el polígono. */
export function leerSuperficie(texto) {
  const ha = leerNumero(texto);
  if (ha === null) return { ha: null, error: null };
  if (!(ha > 0)) return { ha: null, error: 'La superficie tiene que ser un número de hectáreas mayor que cero.' };
  return { ha, error: null };
}

/** Qué le falta a un rodeo para poder calcular su demanda, o null si está bien. */
export function problemaDelRodeo({ cabezas, peso, ganancia = 0 }) {
  if (!Number.isInteger(cabezas) || cabezas < 0) return 'Las cabezas tienen que ser un número entero, de 0 en adelante.';
  if (!(peso > 0)) return 'El peso promedio tiene que ser mayor que cero.';
  if (!Number.isFinite(ganancia)) return 'La ganancia tiene que ser un número de kg por día.';
  return null;
}

/** El ancho del callejón decide cuánta superficie se descuenta: no se supone. */
export function problemaDelAncho(ancho) {
  if (ancho === null) return 'Falta el ancho del callejón, en metros.';
  return ancho > 0 ? null : 'El ancho del callejón tiene que ser un número de metros mayor que cero.';
}

/** La ganancia se cuenta desde la fecha de la pesada: sin ella, o futura, no sirve. */
export function problemaDeLaPesada(fecha, hoyISO) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '')) return 'Falta la fecha de la pesada.';
  return fecha > hoyISO ? 'La fecha de la pesada no puede ser posterior a hoy.' : null;
}
