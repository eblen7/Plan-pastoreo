// Diálogo para guardar una copia en un archivo y para cargar la de otro dispositivo.

import { el, dialogo, avisar, hoy, fecha } from './dom.js';
import { local } from '../core/local.js';
import { armarCopia, nombreDeCopia, leerCopia, compararCopia, contarFilas } from '../core/copia.js';
import { fechaLocal } from '../core/derivar.js';

/**
 * En el teléfono abre el menú de compartir (Archivos, WhatsApp, correo); en la
 * computadora lo descarga. Tiene que llamarse dentro del toque.
 * @returns {Promise<string>} qué pasó, para mostrarlo
 */
async function entregar(archivo) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo] }); return 'Copia lista. Fijate que haya llegado a donde la mandaste.'; }
    catch (e) { if (e.name === 'AbortError') return 'No se guardó la copia.'; }     // cerró el menú
  }
  const url = URL.createObjectURL(archivo);
  const enlace = el('a', { href: url, download: archivo.name });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return `Se descargó ${archivo.name}. Buscalo en Descargas.`;
}

/** Devuelve los establecimientos de la copia cargada, o null si no se cargó ninguna. */
export async function formCopia() {
  let propias = null;
  try { propias = await local.todo(); } catch (e) { console.error(e); }

  // El archivo se arma antes: al tocar el botón ya tiene que estar para poder compartirlo.
  const archivo = propias?.length ? new File([armarCopia(propias, new Date())], nombreDeCopia(hoy()), { type: 'application/json' }) : null;
  const aviso = el('p', { clase: 'nota', role: 'status' });
  const elegir = el('input', { type: 'file', name: 'copia', accept: '.json,application/json' });
  const vista = el('p', { clase: 'nota', role: 'status' });
  let copia = null, cambios = null;

  elegir.addEventListener('change', async () => {
    copia = cambios = null;
    const f = elegir.files[0];
    if (!f) { vista.textContent = ''; return; }
    try {
      copia = leerCopia(await f.text());
      cambios = compararCopia(propias ?? [], copia.filas);
      const { nuevas, cambian, quedan } = cambios;
      vista.textContent = `Copia del ${fecha(fechaLocal(copia.fecha))}: ${contarFilas(copia.filas)}. ` +
        (nuevas.length + cambian.length ? `Se agregan ${nuevas.length} dato(s) y se actualizan ${cambian.length}.` : 'No trae nada nuevo.') +
        (quedan ? ` ${quedan} quedan como están acá, porque se cambiaron después.` : '');
    } catch (e) { vista.textContent = e.message; }
  });

  return dialogo({
    titulo: 'Copia de los datos',
    aceptar: 'Cargar la copia',
    cancelar: 'Cerrar',
    contenido: [
      el('h3', { clase: 'titulillo', texto: 'Guardar' }),
      el('p', { clase: 'nota', texto: archivo ? `Un archivo con lo cargado en este dispositivo: ${contarFilas(propias)}.`
        : propias ? 'Todavía no hay nada cargado en este dispositivo.' : 'No se pudo leer lo guardado en este dispositivo.' }),
      archivo ? el('button', { clase: 'btn', type: 'button', texto: 'Guardar una copia', style: 'margin-top:10px',
        onclick: async () => { aviso.textContent = await entregar(archivo); } }) : null,
      aviso,
      el('h3', { clase: 'titulillo', texto: 'Cargar', style: 'margin-top:18px' }),
      el('label', { clase: 'campo' }, [el('span', { texto: 'Archivo guardado en otro dispositivo' }), elegir]),
      vista,
      el('p', { clase: 'nota', texto: 'Se suma a lo que ya hay y no borra nada. Si algo está en los dos lados, queda lo último que se cambió.' }),
    ],
    alAceptar: async raiz => {
      if (!propias) { avisar(raiz, 'No se pudo leer lo guardado en este dispositivo. Cerrá la app y volvé a abrirla.', true); return false; }
      if (!cambios) { avisar(raiz, 'Elegí primero el archivo de la copia.', true); return false; }
      try { await local.sumar([...cambios.nuevas, ...cambios.cambian]); }
      catch (e) { console.error(e); throw new Error('No se pudo guardar en este dispositivo. No se cargó nada. Puede faltar espacio.'); }
      return copia.filas.filter(x => x.tabla === 'establecimientos' && !x.fila.archivado).map(x => x.fila.id);
    },
  });
}
