# App de manejo pastoril

Planificación y seguimiento del manejo pastoril de ganado bovino. Frontend
estático sin paso de build. Hoy guarda todo en el dispositivo, sin usuario ni
servidor. Opcionalmente puede usar Supabase para compartir los datos.

## Puesta en marcha

Subir el contenido de esta carpeta a un repositorio de GitHub y activar GitHub
Pages. No hay que compilar, instalar ni configurar nada. El paso a paso está en
`docs/puesta-en-marcha.md`.

Para usar Supabase: `docs/configurar-supabase.md`, completar `js/config.js` y
poner `CON_SERVIDOR = true` en `js/modo.js`.

## Pruebas

```sh
sh pruebas/correr.sh
```

Cubren la lógica pura: derivación del estado a partir de los eventos, superficie
geodésica y lectura de coordenadas. No necesitan navegador ni base de datos.

## Documentación

- `docs/puesta-en-marcha.md` — **empezá por acá**: guía paso a paso desde cero
- `docs/arquitectura.md` — estructura, modelo de datos, sincronización, motor de
  cálculo y simbología del mapa
- `docs/decisiones.md` — qué se decidió y dónde está implementado
- `docs/configurar-supabase.md` — puesta en marcha desde cero

## Estado

- Etapa 1 **lista**: ingreso, establecimientos, lotes, parcelas, aguadas y
  callejones sobre el mapa, dibujo propio, importación de GeoJSON y KML,
  sincronización en vivo, cola de cambios sin señal, alta de rodeos y movimiento
  de rodeo entre parcelas.
- Etapa 2: motor forrajero (oferta, demanda, días de pastoreo y de descanso) y
  simulador de divisiones.
- Etapa 3: calibración, exportación y copia de seguridad.
