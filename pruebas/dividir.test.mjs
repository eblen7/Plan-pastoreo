// División de un lote en parcelas de igual superficie.
// La prueba que importa: las partes tienen que sumar el total y ser iguales
// entre sí. Todo lo demás es secundario.
import {
  area, areaFirmada, normalizar, recortar, ejeLargo, franjas, abanico,
  elegirReparto, puntoAdentro, dividirLote, origenDe, aPlano, aGrados,
  largoDentro, areaCallejonDentro, superficieForrajera,
} from '../js/geo/dividir.js';
import { hectareas } from '../js/geo/superficie.js';

let n = 0, malos = 0;
const ok = (t, c, d = '') => { n++; if (c) console.log('  ok     ' + t);
  else { malos++; console.log('  FALLA  ' + t + (d ? '\n         ' + d : '')); } };
const cercaPct = (a, b, pct) => Math.abs(a - b) <= Math.abs(b) * pct / 100;
const igualCerca = (t, real, esp, tol) => ok(t, Math.abs(real - esp) <= tol, `obtuve ${real}, esperaba ${esp}`);

const aPlanoInverso = aGrados([-65.46, -33.68]);
const CUADRADO = [[0,0],[1000,0],[1000,1000],[0,1000]];
const RECT     = [[0,0],[2000,0],[2000,500],[0,500]];
// cuadrilátero irregular, como un lote real
const IRREG    = [[0,0],[1800,120],[1700,900],[-100,760]];
// rotado 30 grados, para que el eje largo no coincida con los ejes
const rot = (p, g) => { const a = g*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
  return p.map(([x,y]) => [x*c - y*s, x*s + y*c]); };

console.log('\n— primitivas —');
ok('área de un cuadrado de 1 km', Math.abs(area(CUADRADO) - 1e6) < 1e-6);
ok('el área con signo es positiva antihorario', areaFirmada(CUADRADO) > 0);
ok('normalizar da vuelta un anillo horario', areaFirmada(normalizar([...CUADRADO].reverse())) > 0);
ok('normalizar saca el vértice de cierre', normalizar([...CUADRADO, [0,0]]).length === 4);
{
  const mitad = recortar(CUADRADO, q => 500 - q[0]);
  ok('recortar por un semiplano deja la mitad del área', Math.abs(area(mitad) - 5e5) < 1e-6,
     'dio ' + area(mitad));
}
{
  const u = ejeLargo(RECT);
  ok('el eje largo de un rectángulo 2000x500 es el horizontal',
     Math.abs(Math.abs(u[0]) - 1) < 1e-6, `dio [${u.map(v=>v.toFixed(3))}]`);
  const u2 = ejeLargo(rot(RECT, 30));
  const ang = Math.abs(Math.atan2(u2[1], u2[0]) * 180 / Math.PI) % 180;
  ok('y sigue el eje largo cuando el rectángulo está rotado 30 grados',
     Math.abs(ang - 30) < 1 || Math.abs(ang - 210) < 1, `dio ${ang.toFixed(1)} grados`);
}
ok('un punto del centro está adentro', puntoAdentro([500,500], CUADRADO));
ok('un punto de afuera está afuera', !puntoAdentro([1500,500], CUADRADO));

console.log('\n— franjas —');
for (const [nombre, poly] of [['cuadrado', CUADRADO], ['rectángulo', RECT],
                              ['irregular', IRREG], ['irregular rotado', rot(IRREG, 37)]]) {
  const p = normalizar(poly);
  for (const k of [2, 3, 5, 8, 13]) {
    const partes = franjas(p, k, ejeLargo(p));
    const areas = partes.map(area);
    const suma = areas.reduce((a,b)=>a+b, 0);
    const esperada = area(p) / k;
    ok(`${nombre}, ${k} franjas: suman el total`, cercaPct(suma, area(p), 0.001),
       `suma ${suma.toFixed(1)} contra ${area(p).toFixed(1)}`);
    ok(`${nombre}, ${k} franjas: todas iguales`,
       areas.every(a => cercaPct(a, esperada, 0.01)),
       'áreas ' + areas.map(a=>a.toFixed(0)).join(', '));
  }
}

