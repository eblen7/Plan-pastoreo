// Arranque y pegamento entre las piezas.

import L from 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/+esm';
import { CON_SERVIDOR } from './modo.js';
import { CONFIGURADO, problemaConfiguracion } from './config.js';
import { conectar } from './core/supabase.js';
import { local } from './core/local.js';
import { auth } from './core/auth.js';
import { almacen } from './core/almacen.js';
import { sync, nuevoId } from './core/sync.js';
import { outbox } from './core/outbox.js';
import { avisoDeSalida } from './core/cola.js';
import { eventos } from './core/eventos.js';
import { Mapa } from './geo/mapa.js';
import { EditorPoligono } from './geo/dibujo.js';
import { longitud } from './geo/superficie.js';
import { $, $$, el, vaciar, dialogo, nro, hoy, recordarFoco } from './ui/dom.js';
import { vistaLista, listaLotes, listaRodeos } from './ui/vista-lista.js';
import { panelParcela } from './ui/panel-parcela.js';
import { panelDivision } from './ui/panel-division.js';
import { panelDiseno, resultadoDiseno, panelAnterior, listaAnteriores, listaSubdividir } from './ui/panel-diseno.js';
import { listaCercos, panelCerco, resultadoCerco } from './ui/panel-cerco.js';
import { limitesInternos, materiales, cercoInicial, leerCerco } from './geo/cerco.js';
import { planDeArmado, heredar, avance } from './geo/guia.js';
import { abrirGuia } from './ui/guia-campo.js';
import { superficieForrajera, dividirLote, situarEnLote, haCallejonEn } from './geo/dividir.js';
import { ocupaciones, subparcelasDe } from './core/derivar.js';
import {
  loteParaDividir, estadoDeDivision, ocupacionDeLaEpoca, callejonesDelLote, hectareasDelLote,
  descansoObjetivo, divisionParaGuardar, rodeosParaLaCuenta,
} from './core/planificacion.js';
import {
  disenoInicial, cantidadValida, cuentaDelDiseno, cuentaPorParcela, repartirSuperficies, ajustarSuperficies,
  parcelasVigentes, sinSubparcelas, disenoDeSubparcelas, terrenoADividir, conHacienda, filasDeLaDivision,
  asientoDeDivision, divisionesAnteriores, pastoreoPosterior, filasParaRecuperar, nombresCortos,
} from './core/diseno.js';
import { hectareas, centroide } from './geo/superficie.js';
import {
  formEstablecimiento, formLote, formParcela, formRodeo, formElemento, formImportar, formSalida,
} from './ui/formularios.js';
import { formCopia } from './ui/form-copia.js';

let mapa = null;
let editor = null;
let seleccion = null;        // id de la parcela elegida
let loteElegido = null;      // id del lote elegido a mano en División
let usuarioAbierto = null;   // id del usuario con la app ya abierta
let arranqueListo = false;
let encuadrePendiente = false;   // el mapa estaba oculto al abrir el establecimiento
let dibujosEnCurso = 0;
let modoLista = window.matchMedia('(max-width: 860px)').matches;

// ------------------------------------------------------------------- arranque
async function arrancar() {
  tema(localStorage.getItem('tema') || 'oscuro');

  if (!CON_SERVIDOR) {
    $('#btn-salir').classList.add('oculto');
    $('#btn-copia').classList.remove('oculto');
    // Que el navegador no borre lo cargado para hacer lugar. Puede no aceptarlo.
    navigator.storage?.persist?.().catch(() => {});
    return abrirApp({ id: 'este dispositivo' });
  }

  if (!CONFIGURADO) {
    const motivo = problemaConfiguracion();
    $('#ingreso').classList.remove('oculto');
    vaciar($('#ingreso'));
    $('#ingreso').append(el('form', {}, [
      el('h1', { texto: 'Falta configurar Supabase' }),
      el('p', { clase: 'detalle', texto: motivo }),
      el('p', { clase: 'detalle', texto: 'El paso a paso está en docs/puesta-en-marcha.md.' }),
    ]));
    return;
  }

  await conectar();
  await auth.iniciar();
  auth.alCambiar(u => (u ? abrirApp(u) : mostrarIngreso()));
  auth.usuario ? abrirApp(auth.usuario) : mostrarIngreso();
  // Abierta sin señal y sin nada guardado: se completa cuando vuelve.
  window.addEventListener('online', () => {
    if (auth.usuario && !almacen.estado.activo) { usuarioAbierto = null; abrirApp(auth.usuario); }
  });
}

function tema(cual) {
  document.documentElement.dataset.tema = cual;
  localStorage.setItem('tema', cual);
  const b = $('#btn-tema');
  if (b) b.textContent = cual === 'oscuro' ? '☀' : '☾';
}

// -------------------------------------------------------------------- ingreso
function mostrarIngreso() {
  usuarioAbierto = null;
  sync.dejarDeEscuchar();
  $('#app').classList.add('oculto');
  const caja = $('#ingreso');
  caja.classList.remove('oculto');
  vaciar(caja);

  const email = el('input', { type: 'email', name: 'email', autocomplete: 'email', required: 'required' });
  const clave = el('input', { type: 'password', name: 'clave', autocomplete: 'current-password', required: 'required' });
  const error = el('div', { clase: 'detalle' });

  const form = el('form', { onsubmit: async e => {
    e.preventDefault();
    error.textContent = 'Ingresando…';
    try { await auth.ingresar(email.value.trim(), clave.value); }
    catch (err) { error.textContent = traducirError(err); }
  } }, [
    el('h1', { texto: 'Manejo pastoril' }),
    el('label', { clase: 'campo' }, [el('span', { texto: 'Correo' }), email]),
    el('label', { clase: 'campo' }, [el('span', { texto: 'Contraseña' }), clave]),
    el('button', { clase: 'btn principal', type: 'submit', texto: 'Ingresar', style: 'width:100%' }),
    error,
    el('button', { clase: 'btn chico', type: 'button', texto: 'Crear una cuenta', style: 'margin-top:10px',
      onclick: async () => {
        if (!email.value || !clave.value) { error.textContent = 'Completá correo y contraseña.'; return; }
        error.textContent = 'Creando la cuenta…';
        try {
          const correo = email.value.trim();
          const datos = await auth.registrar(correo, clave.value);
          // signUp devuelve sesión solo si el proyecto NO pide confirmación.
          // Si la devuelve, onAuthStateChange ya abre la app; si no, hay que
          // decirle al usuario exactamente qué le falta hacer.
          if (datos?.session) {
            error.textContent = 'Cuenta creada. Entrando…';
          } else {
            error.textContent =
              `Cuenta creada. Tu proyecto pide confirmación: te mandamos un correo a ${correo}. ` +
              'Abrilo, tocá el enlace y después ingresá acá con esos mismos datos.';
          }
        } catch (err) { error.textContent = traducirError(err); }
      } }),
  ]);
  caja.append(form);
}

