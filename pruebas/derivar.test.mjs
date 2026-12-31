import { vigentes, ocupaciones, estadoParcela, parcelaDeRodeo, dias, fechaLocal, motivoMovimientoInvalido,
  parcelasEnUso, emparentadas, siSeAnula }
  from '../js/core/derivar.js';

let n = 0, malos = 0;
const comprobar = (titulo, real, esperado) => {
  n++;
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  if (!ok) { malos++; console.log('  FALLA ', titulo, '\n    obtuve  ', JSON.stringify(real), '\n    esperaba', JSON.stringify(esperado)); }
  else console.log('  ok    ', titulo);
};
const ev = (id, tipo, fecha, parcela, rodeo, extra = {}) =>
  ({ id, tipo, fecha, parcela_id: parcela, rodeo_id: rodeo, creado_en: `2026-01-01T00:00:0${id}Z`, ...extra });

console.log('\n— días —');
comprobar('mismo día', dias('2026-12-01','2026-12-01'), 0);
comprobar('cinco días', dias('2026-12-01','2026-12-06'), 5);
comprobar('cruce de mes', dias('2026-11-28','2026-12-03'), 5);
comprobar('cruce de año', dias('2026-12-30','2027-01-02'), 3);

console.log('\n— ocupación simple —');
let e = [ ev(1,'entrada','2026-12-01','P1','R1'), ev(2,'salida','2026-12-05','P1','R1') ];
comprobar('una ocupación cerrada', ocupaciones(e),
  [{parcela_id:'P1',rodeo_id:'R1',desde:'2026-12-01',hasta:'2026-12-05'}]);
comprobar('queda en descanso', estadoParcela(e,'P1','2026-12-14'),
  {estado:'en_descanso',rodeos:[],fecha_ingreso:null,dias_ocupacion:null,ultima_salida:'2026-12-05',dias_descanso:9});

console.log('\n— rodeo todavía adentro —');
e = [ ev(1,'entrada','2026-12-10','P2','R1') ];
comprobar('ocupación abierta', estadoParcela(e,'P2','2026-12-14').estado, 'en_pastoreo');
comprobar('días de ocupación', estadoParcela(e,'P2','2026-12-14').dias_ocupacion, 4);
comprobar('ubica el rodeo', parcelaDeRodeo(e,'R1'), 'P2');

console.log('\n— dos rodeos en la misma parcela —');
e = [ ev(1,'entrada','2026-12-10','P3','R1'), ev(2,'entrada','2026-12-12','P3','R2'),
      ev(3,'salida','2026-12-13','P3','R1') ];
comprobar('solo queda R2', estadoParcela(e,'P3','2026-12-14').rodeos, ['R2']);
comprobar('sigue en pastoreo', estadoParcela(e,'P3','2026-12-14').estado, 'en_pastoreo');
comprobar('cuenta desde la entrada más vieja que siga abierta',
  estadoParcela(e,'P3','2026-12-14').fecha_ingreso, '2026-12-12');

console.log('\n— un rodeo que vuelve a la misma parcela —');
e = [ ev(1,'entrada','2026-11-01','P4','R1'), ev(2,'salida','2026-11-05','P4','R1'),
      ev(3,'entrada','2026-12-01','P4','R1'), ev(4,'salida','2026-12-04','P4','R1') ];
comprobar('dos ocupaciones', ocupaciones(e).length, 2);
comprobar('toma la última salida', estadoParcela(e,'P4','2026-12-14').ultima_salida, '2026-12-04');
comprobar('descanso desde la última', estadoParcela(e,'P4','2026-12-14').dias_descanso, 10);

console.log('\n— anulación —');
e = [ ev(1,'entrada','2026-12-01','P5','R1'), ev(2,'salida','2026-12-05','P5','R1'),
      ev(3,'anulacion','2026-12-06','P5','R1',{anula_evento_id:2}) ];
comprobar('la salida anulada no cuenta', vigentes(e).length, 1);
comprobar('vuelve a estar en pastoreo', estadoParcela(e,'P5','2026-12-14').estado, 'en_pastoreo');

console.log('\n— eventos cargados fuera de orden —');
e = [ ev(3,'salida','2026-12-05','P6','R1'), ev(1,'entrada','2026-12-01','P6','R1') ];
comprobar('se ordenan por fecha', ocupaciones(e),
  [{parcela_id:'P6',rodeo_id:'R1',desde:'2026-12-01',hasta:'2026-12-05'}]);

console.log('\n— salida sin entrada previa —');
e = [ ev(1,'salida','2026-12-05','P7','R1') ];
comprobar('no inventa una ocupación', ocupaciones(e), []);
comprobar('queda sin registro', estadoParcela(e,'P7','2026-12-14').estado, 'sin_registro');

console.log('\n— parcela sin nada —');
comprobar('sin registro', estadoParcela([],'P8','2026-12-14').estado, 'sin_registro');

console.log('\n— H-14 · la fecha es la del campo, no la de Londres —');
{
  // 18 de diciembre, 22 h en Argentina: en hora universal ya es 19.
  const noche = { getFullYear: () => 2026, getMonth: () => 11, getDate: () => 18,
                  toISOString: () => '2026-12-19T01:00:00.000Z' };
  comprobar('a las 22 h sigue siendo hoy', fechaLocal(noche), '2026-12-18');
  comprobar('completa con ceros', fechaLocal(new Date(2026, 0, 5, 12)), '2026-01-05');
}

