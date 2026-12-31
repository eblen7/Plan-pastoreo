// Pantalla «Armar en el campo»: lleva a la persona de una varilla a la otra.

import { el, vaciar, nro } from './dom.js';
import { MapaGuia } from '../geo/mapa-guia.js';
import { Sensores } from './sensores.js';
import { distancia } from '../geo/superficie.js';
import {
  RADIOS, PRECISION_FLOJA_M, siguiente, ultimaMarcada, colocar, saltear, deshacer, avance, fusionar, radioUtil,
  desdeLaAnterior, limitesDe, rumbo, diferencia, cardinal, haciaDonde, suavizar, rumboDelTelefono, sumarLectura,
  mejorLectura, enZona, quedaLejos,
} from '../geo/guia.js';

const TIPO = {
  varilla: { nombre: 'Varilla', hecho: 'Varilla puesta', uno: 'varilla', varios: 'varillas' },
  poste: { nombre: 'Poste', hecho: 'Poste puesto', uno: 'poste', varios: 'postes' },
  atar: { nombre: 'Atar el hilo', hecho: 'Hilo atado', uno: 'lugar donde atar el hilo', varios: 'lugares donde atar el hilo' },
};
const mts = m => `${nro(m, 0)} m`;
const boton = (texto, onclick, clase = '') => el('button', { type: 'button', clase: `btn ${clase}`.trim(), texto, onclick });