console.log('\n— abanico —');
for (const [nombre, poly, centro] of [['cuadrado desde el centro', CUADRADO, [500,500]],
                                      ['irregular desde el centro', IRREG, [850,445]],
                                      ['cuadrado desde un punto corrido', CUADRADO, [350,600]]]) {
  const p = normalizar(poly);
  for (const k of [3, 4, 6, 9]) {
    const areas = abanico(p, k, centro).map(area);
    const suma = areas.reduce((a,b)=>a+b, 0);
    ok(`${nombre}, ${k} gajos: suman el total`, cercaPct(suma, area(p), 0.01),
       `suma ${suma.toFixed(1)} contra ${area(p).toFixed(1)}`);
    ok(`${nombre}, ${k} gajos: todos iguales`,
       areas.every(a => cercaPct(a, area(p)/k, 0.1)),
       'áreas ' + areas.map(a=>a.toFixed(0)).join(', '));
  }
}

console.log('\n— criterio de reparto —');
{
  const p = normalizar(CUADRADO);
  ok('sin aguada van franjas', elegirReparto(p, null) === 'franjas');
  ok('aguada en el centro: abanico', elegirReparto(p, [500, 500]) === 'abanico');
  ok('aguada pegada a un borde: franjas', elegirReparto(p, [980, 500]) === 'franjas');
  ok('aguada fuera del lote: franjas', elegirReparto(p, [1500, 500]) === 'franjas');
}

console.log('\n— de punta a punta, en grados —');
{
  // lote de ~48,6 ha cerca de Villa Mercedes
  const lon0 = -65.46, lat0 = -33.68;
  const dLon = 0.0105, dLat = 0.0053;
  const geo = { type: 'Polygon', coordinates: [[
    [lon0, lat0], [lon0 + dLon, lat0 + 0.0004], [lon0 + dLon - 0.0003, lat0 + dLat],
    [lon0 - 0.0002, lat0 + dLat - 0.0005], [lon0, lat0]]] };
  const haTotal = hectareas(geo);
  ok('el lote de prueba ronda las 48-60 ha', haTotal > 40 && haTotal < 70, haTotal.toFixed(2) + ' ha');

  const r = dividirLote(geo, 8);
  ok('devuelve 8 parcelas', r.parcelas.length === 8, 'devolvió ' + r.parcelas.length);
  ok('sin aguada elige franjas', r.reparto === 'franjas');
  const has = r.parcelas.map(hectareas);
  const suma = has.reduce((a,b)=>a+b, 0);
  ok('las hectáreas geodésicas suman el total', cercaPct(suma, haTotal, 0.05),
     `suma ${suma.toFixed(3)} contra ${haTotal.toFixed(3)}`);
  ok('todas las parcelas miden lo mismo', has.every(h => cercaPct(h, haTotal/8, 0.2)),
     has.map(h=>h.toFixed(2)).join(', '));
  ok('cada parcela cierra el anillo', r.parcelas.every(q => {
    const a = q.coordinates[0]; const [p0, pn] = [a[0], a[a.length-1]];
    return p0[0] === pn[0] && p0[1] === pn[1];
  }));

  const centro = origenDe(geo.coordinates[0]);
  const rAb = dividirLote(geo, 6, { aguada: centro });
  ok('con la aguada en el centro elige abanico', rAb.reparto === 'abanico', 'eligió ' + rAb.reparto);
  const hasAb = rAb.parcelas.map(hectareas);
  ok('los gajos también suman el total',
     cercaPct(hasAb.reduce((a,b)=>a+b,0), haTotal, 0.1));
  ok('y también miden lo mismo entre sí',
     hasAb.every(h => cercaPct(h, haTotal/6, 0.5)), hasAb.map(h=>h.toFixed(2)).join(', '));
}

