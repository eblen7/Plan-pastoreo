import { CON_SERVIDOR } from '../modo.js';
import { SUPABASE_URL, SUPABASE_CLAVE, CONFIGURADO as CON_CREDENCIALES } from '../config.js';

export const CONFIGURADO = CON_SERVIDOR && CON_CREDENCIALES;

// Dónde guarda la sesión este equipo. Es el mismo nombre que la librería pone
// sola: se escribe acá para poder borrarla al salir sin señal.
export const LLAVE_SESION = CONFIGURADO
  ? `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token` : null;

export let supabase = null;

/** La librería se baja solo si la app trabaja con servidor. */
export async function conectar() {
  if (!CONFIGURADO || supabase) return;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  supabase = createClient(SUPABASE_URL, SUPABASE_CLAVE, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: LLAVE_SESION },
    realtime: { params: { eventsPerSecond: 5 } },
  });
}
