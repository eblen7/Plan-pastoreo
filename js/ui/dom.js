// Ayudas mínimas de DOM, para no repetir createElement por todos lados.

import { fechaLocal } from '../core/derivar.js';

export const $  = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

export function el(etiqueta, props = {}, hijos = []) {
  const n = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'clase') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'texto') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const h of [].concat(hijos)) {
    if (h == null) continue;
    n.append(typeof h === 'string' ? document.createTextNode(h) : h);
  }
  return n;
}

export function vaciar(nodo) { while (nodo.firstChild) nodo.removeChild(nodo.firstChild); }

/** Escapa texto que venga del usuario antes de meterlo en innerHTML. */
export function esc(t) {
  return String(t ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Recuerda qué control tenía el foco (por su `data-foco`) y devuelve la función
 * que se lo devuelve. Hace falta cuando se vuelve a dibujar un panel entero
 * mientras el usuario está escribiendo en él.
 */
export function recordarFoco(raiz) {
  const a = document.activeElement;
  const clave = a && raiz.contains(a) ? a.getAttribute('data-foco') : null;
  if (!clave) return () => {};
  const { selectionStart: desde, selectionEnd: hasta } = a;
  const alturas = [raiz, raiz.parentElement].filter(Boolean).map(n => [n, n.scrollTop]);
  return () => {
    const n = $$('[data-foco]', raiz).find(x => x.getAttribute('data-foco') === clave);
    if (!n) return;
    for (const [caja, y] of alturas) caja.scrollTop = y;
    n.focus({ preventScroll: true });
    if (desde != null) { try { n.setSelectionRange(desde, hasta); } catch {} }
  };
}

export function nro(valor, decimales = 1) {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  return Number(valor).toLocaleString('es-AR', {
    minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

export function fecha(iso) {
  if (!iso) return '—';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

export function hoy() { return fechaLocal(); }

/** Diálogo con contenido y botones. Devuelve una promesa con el resultado. */
export function dialogo({ titulo, contenido, aceptar = 'Guardar', cancelar = 'Cancelar', alAceptar }) {
  const d = el('dialog');
  const cuerpo = el('div', { clase: 'contenido' }, contenido);
  const btnOk = el('button', { clase: 'btn principal', type: 'button', texto: aceptar });
  const btnNo = el('button', { clase: 'btn', type: 'button', texto: cancelar });
  d.append(
    el('div', { clase: 'cabeza' }, el('h2', { texto: titulo })),
    cuerpo,
    el('div', { clase: 'pie' }, [btnNo, btnOk]));
  document.body.append(d);
  d.showModal();

  return new Promise(resolver => {
    const cerrar = valor => { d.close(); d.remove(); resolver(valor); };
    btnNo.addEventListener('click', () => cerrar(null));
    d.addEventListener('cancel', e => { e.preventDefault(); cerrar(null); });
    btnOk.addEventListener('click', async () => {
      btnOk.disabled = true;
      try {
        const v = alAceptar ? await alAceptar(cuerpo) : true;
        if (v === false) { btnOk.disabled = false; return; }   // validación falló
        cerrar(v);
      } catch (e) {
        btnOk.disabled = false;
        avisar(cuerpo, e.message || String(e), true);
      }
    });
  });
}

export function avisar(donde, mensaje, esError = false) {
  // Solo reemplaza un mensaje anterior: los textos de ayuda del formulario
  // también son .aviso y tienen que quedar.
  const previo = donde.querySelector('[data-mensaje]');
  if (previo) previo.remove();
  donde.prepend(el('div', { clase: `aviso${esError ? ' error' : ''}`, 'data-mensaje': '',
    ...(esError ? { role: 'alert' } : {}), texto: mensaje }));
}