console.log('\n— el callejón: adentro, afuera o cruzando —');
{
  const C = normalizar(CUADRADO);                    // 1000 x 1000 m
  igualCerca('un eje enteramente adentro mide su propio largo',
    largoDentro([200,500],[800,500], C), 600, 1e-6);
  igualCerca('un eje enteramente afuera no mide nada',
    largoDentro([200,1500],[800,1500], C), 0, 1e-9);
  igualCerca('un eje que entra por un lado mide solo el tramo de adentro',
    largoDentro([-400,500],[600,500], C), 600, 1e-6);
  igualCerca('un eje que lo cruza de lado a lado mide el ancho del lote',
    largoDentro([-500,500],[1500,500], C), 1000, 1e-6);
  igualCerca('un eje que entra y sale dos veces suma los dos tramos',
    largoDentro([-100,500],[1100,500], C), 1000, 1e-6);
  igualCerca('callejón de 6 m cruzando el cuadrado: 6000 m2',
    areaCallejonDentro([[-200,500],[1200,500]], C, 6), 6000, 1e-6);
  igualCerca('un callejón quebrado suma sus tramos',
    areaCallejonDentro([[200,200],[200,800],[800,800]], C, 6), (600+600)*6, 1e-6);
}

console.log('\n— superficie forrajera descontando el callejón —');
{
  const lon0 = -65.46, lat0 = -33.68;
  const geo = { type: 'Polygon', coordinates: [[
    [lon0, lat0], [lon0+0.0105, lat0+0.0004], [lon0+0.0102, lat0+0.0053],
    [lon0-0.0002, lat0+0.0048], [lon0, lat0]]] };
  const ha = hectareas(geo);

  const sin = superficieForrajera(geo, null, hectareas);
  ok('sin callejón no descuenta nada', sin.haForraje === sin.haLote && sin.tramo === 'sin_callejon');

  const afuera = superficieForrajera(geo,
    { eje: [[lon0-0.004, lat0-0.002], [lon0+0.012, lat0-0.002]], anchoM: 6 }, hectareas);
  ok('un callejón que pasa por fuera no descuenta', afuera.haCallejon === 0 && afuera.tramo === 'afuera',
     `descontó ${afuera.haCallejon} ha, tramo ${afuera.tramo}`);

  const adentro = superficieForrajera(geo,
    { eje: [[lon0+0.001, lat0+0.0025], [lon0+0.009, lat0+0.0025]], anchoM: 6 }, hectareas);
  ok('un callejón enteramente adentro descuenta y se marca como tal',
     adentro.haCallejon > 0 && adentro.tramo === 'adentro',
     `descontó ${adentro.haCallejon.toFixed(3)} ha, tramo ${adentro.tramo}`);
  ok('lo descontado sale de la superficie forrajera',
     Math.abs((adentro.haLote - adentro.haCallejon) - adentro.haForraje) < 1e-9);

  const parcial = superficieForrajera(geo,
    { eje: [[lon0-0.005, lat0+0.0025], [lon0+0.004, lat0+0.0025]], anchoM: 6 }, hectareas);
  ok('un callejón que entra a medias se marca parcial', parcial.tramo === 'parcial',
     'tramo ' + parcial.tramo);
  ok('y descuenta menos que uno que lo cruza entero',
     parcial.haCallejon < adentro.haCallejon,
     `parcial ${parcial.haCallejon.toFixed(3)} contra entero ${adentro.haCallejon.toFixed(3)}`);

  // un callejón de 6 m por 800 m son 0,48 ha: el orden de magnitud tiene que dar
  ok('el descuento tiene el orden de magnitud correcto',
     adentro.haCallejon > 0.3 && adentro.haCallejon < 0.7,
     adentro.haCallejon.toFixed(3) + ' ha');
  ok('el lote sigue midiendo lo mismo', Math.abs(adentro.haLote - ha) < 1e-9);
}

