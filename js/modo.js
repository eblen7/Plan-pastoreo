// Dónde se guardan los datos.
//
// false: en este dispositivo. Sin usuario ni contraseña y sin Supabase. Cada
//        teléfono o computadora tiene lo suyo, y no se comparte.
// true:  en Supabase, con ingreso y sincronización entre dispositivos. Antes hay
//        que seguir docs/configurar-supabase.md y completar js/config.js.
//
// Pasar de uno a otro no lleva los datos cargados.
export const CON_SERVIDOR = false;