console.log('\n— H-15 · mover con una fecha imposible —');
{
  const abierto = [ ev(1,'entrada','2026-12-10','P1','R1') ];
  const motivo = (eventos, fecha, destino = 'P2') =>
    motivoMovimientoInvalido(eventos, { rodeoId: 'R1', destino, fecha, hoyISO: '2026-12-18' });
  comprobar('antes de la entrada se rechaza', /no puede salir antes/.test(motivo(abierto, '2026-12-05')), true);
  comprobar('después de hoy se rechaza', /posterior a hoy/.test(motivo(abierto, '2026-12-25')), true);
  comprobar('sin fecha se rechaza', /Falta la fecha/.test(motivo(abierto, '')), true);
  comprobar('a la misma parcela se avisa', /ya está/.test(motivo(abierto, '2026-12-12', 'P1')), true);
  comprobar('el mismo día de la entrada vale', motivo(abierto, '2026-12-10'), null);
  comprobar('hoy vale', motivo(abierto, '2026-12-18'), null);
  const cerrado = [...abierto, ev(2,'salida','2026-12-14','P1','R1')];
  comprobar('antes de la última salida se rechaza', /último movimiento/.test(motivo(cerrado, '2026-12-12')), true);
  comprobar('un rodeo sin historia entra cuando sea', motivo([], '2026-03-01'), null);
}

console.log('\n— subparcelas: dónde entra la hacienda y desde cuándo descansa —');
{
  // P se dividió primero en X1 y X2, y ahora en S1 y S2. Q nunca se subdividió.
  const ps = [{ id:'P', activa:true }, { id:'Q', activa:true, parcela_madre_id:null },
    { id:'X1', activa:false, parcela_madre_id:'P' }, { id:'X2', activa:false, parcela_madre_id:'P' },
    { id:'S1', activa:true, parcela_madre_id:'P' }, { id:'S2', activa:true, parcela_madre_id:'P' }];
  const ids = l => l.map(p => p.id).join();
  comprobar('la subdividida deja el lugar a sus subparcelas', ids(parcelasEnUso(ps)), 'Q,S1,S2');
  comprobar('salvo que le haya quedado un rodeo adentro', ids(parcelasEnUso(ps, new Set(['P']))), 'P,Q,S1,S2');
  comprobar('sin subparcelas activas vuelve a usarse entera', ids(parcelasEnUso(ps.filter(p => !p.id.startsWith('S')))), 'P,Q');
  const est = (evs, id, hoyISO = '2026-12-29') => {
    const e = estadoParcela(evs, id, hoyISO, emparentadas(ps, id));
    return [e.estado, e.ultima_salida ?? e.fecha_ingreso, !!e.heredado];
  };
  let evs = [ev(1,'entrada','2026-11-01','P','R1'), ev(2,'salida','2026-11-05','P','R1')];
  comprobar('recién hecha, descansa desde la última salida de toda la parcela', est(evs, 'S1'), ['en_descanso','2026-11-05',true]);
  evs = [...evs, ev(3,'entrada','2026-12-01','X2','R1'), ev(4,'salida','2026-12-03','X2','R1')];
  comprobar('si antes hubo otra subdivisión, vale la salida más reciente', est(evs, 'S2'), ['en_descanso','2026-12-03',true]);
  evs = [...evs, ev(5,'entrada','2026-12-10','S1','R1'), ev(6,'salida','2026-12-12','S1','R1')];
  comprobar('pastoreada, lleva su propio descanso', est(evs, 'S1'), ['en_descanso','2026-12-12',false]);
  comprobar('y no le cambia el descanso a la de al lado', est(evs, 'S2'), ['en_descanso','2026-12-03',true]);
  comprobar('la parcela entera descansa desde lo último de adentro', est(evs, 'P'), ['en_descanso','2026-12-12',true]);
  comprobar('una parcela sin subparcelas no hereda nada', est(evs, 'Q'), ['sin_registro',null,false]);
  evs = [...evs, ev(7,'entrada','2026-12-20','S2','R1')];
  comprobar('con hacienda en una, la parcela figura en pastoreo', est(evs, 'P'), ['en_pastoreo','2026-12-20',true]);
  comprobar('y la de al lado sigue en descanso', est(evs, 'S1'), ['en_descanso','2026-12-12',false]);
  comprobar('un rodeo cargado en la parcela entera ocupa a todas', est([ev(1,'entrada','2026-12-20','P','R1')], 'S1'), ['en_pastoreo','2026-12-20',true]);
  comprobar('una archivada solo cuenta lo suyo', est(evs, 'X1'), ['sin_registro',null,false]);
  const q = siSeAnula(evs.slice(0, 6), 5, '2026-12-29', emparentadas(ps, 'S1'));
  comprobar('al anular su entrada vuelve al descanso de la parcela', [q.parcela.estado, q.parcela.ultima_salida], ['en_descanso','2026-12-03']);
}

console.log(`\n${n - malos}/${n} comprobaciones correctas`);
process.exit(malos ? 1 : 0);
