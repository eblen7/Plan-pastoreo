// Envoltorio mínimo de IndexedDB. Alcanza para lo que necesita la app y evita
// una dependencia más.

const NOMBRE = 'pastoril';
const VERSION = 2;
const ALMACENES = ['cache', 'pendientes', 'datos'];   // datos: lo cargado, cuando no hay servidor

let _db = null;   // promesa de la base abierta

function abrir() {
  return _db ??= new Promise((ok, falla) => {
    const req = indexedDB.open(NOMBRE, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const a of ALMACENES) {
        if (!db.objectStoreNames.contains(a)) db.createObjectStore(a);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { _db = null; };
      db.onversionchange = () => { db.close(); _db = null; };
      ok(db);
    };
    req.onerror = () => { _db = null; falla(req.error); };
  });
}

async function tx(almacen, modo, fn) {
  let t;
  try { t = (await abrir()).transaction(almacen, modo); }
  catch {
    // El iPhone puede cerrar la base con la app en segundo plano: se abre otra vez.
    _db = null;
    t = (await abrir()).transaction(almacen, modo);
  }
  return new Promise((ok, falla) => {
    const req = fn(t.objectStore(almacen));
    t.oncomplete = () => ok(req ? req.result : undefined);
    t.onerror = () => falla(t.error);
    t.onabort = () => falla(t.error);     // sin lugar en el dispositivo no hay error, se aborta
  });
}

export const idb = {
  leer:     (almacen, clave)        => tx(almacen, 'readonly',  s => s.get(clave)),
  escribir: (almacen, clave, valor) => tx(almacen, 'readwrite', s => s.put(valor, clave)),
  /** Varias de una vez: entran todas o ninguna. `pares` es [[clave, valor], ...]. */
  escribirVarios: (almacen, pares)  => tx(almacen, 'readwrite', s => { for (const [clave, valor] of pares) s.put(valor, clave); }),
  borrar:   (almacen, clave)        => tx(almacen, 'readwrite', s => s.delete(clave)),
  claves:   (almacen)               => tx(almacen, 'readonly',  s => s.getAllKeys()),
  todos:    (almacen)               => tx(almacen, 'readonly',  s => s.getAll()),
  limpiar:  (almacen)               => tx(almacen, 'readwrite', s => s.clear()),
};

export const hayIndexedDB = typeof indexedDB !== 'undefined';
