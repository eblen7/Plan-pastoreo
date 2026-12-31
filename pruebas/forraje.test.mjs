// Motor de cálculo forrajero. Los valores esperados se calculan a mano acá
// abajo, no se copian de la salida del módulo: si el módulo cambia de criterio,
// la prueba tiene que fallar.
import {
  ofertaAprovechable, ofertaLote, demandaTropa, demandaRodeo, demandaDesdeCargaPv,
  demandaDesdeEV, kgMsPorEvDeCategoria, diasPastoreo, descansoLogrado,
  parcelasParaOcupacion, evaluarOcupacion, compararDivisiones, divisionFija,
  divisionPorCarga, ErrorForraje,
} from '../js/core/forraje.js';

let n = 0, malos = 0;
const cerca = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const ok = (titulo, cond, detalle = '') => {
  n++; if (cond) { console.log('  ok     ' + titulo); return; }
  malos++; console.log('  FALLA  ' + titulo + (detalle ? '\n         ' + detalle : ''));
};
const igual = (titulo, real, esp, tol = 1e-6) =>
  ok(titulo, cerca(real, esp, tol), `obtuve ${real}, esperaba ${esp}`);
const lanza = (titulo, fn) => {
  n++;
  try { fn(); malos++; console.log('  FALLA  ' + titulo + '\n         no lanzó error'); }
  catch (e) {
    if (e instanceof ErrorForraje) console.log('  ok     ' + titulo);
    else { malos++; console.log('  FALLA  ' + titulo + '\n         lanzó ' + e.constructor.name); }
  }
};

console.log('\n— oferta —');
igual('sin remanente ni pérdidas devuelve la producción entera',
  ofertaAprovechable({ produccionKgMsHa: 3200 }), 3200);
igual('descuenta el remanente',
  ofertaAprovechable({ produccionKgMsHa: 3200, remanenteKgMsHa: 1200 }), 2000);
igual('descuenta remanente y después pérdidas del 15 %',
  ofertaAprovechable({ produccionKgMsHa: 3200, remanenteKgMsHa: 1200, perdidasPct: 15 }),
  (3200 - 1200) * 0.85);
igual('un remanente mayor que la producción da cero, no negativo',
  ofertaAprovechable({ produccionKgMsHa: 800, remanenteKgMsHa: 1200 }), 0);
igual('el lote multiplica por la superficie',
  ofertaLote({ ha: 48.6, produccionKgMsHa: 3200, remanenteKgMsHa: 1200, perdidasPct: 15 }),
  48.6 * (3200 - 1200) * 0.85);
lanza('rechaza pérdidas del 100 %', () => ofertaAprovechable({ produccionKgMsHa: 3200, perdidasPct: 100 }));
lanza('rechaza producción no numérica', () => ofertaAprovechable({ produccionKgMsHa: '3200' }));

console.log('\n— demanda —');
igual('vaca de cría vacía: 420 kg al 2,2 %',
  demandaTropa({ cabezas: 1, pesoKg: 420, consumoPctPv: 2.2 }), 420 * 0.022);
igual('con ternero al pie suma el 19 %',
  demandaTropa({ cabezas: 1, pesoKg: 420, consumoPctPv: 2.7, sumarTernero: true }),
  420 * 0.027 * 1.19);
igual('sin sumarTernero el factor no se aplica',
  demandaTropa({ cabezas: 1, pesoKg: 420, consumoPctPv: 2.7 }), 420 * 0.027);
igual('280 vacas de 430 kg al 2,7 % con ternero',
  demandaTropa({ cabezas: 280, pesoKg: 430, consumoPctPv: 2.7, sumarTernero: true }),
  280 * 430 * 0.027 * 1.19, 1e-9);
igual('un rodeo mixto suma las tropas',
  demandaRodeo([
    { cabezas: 100, pesoKg: 420, consumoPctPv: 2.2 },
    { cabezas: 50,  pesoKg: 200, consumoPctPv: 2.9 },
  ]), 100 * 420 * 0.022 + 50 * 200 * 0.029);
