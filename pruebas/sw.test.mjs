// El service worker: abrir sin señal y con mala señal.
import { leer, contador, pausa } from './apoyo.mjs';
const c = contador();
const codigo = await leer('sw.js');

console.log('\n— H-13 · la lista para abrir sin señal está completa —');
const lista = [...codigo.match(/const ARMAZON = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']+)'/g)].map(m => m[1]);
const necesarios = new Set(), porVer = ['js/main.js'];
while (porVer.length) {
  const ruta = porVer.pop();
  if (necesarios.has(ruta)) continue;
  necesarios.add(ruta);
  for (const m of (await leer(ruta)).matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g))
    porVer.push(new URL(m[1], 'http://x/' + ruta).pathname.slice(1));
}
const faltan = [...necesarios].filter(r => !lista.includes(r));
c.ok('están todos los módulos que carga main.js', !faltan.length, faltan.join(', '));
const inexistentes = [];
for (const r of lista) { try { await leer(r); } catch { inexistentes.push(r); } }
c.igual('y no nombra archivos que no existen', inexistentes, []);

// Se ejecuta el sw.js verdadero con una caché y una red imitadas.
function montar({ red, guardado = new Map(), esperaRapida = true }) {
  const oyentes = {}, textoDe = u => new URL(typeof u === 'string' ? u : u.url, 'http://app/').href;
  const caja = { match: async u => guardado.get(textoDe(u)), put: async (u, r) => { guardado.set(textoDe(u), r); } };
  const ambiente = { self: { addEventListener: (e, f) => { oyentes[e] = f; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => { await pausa(2); return caja; },   // abrir la caché nunca es instantáneo
       match: caja.match, keys: async () => [], delete: async () => {} },
    location: { origin: 'http://app' }, fetch: red, Response: { error: () => 'ERROR' },
    Request: function (u) { this.url = u; },
    setTimeout: (f, ms) => setTimeout(f, esperaRapida ? Math.min(ms, 20) : ms) };
  new Function(...Object.keys(ambiente), codigo)(...Object.values(ambiente));
  const pedir = async url => { let r; oyentes.fetch({ request: { url, method: 'GET' }, respondWith: p => { r = p; } }); return r; };
  const instalar = async () => { let p; oyentes.install({ waitUntil: x => { p = x; } }); return p; };
  return { pedir, instalar, guardado };
}
const respuesta = (cuerpo, ok = true) => { let usada = false;
  return { ok, status: ok ? 200 : 404, cuerpo, usar() { usada = true; },
    clone() { if (usada) throw new TypeError('ya consumida'); return respuesta(cuerpo, ok); } }; };

console.log('\n— H-13 · red lenta —');
{
  const lenta = async () => { await pausa(60); return respuesta('fresca'); };
  c.igual('sin copia guardada espera a la red', (await montar({ red: lenta }).pedir('http://app/js/a.js'))?.cuerpo, 'fresca');
  const guardado = new Map([['http://app/js/a.js', respuesta('guardada')]]);
  c.igual('con copia guardada no hace esperar', (await montar({ red: lenta, guardado }).pedir('http://app/js/a.js'))?.cuerpo, 'guardada');
}

console.log('\n— H-13 · las librerías quedan guardadas —');
{
  const sw = montar({ red: async () => respuesta('leaflet') });
  const url = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/+esm';
  (await sw.pedir(url)).usar();               // el navegador la consume enseguida
  await pausa(10);
  c.ok('la copia se guarda aunque ya se haya usado', sw.guardado.has(url));
}
c.ok('la hoja de estilos del mapa se puede guardar', /leaflet\.css"[^>]*crossorigin/.test(await leer('index.html')));

console.log('\n— H-13 · instalación a medias —');
{
  let fallo = false;
  try { await montar({ red: async p => respuesta('x', !String(p.url).includes('dividir')) }).instalar(); } catch { fallo = true; }
  c.ok('si falta un archivo no reemplaza a la copia buena', fallo);
  fallo = false;
  try { await montar({ red: async () => respuesta('x') }).instalar(); } catch { fallo = true; }
  c.ok('con todo, se instala', !fallo);
}

c.terminar();