console.log('\n— incluir o no el callejón en la cuenta —');
{
  const lon0 = -65.46, lat0 = -33.68;
  const geo = { type: 'Polygon', coordinates: [[
    [lon0, lat0], [lon0+0.0105, lat0+0.0004], [lon0+0.0102, lat0+0.0053],
    [lon0-0.0002, lat0+0.0048], [lon0, lat0]]] };
  const call = { eje: [[lon0+0.001, lat0+0.0025], [lon0+0.009, lat0+0.0025]], anchoM: 6 };

  const con = superficieForrajera(geo, call, hectareas, { descontar: true });
  const sin = superficieForrajera(geo, call, hectareas, { descontar: false });

  ok('descontando, la superficie efectiva es la de forraje',
     Math.abs(con.haEfectiva - con.haForraje) < 1e-12 && con.descontado === true);
  ok('sin descontar, la efectiva es la del lote entero',
     Math.abs(sin.haEfectiva - sin.haLote) < 1e-12 && sin.descontado === false);
  ok('las dos miden el mismo callejón, lo que cambia es si se usa',
     Math.abs(con.haCallejon - sin.haCallejon) < 1e-12 && con.haCallejon > 0);
  ok('descontar es el comportamiento por omisión',
     Math.abs(superficieForrajera(geo, call, hectareas).haEfectiva - con.haEfectiva) < 1e-12);
  ok('sin callejón, descontar no cambia nada',
     superficieForrajera(geo, null, hectareas, { descontar: true }).haEfectiva ===
     superficieForrajera(geo, null, hectareas, { descontar: false }).haEfectiva);
  // lo que importa agronómicamente: la diferencia se traslada a los días
  const dif = sin.haEfectiva - con.haEfectiva;
  ok('la diferencia entre las dos opciones es el callejón de adentro',
     Math.abs(dif - con.haCallejon) < 1e-12, `diferencia ${dif.toFixed(4)} ha`);
}

console.log('\n— errores —');
for (const [t, fn] of [
  ['rechaza 1 parcela', () => dividirLote({type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,0]]]}, 1)],
  ['rechaza un polígono inválido', () => dividirLote({type:'Polygon',coordinates:[[[0,0],[1,1]]]}, 4)],
]) { n++; try { fn(); malos++; console.log('  FALLA  ' + t + '\n         no lanzó'); }
     catch { console.log('  ok     ' + t); } }

console.log('\n— H-22 · abanico con la aguada corrida: no se pierde superficie —');
{
  const suma = partes => partes.reduce((t, q) => t + area(q), 0);
  for (const centro of [[200, 250], [100, 100], [1500, 400]]) for (const cant of [2, 3, 4]) {
    const g = abanico(RECT, cant, centro);
    ok(`${cant} parcelas con aguada en ${centro}: suman el lote y son iguales`,
       g.length === cant && cercaPct(suma(g), area(RECT), 0.01) && g.every(q => cercaPct(area(q), area(RECT) / cant, 0.01)),
       g.map(q => (area(q) / 1e4).toFixed(2)).join(' '));
  }
}

console.log('\n— H-30 · un dibujo que no sirve se avisa, no se calcula —');
{
  const lote = p => ({ type: 'Polygon', coordinates: [[...p, p[0]].map(aPlanoInverso)] });
  const avisa = (t, fn, patron) => { let m = ''; try { fn(); } catch (e) { m = e.message; } ok(t, patron.test(m), m || 'no avisó'); };
  const MONIO = lote([[0,0],[800,600],[800,0],[0,600]]);
  avisa('contorno cruzado, al dividir', () => dividirLote(MONIO, 4), /se cruza/);
  avisa('contorno cruzado, al medir', () => superficieForrajera(MONIO, null, hectareas), /se cruza/);
  avisa('puntos alineados', () => dividirLote(lote([[0,0],[400,0],[800,0]]), 4), /no encierra superficie/);
  avisa('varias partes', () => superficieForrajera({ type: 'MultiPolygon', coordinates: [MONIO.coordinates] }, null, hectareas), /varias partes/);
  avisa('sin contorno', () => superficieForrajera(null, null, hectareas), /no tiene el contorno/);
  const BIEN = lote([[0,0],[800,0],[800,600],[0,600]]);
  avisa('abanico sin aguada', () => dividirLote(BIEN, 4, { reparto: 'abanico' }), /hace falta una aguada/);
  const eje = [[0,300],[800,300]].map(aPlanoInverso);
  for (const anchoM of [-6, 0, NaN])
    avisa(`callejón de ${anchoM} m de ancho`, () => superficieForrajera(BIEN, { eje, anchoM }, hectareas), /ancho del callejón/);
  // Un lote en U tiene entrantes pero no se cruza: tiene que seguir andando.
  ok('un lote en U no se confunde con uno cruzado',
     dividirLote(lote([[0,0],[900,0],[900,600],[600,600],[600,200],[300,200],[300,600],[0,600]]), 4).parcelas.length === 4);
}

