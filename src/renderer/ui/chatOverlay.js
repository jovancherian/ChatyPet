(function () {
  const { PetStateMachine } = globalThis.PetStateMachine;
  const { PetCanvasRenderer } = globalThis.PetRenderer;

  const petApi = globalThis.petApi;
  const petStage = document.getElementById('pet-stage');
  const petCanvas = document.getElementById('pet-canvas');
  const dock = document.getElementById('dock');
  const composeOpenBtn = document.getElementById('compose-open-btn');
  const voiceBtn = document.getElementById('voice-btn');
  const threadDivider = document.getElementById('thread-divider');
  const threadToggleBtn = document.getElementById('thread-toggle-btn');
  const threadChevron = document.getElementById('thread-chevron');
  const unreadBadge = document.getElementById('unread-badge');

  const composeBar = document.getElementById('compose-bar');
  const plusBtn = document.getElementById('plus-btn');
  const composeInput = document.getElementById('compose-input');
  const sendBtn = document.getElementById('send-btn');
  const quickStrip = document.getElementById('quick-strip');
  const voicePill = document.getElementById('voice-pill');

  const statusCard = document.getElementById('status-card');
  const cardBadge = document.getElementById('card-badge');
  const cardTitle = document.getElementById('card-title');
  const cardBody = document.getElementById('card-body');
  const cardFooter = document.getElementById('card-footer');
  const cardTime = document.getElementById('card-time');
  const cardReplyBtn = document.getElementById('card-reply-btn');
  const cardCollapseBtn = document.getElementById('card-collapse-btn');
  const cardCloseBtn = document.getElementById('card-close-btn');

  const stateMachine = new PetStateMachine();
  const renderer = new PetCanvasRenderer(petCanvas, stateMachine);
  renderer.start();

  // UI state
  let isPointerOverPet = false;
  let isPointerOverChrome = false;
  let isDragging = false;
  let dragStartedMotion = false;
  let activePointerId = null;
  let dragStartPos = { x: 0, y: 0 };
  let lastPointerScreenPos = { x: 0, y: 0 };
  let lastClientPos = { x: 0, y: 0 };
  let dragMovedDist = 0;
  let hideDockTimer = null;
  let sentSettleTimer = null;
  let lastIgnoreMouse = true;
  let isComposing = false;
  let isVoiceActive = false;
  let isQuickOpen = false;
  let activeCard = null; // { kind: 'working'|'sent'|'incoming'|'typing', title, text, time, unread, collapsed }
  let localTypingTimer = null;

  function formatTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function updateMouseIgnore(clientX, clientY) {
    if (isDragging || isComposing || isQuickOpen) {
      setIgnoreMouse(false);
      return;
    }

    const targets = [petCanvas, dock, statusCard, composeBar, quickStrip, voicePill];
    let hit = false;
    for (const el of targets) {
      if (!el || el.classList.contains('hidden') || el.classList.contains('hidden-idle')) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Tight hitbox around mascot silhouette + UI chrome
      const insetX = el === petCanvas ? 12 : 0;
      const insetY = el === petCanvas ? 6 : 0;
      const pad = el === petCanvas ? 0 : 2;
      if (
        clientX >= r.left + insetX - pad &&
        clientX <= r.right - insetX + pad &&
        clientY >= r.top + insetY - pad &&
        clientY <= r.bottom - insetY + pad
      ) {
        hit = true;
        break;
      }
    }
    setIgnoreMouse(!hit);
  }

  function setIgnoreMouse(ignore) {
    if (lastIgnoreMouse === ignore) return;
    lastIgnoreMouse = ignore;
    petApi.setIgnoreMouse(ignore);
  }

  function syncDockVisibility() {
    if (isComposing) {
      dock.classList.add('hidden');
      composeBar.classList.remove('hidden');
      return;
    }

    composeBar.classList.add('hidden');
    quickStrip.classList.add('hidden');
    isQuickOpen = false;
    dock.classList.remove('hidden');

    const keepDockVisible =
      isPointerOverPet ||
      isPointerOverChrome ||
      isVoiceActive ||
      (activeCard && activeCard.unread);

    if (keepDockVisible) {
      clearTimeout(hideDockTimer);
      dock.classList.remove('hidden-idle');
    } else {
      clearTimeout(hideDockTimer);
      hideDockTimer = setTimeout(() => {
        if (!isPointerOverPet && !isPointerOverChrome && !isComposing && !isVoiceActive && !(activeCard && activeCard.unread)) {
          dock.classList.add('hidden-idle');
        }
      }, 450);
    }

    // Thread chevron + badge visibility
    if (activeCard) {
      threadDivider.classList.remove('hidden');
      threadToggleBtn.classList.remove('hidden');
      threadChevron.style.transform = activeCard.collapsed ? 'rotate(0deg)' : 'rotate(180deg)';
      if (activeCard.unread) {
        unreadBadge.textContent = '1';
        unreadBadge.classList.remove('hidden', 'done');
      } else if (activeCard.kind === 'sent' || activeCard.kind === 'incoming') {
        unreadBadge.textContent = '✓';
        unreadBadge.classList.remove('hidden');
        unreadBadge.classList.add('done');
      } else {
        unreadBadge.classList.add('hidden');
      }
    } else {
      threadDivider.classList.add('hidden');
      threadToggleBtn.classList.add('hidden');
      unreadBadge.classList.add('hidden');
    }
  }

  function renderCard() {
    if (!activeCard || activeCard.collapsed) {
      statusCard.classList.add('hidden');
      syncDockVisibility();
      return;
    }

    statusCard.classList.remove('hidden');
    cardBadge.className = 'status-icon';
    cardBadge.textContent = '';

    if (activeCard.kind === 'working') {
      cardBadge.classList.add('working');
    } else if (activeCard.kind === 'sent') {
      cardBadge.classList.add('success');
      cardBadge.textContent = '✓';
    } else if (activeCard.kind === 'incoming') {
      cardBadge.classList.add('incoming');
      cardBadge.textContent = '●';
    } else if (activeCard.kind === 'typing') {
      cardBadge.classList.add('typing');
    }

    cardTitle.textContent = activeCard.title;
    cardBody.textContent = activeCard.text;

    if (activeCard.kind === 'incoming' || activeCard.kind === 'sent') {
      cardFooter.classList.remove('hidden');
      cardTime.textContent = formatTime(activeCard.time);
      cardReplyBtn.classList.toggle('hidden', activeCard.kind !== 'incoming');
    } else {
      cardFooter.classList.add('hidden');
    }

    syncDockVisibility();
  }

  function openCompose() {
    isComposing = true;
    isVoiceActive = false;
    voiceBtn.classList.remove('active');
    voicePill.classList.add('hidden');
    stateMachine.setComposing(true);
    setIgnoreMouse(false);
    petApi.focusWindow();
    syncDockVisibility();
    updateSendButton();
    setTimeout(() => composeInput.focus(), 20);
  }

  function closeCompose() {
    isComposing = false;
    isQuickOpen = false;
    stateMachine.setComposing(false);
    composeInput.blur();
    syncDockVisibility();
  }

  function updateSendButton() {
    const hasText = composeInput.value.trim().length > 0;
    sendBtn.disabled = !hasText;
    sendBtn.classList.toggle('ready', hasText);
  }

  async function submitCompose() {
    const raw = composeInput.value.trim();
    if (!raw) return;

    composeInput.value = '';
    updateSendButton();
    closeCompose();
    petApi.sendTyping(false);

    const res = await petApi.sendMessage(raw);
    if (!res || !res.ok) return;

    clearTimeout(sentSettleTimer);
    stateMachine.onMessageSent(1500);
    activeCard = {
      kind: 'working',
      title: 'Sending...',
      text: res.message.text,
      time: res.message.timestamp,
      unread: false,
      collapsed: false
    };
    renderCard();

    sentSettleTimer = setTimeout(() => {
      if (activeCard && activeCard.kind === 'working') {
        activeCard = {
          kind: 'sent',
          title: 'Sent (offline UI preview)',
          text: res.message.text,
          time: res.message.timestamp,
          unread: false,
          collapsed: false
        };
        renderCard();
      }
    }, 1500);
  }

  // Global mouse move for dynamic click-through
  window.addEventListener('mousemove', (e) => {
    lastClientPos = { x: e.clientX, y: e.clientY };
    if (isDragging) {
      setIgnoreMouse(false);
      return;
    }
    updateMouseIgnore(e.clientX, e.clientY);
  });

  window.addEventListener('mouseleave', () => {
    if (!isDragging && !isComposing) {
      setIgnoreMouse(true);
    }
  });

  function beginDragSession(e) {
    isDragging = true;
    dragStartedMotion = false;
    activePointerId = e.pointerId;
    dragMovedDist = 0;
    dragStartPos = { x: e.screenX, y: e.screenY };
    lastPointerScreenPos = { x: e.screenX, y: e.screenY };
    lastClientPos = { x: e.clientX, y: e.clientY };
    petStage.classList.add('dragging');
    try {
      petStage.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/unsupported capture environments
    }
    setIgnoreMouse(false);
    petApi.beginDrag();
  }

  function applyDragProgress(dx, moved) {
    dragMovedDist = Math.max(dragMovedDist, moved || 0);
    if (!dragStartedMotion && dragMovedDist >= 4) {
      dragStartedMotion = true;
      stateMachine.onDragStart();
    }
    if (dragStartedMotion && Math.abs(dx) > 0) {
      stateMachine.onDragMove(dx);
    }
  }

  function finishDragSession(screenX, screenY, clientX, clientY) {
    if (!isDragging) return;
    isDragging = false;
    const pointerId = activePointerId;
    activePointerId = null;
    petStage.classList.remove('dragging');
    if (pointerId !== null) {
      try {
        if (petStage.hasPointerCapture(pointerId)) {
          petStage.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore if capture was already lost
      }
    }

    const screenDist =
      typeof screenX === 'number' && typeof screenY === 'number'
        ? Math.hypot(screenX - dragStartPos.x, screenY - dragStartPos.y)
        : 0;
    const startedDrag = dragStartedMotion;
    dragStartedMotion = false;

    Promise.resolve(petApi.endDrag()).then((res) => {
      const totalMoved = Math.max(dragMovedDist, screenDist, (res && res.moved) || 0);
      if (startedDrag || totalMoved >= 4) {
        stateMachine.onDragEnd(totalMoved);
      }
      if (totalMoved < 6) {
        // Short click = pet/poke reaction!
        stateMachine.onPoke();
      }
      const cx = typeof clientX === 'number' ? clientX : lastClientPos.x;
      const cy = typeof clientY === 'number' ? clientY : lastClientPos.y;
      updateMouseIgnore(cx, cy);
    });
  }

  // Pet canvas interactions: hover, poke, smooth pointer-captured drag, right-click menu
  petStage.addEventListener('mouseenter', () => {
    isPointerOverPet = true;
    stateMachine.onHoverEnter();
    syncDockVisibility();
  });

  petStage.addEventListener('mouseleave', () => {
    if (isDragging) return;
    isPointerOverPet = false;
    stateMachine.onHoverLeave();
    syncDockVisibility();
  });

  petStage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || isDragging) return;
    e.preventDefault();
    beginDragSession(e);
  });

  petStage.addEventListener('pointermove', (e) => {
    if (!isDragging || e.pointerId !== activePointerId) return;
    lastClientPos = { x: e.clientX, y: e.clientY };
    const dx = e.screenX - lastPointerScreenPos.x;
    lastPointerScreenPos = { x: e.screenX, y: e.screenY };
    const dist = Math.hypot(e.screenX - dragStartPos.x, e.screenY - dragStartPos.y);
    applyDragProgress(dx, dist);
  });

  petStage.addEventListener('pointerup', (e) => {
    if (!isDragging || e.pointerId !== activePointerId) return;
    finishDragSession(e.screenX, e.screenY, e.clientX, e.clientY);
  });

  petStage.addEventListener('pointercancel', (e) => {
    if (!isDragging || e.pointerId !== activePointerId) return;
    finishDragSession(e.screenX, e.screenY, e.clientX, e.clientY);
  });

  petStage.addEventListener('lostpointercapture', (e) => {
    if (!isDragging || e.pointerId !== activePointerId) return;
    finishDragSession(e.screenX, e.screenY, e.clientX, e.clientY);
  });

  window.addEventListener('blur', () => {
    if (isDragging) {
      finishDragSession(lastPointerScreenPos.x, lastPointerScreenPos.y, lastClientPos.x, lastClientPos.y);
    }
  });

  if (typeof petApi.onDragStep === 'function') {
    petApi.onDragStep(({ dx, moved }) => {
      if (!isDragging) return;
      applyDragProgress(dx || 0, moved || 0);
    });
  }

  // Keep dock open while hovering UI chrome
  for (const el of [dock, statusCard, composeBar, quickStrip, voicePill]) {
    el.addEventListener('mouseenter', () => {
      isPointerOverChrome = true;
      syncDockVisibility();
    });
    el.addEventListener('mouseleave', () => {
      isPointerOverChrome = false;
      syncDockVisibility();
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      petApi.showContextMenu();
    });
  }

  petStage.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    petApi.showContextMenu();
  });

  // Dock & Compose button handlers
  composeOpenBtn.addEventListener('click', openCompose);

  voiceBtn.addEventListener('click', () => {
    isVoiceActive = !isVoiceActive;
    voiceBtn.classList.toggle('active', isVoiceActive);
    voicePill.classList.toggle('hidden', !isVoiceActive);
    syncDockVisibility();
  });

  threadToggleBtn.addEventListener('click', () => {
    if (!activeCard) return;
    activeCard.collapsed = !activeCard.collapsed;
    if (!activeCard.collapsed) {
      activeCard.unread = false;
    }
    renderCard();
  });

  cardCollapseBtn.addEventListener('click', () => {
    if (!activeCard) return;
    activeCard.collapsed = true;
    renderCard();
  });

  cardCloseBtn.addEventListener('click', () => {
    activeCard = null;
    renderCard();
  });

  cardReplyBtn.addEventListener('click', () => {
    if (activeCard) {
      activeCard.unread = false;
    }
    openCompose();
  });

  plusBtn.addEventListener('click', () => {
    isQuickOpen = !isQuickOpen;
    quickStrip.classList.toggle('hidden', !isQuickOpen);
    composeInput.focus();
  });

  quickStrip.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip-btn');
    if (!btn) return;
    const token = btn.getAttribute('data-insert') || '';
    composeInput.value += token;
    updateSendButton();
    composeInput.focus();
  });

  composeInput.addEventListener('input', () => {
    updateSendButton();
    stateMachine.onUserInputTyping();
    petApi.sendTyping(true);
    clearTimeout(localTypingTimer);
    localTypingTimer = setTimeout(() => petApi.sendTyping(false), 1200);
  });

  composeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCompose();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCompose();
    }
  });

  sendBtn.addEventListener('click', submitCompose);

  // Incoming IPC listeners (from Tray / MockTransport / future WebSocket engine)
  petApi.onFriendTyping(({ isTyping }) => {
    stateMachine.setFriendTyping(isTyping);
    if (isTyping) {
      activeCard = {
        kind: 'typing',
        title: 'Friend is typing...',
        text: 'Drafting a reply...',
        time: Date.now(),
        unread: false,
        collapsed: false
      };
      renderCard();
    } else if (activeCard && activeCard.kind === 'typing') {
      activeCard = null;
      renderCard();
    }
  });

  petApi.onIncomingMessage((msg) => {
    clearTimeout(sentSettleTimer);
    stateMachine.onMessageReceived(2200);
    activeCard = {
      kind: 'incoming',
      title: 'Friend',
      text: msg.text,
      time: msg.timestamp || Date.now(),
      unread: true,
      collapsed: false
    };
    renderCard();
  });

  petApi.onResetState(() => {
    isComposing = false;
    isVoiceActive = false;
    voiceBtn.classList.remove('active');
    voicePill.classList.add('hidden');
    activeCard = null;
    stateMachine.setComposing(false);
    renderCard();
  });

  // Initial state
  renderCard();
})();