igual('carga en kg PV/ha da lo mismo que las cabezas equivalentes',
  demandaDesdeCargaPv({ ha: 100, cargaKgPvHa: 300, consumoPctPv: 2.7 }),
  demandaTropa({ cabezas: 100, pesoKg: 300, consumoPctPv: 2.7 }));
lanza('rechaza media cabeza', () => demandaTropa({ cabezas: 2.5, pesoKg: 400, consumoPctPv: 2.2 }));
lanza('rechaza consumo del 7 % del peso vivo',
  () => demandaTropa({ cabezas: 1, pesoKg: 400, consumoPctPv: 7 }));

console.log('\n— equivalente vaca —');
lanza('se niega a convertir EV sin los kg MS por EV', () => demandaDesdeEV({ ev: 100 }));
igual('convierte cuando se los dan', demandaDesdeEV({ ev: 100, kgMsPorEv: 9.6 }), 960);
{
  // El EV es energía y el consumo es otra cosa: dos categorías dan ratios
  // distintos. La prueba fija que el módulo NO los promedie por su cuenta.
  const lactancia = kgMsPorEvDeCategoria({ pesoKg: 420, consumoPctPv: 2.7, ev: 1.4, sumarTernero: true });
  const vacia     = kgMsPorEvDeCategoria({ pesoKg: 420, consumoPctPv: 2.2, ev: 0.6 });
  igual('kg MS por EV en vaca con ternero', lactancia, 420 * 0.027 * 1.19 / 1.4, 1e-9);
  igual('kg MS por EV en vaca vacía', vacia, 420 * 0.022 / 0.6, 1e-9);
  ok('los dos ratios difieren, como corresponde a unidades distintas',
     Math.abs(lactancia - vacia) > 4, `lactancia ${lactancia.toFixed(2)}, vacía ${vacia.toFixed(2)}`);
}

console.log('\n— pastoreo —');
igual('días = oferta de la parcela sobre demanda diaria',
  diasPastoreo({ haParcela: 4.86, ofertaKgMsHa: 1700, demandaKgMsDia: 3868.5 }),
  4.86 * 1700 / 3868.5, 1e-9);
igual('el descanso son las otras parcelas',
  descansoLogrado({ nParcelas: 10, diasOcupacion: 2.5 }), 22.5);
lanza('una sola parcela no es rotación', () => descansoLogrado({ nParcelas: 1, diasOcupacion: 3 }));
igual('parcelas necesarias para 3 días de ocupación, redondeando hacia arriba',
  parcelasParaOcupacion({ haLote: 48.6, ofertaKgMsHa: 1700, demandaKgMsDia: 3868.5, diasObjetivo: 3 }),
  Math.ceil((48.6 * 1700 / 3868.5) / 3));
{
  // La que importa: el resultado nunca puede exceder el objetivo.
  const nn = parcelasParaOcupacion({ haLote: 48.6, ofertaKgMsHa: 1700, demandaKgMsDia: 3868.452, diasObjetivo: 3 });
  const dd = diasPastoreo({ haParcela: 48.6 / nn, ofertaKgMsHa: 1700, demandaKgMsDia: 3868.452 });
  ok('la división propuesta no excede los días pedidos', dd <= 3, `dio ${nn} parcelas y ${dd.toFixed(2)} días`);
}
{
  // Un caso que con Math.round fallaba: el cociente cae apenas por encima de un entero.
  const nn = parcelasParaOcupacion({ haLote: 100, ofertaKgMsHa: 2000, demandaKgMsDia: 6500, diasObjetivo: 3 });
  const dd = diasPastoreo({ haParcela: 100 / nn, ofertaKgMsHa: 2000, demandaKgMsDia: 6500 });
  ok('tampoco excede cuando el cociente queda justo arriba de un entero', dd <= 3,
     `dio ${nn} parcelas y ${dd.toFixed(3)} días`);
}
ok('nunca devuelve menos de 2 parcelas',
  parcelasParaOcupacion({ haLote: 1, ofertaKgMsHa: 1700, demandaKgMsDia: 99999, diasObjetivo: 3 }) === 2);

