// Lectura de números escritos a mano.
// Motivo: "12,5" quedaba en 125 y "48.6" en 486.
import { leerNumero, leerSuperficie, problemaDelRodeo, problemaDeLaPesada } from '../js/core/lectura.js';
import { contador } from './apoyo.mjs';
const c = contador();

console.log('\n— H-02 · decimales y miles —');
c.igual('12,5 es doce y medio', leerNumero('12,5'), 12.5);
c.igual('12.5 también', leerNumero('12.5'), 12.5);
c.igual('48.6 no es 486', leerNumero('48.6'), 48.6);
c.igual('2.500 son dos mil quinientos', leerNumero('2.500'), 2500);
c.igual('1.250,5 junta miles y decimal', leerNumero('1.250,5'), 1250.5);
c.igual('0.125 es un decimal, no miles', leerNumero('0.125'), 0.125);
c.igual('a medio escribir: "12,"', leerNumero('12,'), 12);
c.igual('negativo', leerNumero('-3,5'), -3.5);
c.igual('un número ya leído pasa igual', leerNumero(8), 8);

console.log('\n— H-07 · lo que falta no es cero —');
c.igual('vacío es null', leerNumero(''), null);
c.igual('solo espacios es null', leerNumero('  '), null);
c.igual('el cero escrito sí es cero', leerNumero('0'), 0);
for (const t of ['abc', '12,5,3', '1.2,5', '1e5', '12 kg'])
  c.ok(`"${t}" no es un número`, Number.isNaN(leerNumero(t)), String(leerNumero(t)));

console.log('\n— H-16 · lo que no se puede guardar —');
c.igual('superficie 48.6', leerSuperficie('48.6').ha, 48.6);
c.igual('superficie vacía: la pone el polígono', leerSuperficie(''), { ha: null, error: null });
for (const t of ['0', '-3', 'abc']) c.ok(`superficie "${t}" avisa`, /mayor que cero/.test(leerSuperficie(t).error));
const rodeo = cambios => problemaDelRodeo({ cabezas: 100, peso: 420, ganancia: 0, ...cambios });
c.igual('un rodeo completo pasa', rodeo({}), null);
for (const [t, x] of [['sin cabezas', { cabezas: null }], ['2,5 cabezas', { cabezas: 2.5 }], ['cabezas negativas', { cabezas: -5 }]])
  c.ok(t + ' avisa', /cabezas/.test(rodeo(x)));
for (const [t, x] of [['sin peso', { peso: null }], ['peso cero', { peso: 0 }], ['peso negativo', { peso: -420 }]])
  c.ok(t + ' avisa', /peso/.test(rodeo(x)));
c.ok('ganancia que no es número avisa', /ganancia/.test(rodeo({ ganancia: NaN })));

console.log('\n— P-16 · la fecha de la pesada —');
c.igual('hoy y antes sirven', ['2026-12-19', '2026-09-20'].map(f => problemaDeLaPesada(f, '2026-12-19')), [null, null]);
c.ok('vacía la pide', ['', null, undefined].every(f => /Falta la fecha/.test(problemaDeLaPesada(f, '2026-12-19'))));
c.ok('futura avisa', /posterior a hoy/.test(problemaDeLaPesada('2026-12-20', '2026-12-19')));

c.terminar();
