(function initTrueLeadHome() {
  const header = document.querySelector('[data-site-header]');
  const menuToggle = document.querySelector('[data-menu-toggle]');
  const mobileNav = document.querySelector('[data-mobile-nav]');

  function closeMenu() {
    if (!menuToggle || !mobileNav) return;
    menuToggle.setAttribute('aria-expanded', 'false');
    mobileNav.classList.remove('is-open');
  }

  menuToggle?.addEventListener('click', () => {
    const willOpen = menuToggle.getAttribute('aria-expanded') !== 'true';
    menuToggle.setAttribute('aria-expanded', String(willOpen));
    mobileNav?.classList.toggle('is-open', willOpen);
  });

  mobileNav?.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu();
  });

  function updateHeader() {
    header?.classList.toggle('is-scrolled', window.scrollY > 10);
  }

  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });

  const demoView = document.querySelector('[data-demo-view]');
  const demoButtons = [...document.querySelectorAll('[data-demo-step]')];
  const playButton = document.querySelector('[data-demo-play]');
  if (!demoView || !demoButtons.length) return;

  const fields = {
    badge: demoView.querySelector('[data-demo-badge]'),
    time: demoView.querySelector('[data-demo-time]'),
    mark: demoView.querySelector('[data-demo-mark]'),
    title: demoView.querySelector('[data-demo-event-title]'),
    description: demoView.querySelector('[data-demo-description]'),
    id: demoView.querySelector('[data-demo-id]'),
    source: demoView.querySelector('[data-demo-source]'),
    action: demoView.querySelector('[data-demo-action]'),
    certainty: demoView.querySelector('[data-demo-certainty]')
  };

  const states = {
    intent: {
      badge: 'INTENCIÓN REGISTRADA',
      time: '10:41:52',
      mark: '01',
      title: 'La persona activó el botón hacia WhatsApp.',
      description: 'TrueLead crea el identificador TL-7MX2QK, registra la fuente y prepara el mensaje antes de abrir WhatsApp.',
      id: 'TL-7MX2QK',
      source: 'Landing / botón hero',
      action: 'Esperar un mensaje válido',
      certainty: 'Hubo una intención medible. Todavía no puede afirmarse que haya comenzado una conversación.'
    },
    chat: {
      badge: 'CONVERSACIÓN CONFIRMADA',
      time: '10:42:08',
      mark: 'TL',
      title: 'El mensaje llegó con el código correcto.',
      description: 'TrueLead une el intento TL-7MX2QK con el mensaje entrante y confirma una única conversación.',
      id: 'TL-7MX2QK',
      source: 'WhatsApp vinculado',
      action: 'Encolar Lead para Meta CAPI',
      certainty: 'Una persona envió el mensaje. Reentregas y mensajes posteriores no crean otro Lead.'
    },
    sale: {
      badge: 'COMPRA VALIDADA',
      time: '12:17:34',
      mark: '$',
      title: 'La agencia revisó y confirmó la venta.',
      description: 'La compra queda asociada a la conversación original con importe, moneda y un event_id estable.',
      id: 'TL-7MX2QK',
      source: 'Validación de comprobante',
      action: 'Encolar Purchase para Meta CAPI',
      certainty: 'Existe una venta validada. TrueLead puede devolver a Meta el evento Purchase sin duplicarlo.'
    }
  };

  const order = ['intent', 'chat', 'sale'];
  let playbackTimer = null;
  let playbackIndex = 0;

  function setText(element, value) {
    if (element) element.textContent = value;
  }

  function renderDemo(name) {
    const state = states[name];
    if (!state) return;

    demoView.classList.remove('is-intent', 'is-chat', 'is-sale');
    demoView.classList.add(`is-${name}`);
    Object.entries(fields).forEach(([key, element]) => setText(element, state[key]));

    demoButtons.forEach((button) => {
      const active = button.dataset.demoStep === name;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
  }

  function stopPlayback() {
    if (playbackTimer) window.clearTimeout(playbackTimer);
    playbackTimer = null;
    playButton?.classList.remove('is-playing');
    if (playButton) playButton.disabled = false;
  }

  function scheduleNext() {
    renderDemo(order[playbackIndex]);
    playbackIndex += 1;
    if (playbackIndex >= order.length) {
      playbackTimer = window.setTimeout(stopPlayback, 900);
      return;
    }
    playbackTimer = window.setTimeout(scheduleNext, 1350);
  }

  demoButtons.forEach((button) => button.addEventListener('click', () => {
    stopPlayback();
    renderDemo(button.dataset.demoStep);
  }));

  playButton?.addEventListener('click', () => {
    stopPlayback();
    playbackIndex = 0;
    playButton.classList.add('is-playing');
    playButton.disabled = true;
    scheduleNext();
  });

  renderDemo('chat');
})();
