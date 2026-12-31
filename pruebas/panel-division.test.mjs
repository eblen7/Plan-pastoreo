// Prueba de humo de la pestaña División, con un DOM mínimo.
// No valida el aspecto: valida que el panel se arme sin romperse, que muestre
// las cifras que corresponden y que los tres modos produzcan lo esperado.
const hechos = [];
class Nodo {
  constructor(t) { this.tag = t; this.hijos = []; this.attrs = {}; this.oyentes = {}; this._texto = ''; }
  set textContent(v) { this._texto = String(v); this.hijos = []; }
  get textContent() { return this._texto + this.hijos.map(h => h.textContent ?? String(h)).join(''); }
  set innerHTML(v) { this._texto = String(v); }
  set className(v) { this.attrs.class = v; }
  get className() { return this.attrs.class ?? ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(ev, fn) { (this.oyentes[ev] ??= []).push(fn); }
  append(...hs) { for (const h of hs) if (h != null) this.hijos.push(h); }
  disparar(ev, e = {}) { for (const fn of this.oyentes[ev] ?? []) fn(e); }
  todos(pred, out = []) {
    if (pred(this)) out.push(this);
    for (const h of this.hijos) if (h instanceof Nodo) h.todos(pred, out);
    return out;
  }
}
globalThis.document = {
  createElement: t => new Nodo(t),
  createTextNode: t => ({ textContent: String(t) }),
};

const { panelDivision } = await import('../js/ui/panel-division.js');

let n = 0, malos = 0;
const ok = (t, c, d = '') => { n++; if (c) console.log('  ok     ' + t);
  else { malos++; console.log('  FALLA  ' + t + (d ? '\n         ' + d : '')); } };
const texto = raiz => raiz.textContent.replace(/\s+/g, ' ');

const SUP = { haLote: 48.6, haCallejon: 0.48, haForraje: 48.12, haEfectiva: 48.12,
              descontado: true, tramo: 'adentro' };
const TROPAS = [{ cabezas: 280, pesoKg: 430, consumoPctPv: 2.7, sumarTernero: true }];
const BASE = {
  superficie: SUP, tropas: TROPAS, ocupacion: { sugerida: 3, aviso: 4 }, descanso: { min: 35, max: 50 },
  estado: { produccion: '3200', remanente: '1200', perdidasPct: '15',
            modo: 'comparar', descontarCallejon: true },
  alCambiar: e => hechos.push(['cambiar', e]),
  alAplicar: a => hechos.push(['aplicar', a]),
};

console.log('\n— se arma y muestra las cifras —');
{
  const r = panelDivision(BASE); const t = texto(r);
  ok('no se rompe al armarse', r instanceof Nodo);
  ok('muestra la superficie a dividir', t.includes('48,12') && t.includes('ha a dividir'), t.slice(0, 90));
  ok('dice cómo corre el callejón y cuánto ocupa',
     t.includes('entero dentro del lote') && t.includes('0,48 ha'));
  ok('ofrece el interruptor para descontarlo', t.includes('Descontar el callejón'));
  ok('muestra la oferta aprovechable de 1.700 kg MS/ha', t.includes('1.700 kg MS/ha'), t);
  ok('muestra la demanda del rodeo', t.includes('3.868 kg MS/día'), t);
  ok('muestra la ocupación sugerida del catálogo', t.includes('hasta 3 días'));
}

console.log('\n— modo comparar —');
{
  const r = panelDivision(BASE); const t = texto(r);
  const filas = r.todos(x => x.tag === 'tr' && x.attrs.role === 'button');
  ok('arma cinco filas', filas.length === 5, 'armó ' + filas.length);
  ok('la de 4 parcelas se pasa', t.includes('Se pasa'));
  ok('alguna entra', t.includes('Entra'));
  hechos.length = 0;
  filas[2].disparar('click');
  ok('tocar una fila pide aplicarla',
     hechos[0]?.[0] === 'aplicar' && hechos[0][1].nParcelas === 8, JSON.stringify(hechos[0]));
  hechos.length = 0;
  filas[1].disparar('keydown', { key: 'Enter', preventDefault() {} });
  ok('también se puede con el teclado', hechos[0]?.[0] === 'aplicar');
}

console.log('\n— modo número fijo —');
{
  const r = panelDivision({ ...BASE, estado: { ...BASE.estado, modo: 'fijo', nParcelas: 6 } });
  const filas = r.todos(x => x.tag === 'tr' && x.attrs.role === 'button');
  ok('muestra una sola fila', filas.length === 1, 'mostró ' + filas.length);
  ok('es la de 6 parcelas', filas[0].textContent.startsWith('6'), filas[0].textContent);
}

console.log('\n— modo carga objetivo —');
{
  const carga = 280 * 430 / 48.12;
  const r = panelDivision({ ...BASE, estado: { ...BASE.estado, modo: 'carga',
    cargaKgPvHa: String(carga), diasObjetivo: '3' } });
  const t = texto(r);
  ok('dice cuántas cabezas entran', /entran 280 cabezas/.test(t), t.slice(-240));
  ok('avisa que trabaja en peso vivo y no en EV', t.includes('no en equivalentes vaca'));
  const filas = r.todos(x => x.tag === 'tr' && x.attrs.role === 'button');
  ok('propone una división', filas.length === 1);
}

console.log('\n— el interruptor del callejón —');
{
  const sinDescontar = { ...SUP, haEfectiva: 48.6, descontado: false };
  const r = panelDivision({ ...BASE, superficie: sinDescontar,
    estado: { ...BASE.estado, descontarCallejon: false } });
  const t = texto(r);
  ok('sin descontar reparte sobre el lote entero', t.includes('48,60') && t.includes('lote entero'), t.slice(0,200));
  hechos.length = 0;
  r.todos(x => x.tag === 'input' && x.attrs.type === 'checkbox')[0]
   .disparar('change', { target: { checked: true } });
  ok('tildarlo avisa el cambio',
     hechos[0]?.[0] === 'cambiar' && hechos[0][1].descontarCallejon === true, JSON.stringify(hechos[0]));
}

console.log('\n— cuando faltan datos no se rompe —');
{
  const r = panelDivision({ ...BASE, tropas: [], faltaRodeo: 'elegí con qué rodeo calcular' });
  ok('sin rodeo avisa en vez de romperse', texto(r).includes('Para calcular la división, elegí con qué rodeo calcular.'));
  const r2 = panelDivision({ ...BASE, estado: { ...BASE.estado, produccion: '' } });
  // H-28: antes buscaba la palabra "producción", que está siempre en el rótulo.
  ok('sin producción avisa en vez de romperse',
     texto(r2).includes('Falta cargar la producción') && !r2.todos(x => x.tag === 'tr').length);
  const r3 = panelDivision({ ...BASE, ocupacion: {} });
  ok('sin criterio de ocupación lo dice', texto(r3).includes('sin dato'));
}

console.log('\n— H-02 · lo que se escribe queda como se escribió —');
{
  const r = panelDivision(BASE);
  const perdidas = r.todos(x => x.attrs['data-foco'] === 'perdidas')[0];
  hechos.length = 0;
  for (const t of ['12,', '12,5', '48.6']) perdidas?.disparar('input', { target: { value: t } });
  ok('no se cambia la coma mientras se tipea',
     hechos.map(h => h[1].perdidasPct).join(' ') === '12, 12,5 48.6', JSON.stringify(hechos.map(h => h[1].perdidasPct)));
  const conComa = panelDivision({ ...BASE, estado: { ...BASE.estado, perdidasPct: '12,5' } });
  ok('12,5 % de pérdidas da 1.750 kg MS/ha', texto(conComa).includes('1.750 kg MS/ha'));
  const conMiles = panelDivision({ ...BASE, estado: { ...BASE.estado, produccion: '3.200' } });
  ok('3.200 son tres mil doscientos', texto(conMiles).includes('1.700 kg MS/ha'));
  const claves = r.todos(x => x.tag === 'input' || x.attrs.role === 'button').map(x => x.attrs['data-foco']);
  ok('cada control se puede volver a enfocar', claves.every(Boolean) && new Set(claves).size === claves.length, claves.join());
}

console.log('\n— H-07 · un dato que falta no es cero —');
{
  const con = cambios => texto(panelDivision({ ...BASE, estado: { ...BASE.estado, ...cambios } }));
  ok('sin remanente no calcula', con({ remanente: '' }).includes('Falta cargar el remanente objetivo')
     && !con({ remanente: '' }).includes('2.720'));
  ok('sin pérdidas no calcula', con({ perdidasPct: '' }).includes('Falta cargar las pérdidas'));
  ok('con texto avisa', con({ remanente: 'abc' }).includes('El remanente tiene que ser un número'));
  ok('el cero escrito vale', con({ remanente: '0' }).includes('2.720 kg MS/ha'));
  ok('producción igual al remanente lo dice claro',
     con({ produccion: '1200' }).includes('no hay pasto para repartir'));
}

console.log('\n— H-33 · un valor borrado se pide, no se inventa —');
{
  const con = cambios => panelDivision({ ...BASE, estado: { ...BASE.estado, ...cambios } });
  const filas = r => r.todos(x => x.tag === 'tr' && x.attrs.role === 'button').length;
  for (const v of ['', '0', '1', '2,5', 'abc']) {
    const r = con({ modo: 'fijo', nParcelas: v });
    ok(`"${v}" parcelas: avisa y no muestra fila`, filas(r) === 0 && texto(r).includes('Escribí cuántas parcelas'));
  }
  ok('"6" escrito a mano sirve', filas(con({ modo: 'fijo', nParcelas: '6' })) === 1);
  for (const v of ['', '0']) {
    const r = con({ modo: 'carga', cargaKgPvHa: '500', diasObjetivo: v });
    ok(`"${v}" días: avisa y no supone 3`, filas(r) === 0 && texto(r).includes('cuántos días'));
  }
  ok('carga con texto avisa', texto(con({ modo: 'carga', cargaKgPvHa: 'abc' })).includes('La carga tiene que ser'));
}

console.log('\n— P-03 · los días salen de la época y el ternero del catálogo —');
{
  const con = (ocupacion, cambios = {}, tropas = TROPAS) => panelDivision({ ...BASE, ocupacion, tropas,
    estado: { ...BASE.estado, modo: 'carga', cargaKgPvHa: '1000', diasObjetivo: null, ...cambios } });
  const dias = r => r.todos(x => x.attrs['data-foco'] === 'dias')[0]?.attrs.value;
  const parcelas = r => r.todos(x => x.tag === 'tr' && x.attrs.role === 'button').map(x => x.attrs['aria-label'].split(' ')[0]).join();
  const VERANO = { sugerida: 3, aviso: 4 }, INVIERNO = { sugerida: 5, aviso: 7 };
  // 1.700 kg MS/ha contra 1.000 x 2,7 % x 1,19 = 32,13 por día: 52,9 días el lote entero.
  ok('en primavera-verano propone 3 días: 18 parcelas', dias(con(VERANO)) === '3' && parcelas(con(VERANO)) === '18', `${dias(con(VERANO))} días, ${parcelas(con(VERANO))}`);
  ok('en otoño-invierno propone 5 días: 11 parcelas', dias(con(INVIERNO)) === '5' && parcelas(con(INVIERNO)) === '11', `${dias(con(INVIERNO))} días, ${parcelas(con(INVIERNO))}`);
  ok('los días que escribís mandan', dias(con(INVIERNO, { diasObjetivo: '3' })) === '3' && parcelas(con(INVIERNO, { diasObjetivo: '3' })) === '18');
  const borrado = con(INVIERNO, { diasObjetivo: '' });
  ok('si los borrás, los pide y no repone los de la época', dias(borrado) === '' && texto(borrado).includes('cuántos días'));
  const sin = con({});
  ok('sin dato de la época los pide, no supone 3', dias(sin) === '' && parcelas(sin) === '' && texto(sin).includes('cuántos días'), `${dias(sin)} días`);
  // Un factor inventado para la prueba: muestra que se usa el que viene del catálogo.
  const otro = texto(con(VERANO, {}, [{ ...TROPAS[0], factorTernero: 1.5 }]));
  ok('la demanda del rodeo usa el factor de la categoría', otro.includes('4.876 kg MS/día'), otro.slice(0, 700));
  ok('y Carga objetivo también', otro.includes('que comen 1.949 kg MS por día'), otro.slice(-260));
  ok('sin factor en el catálogo sigue el 19 %', texto(con(VERANO)).includes('que comen 1.546 kg MS por día'), texto(con(VERANO)).slice(-260));
}

console.log('\n— P-08 · Carga objetivo con rodeo mixto —');
{
  const VACAS = { cabezas: 100, pesoKg: 420, consumoPctPv: 2.7, sumarTernero: true };
  const VAQUILLONAS = { cabezas: 40, pesoKg: 400, consumoPctPv: 2.9, sumarTernero: false };
  const TOROS = { cabezas: 4, pesoKg: 700, consumoPctPv: 2.2, sumarTernero: false };
  const lote = { ...SUP, haEfectiva: 48 };
  const con = (tropas, carga = '400') => panelDivision({ ...BASE, superficie: lote, tropas,
    estado: { ...BASE.estado, modo: 'carga', cargaKgPvHa: carga, diasObjetivo: '3' } });
  const nota = r => (texto(r).match(/entran [\d.]+ cabezas de [\d.]+ kg, que comen [\d.]+ kg MS por día/) ?? [''])[0];
  const parcelas = r => r.todos(x => x.tag === 'tr' && x.attrs.role === 'button').map(x => x.attrs['aria-label'].split(' ')[0]).join();
  const mixto = [VACAS, VAQUILLONAS, TOROS];
  // 1.875,1 kg MS/día sobre 60.800 kg de peso vivo: 3,084 %. 48 ha x 400 kg/ha x 3,084 % = 592.
  ok('usa el peso y el consumo medios de las tres tropas',
     nota(con(mixto)) === 'entran 45 cabezas de 422 kg, que comen 592 kg MS por día', nota(con(mixto)));
  ok('y con eso propone 46 parcelas', parcelas(con(mixto)) === '46', parcelas(con(mixto)));
  ok('no depende de cuál tropa esté primera', nota(con([TOROS, VACAS, VAQUILLONAS])) === nota(con(mixto)), nota(con([TOROS, VACAS, VAQUILLONAS])));
  // A la carga que el lote ya tiene, la demanda tiene que ser la del rodeo.
  const actual = nota(con(mixto, String(60800 / 48)));
  ok('a la carga de hoy da las cabezas y la demanda de hoy', actual === 'entran 144 cabezas de 422 kg, que comen 1.875 kg MS por día', actual);
  ok('con un rodeo parejo no cambia', nota(con([VACAS])) === 'entran 46 cabezas de 420 kg, que comen 617 kg MS por día', nota(con([VACAS])));
  ok('dos tropas iguales dan lo mismo que una', nota(con([VACAS, VACAS])) === nota(con([VACAS])), nota(con([VACAS, VACAS])));
}

console.log('\n— P-11 · descanso que pide la especie —');
{
  const renglon = r => (texto(r).match(/Descanso que pide la especie(sin dato|\d+ a \d+ días)/) ?? [])[1];
  ok('muestra el rango del catálogo', renglon(panelDivision(BASE)) === '35 a 50 días', renglon(panelDivision(BASE)));
  ok('si la especie no lo tiene, dice "sin dato"', renglon(panelDivision({ ...BASE, descanso: null })) === 'sin dato', renglon(panelDivision({ ...BASE, descanso: null })));
  const tablaDe = r => texto(r.todos(x => x.tag === 'table')[0]);
  ok('no cambia la tabla ni el veredicto', tablaDe(panelDivision(BASE)) === tablaDe(panelDivision({ ...BASE, descanso: null })));
}

console.log('\n— P-14 · de dónde salen las pérdidas —');
{
  // La fila de rotativo, como está en supabase/03-catalogo.sql.
  const fila = { metodo: 'rotativo', pct: 15, confianza: 'baja', tipo_respaldo: 'supuesto', fuente_codigo: 'B6-S05' };
  const nota = (perdidasPct, perdidas = fila) => (texto(panelDivision({ ...BASE, perdidas, estado: { ...BASE.estado, perdidasPct } }))
    .match(/Pisoteo, bosteo y rechazo\.(.*?)Oferta aprovechable/) ?? [])[1]?.trim();
  const dice = (t, real, esperado) => ok(t, real === esperado, JSON.stringify(real));
  dice('el 15 % se muestra como supuesto, con su confianza y su fuente', nota('15'), 'Viene de un supuesto del catálogo, confianza baja, fuente B6-S05.');
  dice('como lo manda la base, en texto, también', nota('15', { ...fila, pct: '15' }), 'Viene de un supuesto del catálogo, confianza baja, fuente B6-S05.');
  dice('si lo cambiás, el valor es tuyo', nota('12,5'), 'Valor cargado por vos.');
  dice('con el campo vacío no dice nada de más', nota(''), '');
  dice('un dato con respaldo no se llama supuesto', nota('15', { ...fila, tipo_respaldo: 'fuente', confianza: 'alta' }), 'Viene del catálogo, confianza alta, fuente B6-S05.');
  dice('sin fuente, lo dice', nota('15', { ...fila, fuente_codigo: null }), 'Viene de un supuesto del catálogo, confianza baja, sin fuente citada.');
  const cifras = p => texto(panelDivision({ ...BASE, perdidas: p })).split('Oferta aprovechable')[1];
  ok('no cambia ninguna cifra', cifras(fila) === cifras(undefined));
}

console.log('\n— P-15 · la tabla no promete lo que no hace —');
{
  const t = texto(panelDivision(BASE));
  ok('ya no promete dibujar la división', !t.includes('verla dibujada'));
  ok('dice qué hace tocar una fila', t.includes('Tocá una fila para elegir esa división y abrila con Diseñar en el mapa.'));
}

console.log('\n— elegir el rodeo con el lote vacío —');
const elegidos = [];
const RODEO = { elegidos: [], alElegir: x => elegidos.push(x), opciones: [
  { id: 'v', nombre: 'Vacas', texto: 'Vacas (100 cab.) · hoy en B1', sirve: true },
  { id: 'n', nombre: 'Novillos', texto: 'Novillos (0 cab.) · sin ubicar', sirve: false }] };
{
  const lista = r => r.todos(x => x.attrs['data-foco'] === 'rodeo-cuenta')[0];
  const marcada = r => lista(r).hijos.filter(o => o.attrs.selected).map(o => o.textContent).join();
  ok('con hacienda en el lote no aparece', !lista(panelDivision(BASE)));
  const r = panelDivision({ ...BASE, tropas: [], faltaRodeo: 'elegí con qué rodeo calcular', rodeo: RODEO });
  ok('vacío, lo pide sin elegir por vos', marcada(r) === 'Elegí un rodeo', marcada(r));
  ok('aclara que no lo mueve', texto(r).includes('el rodeo no se mueve de donde está'));
  ok('al que le faltan datos no se lo puede elegir', lista(r).hijos[2].attrs.disabled === 'disabled' && lista(r).hijos[2].textContent.includes('faltan cabezas o peso') && !lista(r).hijos[1].attrs.disabled);
  lista(r).disparar('change', { target: { value: 'v' } });
  lista(r).disparar('change', { target: { value: '' } });
  ok('elegir avisa cuál, y se puede dejar sin elegir', JSON.stringify(elegidos) === '[["v"],[]]', JSON.stringify(elegidos));
  const con = panelDivision({ ...BASE, rodeo: { ...RODEO, elegidos: ['v'] } });
  ok('elegido, queda marcado y aparece la tabla', marcada(con).startsWith('Vacas') && con.todos(x => x.tag === 'table').length === 1);
  const dos = panelDivision({ ...BASE, rodeo: { ...RODEO, elegidos: ['v', 'n'] } });
  ok('dos que salieron juntos figuran juntos', marcada(dos) === 'Vacas + Novillos', marcada(dos));
}

console.log('\n— Diseñar en el mapa —');
{
  const abre = cambios => {
    let pedido = null;
    const r = panelDivision({ ...BASE, ...cambios, alDisenar: a => { pedido = a.nParcelas; } });
    r.todos(x => x.attrs['data-foco'] === 'disenar')[0]?.disparar('click');
    return pedido;
  };
  const con = e => ({ estado: { ...BASE.estado, ...e } });
  ok('arranca con la fila marcada en la tabla', abre({}) === 8, abre({}));
  ok('con la que elegiste', abre(con({ nParcelas: 12 })) === 12);
  ok('con el número fijo', abre(con({ modo: 'fijo', nParcelas: '6' })) === 6);
  ok('con la que da la carga objetivo', abre(con({ modo: 'carga', cargaKgPvHa: '1000', diasObjetivo: '3' })) === 18);
  ok('se puede sin forraje y sin rodeo', abre({ tropas: [], ...con({ produccion: '' }) }) === 8);

  const { panelDiseno, resultadoDiseno, panelAnterior, listaAnteriores, listaSubdividir } = await import('../js/ui/panel-diseno.js');
  const cambios = [], movidos = [];
  const AG = [{ id: 'a', nombre: 'Tanque', adentro: true, metros: 80 }, { id: 'b', nombre: 'Molino', adentro: false, metros: 25 }];
  const DIS = { n: '6', reparto: null, rumbo: null, giro: 0, aguadaId: null, superficies: null, prefijo: 'La Loma' };
  const armar = (diseno = {}, extra = {}) => panelDiseno({ lote: { nombre: 'La Loma' }, diseno: { ...DIS, ...diseno }, n: 6,
    division: { enPedazos: [] }, error: null, rumboPropuesto: 20, sugerido: 'franjas', aguadas: AG, ocupadas: [], notas: [],
    alCambiar: x => cambios.push(x), alMover: x => movidos.push(x), alSacar: p => cambios.push(p.id), ...extra });
  const foco = (r, k) => r.todos(x => x.attrs['data-foco'] === k)[0];
  let r = armar();
  ok('usa la forma sugerida y lo dice', foco(r, 'reparto-franjas').className.includes('activa') && texto(r).includes('La app sugiere franjas'));
  ok('muestra el rumbo propuesto', texto(r).includes('20° · N-S'));
  foco(r, 'rumbo').disparar('input', { target: { value: '50' } });
  ok('arrastrar mueve sin redibujar el panel', movidos[0]?.rumbo === 50 && !cambios.length && texto(r).includes('50° · NE-SO'));
  foco(r, 'a-lo-largo').disparar('click');
  ok('a lo largo gira 90°', cambios.pop().rumbo === 110);
  foco(r, 'mas').disparar('click');
  ok('+ suma una parcela', cambios.pop().n === '7');
  r = armar({ reparto: 'abanico' });
  ok('la forma que elegís manda sobre la sugerida', foco(r, 'reparto-abanico').className.includes('activa') && !!foco(r, 'giro') && !foco(r, 'rumbo'));
  r = armar({ reparto: 'abanico', aguadaId: 'b' });
  ok('con la aguada afuera no se gira, y lo avisa', !foco(r, 'giro') && texto(r).includes('fuera del lote'));
  r = armar({}, { aguadas: [] });
  ok('sin aguada no hay abanico', foco(r, 'reparto-abanico').attrs.disabled === 'disabled' && texto(r).includes('hace falta una aguada'));
  r = armar({}, { ocupadas: [{ id: 'p1', nombre: 'Potrero 1' }] });
  foco(r, 'salida-p1')?.disparar('click');
  ok('con hacienda adentro ofrece registrar la salida', texto(r).includes('Hay hacienda en Potrero 1') && cambios.pop() === 'p1');
  ok('avisa cuáles quedan en pedazos', texto(armar({}, { division: { enPedazos: [0, 2] } })).includes('Las parcelas 1, 3 quedan en pedazos'));
  const claves = armar().todos(x => ['input', 'button', 'select'].includes(x.tag)).map(x => x.attrs['data-foco']);
  ok('cada control se puede volver a enfocar', claves.every(Boolean) && new Set(claves).size === claves.length, claves.join());

  const pie = x => { const caja = new Nodo('div'); caja.append(...resultadoDiseno({ n: 6, division: {}, haParcelas: Array(6).fill(8.134),
    cuenta: { diasOcupacion: 3.52, descanso: 17.6 }, puedeGuardar: true, ...x })); return caja; };
  ok('el pie dice cuántas, de qué tamaño y cuántos días', texto(pie()).includes('6 parcelasde 8,13 ha3,5 días de pastoreo · 18 de descanso'), texto(pie()));
  ok('sin datos dice por qué', texto(pie({ cuenta: { falta: 'no hay un rodeo en este lote' } })).includes('sin dato (no hay un rodeo en este lote)'));
  const POR = { vuelta: 21.2, filas: [{ dias: 1.8, veredicto: 'ok' }, { dias: 6.3, veredicto: 'excede' }] };
  ok('con superficies distintas dice de cuánto a cuánto', texto(pie({ haParcelas: [4, 12], cuenta: POR })).includes('de 4,00 a 12,00 hade 1,8 a 6,3 días de pastoreo · vuelta completa en 21'), texto(pie({ haParcelas: [4, 12], cuenta: POR })));
  cambios.length = 0;
  r = armar();
  ok('arranca con todas iguales, sin filas', foco(r, 'superficie-iguales').className.includes('activa') && !foco(r, 'ha-0'));
  foco(r, 'superficie-distintas').disparar('click');
  ok('Distintas abre una fila en blanco por parcela', JSON.stringify(cambios.pop()) === JSON.stringify({ superficies: Array(6).fill('') }));
  r = armar({ superficies: ['4', ''] }, { n: 2, superficies: { ha: [4, 40.48], escrito: 4, queda: 40.48, libres: 1 }, cuenta: POR });
  ok('muestra lo escrito, y en gris lo que toma la vacía', foco(r, 'ha-0').attrs.value === '4' && foco(r, 'ha-1').attrs.placeholder === '40,48');
  ok('con los días y el veredicto de cada una', texto(r).includes('1haa1,8 díasEntra'.replace('haa', 'ha')) && texto(r).includes('2ha6,3 díasSe pasa'), texto(r));
  ok('en el diseño también se elige, y solo si está vacío', !!foco(armar({}, { rodeo: RODEO }), 'rodeo-cuenta') && !foco(armar(), 'rodeo-cuenta'));
  ok('dice cuánto queda', texto(r).includes('Fijaste 4,00 ha. Quedan 40,48 para la que está en blanco.'));
  foco(r, 'ha-1').disparar('input', { target: { value: '12,' } });
  ok('escribir en una no toca las otras ni cambia la coma', JSON.stringify(cambios.pop().superficies) === '["4","12,"]');
  foco(r, 'superficie-iguales').disparar('click');
  ok('se puede volver a iguales', cambios.pop().superficies === null);
  r = armar({ superficies: ['4', '99'] }, { n: 2, division: null, error: 'sobran', superficies: { error: 'sobran' }, cuenta: null });
  ok('si no cierra, avisa y no muestra días', texto(r).includes('sobran') && !texto(r).includes('días'));
  const VIEJA = { fecha: '2026-12-10', segura: true, parcelas: [
    { id: 'a1', nombre: 'A1', superficie_ha: '12', geometria: {} }, { id: 'a2', nombre: 'A2', superficie_ha: 8.5, geometria: null }] };
  const vistas = [];
  const lista = listaAnteriores([VIEJA], a => vistas.push(a));
  ok('la lista dice cuántas, de qué tamaño, hasta cuándo y cuáles', texto(lista).includes('2 parcelasde 8,50 a 12,00 haSe usó hasta el 10/12/2026A1, A2'), texto(lista));
  foco(lista, 'anterior-a1').disparar('click');
  foco(lista, 'anterior-a1').disparar('keydown', { key: 'Enter', preventDefault() {} });
  ok('tocarla la muestra, también con el teclado', vistas.length === 2 && vistas[0] === VIEJA);
  const ant = x => panelAnterior({ lote: { nombre: 'La Loma' }, anterior: VIEJA, salidas: new Map([['a1', '2026-12-08']]), despues: null, vigentes: 6, ocupadas: [], alSacar: p => cambios.push(p.id), ...x });
  ok('muestra la última salida de cada una', texto(ant()).includes('A112,00 haÚltima salida: 08/12/2026A28,50 haSin pastoreos terminadosSin dibujo'), texto(ant()));
  ok('dice qué se archiva, y que se puede volver', texto(ant()).includes('se archivan las 6 parcelas') && texto(ant()).includes('volver a esa división'));
  ok('avisa si el descanso va a figurar de más', !texto(ant()).includes('más descansadas') && texto(ant({ despues: { hasta: '2026-12-20' } })).includes('hasta el 20/12/2026') && texto(ant({ despues: { hasta: null } })).includes('más descansadas de lo que están'));
  ok('avisa si las juntó por la hora', !texto(ant()).includes('no quedó anotado') && texto(ant({ anterior: { ...VIEJA, segura: false } })).includes('no quedó anotado'));
  r = ant({ ocupadas: [{ id: 'p9', nombre: 'La Loma 3' }] });
  foco(r, 'salida-p9').disparar('click');
  ok('con hacienda pide la salida', texto(r).includes('Para recuperarla, registrá primero la salida') && cambios.pop() === 'p9');
  const pieAnt = texto(pie({ n: 2, haParcelas: [12, 8.5], cuenta: undefined, aceptar: 'Recuperar' }));
  ok('el pie ofrece recuperar y no habla de días', pieAnt.includes('Recuperar') && !pieAnt.includes('Guardar') && !pieAnt.includes('días'), pieAnt);
  const FILAS = [{ p: { id: 'm1', nombre: 'La Loma 1', superficie_ha: 12, geometria: {} }, subparcelas: 0 },
    { p: { id: 'm2', nombre: 'La Loma 2', superficie_ha: 12, geometria: {} }, subparcelas: 4 }, { p: { id: 'm3', nombre: 'La Loma 3', superficie_ha: null, geometria: null }, subparcelas: 0 }];
  const elegidas = [], subs = listaSubdividir(FILAS, true, p => elegidas.push(p.id));
  ok('subparcelas: es opcional y dice cuáles ya tienen', texto(subs).includes('(opcional)') && texto(subs).includes('La Loma 112,00 haSin subdividir') && texto(subs).includes('La Loma 212,00 ha4 subparcelas'), texto(subs));
  foco(subs, 'subdividir-m2').disparar('click');
  ok('tocar una abre su diseño; sin dibujo no se puede', elegidas.join() === 'm2' && !foco(subs, 'subdividir-m3') && texto(subs).includes('Sin dibujo'));
  const falta = listaSubdividir(FILAS, false, () => {});
  ok('sin el cambio en la base explica qué falta', texto(falta).includes('07-subparcelas.sql') && !foco(falta, 'subdividir-m1'));
  r = armar({ superficies: ['4', ''] }, { que: 'subparcela', n: 2, superficies: { ha: [4, 8], escrito: 4, queda: 8, libres: 1 } });
  ok('el diseño habla de subparcelas', texto(r).includes('Cantidad de subparcelas') && texto(r).includes('Superficie de cada subparcela') && texto(r).includes('.1, ') && !/ parcelas/.test(texto(r)), texto(r));
  ok('el pie dice cuánto dura toda la parcela, sin hablar de descanso', texto(pie({ que: 'subparcela' })).includes('6 subparcelasde 8,13 ha3,5 días de pastoreo · toda la parcela en 21,1') && !texto(pie({ que: 'subparcela' })).includes('descanso'), texto(pie({ que: 'subparcela' })));
  ok('con superficies distintas, también', texto(pie({ que: 'subparcela', haParcelas: [4, 12], cuenta: POR })).includes('toda la parcela en 21,2'));
  ok('una división anterior avisa qué parcelas vuelven subdivididas', texto(ant({ anterior: { ...VIEJA, subparcelas: [{ parcela_madre_id: 'a1' }, { parcela_madre_id: 'a1' }] } })).includes('Vuelve con sus 2 subparcelas'));
  ok('una subdivisión anterior habla de la parcela', texto(ant({ que: 'subparcela' })).includes('Subdivisión anterior de La Loma') && texto(ant({ que: 'subparcela' })).includes('6 subparcelas que la parcela tiene hoy'), texto(ant({ que: 'subparcela' })));
  ok('el pie del diseño suma los metros de cerco', texto(pie({ cerco: 1234.4 })).includes('de 8,13 ha · 1.234 m de cerco'));

  const { listaCercos, panelCerco, resultadoCerco } = await import('../js/ui/panel-cerco.js');
  const { cercoInicial } = await import('../js/geo/cerco.js');
  const LIM = [{ id: 'a_b', nombre: 'A – B', metros: 400.2, elegido: true }, { id: 'b_c', nombre: 'B – C', metros: 380, elegido: false }];
  const pedidos = [];
  const cerco = (sub, estado = {}, extra = {}) => panelCerco({ titulo: 'Cerco de La Loma', estado: { ...cercoInicial(sub), sacados: ['b_c'], ...estado },
    limites: LIM, error: null, notas: ['una nota'], alCambiar: x => pedidos.push(x), ...extra });
  r = cerco(true);
  ok('hilo móvil: varillas cada 25, sin postes', foco(r, 'cerco-varillas').attrs.value === '25' && !foco(r, 'cerco-postes') && !foco(r, 'cerco-puntas'));
  foco(r, 'cerco-varillas').disparar('input', { target: { value: '20' } });
  ok('la distancia se cambia sin tocar la del otro tipo', JSON.stringify(pedidos.pop()) === JSON.stringify({ varillas: { movil: '20', semi: '30' } }));
  foco(r, 'cerco-tipo-semi').disparar('click');
  ok('se elige el tipo', pedidos.pop().tipo === 'semi');
  r = cerco(false);
  ok('semipermanente: propone 30 y 300 y dice de dónde salen', foco(r, 'cerco-varillas').attrs.value === '30' && foco(r, 'cerco-postes').attrs.value === '300' && texto(r).includes('Bavera'));
  ok('lista los límites con sus metros', texto(r).includes('A – B400 m') && foco(r, 'limite-a_b').attrs.checked && !foco(r, 'limite-b_c').attrs.checked);
  foco(r, 'limite-a_b').disparar('change', { target: { checked: false } });
  foco(r, 'limite-b_c').disparar('change', { target: { checked: true } });
  foco(r, 'cerco-todos').disparar('click');
  ok('se marcan y desmarcan de a uno o todos', JSON.stringify(pedidos.splice(0)) === JSON.stringify([{ sacados: ['b_c', 'a_b'] }, { sacados: [] }, { sacados: [] }]));
  ok('muestra qué corregir', texto(cerco(true, {}, { error: 'Falta algo.' })).includes('Falta algo.'));
  const pieCerco = m => { const caja = new Nodo('div'); caja.append(...resultadoCerco(m, () => {})); return texto(caja); };
  ok('el pie dice qué llevar', pieCerco({ metros: 1200, metrosHilo: 2400, varillas: 45, postes: 1, conPostes: true }).includes('2.400 mde hilo45 varillas · 1 poste · 1.200 m de cerco'), pieCerco({ metros: 1200, metrosHilo: 2400, varillas: 45, postes: 1, conPostes: true }));
  ok('con hilo móvil no habla de postes', !pieCerco({ metros: 400, metrosHilo: 400, varillas: 15, postes: 0, conPostes: false }).includes('poste'));
  ok('sin nada marcado no inventa', pieCerco(null).includes('todavía no hay cerco'));
  ok('sin empezar no habla de lo armado', !foco(cerco(true), 'cerco-quitar'));
  let quitado = 0;
  r = cerco(true, {}, { armado: { texto: 'Llevás 3 de 75 puntos marcados.', alQuitar: () => quitado++ } });
  foco(r, 'cerco-quitar').disparar('click');
  ok('empezado, dice cuánto va y se puede quitar', texto(r).includes('Llevás 3 de 75') && quitado === 1);
  const botones = m => { const caja = new Nodo('div'); let v = 0; caja.append(...resultadoCerco(m, () => {}, { texto: 'Armar en el campo', alArmar: () => v++ }).filter(Boolean));
    const b = caja.todos(x => x.tag === 'button' && x.textContent === 'Armar en el campo')[0]; b?.disparar('click'); return [!!b, v]; };
  ok('del pie se pasa a la guía en el campo', botones({ metros: 400, metrosHilo: 400, varillas: 15, postes: 0 }).join() === 'true,1');
  ok('pero no si no hay nada marcado', botones(null).join() === 'false,0');
  let abierto = null;
  const lc = listaCercos([{ id: 'L', titulo: 'La Loma', detalle: 'Entre sus 4 parcelas' }], f => { abierto = f.id; });
  foco(lc, 'cerco-L').disparar('click');
  ok('se abre desde División', abierto === 'L' && texto(lc).includes('Entre sus 4 parcelas'));
  const guardar = x => pie(x).todos(y => y.tag === 'button' && y.textContent === 'Guardar')[0].attrs.disabled;
  ok('Guardar se traba solo cuando corresponde', guardar({}) === undefined && guardar({ puedeGuardar: false }) === 'disabled');
}

console.log(`\n${n - malos}/${n} comprobaciones correctas`);
process.exit(malos ? 1 : 0);