function traducirError(err) {
  const m = String(err?.message || err);
  if (m.includes('not confirmed') || m.includes('email_not_confirmed')) {
    return 'La cuenta existe pero el correo no está confirmado. Abrí el correo ' +
           'de confirmación, o desactivá "Confirm email" en Supabase y confirmá ' +
           'esta cuenta (está en docs/puesta-en-marcha.md).';
  }
  if (m.includes('Invalid login')) return 'Correo o contraseña incorrectos.';
  if (m.includes('already registered')) return 'Ese correo ya tiene cuenta.';
  if (m.includes('Password should be')) return 'La contraseña es demasiado corta.';
  if (m.includes('fetch')) return 'No se pudo conectar. Revisá la señal.';
  return m;
}

// ----------------------------------------------------------------------- app
// Pestaña abierta del panel y lo que el usuario está tocando en División.
let solapa = 'lote';
const estadosDivision = new Map();   // id de lote -> sus números
const rodeosDeCuenta = new Map();    // id de lote vacío -> rodeos elegidos solo para calcular
const cercos = new Map();            // id de lote o de parcela subdividida -> qué cerco lleva
let diseno = null;                   // división que se está diseñando, la anterior que se está mirando o el cerco por armar
let disenoGuardado = null;           // { loteId, texto }: aviso de lo recién guardado

function cablearPestanas() {
  for (const b of $$('.pestana')) {
    b.addEventListener('click', () => {
      solapa = b.dataset.sol;
      disenoGuardado = null;
      for (const o of $$('.pestana')) {
        const activa = o === b;
        o.classList.toggle('activa', activa);
        o.setAttribute('aria-selected', String(activa));
      }
      pintar();
    });
  }
}

async function abrirApp(usuario) {
  // Supabase avisa en cada renovación de sesión. Reabrir todo duplicaba el
  // arranque y sacaba al usuario de lo que estaba mirando.
  if (usuarioAbierto === usuario.id) {
    const { conexion, activo } = almacen.estado;
    if (conexion !== 'en_linea' && activo) outbox.enviar().then(() => sync.recargar(activo));
    return;
  }
  usuarioAbierto = usuario.id;
  arranqueListo = false;
  $('#ingreso').classList.add('oculto');
  $('#app').classList.remove('oculto');

  if (!mapa) {
    mapa = new Mapa(L, $('#mapa'));
    editor = new EditorPoligono(L, mapa.mapa);
    mapa.alElegirParcela = id => { if (!diseno) seleccionar(id); };
    mapa.alElegirElemento = async id => {
      const e = almacen.porId('elementos', id);
      if (e?.datos?.armado) abrirArmado(e);
      else if (e) { await formElemento(e.geometria, e); refrescar(); }
    };
    mapa.mapa.on('zoomend', () => { mapa.dibujarElementos(); mapa.dibujarMarcadoresRodeo(); });
    mapa.mapa.on('moveend', () => mapa.dibujarElementos());
    cablearBarra();
    cablearPestanas();
  }

  almacen.suscribir(pintar);
  almacen.suscribir(redibujarMapaPronto);
  await sync.cargarCatalogo();
  const { filas, confirmada } = await sync.cargarEstablecimientos();
  outbox.contar();

  const guardado = localStorage.getItem('establecimiento');
  let elegido = filas.find(e => e.id === guardado) ?? filas[0];
  // Solo se ofrece crear uno si es seguro que no hay ninguno.
  let traer = false;
  if (!elegido && confirmada) elegido = await formEstablecimiento(null, CON_SERVIDOR ? null : () => { traer = true; });
  arranqueListo = true;
  if (elegido) await elegirEstablecimiento(elegido.id);
  else pintar();
  if (traer) await copiaDeDatos();

  setTimeout(() => mapa.mapa.invalidateSize(), 60);
}

/** Guardar una copia o cargar la de otro dispositivo. Después de cargarla, la muestra. */
async function copiaDeDatos() {
  const suyos = await formCopia();
  if (!suyos) return;
  const { filas } = await sync.cargarEstablecimientos();
  const { activo } = almacen.estado;
  const id = suyos.includes(activo) ? activo : filas.find(e => suyos.includes(e.id))?.id ?? activo;
  if (id) await elegirEstablecimiento(id); else pintar();
}

async function elegirEstablecimiento(id) {
  localStorage.setItem('establecimiento', id);
  seleccion = null;
  loteElegido = null;
  if (diseno) terminarDiseno();
  await sync.abrirEstablecimiento(id);
  mapa.dibujarTodo();
  if (modoLista) encuadrePendiente = true; else mapa.encuadrar();
}

/** Todo lo que se carga pertenece a un establecimiento: sin uno, se pide crearlo. */
async function asegurarEstablecimiento() {
  if (almacen.estado.activo) return true;
  const nuevo = await formEstablecimiento();
  if (nuevo) await elegirEstablecimiento(nuevo.id);
  return !!nuevo;
}