/** «45 varillas, 3 postes y 6 lugares donde atar el hilo». */
export function loQueLleva(paradas) {
  const partes = Object.entries(TIPO).map(([tipo, t]) => [paradas.filter(p => p.tipo === tipo).length, t])
    .filter(([n]) => n).map(([n, t]) => `${nro(n, 0)} ${n === 1 ? t.uno : t.varios}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0] ?? '';
}

/**
 * Abre la guía a pantalla completa y termina cuando se cierra.
 * @param {object} L  Leaflet
 * @param {object} o
 * @param {object} o.plan        planDeArmado en geo/guia.js
 * @param {Array}  o.contornos   geometrías de referencia
 * @param {string} o.base        capa de fondo
 * @param {function} o.leer      lo guardado ahora, por si lo cambió otro teléfono
 * @param {function} o.guardar   (plan) => Promise
 */
export function abrirGuia(L, { titulo, plan, contornos, base, leer, guardar }) {
  let actual = null, lecturas = [], brujula = null, marcha = null, adentro = false, avisada = null;
  let conSalteadas = false, enMarcha = false, falla = null, dicho = null, pendiente = null, sinPermiso = false, seApaga = false;
  let radio = Number(localStorage.getItem('radio-guia'));
  if (!RADIOS.includes(radio)) radio = RADIOS.at(-1);

  const estado = el('span', { clase: 'guia-gps' });
  const cajaMapa = el('div', { clase: 'guia-mapa' }), tarjeta = el('div', { clase: 'guia-tarjeta' });
  const pantalla = el('dialog', { clase: 'guia', 'aria-label': `Armar en el campo: ${titulo}` }, [
    el('header', { clase: 'guia-barra' }, [boton('Cerrar', () => cerrar(), 'chico'), el('strong', { texto: titulo }), estado]),
    cajaMapa, tarjeta,
  ]);
  document.body.append(pantalla);
  pantalla.showModal();
  const mapa = new MapaGuia(L, cajaMapa, base, contornos);
  const sensores = new Sensores({
    alUbicar: (lectura, movimiento) => {
      lecturas = sumarLectura(lecturas, lectura);
      if (movimiento) marcha = movimiento;
      falla = null;
      if (actual === null && enMarcha && avance(plan).faltan) { elegir(siguiente(plan, { posicion: lectura.punto })); return; }
      verSiLlego();
      pronto();
    },
    alOrientar: h => { brujula = { h: suavizar(brujula && Date.now() - brujula.t < 3000 ? brujula.h : null, h), t: Date.now() }; pronto(); },
    alFallar: texto => { falla = texto; pronto(); },
  });
  // Para que se note cuando el GPS deja de responder.
  const reloj = setInterval(() => { if (enMarcha) pronto(); }, 2000);

  const ubicacion = () => { const u = lecturas.at(-1); return u && Date.now() - u.t < 20000 ? u : null; };

  /** La brújula avisa decenas de veces por segundo: se redibuja como mucho diez. */
  function pronto() { pendiente ??= setTimeout(() => { pendiente = null; actualizar(); }, 100); }

  function verSiLlego() {
    const yo = ubicacion();
    if (!yo || actual === null || plan.paradas[actual].real) return;
    adentro = enZona(adentro, distancia(yo.punto, plan.paradas[actual].punto), radioUtil(plan, actual, radio));
    if (adentro && avisada !== actual) { avisada = actual; sensores.avisar(); }
  }

  /** `callado`: al deshacer se sigue parado ahí, no hay llegada que avisar. */
  function elegir(i, callado = false) {
    actual = i;
    adentro = false;
    avisada = callado ? i : null;
    mapa.centrar();
    armarTarjeta();
    verSiLlego();
    actualizar();
  }

  async function anotar(nuevo, i, sigue) {
    plan = fusionar(nuevo, leer());
    elegir(sigue ? siguiente(plan, { ultima: i, posicion: ubicacion()?.punto ?? null, salteadas: conSalteadas }) : i, !sigue);
    try { await guardar(plan); } catch (e) { dicho = `No se pudo guardar en el teléfono: ${e.message}`; actualizar(); }
  }

  function marcar() {
    const i = actual, p = plan.paradas[i], yo = mejorLectura(lecturas, Date.now());
    if (!yo) { dicho = 'Todavía no hay señal de GPS. Esperá unos segundos a cielo abierto.'; actualizar(); return; }
    const d = distancia(yo.punto, p.punto);
    if (quedaLejos(d) && !confirm(`Estás a ${mts(d)} de ese lugar. ¿Guardo igual el lugar donde estás parado?`)) return;
    dicho = `${TIPO[p.tipo].hecho}, a ${mts(d)} de lo calculado (GPS ± ${mts(yo.precision)}).`;
    anotar(colocar(plan, i, { ...yo, t: Date.now() }), i, true);
  }

  const partes = {};      // los renglones que cambian con cada lectura
  function armarTarjeta() {
    const a = avance(plan);
    mapa.dibujarCerco(plan, actual, i => { if (enMarcha) { dicho = null; elegir(i); } });
    vaciar(tarjeta);
    if (!enMarcha) return tarjeta.append(...inicio(a));
    const ultima = ultimaMarcada(plan);
    const volver = ultima === null ? null : boton('Deshacer', () => { dicho = null; anotar(deshacer(plan, ultima, Date.now()), ultima, false); });
    if (actual === null) return tarjeta.append(...(a.faltan ? [partes.nota = el('p', { clase: 'nota', role: 'status', texto: 'Buscando tu ubicación…' })] : final(a, volver)));

    const p = plan.paradas[actual], anterior = desdeLaAnterior(plan, actual);
    Object.assign(partes, { aguja: flecha(), metros: el('b'), hacia: el('span', { clase: 'guia-hacia' }), nota: el('p', { clase: 'nota', role: 'status' }) });
    tarjeta.append(
      el('div', { clase: 'guia-rumbo' }, [partes.aguja, el('div', {}, [
        partes.metros, partes.hacia,
        el('span', { texto: `${TIPO[p.tipo].nombre} · ${limitesDe(plan, actual).slice(0, 2).join(', ')}` }),
        el('span', { clase: 'suave', texto: `${a.puestas} de ${a.total} listos` + (anterior === null ? '' : ` · a ${mts(anterior)} de la anterior`) }),
      ])]),
      partes.nota,
      boton(p.real ? 'Corregir el lugar' : TIPO[p.tipo].hecho, marcar, 'principal guia-marcar'),
      el('div', { clase: 'guia-botones' }, [
        p.real ? boton('Seguir', () => { dicho = null; elegir(siguiente(plan, { ultima: actual, salteadas: conSalteadas })); })
          : boton('Saltear', () => { const i = actual; dicho = null; conSalteadas = false; anotar(saltear(plan, i, Date.now()), i, true); }),
        volver, boton('Centrar', () => { mapa.centrar(); actualizar(); }),
      ]));
  }

  const inicio = a => [
    el('h2', { texto: a.puestas ? `Llevás ${a.puestas} de ${a.total}` : 'Armar en el campo' }),
    el('p', { texto: `Son ${loQueLleva(plan.paradas)}. La app te lleva de uno al otro y guarda dónde quedó cada uno, también sin señal.` }),
    el('span', { clase: 'campo-rotulo', texto: 'Avisar cuando falten' }),
    el('div', { clase: 'segmentado', role: 'group', 'aria-label': 'Radio de aviso' }, RADIOS.map(r => el('button', {
      type: 'button', clase: 'seg' + (r === radio ? ' activa' : ''), 'aria-pressed': String(r === radio), texto: mts(r),
      onclick: () => { radio = r; localStorage.setItem('radio-guia', r); armarTarjeta(); } }))),
    el('p', { clase: 'nota', texto: `Al empezar suena el aviso: si no lo escuchás, subí el volumen.${navigator.vibrate ? '' : ' Este teléfono no deja vibrar a las páginas web.'} ` +
      'Aceptá los permisos de ubicación y movimiento, y dejá la pantalla encendida: con el teléfono bloqueado no guía.' }),
    boton(a.puestas ? 'Seguir' : 'Empezar', empezar, 'principal guia-marcar'),
  ];

  const final = (a, volver) => [
    el('h2', { texto: a.salteadas ? `Quedan ${a.salteadas} salteada(s)` : 'Cerco completo' }),
    el('p', { texto: `Marcaste ${a.puestas} de ${a.total}. ${dicho ?? ''}`.trim() }),
    a.salteadas ? boton('Ir a las salteadas', () => { conSalteadas = true; dicho = null; elegir(siguiente(plan, { posicion: ubicacion()?.punto ?? null, salteadas: true })); }, 'principal guia-marcar')
      : boton('Terminar', () => cerrar(), 'principal guia-marcar'),
    el('div', { clase: 'guia-botones' }, volver),
  ];

  const flecha = () => el('div', { clase: 'guia-aguja', html: '<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="M0 -40 L26 30 L0 15 L-26 30 Z"/></svg>' });

  function actualizar() {
    const yo = ubicacion(), h = rumboDelTelefono(brujula, marcha, Date.now());
    estado.textContent = !enMarcha ? '' : yo ? `GPS ± ${mts(yo.precision)}` : 'Sin GPS';
    estado.classList.toggle('mal', enMarcha && (!yo || yo.precision > PRECISION_FLOJA_M));
    const p = actual === null ? null : plan.paradas[actual];
    if (enMarcha) mapa.dibujarPosicion(yo, h, p?.punto ?? null);
    tarjeta.classList.toggle('llego', !!p && adentro);
    if (!p) { if (enMarcha && falla && partes.nota) partes.nota.textContent = falla; return; }

    const d = yo ? distancia(yo.punto, p.punto) : null;
    partes.metros.textContent = d === null ? '—' : mts(d);
    partes.aguja.classList.toggle('apagada', d === null);
    if (d !== null) {
      const r = rumbo(yo.punto, p.punto), giro = h === null ? r : diferencia(r, h);
      partes.aguja.style.transform = `rotate(${Math.round(giro)}deg)`;
      partes.hacia.textContent = adentro ? 'Llegaste' : h === null ? `Hacia el ${cardinal(r)}, con el norte arriba` : `${haciaDonde(giro)} · ${cardinal(r)}`;
    } else partes.hacia.textContent = 'Buscando tu ubicación…';
    partes.nota.textContent = falla ?? dicho ?? (sinPermiso && !brujula ? 'Sin permiso para la brújula: la flecha se muestra con el norte arriba, o según para dónde camines.' : null) ?? (yo?.precision > 100 ? 'La ubicación es aproximada. En el iPhone, activá "Ubicación exacta".'
      : yo?.precision > PRECISION_FLOJA_M ? 'La señal del GPS es floja: esperá quieto a que mejore antes de marcar.'
      : seApaga ? 'La pantalla se puede apagar sola: sacale el bloqueo automático mientras armás.' : '');
  }

  async function empezar() {
    enMarcha = true;
    const listo = sensores.iniciar();      // primero esto: el permiso solo vale dentro del toque
    sensores.avisar();
    // Si ya había algo puesto se sigue desde ahí; si no, por la punta más cercana cuando haya GPS.
    const ultima = ultimaMarcada(plan);
    elegir(ultima === null ? null : siguiente(plan, { ultima }));
    const { brujula: hay, pantalla: queda } = await listo;
    if (!enMarcha) return;
    [sinPermiso, seApaga] = [!hay, !queda];
    actualizar();
  }

  let avisarCierre;
  function cerrar() {
    enMarcha = false;
    clearInterval(reloj);
    clearTimeout(pendiente);
    pendiente = 0;
    sensores.parar();
    mapa.cerrar();
    pantalla.close();
    pantalla.remove();
    avisarCierre();
  }
  pantalla.addEventListener('cancel', e => { e.preventDefault(); cerrar(); });

  armarTarjeta();
  mapa.mapa.invalidateSize();
  mapa.verTodo(plan);
  return new Promise(ok => { avisarCierre = ok; });
}
