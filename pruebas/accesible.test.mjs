// Lectura y manejo de la pantalla: contraste, teclado y nombres de los botones.
import { leer, cargar, contador, IDB, SUPABASE, ponerEnLinea, ponerAlmacenLocal } from './apoyo.mjs';
const c = contador();
ponerEnLinea(true); ponerAlmacenLocal();
const IMITA = { 'js/core/idb.js': IDB, 'js/core/supabase.js': SUPABASE };

console.log('\n— H-42 · contraste del texto sobre el color de acento —');
const tema = await leer('css/tema.css'), comp = await leer('css/componentes.css');
const acento = bloque => tema.slice(tema.indexOf(bloque)).match(/--acento:\s*(#[0-9a-f]{6})/i)[1];
const luz = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const textoDe = (clase, claro) => {
  const regla = claro && comp.match(/\[data-tema="claro"\] :is\(([^)]*)\) \{ color: (#[0-9a-f]{6})/i);
  if (regla && regla[1].includes(clase)) return regla[2];
  return comp.match(new RegExp(clase.replace(/\./g, '\\.') + ' \\{[^}]*[; ]color: (#[0-9a-f]{6})', 'i'))[1];
};
for (const clase of ['.btn.principal', '.seg.activa', '.rail-btn.activa']) for (const claro of [false, true]) {
  const k = contraste(textoDe(clase, claro), acento(claro ? '[data-tema="claro"]' : ':root'));
  c.ok(`${clase}, tema ${claro ? 'claro' : 'oscuro'}: ${k.toFixed(1)}:1 (mínimo 4,5)`, k >= 4.5);
}

console.log('\n— H-43 · teclado y nombres —');
const html = await leer('index.html');
for (const id of ['btn-establecimiento', 'btn-vista', 'btn-tema'])
  c.ok(`#${id} tiene nombre para el lector de pantalla`, new RegExp(`id="${id}"[^>]*aria-label="[^"]+"`).test(html));

class Nodo {
  constructor(tag) { Object.assign(this, { tag, hijos: [], attrs: {}, oyentes: {}, textContent: '' }); }
  set className(v) { this.attrs.class = v; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(e, f) { this.oyentes[e] = f; }
  append(...h) { this.hijos.push(...h.filter(x => x != null)); }
  prepend(...h) { this.hijos.unshift(...h); h.forEach(x => { x.remove = () => { this.hijos = this.hijos.filter(y => y !== x); }; }); }
  querySelector(s) { return this.hijos.find(h => s === '.aviso' ? /\baviso\b/.test(h.attrs.class) : s.slice(1, -1) in h.attrs) ?? null; }
  remove() { this.sacado = true; }
}
globalThis.document = { createElement: t => new Nodo(t), createTextNode: t => ({ textContent: t }) };
const { almacen } = await cargar('js/core/almacen.js', IMITA);
const { vistaLista } = await cargar('js/ui/vista-lista.js', IMITA);
almacen.fijar({ parcelas: [{ id: 'P1', nombre: 'A1', activa: true, superficie_ha: 12 }] });
const elegidas = [];
const fila = vistaLista(id => elegidas.push(id)).hijos[0];
c.igual('la fila de la lista recibe el foco', fila.attrs.tabindex, '0');
fila.oyentes.keydown?.({ key: 'Enter', preventDefault() {} });
c.igual('y se elige con Enter', elegidas, ['P1']);

console.log('\n— H-46 · un error no borra la ayuda del formulario —');
const { avisar } = await cargar('js/ui/dom.js', IMITA);
const form = new Nodo('div'), ayuda = new Nodo('p');
ayuda.className = 'aviso'; form.append(ayuda);
avisar(form, 'Falta el nombre.', true); avisar(form, 'Falta el peso.', true);
c.ok('la ayuda sigue', !ayuda.sacado);
c.igual('queda un solo error, el último', form.hijos.filter(h => h !== ayuda).map(h => h.textContent), ['Falta el peso.']);

console.log('\n— P-15 · la pestaña vacía lo dice —');
// main.js no se puede cargar sin navegador: acá solo se lee que el aviso esté.
c.ok('Historial avisa que no tiene contenido',
  /solapa !== 'lote'\) \{\s*panel\.append\([^;]*'Esta pestaña todavía no tiene contenido\.'/.test(await leer('js/main.js')));

c.terminar();
