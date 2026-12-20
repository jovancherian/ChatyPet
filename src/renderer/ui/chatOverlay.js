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
  const cardMeta = document.getElementById('card-meta');
  const cardBody = document.getElementById('card-body');
  const cardFooter = document.getElementById('card-footer');
  const cardTime = document.getElementById('card-time');
  const cardSettingsBtn = document.getElementById('card-settings-btn');
  const cardEditBtn = document.getElementById('card-edit-btn');
  const cardRetryBtn = document.getElementById('card-retry-btn');
  const cardNextBtn = document.getElementById('card-next-btn');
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
  let isSendPending = false;
  let friendIsTyping = false;
  let initialStatusResolved = false;
  let hasPlayedStartupDisconnectAnim = false;
  let activeCard = null; // { kind: 'working'|'sent'|'incoming'|'typing'|'error'|'status', ... }
  let incomingQueue = [];
  const seenIncomingKeys = new Set();
  const deliveredSeqs = new Set();
  let connectionStatus = {
    mode: 'mock',
    state: 'offline-preview',
    peerOnline: false,
    peerName: 'Friend',
    myName: 'You',
    error: null
  };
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

  function getTotalUnreadCount() {
    const activeUnread = activeCard && activeCard.kind === 'incoming' && activeCard.unread ? 1 : 0;
    return activeUnread + incomingQueue.length;
  }

  function hasProtectedCard() {
    if (!activeCard) return false;
    if (activeCard.kind === 'error') return true;
    return activeCard.kind === 'incoming' && Boolean(activeCard.unread);
  }

  function resolvePeerLabel(explicitName) {
    if (typeof explicitName === 'string' && explicitName.trim()) {
      return explicitName.trim();
    }
    if (connectionStatus && typeof connectionStatus.peerName === 'string' && connectionStatus.peerName.trim()) {
      return connectionStatus.peerName.trim();
    }
    return 'Friend';
  }

  function updateComposePlaceholder() {
    const peerLabel = resolvePeerLabel();
    composeInput.placeholder = `Message ${peerLabel}...`;
  }

  function ackMessageIfWs(msg) {
    if (
      msg &&
      typeof msg.seq === 'number' &&
      Number.isInteger(msg.seq) &&
      msg.seq > 0 &&
      typeof petApi.ackMessage === 'function'
    ) {
      petApi.ackMessage(msg.seq);
    }
  }

  function generateClientMsgId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    return `msg-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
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

    const totalUnread = getTotalUnreadCount();
    const keepDockVisible =
      isPointerOverPet ||
      isPointerOverChrome ||
      isVoiceActive ||
      totalUnread > 0 ||
      (activeCard && (activeCard.kind === 'error' || activeCard.kind === 'status'));

    if (keepDockVisible) {
      clearTimeout(hideDockTimer);
      dock.classList.remove('hidden-idle');
    } else {
      clearTimeout(hideDockTimer);
      hideDockTimer = setTimeout(() => {
        const unreadNow = getTotalUnreadCount();
        if (
          !isPointerOverPet &&
          !isPointerOverChrome &&
          !isComposing &&
          !isVoiceActive &&
          unreadNow === 0 &&
          !(activeCard && (activeCard.kind === 'error' || activeCard.kind === 'status'))
        ) {
          dock.classList.add('hidden-idle');
        }
      }, 450);
    }

    // Thread chevron + badge visibility
    if (activeCard || totalUnread > 0) {
      threadDivider.classList.remove('hidden');
      threadToggleBtn.classList.remove('hidden');
      threadChevron.style.transform = !activeCard || activeCard.collapsed ? 'rotate(0deg)' : 'rotate(180deg)';
      if (totalUnread > 0) {
        unreadBadge.textContent = String(totalUnread);
        unreadBadge.classList.remove('hidden', 'done');
      } else if (activeCard && activeCard.kind === 'sent') {
        unreadBadge.textContent = activeCard.delivered ? '✓✓' : '✓';
        unreadBadge.classList.remove('hidden');
        unreadBadge.classList.add('done');
      } else if (activeCard && activeCard.kind === 'incoming') {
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
    updateComposePlaceholder();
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
      cardBadge.textContent = activeCard.delivered ? '✓✓' : '✓';
    } else if (activeCard.kind === 'incoming') {
      cardBadge.classList.add('incoming');
      cardBadge.textContent = '●';
    } else if (activeCard.kind === 'typing') {
      cardBadge.classList.add('typing');
    } else if (activeCard.kind === 'error') {
      cardBadge.classList.add('error');
      cardBadge.textContent = '!';
    } else if (activeCard.kind === 'status') {
      cardBadge.classList.add('warn');
      cardBadge.textContent = '⚙';
    }

    cardTitle.textContent = activeCard.title;
    if (activeCard.meta) {
      cardMeta.textContent = activeCard.meta;
      cardMeta.classList.remove('hidden');
      cardMeta.classList.toggle('warn', activeCard.kind === 'status');
    } else {
      cardMeta.textContent = '';
      cardMeta.classList.add('hidden');
      cardMeta.classList.remove('warn');
    }
    cardBody.textContent = activeCard.text || '';

    const needsSettings =
      activeCard.kind === 'status' ||
      (activeCard.kind === 'error' &&
        (connectionStatus.state === 'unconfigured' || connectionStatus.state === 'auth_error'));

    const showIncomingActions = activeCard.kind === 'incoming';
    const showErrorActions = activeCard.kind === 'error';
    const showFooter =
      showIncomingActions ||
      activeCard.kind === 'sent' ||
      showErrorActions ||
      activeCard.kind === 'status';

    if (showFooter) {
      cardFooter.classList.remove('hidden');
      cardTime.textContent = activeCard.time ? formatTime(activeCard.time) : '';
      cardReplyBtn.classList.toggle('hidden', !showIncomingActions);
      cardNextBtn.classList.toggle('hidden', !(showIncomingActions && incomingQueue.length > 0));
      if (showIncomingActions && incomingQueue.length > 0) {
        cardNextBtn.textContent = `Next (${incomingQueue.length})`;
      }
      cardRetryBtn.classList.toggle('hidden', !showErrorActions);
      cardEditBtn.classList.toggle('hidden', !showErrorActions);
      cardSettingsBtn.classList.toggle('hidden', !needsSettings);
    } else {
      cardFooter.classList.add('hidden');
      cardReplyBtn.classList.add('hidden');
      cardNextBtn.classList.add('hidden');
      cardRetryBtn.classList.add('hidden');
      cardEditBtn.classList.add('hidden');
      cardSettingsBtn.classList.add('hidden');
    }

    syncDockVisibility();
  }

  function showIncomingCard(msg, { playCelebrate = true } = {}) {
    const senderLabel = resolvePeerLabel(msg.senderName);
    activeCard = {
      kind: 'incoming',
      title: senderLabel,
      text: msg.text,
      time: msg.timestamp || Date.now(),
      seq: msg.seq,
      unread: true,
      collapsed: false
    };
    ackMessageIfWs(msg);
    if (playCelebrate) {
      stateMachine.onMessageReceived(1400);
    }
    renderCard();
  }

  function showSetupStatusCard(status) {
    const isAuthError = status.state === 'auth_error';
    activeCard = {
      kind: 'status',
      statusState: status.state,
      title: isAuthError ? 'Authentication Error' : 'Server Not Configured',
      meta: null,
      text:
        status.error ||
        (isAuthError
          ? 'Verify your auth token in Server Settings.'
          : 'Open Server Settings to set WebSocket URL and token.'),
      time: Date.now(),
      unread: false,
      collapsed: false
    };
    renderCard();
  }

  function advanceIncomingQueue() {
    if (incomingQueue.length > 0) {
      const next = incomingQueue.shift();
      showIncomingCard(next, { playCelebrate: true });
      return true;
    }
    activeCard = null;
    if (connectionStatus.state === 'unconfigured' || connectionStatus.state === 'auth_error') {
      showSetupStatusCard(connectionStatus);
    } else {
      renderCard();
    }
    return false;
  }

  function finishPendingSendVisual(outcome) {
    isSendPending = false;
    stateMachine.setFriendTyping(friendIsTyping);
    if (outcome === 'failed') {
      // Play official Row 6 'failed' animation when sending fails or server is down
      stateMachine.onFailed(1220);
    }
  }

  async function transmitMessage(raw, clientMsgId) {
    clearTimeout(sentSettleTimer);
    isSendPending = true;

    const isMockMode = connectionStatus.mode === 'mock';
    // Hold 'working' laptop animation for real network duration in WS mode (until=0), or preview timing in Mock
    stateMachine.onMessageSent(isMockMode ? 1500 : 0);

    activeCard = {
      kind: 'working',
      title: 'Sending...',
      text: raw,
      clientMsgId,
      time: Date.now(),
      unread: false,
      collapsed: false
    };
    renderCard();

    let res;
    try {
      res = await petApi.sendMessage(raw, clientMsgId);
    } catch (err) {
      res = {
        ok: false,
        clientMsgId,
        error: (err && err.message) || 'Failed to send message.',
        retryable: true
      };
    }

    if (!res || !res.ok) {
      finishPendingSendVisual('failed');
      const resolvedClientMsgId = (res && res.clientMsgId) || clientMsgId;
      activeCard = {
        kind: 'error',
        title: 'Message not sent',
        meta: (res && res.error) || 'Failed to deliver message to server.',
        text: raw,
        clientMsgId: resolvedClientMsgId,
        retryable: res && res.retryable !== undefined ? Boolean(res.retryable) : true,
        code: res && res.code ? res.code : null,
        time: Date.now(),
        unread: false,
        collapsed: false
      };
      renderCard();
      return;
    }

    const saved = res.message || {};
    const sentSeq = typeof saved.seq === 'number' ? saved.seq : null;

    if (connectionStatus.mode === 'mock' && sentSeq === null) {
      isSendPending = false;
      sentSettleTimer = setTimeout(() => {
        if (activeCard && activeCard.kind === 'working' && activeCard.clientMsgId === clientMsgId) {
          activeCard = {
            kind: 'sent',
            title: 'Sent (offline UI preview)',
            text: saved.text || raw,
            time: saved.timestamp || Date.now(),
            delivered: false,
            unread: false,
            collapsed: false
          };
          renderCard();
        }
      }, 1500);
      return;
    }

    finishPendingSendVisual('sent');
    const alreadyDelivered = Boolean(sentSeq !== null && deliveredSeqs.has(sentSeq));
    activeCard = {
      kind: 'sent',
      title: alreadyDelivered ? 'Delivered' : 'Sent',
      seq: sentSeq,
      msgId: saved.id || null,
      clientMsgId: saved.clientMsgId || clientMsgId,
      text: saved.text || raw,
      time: saved.timestamp || Date.now(),
      delivered: alreadyDelivered,
      unread: false,
      collapsed: false
    };
    renderCard();
  }

  function openCompose(prefillText) {
    isComposing = true;
    isVoiceActive = false;
    voiceBtn.classList.remove('active');
    voicePill.classList.add('hidden');
    stateMachine.setComposing(true);
    setIgnoreMouse(false);
    petApi.focusWindow();
    if (typeof prefillText === 'string') {
      composeInput.value = prefillText;
    }
    syncDockVisibility();
    updateSendButton();
    setTimeout(() => {
      composeInput.focus();
      const len = composeInput.value.length;
      if (len > 0) {
        composeInput.setSelectionRange(len, len);
      }
    }, 20);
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

    const clientMsgId = generateClientMsgId();
    composeInput.value = '';
    updateSendButton();
    closeCompose();
    petApi.sendTyping(false);

    await transmitMessage(raw, clientMsgId);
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
    if (!activeCard) {
      advanceIncomingQueue();
      return;
    }
    activeCard.collapsed = !activeCard.collapsed;
    if (!activeCard.collapsed && activeCard.kind === 'incoming') {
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
    if (activeCard && activeCard.kind === 'incoming') {
      advanceIncomingQueue();
      return;
    }
    if (incomingQueue.length > 0) {
      advanceIncomingQueue();
      return;
    }
    activeCard = null;
    renderCard();
  });

  cardReplyBtn.addEventListener('click', () => {
    if (activeCard && activeCard.kind === 'incoming') {
      activeCard.unread = false;
    }
    if (incomingQueue.length > 0) {
      advanceIncomingQueue();
    } else {
      renderCard();
    }
    openCompose();
  });

  cardNextBtn.addEventListener('click', () => {
    advanceIncomingQueue();
  });

  cardRetryBtn.addEventListener('click', async () => {
    if (!activeCard || activeCard.kind !== 'error') return;
    const draftText = activeCard.text;
    const retryClientMsgId = activeCard.clientMsgId || generateClientMsgId();
    await transmitMessage(draftText, retryClientMsgId);
  });

  cardEditBtn.addEventListener('click', () => {
    if (!activeCard || activeCard.kind !== 'error') return;
    const draftText = activeCard.text || '';
    activeCard = null;
    renderCard();
    openCompose(draftText);
  });

  cardSettingsBtn.addEventListener('click', () => {
    if (typeof petApi.openSettings === 'function') {
      petApi.openSettings();
    }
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
    if (e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCompose();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCompose();
    }
  });

  sendBtn.addEventListener('click', submitCompose);

  function applyConnectionStatus(nextStatus) {
    if (!nextStatus || typeof nextStatus !== 'object') return;
    connectionStatus = {
      ...connectionStatus,
      ...nextStatus
    };
    updateComposePlaceholder();

    if (!initialStatusResolved && nextStatus.mode === 'ws' && nextStatus.state !== 'connecting') {
      initialStatusResolved = true;
      if (
        !hasPlayedStartupDisconnectAnim &&
        (nextStatus.state === 'disconnected' ||
          nextStatus.state === 'unconfigured' ||
          nextStatus.state === 'auth_error')
      ) {
        hasPlayedStartupDisconnectAnim = true;
        stateMachine.onFailed(1220);
      }
    }

    if (nextStatus.state === 'unconfigured' || nextStatus.state === 'auth_error') {
      if (!hasProtectedCard() && (!activeCard || activeCard.kind !== 'working')) {
        showSetupStatusCard(nextStatus);
      } else {
        renderCard();
      }
      return;
    }

    if (activeCard && activeCard.kind === 'status') {
      if (nextStatus.state === 'connected' || nextStatus.mode === 'mock') {
        advanceIncomingQueue();
      } else {
        renderCard();
      }
      return;
    }

    if (activeCard && activeCard.kind === 'error' && !cardSettingsBtn.classList.contains('hidden')) {
      renderCard();
    }
  }

  // Incoming IPC listeners (from Tray / MockTransport / WsTransport)
  if (typeof petApi.onConnectionStatus === 'function') {
    petApi.onConnectionStatus(applyConnectionStatus);
  }
  if (typeof petApi.getConnectionStatus === 'function') {
    Promise.resolve(petApi.getConnectionStatus()).then(applyConnectionStatus).catch(() => {});
  }

  if (typeof petApi.onMessageDelivered === 'function') {
    petApi.onMessageDelivered((payload) => {
      if (!payload || typeof payload.seq !== 'number') return;
      deliveredSeqs.add(payload.seq);
      if (deliveredSeqs.size > 200) {
        const first = deliveredSeqs.values().next().value;
        deliveredSeqs.delete(first);
      }
      if (activeCard && activeCard.kind === 'sent' && activeCard.seq === payload.seq) {
        activeCard.delivered = true;
        activeCard.title = 'Delivered';
        renderCard();
      }
    });
  }

  petApi.onFriendTyping((payload) => {
    const isTyping = Boolean(payload && payload.isTyping);
    friendIsTyping = isTyping;
    if (!isSendPending) {
      stateMachine.setFriendTyping(isTyping);
    }
    if (isTyping) {
      if (hasProtectedCard()) {
        return;
      }
      const typingName = resolvePeerLabel(payload && payload.senderName);
      activeCard = {
        kind: 'typing',
        title: `${typingName} is typing...`,
        text: 'Drafting a reply...',
        time: Date.now(),
        unread: false,
        collapsed: false
      };
      renderCard();
    } else if (activeCard && activeCard.kind === 'typing') {
      if (incomingQueue.length > 0) {
        advanceIncomingQueue();
      } else {
        activeCard = null;
        renderCard();
      }
    }
  });

  petApi.onIncomingMessage((msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.from === 'you') {
      ackMessageIfWs(msg);
      return;
    }

    const dedupeKey = typeof msg.seq === 'number' ? `seq:${msg.seq}` : msg.id ? `id:${msg.id}` : null;
    if (dedupeKey) {
      if (seenIncomingKeys.has(dedupeKey)) {
        ackMessageIfWs(msg);
        return;
      }
      seenIncomingKeys.add(dedupeKey);
      if (seenIncomingKeys.size > 500) {
        const oldest = seenIncomingKeys.values().next().value;
        seenIncomingKeys.delete(oldest);
      }
    }

    friendIsTyping = false;
    clearTimeout(sentSettleTimer);

    if (hasProtectedCard()) {
      incomingQueue.push(msg);
      renderCard();
      return;
    }

    showIncomingCard(msg, { playCelebrate: true });
  });

  petApi.onResetState(() => {
    isComposing = false;
    isVoiceActive = false;
    isSendPending = false;
    friendIsTyping = false;
    clearTimeout(sentSettleTimer);
    incomingQueue = [];
    voiceBtn.classList.remove('active');
    voicePill.classList.add('hidden');
    activeCard = null;
    stateMachine.setComposing(false);
    renderCard();
  });

  // Initial state
  renderCard();
})();