console.log('\n— semáforo de ocupación —');
ok('2,5 días está dentro de los 3 sugeridos', evaluarOcupacion(2.5, { sugerida: 3, aviso: 4 }) === 'ok');
ok('3,5 días queda en el límite',             evaluarOcupacion(3.5, { sugerida: 3, aviso: 4 }) === 'limite');
ok('5 días excede',                           evaluarOcupacion(5,   { sugerida: 3, aviso: 4 }) === 'excede');
ok('sin criterio cargado no inventa veredicto', evaluarOcupacion(5, {}) === 'sin_dato');

console.log('\n— el caso de ejemplo, de punta a punta —');
{
  const haLote = 48.6;
  const ofertaKgMsHa = ofertaAprovechable({ produccionKgMsHa: 3200, remanenteKgMsHa: 1200, perdidasPct: 15 });
  const demandaKgMsDia = demandaTropa({ cabezas: 280, pesoKg: 430, consumoPctPv: 2.7, sumarTernero: true });
  igual('oferta aprovechable', ofertaKgMsHa, 1700);
  igual('demanda diaria', demandaKgMsDia, 280 * 430 * 0.027 * 1.19, 1e-9);

  const tabla = compararDivisiones({ haLote, ofertaKgMsHa, demandaKgMsDia,
                                     ocupacion: { sugerida: 3, aviso: 4 } });
  ok('la tabla trae las cinco opciones', tabla.length === 5);
  for (const f of tabla) {
    igual(`${f.parcelas} parcelas: superficie`, f.haParcela, haLote / f.parcelas, 1e-9);
    igual(`${f.parcelas} parcelas: días`, f.diasOcupacion,
          (haLote / f.parcelas) * ofertaKgMsHa / demandaKgMsDia, 1e-9);
    igual(`${f.parcelas} parcelas: descanso`, f.descanso,
          (f.parcelas - 1) * f.diasOcupacion, 1e-9);
  }
  ok('los días bajan al subdividir más',
     tabla.every((f, i) => i === 0 || f.diasOcupacion < tabla[i - 1].diasOcupacion));
  ok('el descanso sube al subdividir más',
     tabla.every((f, i) => i === 0 || f.descanso > tabla[i - 1].descanso));
  const primeraQueEntra = tabla.find(f => f.veredicto === 'ok');
  ok('la primera que entra en los 3 días es la de 8 parcelas',
     primeraQueEntra && primeraQueEntra.parcelas === 8,
     'fue ' + (primeraQueEntra ? primeraQueEntra.parcelas : 'ninguna'));

  const fija = divisionFija({ haLote, nParcelas: 8, ofertaKgMsHa, demandaKgMsDia,
                              ocupacion: { sugerida: 3, aviso: 4 } });
  igual('modo N fijo coincide con la fila de la tabla', fija.diasOcupacion,
        tabla.find(f => f.parcelas === 8).diasOcupacion, 1e-12);

  const porCarga = divisionPorCarga({ haLote, cargaKgPvHa: 280 * 430 / haLote, consumoPctPv: 2.7,
                                      pesoKg: 430, sumarTernero: true, ofertaKgMsHa,
                                      diasObjetivo: 3, ocupacion: { sugerida: 3, aviso: 4 } });
  igual('modo carga reconstruye las cabezas', porCarga.cabezas, 280, 1);
  igual('modo carga reconstruye la demanda', porCarga.demandaKgMsDia, demandaKgMsDia, 1e-6);
  ok('modo carga propone una división que entra en los 3 días',
     porCarga.diasOcupacion <= 3, `propuso ${porCarga.parcelas} parcelas, ${porCarga.diasOcupacion.toFixed(2)} días`);
}

console.log(`\n${n - malos}/${n} comprobaciones correctas`);
process.exit(malos ? 1 : 0);