console.log('\n— P-04 · descuenta todos los callejones que cruzan el lote —');
{
  const geo = { type: 'Polygon', coordinates: [[[0,0],[800,0],[800,600],[0,600],[0,0]].map(aPlanoInverso)] };
  const linea = (pts, propio) => ({ eje: pts.map(aPlanoInverso), anchoM: 6, propio });
  const medir = (c, op) => superficieForrajera(geo, c, hectareas, op);
  const general = linea([[-100,300],[900,300]], false), propio = linea([[400,0],[400,600]], true);
  igualCerca('el de todo el campo que cruza: 800 m x 6 m', medir([general]).haCallejon, 0.48, 0.001);
  igualCerca('dos callejones se suman: 0,48 + 0,36', medir([general, propio]).haCallejon, 0.84, 0.001);
  igualCerca('y salen del forraje', medir([general, propio]).haForraje, medir(null).haLote - 0.84, 0.001);
  const lejos = medir([linea([[-100,900],[900,900]], false)]);
  ok('el de todo el campo que no toca el lote no cuenta', lejos.haCallejon === 0 && lejos.tramo === 'sin_callejon', lejos.tramo);
  ok('el propio dibujado por fuera se avisa', medir([linea([[-100,900],[900,900]], true)]).tramo === 'afuera');
  const largo = medir([linea([[-60000,300],[60000,300]], false)]);
  ok('uno muy largo que cruza no dice que corre por fuera', largo.tramo === 'parcial' && largo.haCallejon > 0.47, `${largo.tramo}, ${largo.haCallejon} ha`);
  ok('sin descontar, la cuenta va sobre el lote entero',
     medir([general, propio], { descontar: false }).haEfectiva === medir(null).haLote);
}

console.log('\n— P-23 · callejón sobre el alambrado: cada lado descuenta su mitad —');
{
  const lote = p => ({ type: 'Polygon', coordinates: [[...p, p[0]].map(aPlanoInverso)] });
  const descuenta = (p, pts) => superficieForrajera(lote(p), { eje: pts.map(aPlanoInverso), anchoM: 6, propio: false }, hectareas);
  const L = [[0,0],[800,0],[800,600],[0,600]], VECINO = L.map(([x, y]) => [x + 800, y]);
  for (const [lado, i, ha] of [['sur', 0, 0.24], ['este', 1, 0.18], ['norte', 2, 0.24], ['oeste', 3, 0.18]])
    igualCerca(`sobre el alambrado ${lado}: la mitad`, descuenta(L, [L[i], L[(i + 1) % 4]]).haCallejon, ha, 0.001);
  const medio = [[800,0],[800,600]];
  igualCerca('entre dos lotes, las dos mitades suman el callejón entero',
    descuenta(L, medio).haCallejon + descuenta(VECINO, medio).haCallejon, 0.36, 0.001);
  // Alambrados en diagonal: 1.804 m y 786 m de largo, la mitad de 6 m de ancho.
  for (const i of [0, 1, 2, 3]) {
    const [a, b] = [IRREG[i], IRREG[(i + 1) % 4]];
    igualCerca(`lote irregular, lado ${i + 1}: la mitad`, descuenta(IRREG, [a, b]).haCallejon,
      Math.hypot(b[0] - a[0], b[1] - a[1]) * 3 / 1e4, 0.002);
  }
  igualCerca('por adentro sigue descontando entero', descuenta(L, [[0,300],[800,300]]).haCallejon, 0.48, 0.001);
  igualCerca('a 10 m del alambrado, por adentro, también', descuenta(L, [[0,10],[800,10]]).haCallejon, 0.48, 0.001);
  ok('a 10 m por afuera no descuenta nada', descuenta(L, [[0,-10],[800,-10]]).haCallejon === 0);
  ok('sobre el alambrado se marca como parcial', descuenta(L, [L[2], L[3]]).tramo === 'parcial');
}

console.log(`\n${n - malos}/${n} comprobaciones correctas`);
process.exit(malos ? 1 : 0);
