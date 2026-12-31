// Normalización de la dirección de Supabase.
// Motivo: pegar la URL con la ruta /rest/v1 hacía que Supabase respondiera
// "Invalid path specified in request URL" (PGRST125) al crear la cuenta,
// porque el cliente le cuelga su propia ruta y terminaba en /rest/v1/rest/v1.
import { normalizarUrl, esClaveSecreta } from '../js/config.js';

let n = 0, malos = 0;
const comprobar = (titulo, real, esperado) => {
  n++;
  const ok = real === esperado;
  if (!ok) { malos++; console.log('  FALLA ', titulo, '\n    obtuve  ', JSON.stringify(real), '\n    esperaba', JSON.stringify(esperado)); }
  else console.log('  ok    ', titulo);
};

const ESPERADO = 'https://abcdefghijk.supabase.co';

console.log('\n— formas en que se puede pegar la dirección —');
for (const entrada of [
  'https://abcdefghijk.supabase.co',
  'https://abcdefghijk.supabase.co/',
  'https://abcdefghijk.supabase.co/rest/v1',
  'https://abcdefghijk.supabase.co/rest/v1/',
  'https://abcdefghijk.supabase.co/auth/v1',
  'https://abcdefghijk.supabase.co/rest/v1/?apikey=x',
  '  https://abcdefghijk.supabase.co/rest/v1/  ',
  '"https://abcdefghijk.supabase.co/rest/v1/"',
  'abcdefghijk.supabase.co',
  'https://supabase.com/dashboard/project/abcdefghijk/settings/api',
  'https://supabase.com/dashboard/project/abcdefghijk',
]) comprobar(JSON.stringify(entrada), normalizarUrl(entrada), ESPERADO);

console.log('\n— vacíos —');
comprobar('cadena vacía', normalizarUrl(''), '');
comprobar('null', normalizarUrl(null), '');
comprobar('solo espacios', normalizarUrl('   '), '');

console.log('\n— H-41 · la clave secreta no pasa, en ninguno de sus formatos —');
// Claves de mentira: solo importa el rol que llevan adentro.
const jwt = role => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ iss: 'supabase', role })).replace(/=/g, '')}.firma`;
comprobar('sb_secret_', esClaveSecreta('sb_secret_prueba'), true);
comprobar('clave larga de service_role', esClaveSecreta(jwt('service_role')), true);
comprobar('clave larga anon', esClaveSecreta(jwt('anon')), false);
comprobar('publishable', esClaveSecreta('sb_publishable_prueba'), false);

console.log(`\n${n - malos}/${n} comprobaciones correctas`);
process.exit(malos ? 1 : 0);