// -------------------------------------------------------------------- barra
function cablearBarra() {
  $('#sel-establecimiento').addEventListener('change', e => elegirEstablecimiento(e.target.value));
  $('#btn-tema').addEventListener('click', () =>
    tema(document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro'));
  $('#btn-salir').addEventListener('click', salir);
  $('#btn-base').addEventListener('click', () => {
    const orden = ['satelital', 'oscuro', 'calles'];
    const i = orden.indexOf(mapa.baseActual);
    mapa.cambiarBase(orden[(i + 1) % orden.length]);
  });
  $('#btn-vista').addEventListener('click', () => {
    if (diseno) return;                // el diseño siempre muestra el mapa
    modoLista = !modoLista; pintar();
  });

  const alCargar = (boton, accion) => $(boton).addEventListener('click', async () => {
    if (await asegurarEstablecimiento()) accion();
  });
  alCargar('#btn-nuevo-lote', () => sobreElMapa(() => dibujarYCrear('lote')));
  alCargar('#btn-nueva-parcela', () => sobreElMapa(() => dibujarYCrear('parcela')));
  alCargar('#btn-nueva-aguada', () => sobreElMapa(marcarPunto));
  alCargar('#btn-nuevo-callejon', () => sobreElMapa(dibujarLinea));
  alCargar('#btn-importar', async () => {
    const n = await formImportar();
    if (n) { mapa.dibujarTodo(); if (modoLista) encuadrePendiente = true; else mapa.encuadrar(); }
  });
  $('#btn-copia').addEventListener('click', copiaDeDatos);
  alCargar('#btn-nuevo-rodeo', async () => { await formRodeo(); refrescar(); });
  $('#btn-aqui').addEventListener('click', ubicarme);
  $('#btn-establecimiento').addEventListener('click', async () => {
    const e = almacen.porId('establecimientos', almacen.estado.activo);
    if (!e) { await asegurarEstablecimiento(); return; }
    await formEstablecimiento(e);
    await sync.cargarEstablecimientos();
  });
}

/** Salir borra lo guardado en el equipo: antes se avisa si hay algo sin mandar o no hay señal. */
async function salir() {
  await outbox.contar();
  const { pendientes, rechazados, espera } = almacen.estado;
  const aviso = avisoDeSalida(pendientes, rechazados.length, navigator.onLine && espera !== 'red');
  if (aviso && !confirm(aviso)) return;
  await auth.salir();
  location.reload();   // lo que quedó en memoria también se va
}

// ------------------------------------------------------------------- dibujo
/** Cartel sobre el mapa. `botones` es [[texto, acción], ...]: en un teléfono no hay Enter ni Esc. */
function ayuda(texto, botones = null) {
  let n = $('#ayuda-dibujo');
  if (!texto) { if (n) n.remove(); return; }
  if (!n) {
    n = el('div', { clase: 'ayuda-dibujo', id: 'ayuda-dibujo' }, [el('span'), el('div', { clase: 'acciones' })]);
    $('.envoltorio-mapa').append(n);
  }
  const [cartel, caja] = n.children;
  cartel.textContent = texto;
  if (botones) {
    vaciar(caja);
    caja.append(...botones.map(([t, accion]) =>
      el('button', { clase: 'btn chico', type: 'button', texto: t, onclick: accion })));
  }
}

const BOTONES_DIBUJO = () => [['Terminar', () => editor.terminar()],
  ['Deshacer', () => editor.deshacer()], ['Cancelar', () => editor.cancelar()]];

/** Muestra el mapa mientras se dibuja, aunque se esté en modo lista, y vuelve. */
async function sobreElMapa(accion) {
  const estabaEnLista = modoLista;
  dibujosEnCurso++;
  $('.cuerpo').classList.add('dibujando');
  if (modoLista) { modoLista = false; pintar(); }
  mapa.mapa.invalidateSize();
  try { return await accion(); }
  finally {
    if (--dibujosEnCurso === 0) $('.cuerpo').classList.remove('dibujando');
    if (estabaEnLista) modoLista = true;
    refrescar();
  }
}

async function dibujarYCrear(que) {
  if (que === 'parcela' && !almacen.de('lotes').length) {
    alert('Primero creá un lote: la parcela es una división suya.');
    return;
  }
  ayuda('Clic para cada vértice · doble clic o Enter para cerrar · Esc cancela', BOTONES_DIBUJO());
  const geo = await editor.dibujar({
    alCambiar: ({ vertices, hectareas }) =>
      ayuda(vertices < 3
        ? `${vertices} vértice(s) · clic para seguir`
        : `${vertices} vértices · ${nro(hectareas, 2)} ha · doble clic o Enter para cerrar`),
  });
  ayuda(null);
  if (!geo) return;
  if (que === 'lote') loteElegido = (await formLote(null, geo))?.id ?? loteElegido;
  else await formParcela(almacen.de('lotes')[0]?.id, null, geo);
  mapa.dibujarTodo();
}

async function redibujar(parcelaId) {
  const p = almacen.porId('parcelas', parcelaId);
  if (!p) return;
  let geo;
  if (p.geometria) {
    ayuda('Arrastrá los vértices · Enter para guardar · Esc cancela',
      [['Guardar', () => editor.guardarEdicion()], ['Cancelar', () => editor.cancelar()]]);
    const tecla = e => {
      if (e.key === 'Enter') { e.preventDefault(); editor.guardarEdicion(); }
      if (e.key === 'Escape') editor.cancelar();
    };
    document.addEventListener('keydown', tecla);
    geo = await editor.editar(p.geometria);
    document.removeEventListener('keydown', tecla);
  } else {
    ayuda('Clic para cada vértice · doble clic o Enter para cerrar · Esc cancela', BOTONES_DIBUJO());
    geo = await editor.dibujar();
  }
  ayuda(null);
  if (geo) {
    await sync.guardar('parcelas', { ...p, geometria: geo,
      superficie_ha: p.superficie_manual ? p.superficie_ha : hectareas(geo) });
    mapa.dibujarTodo();
  }
}

function marcarPunto() {
  const mapaL = mapa.mapa;
  return new Promise(listo => {
    const salir = () => { mapaL.off('click', alTocar); document.removeEventListener('keydown', alEsc); ayuda(null); };
    const cancelar = () => { salir(); listo(); };
    const alEsc = e => { if (e.key === 'Escape') cancelar(); };
    const alTocar = async e => {
      salir();
      await formElemento({ type: 'Point', coordinates: [e.latlng.lng, e.latlng.lat] });
      mapa.dibujarTodo();
      listo();
    };
    ayuda('Tocá el mapa donde está la aguada · Esc cancela', [['Cancelar', cancelar]]);
    mapaL.on('click', alTocar);
    document.addEventListener('keydown', alEsc);
  });
}

async function dibujarLinea() {
  ayuda('Clic para cada quiebre del callejón · doble clic o Enter para terminar · Esc cancela', BOTONES_DIBUJO());
  const linea = await editor.dibujar({
    linea: true,
    alCambiar: ({ vertices }) => ayuda(`${vertices} punto(s) · doble clic o Enter para terminar`),
  });
  ayuda(null);
  if (!linea) return;
  const creado = await formElemento(linea);
  if (creado) {
    await sync.guardar('elementos', { ...creado, longitud_m: Math.round(longitud(linea)) });
  }
  mapa.dibujarTodo();
}

function ubicarme() {
  if (!navigator.geolocation) { alert('Este dispositivo no da la ubicación.'); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    const punto = [pos.coords.longitude, pos.coords.latitude];
    mapa.mapa.setView([punto[1], punto[0]], 16);
    const p = mapa.parcelaEnPunto(punto);
    if (p) seleccionar(p.id);
    else alert('Estás fuera de las parcelas cargadas.');
  }, err => alert('No se pudo obtener la ubicación: ' + err.message), { enableHighAccuracy: true });
}

// ---------------------------------------------------------------- selección
function seleccionar(parcelaId) {
  seleccion = parcelaId;
  loteElegido = null;        // manda el lote de la parcela recién tocada
  pintar();
}

/** "Vacas (100 cab.) · hoy en A1", para elegirlo de una lista. */
function rodeoYLugar(r) {
  const donde = eventos.parcelaDeRodeo(r.id);
  const p = donde ? almacen.porId('parcelas', donde) : null;
  return `${r.nombre} (${r.cabezas} cab.)${p ? ' · hoy en ' + p.nombre : ' · sin ubicar'}`;
}

async function moverRodeo(parcelaId) {
  const rodeos = almacen.de('rodeos');
  const sel = el('select', { name: 'rodeo' });
  for (const r of rodeos) sel.append(el('option', { value: r.id, texto: rodeoYLugar(r) }));
  const f = el('input', { type: 'date', name: 'fecha', value: hoy() });
  const destino = almacen.porId('parcelas', parcelaId);

  const ok = await dialogo({
    titulo: `Mover a ${destino?.nombre ?? 'la parcela'}`,
    aceptar: 'Mover',
    contenido: [
      el('label', { clase: 'campo' }, [el('span', { texto: 'Rodeo' }), sel]),
      el('label', { clase: 'campo' }, [el('span', { texto: 'Fecha real de entrada' }), f]),
      el('p', { clase: 'aviso', texto: 'Se registra la salida de donde esté y la entrada acá. Nada se sobreescribe: quedan los dos eventos.' }),
    ],
    alAceptar: async () => { await eventos.mover(sel.value, parcelaId, f.value); return true; },
  });
  if (ok) refrescar();
}

/** El mapa también sigue los cambios que llegan de otros equipos. Junta varios en uno. */
let mapaPorRedibujar = false;
function redibujarMapaPronto() {
  if (mapaPorRedibujar) return;
  mapaPorRedibujar = true;
  setTimeout(() => { mapaPorRedibujar = false; mapa.dibujarTodo(); }, 120);
}

function refrescar() {
  mapa.dibujarTodo();
  pintar();
}

// -------------------------------------------------------------------- pintar
function pintar() {
  const e = almacen.estado;

  const sel = $('#sel-establecimiento');
  if (sel) {
    const actual = sel.value;
    vaciar(sel);
    for (const est of e.establecimientos) {
      sel.append(el('option', { value: est.id, texto: est.nombre,
        ...(est.id === e.activo ? { selected: 'selected' } : {}) }));
    }
    if (actual && actual !== e.activo) sel.value = e.activo ?? '';
  }

  const estado = $('#estado-conexion');
  if (estado) {
    estado.className = `estado ${CON_SERVIDOR ? e.conexion : e.sinGuardar || e.sinLeer ? 'sin_conexion' : 'en_linea'}`;
    if (!CON_SERVIDOR) estado.title = 'Los datos están solo en este dispositivo';
    const txt = !CON_SERVIDOR ? (e.sinLeer ? 'Sin leer' : e.sinGuardar ? 'Sin guardar' : 'Guardado acá')
              : e.conexion === 'en_linea' ? 'En línea'
              : e.conexion === 'sincronizando' ? 'Sincronizando'
              : e.espera === 'sesion' ? 'Sesión vencida, volvé a ingresar'
              : e.espera === 'servidor' ? 'El servidor no responde'
              : 'Sin conexión';
    vaciar(estado);
    estado.append(el('span', { clase: 'punto' }),
      el('span', { texto: e.pendientes ? `${txt} · ${e.pendientes} pendiente(s)` : txt }));
  }

  // El diseño ocupa el panel entero y necesita el mapa a la vista.
  const loteEnDiseno = diseno && e.lotes.find(l => l.id === diseno.loteId);
  const madre = diseno?.madreId ? e.parcelas.find(p => p.id === diseno.madreId && p.activa) : null;
  const anterior = loteEnDiseno && diseno.anterior &&
    anterioresDe(loteEnDiseno, madre).find(a => a.parcelas.some(p => p.id === diseno.anterior));
  // El lote, la parcela o la división pueden desaparecer por un cambio hecho en otro equipo.
  if (diseno && (!loteEnDiseno || (diseno.madreId && !madre) || (diseno.anterior && !anterior))) terminarDiseno();
  $('.cuerpo').classList.toggle('disenando', !!diseno);
  $('.pestanas').classList.toggle('oculto', !!diseno);
  $('#resultado').classList.toggle('oculto', !diseno);

  // mapa o lista
  $('#mapa').classList.toggle('oculto', modoLista && !diseno);
  const panel = $('#panel');
  const devolverFoco = recordarFoco(panel);
  vaciar(panel);
  if (e.rechazados.length) panel.append(avisoRechazados(e.rechazados));
  if (e.sinGuardar) panel.append(avisoSinGuardar(e.sinGuardar));
  if (!e.activo) {
    panel.append(el('p', { clase: 'aviso', texto: !arranqueListo ? 'Cargando…'
      : e.sinLeer
        ? 'El navegador no deja leer lo guardado en este dispositivo. Cerrá la app y volvé a abrirla. Si estás en una ventana privada, usá una común.'
      : CON_SERVIDOR && e.conexion === 'sin_conexion'
        ? 'Sin señal y sin datos guardados en este equipo. Conectate una vez para bajar tus establecimientos.'
        : 'Todavía no hay un establecimiento abierto.' }));
    return;
  }

  if (diseno) {
    panel.append(diseno.cerco ? pantallaCerco(loteEnDiseno, madre)
      : anterior ? pantallaAnterior(loteEnDiseno, anterior, madre) : pantallaDiseno(loteEnDiseno, madre));
  } else if (solapa === 'rodeo') {
    panel.append(el('h2', { texto: 'Rodeos' }),
      el('p', { clase: 'detalle', texto: 'Tocá un rodeo para corregirlo o asentar una pesada.' }),
      listaRodeos(async r => { if (await formRodeo(r)) refrescar(); }));
  } else if (solapa === 'division') {
    panel.append(pestanaDivision());
  } else if (solapa !== 'lote') {
    panel.append(el('p', { clase: 'aviso', texto: 'Esta pestaña todavía no tiene contenido.' }));
  } else if (seleccion) {
    if (modoLista) {
      panel.append(el('button', { clase: 'btn chico', type: 'button', texto: '← Volver',
        onclick: () => { seleccion = null; pintar(); } }));
    }
    panel.append(panelParcela(seleccion, { moverRodeo, refrescar, seleccionar,
      subdividir: baseConSubparcelas() ? abrirSubdivision : null, verCerco: abrirCerco,
      redibujar: id => sobreElMapa(() => redibujar(id)),
      aguadaMasCercana: p => mapa.aguadaMasCercana(p) }));
  } else if (modoLista) {
    panel.append(el('h2', { texto: 'Parcelas' }), vistaLista(seleccionar));
  } else {
    panel.append(
      el('h2', { texto: 'Parcelas' }),
      el('p', { clase: 'detalle', texto: 'Tocá una parcela en el mapa o elegila de la lista.' }),
      vistaLista(seleccionar));
  }
  if (!diseno && !seleccion && (solapa === 'lote')) {
    panel.append(el('h2', { texto: 'Lotes' }),
      el('p', { clase: 'detalle', texto: 'Tocá un lote para corregir su nombre, especie, método o superficie.' }),
      listaLotes(corregirLote));
  }
  devolverFoco();
  if (mapa && (!modoLista || diseno)) setTimeout(() => {
    mapa.mapa.invalidateSize();
    if (diseno?.porEncuadrar) {
      diseno.porEncuadrar = false;
      mapa.encuadrar((almacen.porId('parcelas', diseno.madreId) ?? almacen.porId('lotes', diseno.loteId))?.geometria);
    }
    else if (encuadrePendiente && !diseno) { encuadrePendiente = false; mapa.encuadrar(); }
  }, 50);
}

async function corregirLote(lote) { if (await formLote(lote)) refrescar(); }

const NOMBRE_TABLA = {
  establecimientos: 'establecimiento', lotes: 'lote', parcelas: 'parcela', rodeos: 'rodeo',
  elementos: 'elemento del mapa', eventos: 'movimiento', ajustes_parametro: 'ajuste',
};

/** Lo que el servidor no aceptó se ve en pantalla hasta que el usuario decida. */
function avisoRechazados(lista) {
  return el('div', { clase: 'aviso error', role: 'alert' }, [
    el('strong', { texto: `${lista.length} cambio(s) no se guardaron en el servidor` }),
    el('ul', {}, lista.slice(0, 8).map(r => el('li', {
      texto: `${NOMBRE_TABLA[r.tabla] ?? r.tabla} ${r.nombre}: ${r.motivo}` }))),
    el('div', { clase: 'fila' }, [
      el('button', { clase: 'btn chico', type: 'button', texto: 'Reintentar',
        onclick: () => outbox.reintentarRechazados() }),
      el('button', { clase: 'btn chico peligro', type: 'button', texto: 'Descartar',
        onclick: async () => {
          if (!confirm('Se van a borrar estos cambios y no se pueden recuperar. ¿Seguís?')) return;
          await outbox.descartarRechazados();
          if (almacen.estado.activo) await sync.recargar(almacen.estado.activo);
          refrescar();
        } }),
    ]),
  ]);
}

/** Sin servidor no hay otra copia: si el dispositivo no guarda, hay que decirlo. */
function avisoSinGuardar(n) {
  return el('div', { clase: 'aviso error', role: 'alert' }, [
    el('strong', { texto: `${n} cambio(s) no se guardaron en este dispositivo` }),
    el('p', { texto: 'Si cerrás la app se pierden. Puede faltar espacio: liberá un poco y reintentá.' }),
    el('button', { clase: 'btn chico', type: 'button', texto: 'Reintentar', onclick: () => local.reintentar() }),
  ]);
}

/** Arma la pestaña División para el lote que esté seleccionado. */
function pestanaDivision() {
  const lotes = almacen.de('lotes');
  const lote = loteParaDividir({ loteId: loteElegido, parcelaId: seleccion,
                                 parcelas: almacen.de('parcelas'), lotes });
  const caja = el('div', {}, lotes.length > 1 ? selectorLote(lotes, lote) : []);
  if (!lote) {
    caja.append(el('p', { clase: 'detalle',
      texto: lotes.length ? 'Elegí un lote para dividirlo.' : 'Todavía no hay lotes cargados.' }));
    return caja;
  }
  caja.append(el('button', { clase: 'btn chico', type: 'button', texto: `Corregir ${lote.nombre}`,
    style: 'margin-bottom:12px', onclick: () => corregirLote(lote) }));
  if (disenoGuardado?.loteId === lote.id) {
    caja.append(el('div', { clase: 'aviso', role: 'status', texto: disenoGuardado.texto }));
  }
  const perdidasMetodo = almacen.estado.catalogo?.perdidas_metodo ?? [];
  const estado = estadoDeDivision(estadosDivision, lote, perdidasMetodo);
  const guardar = nuevo => {
    estadosDivision.set(lote.id, divisionParaGuardar(nuevo, lote, perdidasMetodo));
    pintar();
  };
  let superficie;
  try {
    superficie = superficieDelLote(lote, estado);
  } catch (e) {
    caja.append(el('p', { clase: 'aviso-panel', texto: e.message }));
    return caja;
  }

  const rodeo = rodeoDelLote(lote);
  caja.append(panelDivision({
    superficie,
    tropas: rodeo.tropas, faltaRodeo: rodeo.falta, rodeo: rodeo.selector,
    descanso: descansoObjetivo(almacen.estado.catalogo?.descansos_objetivo, lote.especie_id,
      new Date().getMonth() + 1),
    perdidas: perdidasMetodo.find(x => x.metodo === lote.metodo),
    ocupacion: ocupacionDeLaEpoca(almacen.estado.catalogo?.ocupacion_maxima),
    estado,
    alCambiar: guardar,
    alAplicar: ({ nParcelas }) => guardar({ ...estado, nParcelas }),
    alDisenar: ({ nParcelas }) => {
      diseno = { ...disenoInicial(lote, nParcelas), porEncuadrar: true };
      disenoGuardado = null;
      pintar();
    },
  }));
  const todas = almacen.de('parcelas'), suyas = sinSubparcelas(parcelasVigentes(todas, lote.id));
  if (suyas.length) {
    caja.append(listaSubdividir(suyas.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
      .map(p => ({ p, subparcelas: subparcelasDe(todas, p.id).length })), baseConSubparcelas(), p => abrirSubdivision(p.id)));
  }
  const conCerco = [lote, ...suyas].map(x => ({ x, partes: partesDelCerco(lote, x === lote ? null : x) }))
    .filter(({ x, partes }) => x.geometria && partes.length > 1);
  if (conCerco.length) {
    caja.append(listaCercos(conCerco.map(({ x, partes }) => ({ id: x.id, titulo: x.nombre,
      detalle: `Entre sus ${partes.length} ${x === lote ? 'parcelas' : 'subparcelas'}${cuantoVa(cercoGuardado(x.id))}` })), f => abrirCerco(f.id)));
  }
  const anteriores = anterioresDe(lote);
  if (anteriores.length) {
    caja.append(listaAnteriores(anteriores, a => {
      diseno = { loteId: lote.id, anterior: a.parcelas[0].id, porEncuadrar: true };
      disenoGuardado = null;
      pintar();
    }));
  }
  return caja;
}

const superficieDelLote = (lote, estado) =>
  superficieForrajera(lote.geometria, callejonesDelLote(almacen.de('elementos'), lote),
    () => hectareasDelLote(lote, hectareas), { descontar: estado.descontarCallejon });

/** Con servidor, las filas traen la columna solo si ya se corrió 07-subparcelas.sql. */
const baseConSubparcelas = () => !CON_SERVIDOR || almacen.de('parcelas').some(p => 'parcela_madre_id' in p);

/** Abre el diseño de las subparcelas de una parcela. */
function abrirSubdivision(parcelaId) {
  const madre = almacen.porId('parcelas', parcelaId);
  const lote = madre && almacen.porId('lotes', madre.lote_id);
  if (!lote) return;
  diseno = { ...disenoDeSubparcelas(lote, madre, subparcelasDe(almacen.de('parcelas'), madre.id).length), porEncuadrar: true };
  disenoGuardado = null;
  pintar();
}

// ------------------------------------------------------ cerco y materiales
/** Parcelas dibujadas del lote o, si hay `madre`, sus subparcelas, en orden. */
const partesDelCerco = (lote, madre = null) => {
  const suyas = parcelasVigentes(almacen.de('parcelas'), lote.id, madre?.id);
  return (madre ? suyas : sinSubparcelas(suyas)).filter(p => p.geometria)
    .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
};

/** `id` es el de un lote, o el de una parcela subdividida. */
function abrirCerco(id) {
  const madre = almacen.porId('parcelas', id);
  diseno = { loteId: madre?.lote_id ?? id, madreId: madre?.id ?? null, cerco: true, porEncuadrar: true };
  disenoGuardado = null;
  pintar();
}

/** El cerco que se está armando o ya se armó en un lote o parcela. Es un elemento del mapa. */
const cercoGuardado = id => almacen.de('elementos').find(e => e.activo !== false && e.datos?.armado?.terreno === id) ?? null;

const cuantoVa = guardado => {
  if (!guardado) return '';
  const { puestas, total } = avance(guardado.datos.armado);
  return ` · armado ${puestas} de ${total}`;
};

/** Al tocar el cerco en el mapa. La división a la que pertenecía puede no estar más. */
function abrirArmado(e) {
  if (diseno) return;
  const id = e.datos.armado.terreno;
  if (almacen.porId('lotes', id) || almacen.porId('parcelas', id)?.activa) abrirCerco(id);
  else quitarArmado(e);
}

async function quitarArmado(e) {
  if (!confirm(`${e.nombre}: se saca del mapa, con el lugar de cada varilla. ¿Seguís?`)) return;
  await sync.guardar('elementos', { ...e, activo: false, actualizado_por: auth.usuario?.id ?? null });
  refrescar();
}

/** Abre la guía. El cerco se guarda recién al marcar el primer punto. */
async function armarEnElCampo({ lote, terreno, estado, elegidos, cuenta }) {
  const guardado = cercoGuardado(terreno.id);
  const { plan, perdidas } = heredar(planDeArmado({ terreno: terreno.id, eleccion: estado, limites: elegidos, cuenta }), guardado?.datos.armado);
  if (perdidas && !confirm(`Cambiaste el cerco: ${perdidas} de los puntos que ya marcaste no coinciden con el nuevo y se pierden al seguir. ¿Seguís?`)) return;
  const base = { id: nuevoId(), establecimiento_id: almacen.estado.activo, notas: null, ...guardado,
    lote_id: lote.id, tipo: 'alambrado_electrico', nombre: `Cerco de ${terreno.nombre}`, activo: true,
    geometria: { type: 'MultiLineString', coordinates: elegidos.flatMap(l => l.lineas.map(x => x.coordinates)) },
    longitud_m: Math.round(cuenta.metros), actualizado_por: auth.usuario?.id ?? null };
  await abrirGuia(L, {
    titulo: base.nombre, plan, base: mapa.baseActual,
    contornos: [lote.geometria, ...(terreno === lote ? [] : [terreno.geometria])],
    leer: () => almacen.porId('elementos', base.id)?.datos?.armado,
    guardar: async p => {
      await sync.guardar('elementos', { ...base, datos: { ...base.datos, armado: p } });
      if (almacen.estado.sinGuardar) throw new Error('puede faltar espacio. Se reintenta con el próximo punto que marques');
    },
  });
  refrescar();
}

function pantallaCerco(lote, madre = null) {
  const terreno = madre ?? lote, partes = partesDelCerco(lote, madre), guardado = cercoGuardado(terreno.id);
  const estado = cercos.get(terreno.id) ?? guardado?.datos.armado.eleccion ?? cercoInicial(!!madre);
  const cambiar = c => { cercos.set(terreno.id, { ...estado, ...c }); pintar(); };
  const nombre = i => partes[i]?.nombre ?? 'sin parcela al lado';

  let { error, opciones } = leerCerco(estado), limites = [], elegidos = [], cuenta = null, trazo = null;
  try {
    trazo = limitesInternos(terreno.geometria, partes.map(p => p.geometria));
    limites = trazo.limites.map(l => {
      const id = l.entre.map(i => partes[i]?.id ?? 'nada').join('_');
      return { ...l, id, nombre: l.entre.map(nombre).join(' – '), elegido: !estado.sacados.includes(id),
        lineas: l.tramos.map(t => ({ type: 'LineString', coordinates: t.puntos.map(trazo.vuelta) })) };
    });
    elegidos = limites.filter(l => l.elegido);
    if (opciones && elegidos.length) cuenta = { ...materiales({ limites: elegidos, vuelta: trazo.vuelta }, opciones), conPostes: estado.tipo === 'semi' };
  } catch (e) { error = e.message; }

  const tocar = id => cambiar({ sacados: estado.sacados.includes(id) ? estado.sacados.filter(x => x !== id) : [...estado.sacados, id] });
  mapa.mostrarDiseno(lote.id, partes.map(p => p.geometria), nombresCortos(partes.map(p => p.nombre)), madre?.id ?? null);
  mapa.mostrarCerco(limites, cuenta?.puntos ?? [], tocar);

  const pie = $('#resultado');
  vaciar(pie);
  const va = guardado && avance(guardado.datos.armado);
  pie.append(...resultadoCerco(cuenta, () => { terminarDiseno(); refrescar(); }, {
    texto: va?.puestas ? 'Seguir armando' : 'Armar en el campo',
    alArmar: () => armarEnElCampo({ lote, terreno, estado, elegidos, cuenta }),
  }).filter(Boolean));

  const notas = [
    `No se cuentan los lados sobre el alambrado ${madre ? `de ${madre.nombre}` : 'del lote'}: se toma que ya está. El límite entre dos vecinas se cuenta una vez.`,
    'Las varillas se reparten parejo, sin pasar la distancia que pusiste. Donde hay un quiebre va una más.',
    'Los metros salen del dibujo, en plano: no incluyen lo que se usa para atar ni los desniveles.',
  ];
  if (callejonesDelLote(almacen.de('elementos'), lote).length) notas.push('Si un límite cruza el callejón, el paso o la tranquera no están contados.');
  if (lote.geometria?.coordinates?.length > 1) notas.push('El lote tiene una parte excluida adentro, como una laguna. El cerco se mide como si pasara por ahí.');
  if (!error && !limites.length) notas.unshift('Entre estas parcelas no hay límites para armar.');
  return panelCerco({ titulo: madre ? `Cerco de las subparcelas de ${madre.nombre}` : `Cerco de ${lote.nombre}`,
    estado, limites, error, notas, alCambiar: cambiar, armado: va && {
      texto: va.puestas === va.total ? `Cerco armado: ${va.total} puntos marcados.`
        : `Llevás ${va.puestas} de ${va.total} puntos marcados${va.salteadas ? `, y ${va.salteadas} salteado(s)` : ''}.`,
      alQuitar: () => quitarArmado(guardado) } });
}

// ------------------------------------------------------- diseño en el mapa
function terminarDiseno() {
  diseno = null;
  mapa.mostrarDiseno(null);
  vaciar($('#resultado'));
  encuadrePendiente = true;
}

/** Aguadas ordenadas: primero la más metida en el lote, después la más cercana de afuera. */
function aguadasPara(lote) {
  return almacen.de('elementos')
    .filter(x => (x.tipo === 'aguada' || x.tipo === 'bebedero') && x.activo !== false)
    .map(x => ({ id: x.id, nombre: x.nombre || 'Aguada', punto: centroide(x.geometria) }))
    .filter(a => a.punto)
    .map(a => ({ ...a, ...situarEnLote(lote.geometria, a.punto) }))
    .sort((a, b) => (a.adentro ? -a.metros : a.metros) - (b.adentro ? -b.metros : b.metros));
}

/** Lo que mide el dibujo del lote por fuera, que es lo que se reparte. */
const haDelContorno = lote => hectareas({ type: 'Polygon', coordinates: [lote.geometria.coordinates[0]] });

/**
 * Días de pastoreo de la división. Con superficies distintas se mide cuánto
 * callejón le toca a cada parcela, y si el lote tiene la superficie cargada a
 * mano, la de cada una se lleva a esa escala.
 */
function cuentaDe(lote, r, estado, superficie, rodeo) {
  if (!r.division || !superficie) return null;
  const comun = { estado, tropas: rodeo.tropas, faltaRodeo: rodeo.falta,
                  ocupacion: ocupacionDeLaEpoca(almacen.estado.catalogo?.ocupacion_maxima) };
  if (!r.superficies) return cuentaDelDiseno({ ...comun, haEfectiva: superficie.haEfectiva, n: r.n });
  const escala = superficie.haLote / haDelContorno(lote);
  const callejones = superficie.descontado ? callejonesDelLote(almacen.de('elementos'), lote) : [];
  return cuentaPorParcela({ ...comun, haForraje: r.division.parcelas.map(g =>
    Math.max(0, hectareas(g) * escala - haCallejonEn(g, callejones))) });
}

/** La división que resulta de lo elegido, y su vista previa en el mapa. */
function calcularDiseno(lote) {
  const n = cantidadValida(diseno.n);
  const r = { n, division: null, error: null, superficies: null, aguadas: [], sugerido: 'franjas', rumboPropuesto: 0 };
  try {
    r.aguadas = aguadasPara(lote);
    const aguada = (r.aguadas.find(a => a.id === diseno.aguadaId) ?? r.aguadas[0])?.punto ?? null;
    const propuesta = dividirLote(lote.geometria, 2, { aguada, reparto: 'franjas' });
    r.sugerido = propuesta.sugerido;
    r.rumboPropuesto = propuesta.rumbo;
    if (n === null) r.error = `Escribí cuántas ${diseno.madreId ? 'subparcelas' : 'parcelas'}: un número entero, de 2 a 100.`;
    else {
      if (diseno.superficies) r.superficies = repartirSuperficies(diseno.superficies, haDelContorno(lote));
      if (r.superficies?.error) r.error = r.superficies.error;
      else r.division = dividirLote(lote.geometria, n, { aguada, reparto: diseno.reparto ?? r.sugerido,
        rumbo: diseno.rumbo, giro: diseno.giro, proporciones: r.superficies?.ha ?? null });
    }
  } catch (e) { r.error = e.message; }
  mapa.mostrarDiseno(lote.id, r.division?.parcelas ?? [], null, diseno.madreId ?? null);
  return r;
}

/** Diseño de la división de un lote o, si hay `madre`, de las subparcelas de esa parcela. */
function pantallaDiseno(elLote, madre = null) {
  const lote = terrenoADividir(elLote, madre), que = madre ? 'subparcela' : 'parcela';
  const estado = estadoDeDivision(estadosDivision, elLote, almacen.estado.catalogo?.perdidas_metodo ?? []);
  const viejas = parcelasVigentes(almacen.de('parcelas'), lote.id, madre?.id);
  const ocupadas = conHacienda(madre ? [madre, ...viejas] : viejas, eventos.ocupaciones());
  // Si se registra la salida desde acá, la cuenta sigue con el mismo rodeo.
  const rodeo = rodeoDelLote(lote);
  if (rodeo.adentro) rodeosDeCuenta.set(lote.id, rodeo.ids);
  let superficie = null;
  try { superficie = superficieDelLote(lote, estado); } catch { /* el motivo lo da calcularDiseno */ }

  const pie = r => {
    const caja = $('#resultado');
    vaciar(caja);
    const haParcelas = r.division?.parcelas.map(hectareas);
    const cuenta = cuentaDe(lote, r, estado, superficie, rodeo);
    let cerco = null;
    try { cerco = r.division && limitesInternos(lote.geometria, r.division.parcelas).limites.reduce((s, l) => s + l.metros, 0); } catch { /* sin contorno no hay división */ }
    caja.append(...resultadoDiseno({ ...r, que, haParcelas, cuenta, cerco, puedeGuardar: !!r.division && !ocupadas.length,
      alCancelar: () => { terminarDiseno(); refrescar(); },
      alGuardar: () => guardarDiseno(elLote, madre, r) }).filter(Boolean));
    return cuenta;
  };

  const resultado = calcularDiseno(lote);
  const cuenta = pie(resultado);
  const panel = panelDiseno({
    lote, que, diseno, ...resultado, cuenta, ocupadas, rodeo: rodeo.selector, notas: notasDelDiseno(lote, superficie, viejas, madre),
    alCambiar: cambios => {
      diseno = { ...diseno, ...cambios };
      diseno.superficies = ajustarSuperficies(diseno.superficies, cantidadValida(diseno.n));
      pintar();
    },
    alMover: cambios => { diseno = { ...diseno, ...cambios }; pie(calcularDiseno(lote)); },
    alSacar: async p => { if (await formSalida(p)) refrescar(); },
  });
  if (madre && viejas.length) {
    panel.append(el('button', { clase: 'btn chico', type: 'button', texto: 'Quitar las subparcelas', 'data-foco': 'quitar-subparcelas',
      ...(ocupadas.length ? { disabled: 'disabled' } : {}), onclick: () => quitarSubparcelas(elLote, madre) }));
  }
  const anteriores = madre ? anterioresDe(elLote, madre) : [];
  if (anteriores.length) {
    panel.append(listaAnteriores(anteriores, a => {
      diseno = { loteId: elLote.id, madreId: madre.id, anterior: a.parcelas[0].id, porEncuadrar: true };
      pintar();
    }, que));
  }
  return panel;
}

/** Lo que la división no tiene en cuenta, dicho antes de guardar. */
function notasDelDiseno(lote, superficie, viejas, madre = null) {
  const notas = madre ? ['Los días usan la producción, el remanente y las pérdidas que cargaste en División para todo el lote.'] : [];
  const que = madre ? 'subparcela' : 'parcela';
  if (superficie?.haCallejon > 0) {
    notas.push(`El callejón no se recorta del dibujo: las hectáreas de cada ${que} lo incluyen. ` +
      (superficie.descontado ? 'Para los días de pastoreo sí se descuenta.' : ''));
  }
  if (lote.superficie_manual) {
    notas.push(`${madre ? 'La parcela' : 'El lote'} tiene ${nro(superficie?.haLote, 2)} ha cargadas a mano y el dibujo mide ` +
      `${nro(hectareas(lote.geometria), 2)}. Las ${que}s se guardan con lo que mide el dibujo; los días usan lo cargado a mano.`);
  }
  if (lote.geometria?.coordinates?.length > 1) {
    notas.push('El lote tiene una parte excluida adentro, como una laguna. La división no la descuenta de las parcelas.');
  }
  if (viejas.length) {
    notas.push(madre
      ? `Al guardar se archivan las ${viejas.length} subparcela(s) que la parcela tiene hoy. Sus movimientos no se borran, y podés recuperarlas desde esta misma pantalla.`
      : `Al guardar se archivan las ${sinSubparcelas(viejas).length} parcela(s) que el lote tiene hoy${viejas.some(p => p.parcela_madre_id) ? ', con sus subparcelas' : ''}. Sus movimientos no se borran, y podés recuperarlas desde División.`);
  }
  return notas;
}

async function guardarDiseno(lote, madre, { division, n }) {
  const viejas = await parcelasAReemplazar(lote, madre, `Dividir ${(madre ?? lote).nombre} en ${n}`, 'Guardar');
  if (!viejas) return;
  const filas = filasDeLaDivision({ lote, madre, parcelas: division.parcelas,
    prefijo: diseno.prefijo, viejas, medirHa: hectareas, nuevoId, usuarioId: auth.usuario?.id ?? null });
  await aplicarDivision(lote, madre, filas, madre
    ? `${madre.nombre} quedó dividida en ${n} subparcelas. Cada una lleva sus movimientos y su descanso.`
    : `Se crearon ${n} parcelas en ${lote.nombre}. Están en la pestaña Lote, donde podés corregirlas una por una.`);
}

/** La parcela vuelve a usarse entera. Las subparcelas quedan archivadas. */
async function quitarSubparcelas(lote, madre) {
  const archivadas = await parcelasAReemplazar(lote, madre, `Quitar las subparcelas de ${madre.nombre}`, 'Quitar');
  if (!archivadas?.length) return;
  await aplicarDivision(lote, madre, { nuevas: [], archivadas: archivadas.map(p => ({ ...p, activa: false, actualizado_por: auth.usuario?.id ?? null })) },
    `${madre.nombre} vuelve a usarse entera. Su descanso cuenta desde la última salida de sus subparcelas.`);
}

/** Parcelas que se van a archivar, con el sí del usuario. null = no se sigue. */
async function parcelasAReemplazar(lote, madre, titulo, aceptar) {
  const viejas = parcelasVigentes(almacen.de('parcelas'), lote.id, madre?.id);
  if (conHacienda(madre ? [madre, ...viejas] : viejas, eventos.ocupaciones()).length) { pintar(); return null; }
  if (!viejas.length) return viejas;
  const sigue = await dialogo({ titulo, aceptar, contenido: [
    el('p', { texto: `Estas ${madre ? 'subparcelas' : 'parcelas'} se archivan: ${(madre ? viejas : sinSubparcelas(viejas)).map(p => p.nombre).join(', ')}` +
      `${!madre && viejas.some(p => p.parcela_madre_id) ? ', con sus subparcelas' : ''}.` }),
    el('p', { clase: 'aviso', texto: 'Dejan de verse en el mapa y en la lista. Sus movimientos quedan guardados y podés recuperarlas desde División' +
      `${madre ? `, tocando ${madre.nombre}` : ''}.` }),
  ] });
  return sigue ? viejas : null;
}

/** Archiva unas, activa otras y deja asentado el cambio para poder volver. */
async function aplicarDivision(lote, madre, { nuevas, archivadas }, texto) {
  terminarDiseno();
  seleccion = madre?.id ?? null;
  loteElegido = lote.id;
  if (!madre) estadosDivision.set(lote.id, { ...estadosDivision.get(lote.id), nParcelas: sinSubparcelas(nuevas).length });
  if (archivadas.length) await eventos.registrar({ ...asientoDeDivision({ lote, madre, nuevas, archivadas }), fecha: hoy() });
  for (const fila of [...archivadas, ...nuevas]) await sync.guardar('parcelas', fila);
  disenoGuardado = { loteId: lote.id, texto };
  refrescar();
}

// --------------------------------------------------- divisiones anteriores
const anterioresDe = (lote, madre = null) => divisionesAnteriores({ parcelas: almacen.de('parcelas'),
  eventos: almacen.de('eventos'), loteId: lote.id, madreId: madre?.id ?? null });

function pantallaAnterior(lote, anterior, madre = null) {
  const parcelas = almacen.de('parcelas'), ocupaciones = eventos.ocupaciones(), que = madre ? 'subparcela' : 'parcela';
  const vigentes = parcelasVigentes(parcelas, lote.id, madre?.id);
  const ocupadas = conHacienda(madre ? [madre, ...vigentes] : vigentes, ocupaciones);
  const dibujadas = anterior.parcelas.filter(p => p.geometria);
  mapa.mostrarDiseno(lote.id, dibujadas.map(p => p.geometria), nombresCortos(dibujadas.map(p => p.nombre)), madre?.id ?? null);

  const caja = $('#resultado');
  const ha = anterior.parcelas.map(p => p.superficie_ha).filter(x => x != null).map(Number);
  vaciar(caja);
  caja.append(...resultadoDiseno({ que, n: anterior.parcelas.length, division: anterior, haParcelas: ha,
    aceptar: 'Recuperar', puedeGuardar: !ocupadas.length,
    alCancelar: () => { terminarDiseno(); refrescar(); },
    alGuardar: () => recuperarDivision(lote, anterior, madre) }).filter(Boolean));

  const salidas = new Map(anterior.parcelas.map(p => [p.id, eventos.estadoParcela(p.id).ultima_salida]).filter(([, f]) => f));
  return panelAnterior({ lote: madre ?? lote, que, anterior, salidas, ocupadas,
    vigentes: (madre ? vigentes : sinSubparcelas(vigentes)).length,
    // En una parcela el descanso ya cuenta lo pastoreado con otra subdivisión.
    despues: madre ? null : pastoreoPosterior({ anterior, parcelas, ocupaciones, loteId: lote.id }),
    alSacar: async p => { if (await formSalida(p)) refrescar(); } });
}

async function recuperarDivision(lote, anterior, madre = null) {
  const n = anterior.parcelas.length;
  const viejas = await parcelasAReemplazar(lote, madre, `Recuperar la división de ${n}`, 'Recuperar');
  if (!viejas) return;
  await aplicarDivision(lote, madre, filasParaRecuperar({ anterior, viejas, usuarioId: auth.usuario?.id ?? null }),
    `${(madre ?? lote).nombre} volvió a la división de ${n} ${madre ? 'subparcela' : 'parcela'}(s), con los movimientos que ya tenían.`);
}

/** Con varios lotes hay que poder elegir cuál, aunque todavía no tenga parcelas. */
function selectorLote(lotes, actual) {
  const s = el('select', { 'data-foco': 'lote',
    onchange: e => { loteElegido = e.target.value || null; pintar(); } });
  if (!actual) s.append(el('option', { value: '', texto: 'Elegí un lote' }));
  for (const l of lotes) {
    s.append(el('option', { value: l.id, texto: l.nombre,
      ...(l.id === actual?.id ? { selected: 'selected' } : {}) }));
  }
  return el('label', { clase: 'campo' }, [el('span', { clase: 'campo-rotulo', texto: 'Lote' }), s]);
}

/**
 * Con qué rodeos se calculan los días de un lote, y el selector si está vacío.
 *
 * Los rodeos NO guardan en qué lote están: eso se deriva del registro de
 * eventos, que es la fuente de verdad. Se buscan las ocupaciones abiertas de
 * las parcelas del lote y de ahí salen los rodeos.
 */
function rodeoDelLote(lote) {
  const { parcelas = [], rodeos = [], catalogo } = almacen.estado;
  const suyas = new Set(parcelas.filter(p => p.lote_id === lote.id).map(p => p.id));
  const presentes = new Set(ocupaciones(almacen.estado.eventos ?? [])
    .filter(o => !o.hasta && suyas.has(o.parcela_id)).map(o => o.rodeo_id));
  const cuenta = rodeosParaLaCuenta({ rodeos, presentes, elegidos: rodeosDeCuenta.get(lote.id),
    categorias: catalogo?.categorias_animales, hoyISO: hoy() });
  const selector = cuenta.adentro || !cuenta.opciones.length ? null : {
    elegidos: cuenta.ids,
    opciones: cuenta.opciones.map(({ rodeo: r, sirve }) => ({ id: r.id, nombre: r.nombre, sirve, texto: rodeoYLugar(r) })),
    alElegir: ids => { rodeosDeCuenta.set(lote.id, ids); pintar(); },
  };
  return { ...cuenta, selector };
}

arrancar();
