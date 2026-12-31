// GPS, brújula, aviso sonoro y pantalla encendida. Solo habla con el teléfono: qué
// hacer con cada lectura lo decide geo/guia.js.

import { leerBrujula } from '../geo/guia.js';

const SIN_PERMISO = 'La ubicación está bloqueada. En el iPhone: Ajustes > Privacidad y seguridad > Localización > Sitios web de Safari, "Al usar la app" y "Ubicación exacta" activada.';

export class Sensores {
  /**
   * @param {function} o.alUbicar    ({ punto, precision, t }, { h, v, t } | null)
   * @param {function} o.alOrientar  (grados)
   * @param {function} o.alFallar    (texto)
   */
  constructor({ alUbicar, alOrientar, alFallar }) {
    Object.assign(this, { alUbicar, alOrientar, alFallar, seguimiento: null, audio: null, pantalla: null, activos: false });
    this._girar = e => {
      const h = leerBrujula(e, screen.orientation?.angle ?? window.orientation ?? 0);
      if (h !== null) this.alOrientar(h);
    };
    // Con el teléfono bloqueado todo se corta: al volver se arranca de nuevo.
    this._volver = () => { if (this.activos && document.visibilityState === 'visible') { this._ubicar(); this._encender(); this.audio?.resume?.(); } };
  }

  /** Tiene que llamarse desde un toque: el iPhone solo pide permisos y habilita el sonido ahí. */
  async iniciar() {
    this._prepararSonido();
    let brujula = true;
    try {
      const pedir = window.DeviceOrientationEvent?.requestPermission;
      if (pedir) brujula = (await pedir.call(window.DeviceOrientationEvent)) === 'granted';
    } catch { brujula = false; }
    if (this.terminado) return { brujula, pantalla: false };      // se cerró mientras preguntaba
    this.activos = true;
    for (const e of ['deviceorientationabsolute', 'deviceorientation']) window.addEventListener(e, this._girar);
    document.addEventListener('visibilitychange', this._volver);
    this._ubicar();
    return { brujula, pantalla: await this._encender() };
  }

  parar() {
    this.activos = false;
    this.terminado = true;
    if (this.seguimiento !== null) navigator.geolocation.clearWatch(this.seguimiento);
    this.seguimiento = null;
    for (const e of ['deviceorientationabsolute', 'deviceorientation']) window.removeEventListener(e, this._girar);
    document.removeEventListener('visibilitychange', this._volver);
    this.pantalla?.release?.().catch(() => {});
    this.pantalla = null;
    this.audio?.close?.().catch(() => {});
    this.audio = null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {}
  }

  _ubicar() {
    if (!navigator.geolocation) { this.alFallar('Este dispositivo no da la ubicación.'); return; }
    if (this.seguimiento !== null) navigator.geolocation.clearWatch(this.seguimiento);
    this.seguimiento = navigator.geolocation.watchPosition(({ coords: c }) => {
      const t = Date.now();
      this.alUbicar({ punto: [c.longitude, c.latitude], precision: c.accuracy, t },
        Number.isFinite(c.heading) && Number.isFinite(c.speed) ? { h: c.heading, v: c.speed, t } : null);
    }, e => this.alFallar(e.code === 1 ? SIN_PERMISO : 'Todavía no hay señal de GPS. Ponete a cielo abierto.'),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }

  async _encender() {
    try { this.pantalla = await navigator.wakeLock.request('screen'); return true; } catch { return false; }
  }

  _prepararSonido() {
    try {
      // Sin esto, con la tecla de silencio puesta el iPhone no hace sonar el aviso.
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      this.audio ??= new (window.AudioContext || window.webkitAudioContext)();
      this.audio.resume?.();
    } catch { this.audio = null; }
  }

  /** Dos tonos y, donde el teléfono lo permite, vibración. En iPhone no se puede. */
  avisar() {
    try {
      const ahora = this.audio.currentTime;
      [[880, 0], [1320, 0.2], [880, 0.5], [1320, 0.7]].forEach(([tono, en]) => {
        const o = this.audio.createOscillator(), v = this.audio.createGain(), t = ahora + en;
        o.frequency.value = tono;
        v.gain.setValueAtTime(0.0001, t);
        v.gain.exponentialRampToValueAtTime(0.7, t + 0.02);
        v.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(v); v.connect(this.audio.destination);
        o.start(t); o.stop(t + 0.2);
      });
    } catch { /* sin sonido queda el aviso en pantalla */ }
    try { navigator.vibrate?.([150, 80, 150]); } catch {}
  }
}
