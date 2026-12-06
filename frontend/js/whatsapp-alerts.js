/* Browser-only connection alerts. Never infer WhatsApp loss from a failed HTTP request. */
(function (root) {
  'use strict';
  const OFFLINE = new Set(['disconnected', 'reconnecting', 'connecting', 'qr', 'logged_out', 'error', 'failed']);
  const GRACE_MS = 10000;

  function outage(session) {
    if (!session?.id || !OFFLINE.has(session.status)) return null;
    // A never-linked QR must not generate a disconnect alert.
    if (!session.lastConnectionCheckAt && !session.number) return null;
    // Last successful check is stable throughout the outage; updatedAt is not.
    return `${session.lastConnectionCheckAt || 'legacy'}:${session.id}`;
  }

  function observe(previous, sessions, now = Date.now()) {
    const next = new Map();
    for (const session of sessions) {
      const marker = outage(session);
      if (!marker) continue;
      const old = previous.get(session.id);
      const since = old?.marker === marker ? old.since : now;
      next.set(session.id, { session, marker, since, ready: session.status === 'logged_out' || now - since >= GRACE_MS });
    }
    return next;
  }

  function create({ user, onOpen }) {
    const prefix = `tl-wa-alerts-v1:${user?.agencyId || user?.agency?.id || ''}:${user?.id || ''}:`;
    let storage;
    try { storage = root.localStorage; } catch {}
    const memory = new Map();
    function read(key) { try { return storage.getItem(prefix + key) ?? memory.get(key); } catch { return memory.get(key); } }
    function write(key, value) { memory.set(key, value); try { storage.setItem(prefix + key, value); } catch {} }
    const $ = (selector) => root.document.querySelector(selector);
    const banner = $('[data-wa-alert-banner]');
    const list = $('[data-wa-alert-list]');
    const soundButton = $('[data-wa-alert-sound]');
    const desktopButton = $('[data-wa-alert-desktop]');
    const testButton = $('[data-wa-alert-test]');
    const settingsStatus = $('[data-wa-alert-settings-status]');
    let records = new Map();
    let audio = null;
    let soundEnabled = read('sound') === '1';
    let desktopEnabled = read('desktop') === '1';
    const pending = new Set();
    let stopped = false;
    let settingsMessage = '';
    let settingsMessageUntil = 0;
    const NotificationAPI = root.Notification;
    const AudioAPI = root.AudioContext || root.webkitAudioContext;

    function updateSettings(message = '') {
      if (soundButton) {
        soundButton.textContent = soundEnabled ? 'Desactivar sonido' : 'Activar sonido';
        soundButton.setAttribute('aria-pressed', String(soundEnabled));
        soundButton.disabled = !AudioAPI;
      }
      if (desktopButton) {
        desktopButton.textContent = desktopEnabled && NotificationAPI?.permission === 'granted' ? 'Desactivar escritorio' : 'Activar escritorio';
        desktopButton.setAttribute('aria-pressed', String(desktopEnabled && NotificationAPI?.permission === 'granted'));
        desktopButton.disabled = !NotificationAPI || !root.isSecureContext;
      }
      if (message) { settingsMessage = message; settingsMessageUntil = Date.now() + 8000; }
      if (settingsStatus) settingsStatus.textContent = (Date.now() < settingsMessageUntil ? settingsMessage : '') || [
        !AudioAPI ? 'Sonido no compatible.' : soundEnabled ? (audio?.state === 'running' ? 'Sonido activo.' : 'Sonido: interactuá con el panel para habilitarlo.') : 'Sonido desactivado.',
        !NotificationAPI || !root.isSecureContext ? 'Escritorio no disponible en este navegador.' : NotificationAPI.permission === 'denied' ? 'Escritorio bloqueado: habilitá las notificaciones en los permisos del sitio.' : desktopEnabled && NotificationAPI.permission === 'granted' ? 'Escritorio activo.' : 'Escritorio desactivado.'
      ].join(' ');
    }

    async function unlockAudio() {
      if (!AudioAPI || stopped) return false;
      try {
        if (!audio || audio.state === 'closed') audio = new AudioAPI();
        // Some browsers leave resume pending until the next user gesture.
        if (audio.state !== 'running') {
          let timeout;
          try { await Promise.race([audio.resume(), new Promise(resolve => { timeout = root.setTimeout(resolve, 1000); })]); }
          finally { root.clearTimeout(timeout); }
        }
        return audio.state === 'running';
      } catch { return false; }
    }

    function play() {
      if (audio?.state !== 'running') return false;
      try {
        const start = audio.currentTime;
        [660, 880, 660].forEach((hz, index) => {
          const osc = audio.createOscillator();
          const gain = audio.createGain();
          const t = start + index * 0.22;
          osc.type = 'sine'; osc.frequency.value = hz;
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.exponentialRampToValueAtTime(0.15, t + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
          osc.connect(gain); gain.connect(audio.destination);
          osc.start(t); osc.stop(t + 0.19);
        });
        return true;
      } catch { return false; }
    }

    function openWhatsapp() { root.focus(); onOpen?.(); }
    function desktop(title, body, tag) {
      if (!NotificationAPI || NotificationAPI.permission !== 'granted' || !root.isSecureContext) return false;
      try {
        const note = new NotificationAPI(title, { body, tag, icon: '/assets/logo.png', silent: !soundEnabled || audio?.state === 'running' });
        note.onclick = () => { openWhatsapp(); note.close(); };
        return true;
      } catch { return false; }
    }
    function label(session) { return [session.client, session.label || 'WhatsApp'].filter(Boolean).join(' · '); }
    function description(session) {
      return session.status === 'logged_out' || session.status === 'qr' ? 'Necesita volver a vincularse.' : 'Conexión interrumpida. Revisá el estado en TrueLead.';
    }

    // Deduplicate each channel per outage, across tabs when Web Locks is available.
    function once(record, channel, send) {
      const key = `${channel}:${record.session.id}`;
      if (pending.has(key) || read(key) === record.marker || stopped) return;
      pending.add(key);
      const claim = () => {
        if (stopped || records.get(record.session.id)?.marker !== record.marker || !records.get(record.session.id)?.ready || read(key) === record.marker) return;
        if (send()) write(key, record.marker);
      };
      let task;
      try { task = root.navigator?.locks ? root.navigator.locks.request(prefix + key, claim) : Promise.resolve(claim()); }
      catch { task = Promise.resolve(); }
      Promise.resolve(task).catch(() => {}).finally(() => pending.delete(key));
    }

    function deliver() {
      if (stopped) return;
      for (const record of records.values()) {
        if (!record.ready) continue;
        const { session } = record;
        if (soundEnabled && audio?.state === 'running') once(record, 'heard', () => soundEnabled && play());
        if (desktopEnabled && NotificationAPI?.permission === 'granted') {
          once(record, 'shown', () => desktopEnabled && desktop('TrueLead: WhatsApp desconectado', `${label(session)}. ${description(session)}`, `tl-wa-${session.id}`));
        }
      }
    }

    let renderKey = null;
    function render() {
      if (!banner || !list) return;
      const active = [...records.values()].map(({ session }) => [session.id, label(session), description(session)]);
      const key = JSON.stringify(active);
      if (key === renderKey) return;
      renderKey = key;
      banner.classList.toggle('hidden', !active.length);
      list.replaceChildren();
      for (const [, name, detail] of active) {
        const item = root.document.createElement('li');
        item.textContent = `${name}: ${detail}`;
        list.append(item);
      }
    }

    function update(sessions) {
      if (stopped || !Array.isArray(sessions)) return;
      records = observe(records, sessions);
      render(); deliver(); updateSettings();
    }
    soundButton?.addEventListener('click', async () => {
      soundEnabled = !soundEnabled;
      write('sound', soundEnabled ? '1' : '0');
      updateSettings();
      if (soundEnabled) { await unlockAudio(); updateSettings(); deliver(); }
    });
    desktopButton?.addEventListener('click', async () => {
      if (desktopEnabled && NotificationAPI?.permission === 'granted') {
        desktopEnabled = false;
      } else {
        try { desktopEnabled = (await NotificationAPI.requestPermission()) === 'granted'; }
        catch { desktopEnabled = false; }
      }
      write('desktop', desktopEnabled ? '1' : '0');
      updateSettings(); deliver();
    });
    testButton?.addEventListener('click', async () => {
      const results = [];
      const audioReady = soundEnabled ? unlockAudio() : null;
      if (desktopEnabled) results.push(desktop('TrueLead: prueba de notificación', 'Las alertas de escritorio están habilitadas.', 'tl-wa-test') ? 'Notificación solicitada a Windows.' : 'No se pudo solicitar la notificación.');
      if (audioReady) { await audioReady; results.push(play() ? 'Sonido reproducido.' : 'No se pudo reproducir el sonido.'); }
      updateSettings(results.join(' ') || 'Activá el sonido o las alertas de escritorio antes de probar.');
    });
    $('[data-wa-alert-open]')?.addEventListener('click', openWhatsapp);
    function onGesture() {
      if (soundEnabled && audio?.state !== 'running') unlockAudio().then(() => { updateSettings(); deliver(); });
    }
    root.document.addEventListener('pointerdown', onGesture);
    root.document.addEventListener('keydown', onGesture);
    root.addEventListener('storage', (event) => {
      if (event.key === prefix + 'sound') soundEnabled = event.newValue === '1';
      if (event.key === prefix + 'desktop') desktopEnabled = event.newValue === '1';
      if (event.key?.startsWith(prefix)) updateSettings();
    });
    updateSettings();
    return { update, stop() { stopped = true; records.clear(); try { audio?.close(); } catch {} } };
  }
  root.TLWhatsappAlerts = { create, outage, observe, GRACE_MS };
})(typeof window === 'undefined' ? globalThis : window);
