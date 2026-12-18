(function () {
  const settingsApi = globalThis.settingsApi;

  const form = document.getElementById('settings-form');
  const profileBadge = document.getElementById('profile-badge');
  const encryptionWarn = document.getElementById('encryption-warn');
  const formErrorBanner = document.getElementById('form-error-banner');

  const modeWs = document.getElementById('mode-ws');
  const modeMock = document.getElementById('mode-mock');
  const serverUrlInput = document.getElementById('server-url');
  const serverUrlError = document.getElementById('server-url-error');

  const authTokenInput = document.getElementById('auth-token');
  const authTokenError = document.getElementById('auth-token-error');
  const toggleTokenBtn = document.getElementById('toggle-token-btn');
  const clearTokenRow = document.getElementById('clear-token-row');
  const clearTokenCheck = document.getElementById('clear-token');

  const myDisplayNameInput = document.getElementById('my-display-name');
  const peerDisplayNameInput = document.getElementById('peer-display-name');

  const cancelBtn = document.getElementById('cancel-btn');
  const saveBtn = document.getElementById('save-btn');

  let loadedSettings = {
    mode: 'ws',
    serverUrl: '',
    hasToken: false,
    tokenLast4: '',
    myDisplayName: '',
    peerDisplayName: '',
    profileName: 'default',
    encryptionAvailable: true
  };
  let isSaving = false;
  const dirtyFields = new Set();

  function getSelectedMode() {
    return modeMock.checked ? 'mock' : 'ws';
  }

  function showBannerError(message) {
    if (!message) {
      formErrorBanner.textContent = '';
      formErrorBanner.classList.add('hidden');
      return;
    }
    formErrorBanner.textContent = message;
    formErrorBanner.classList.remove('hidden');
  }

  function setFieldError(input, errorEl, message) {
    const baseDescribedBy = (input.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorEl.id);

    if (message) {
      errorEl.textContent = message;
      errorEl.classList.remove('hidden');
      input.setAttribute('aria-invalid', 'true');
      input.setCustomValidity(message);
      baseDescribedBy.push(errorEl.id);
      input.setAttribute('aria-describedby', baseDescribedBy.join(' '));
    } else {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
      input.setAttribute('aria-invalid', 'false');
      input.setCustomValidity('');
      if (baseDescribedBy.length > 0) {
        input.setAttribute('aria-describedby', baseDescribedBy.join(' '));
      } else {
        input.removeAttribute('aria-describedby');
      }
    }
  }

  function validateUrlValue(rawValue, isWsMode) {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      return isWsMode ? 'Server URL is required in WebSocket mode.' : '';
    }
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return 'Enter a valid URL (e.g. wss://host.tailnet.ts.net/ws).';
    }
    if (parsed.protocol === 'wss:') {
      return '';
    }
    if (parsed.protocol === 'ws:') {
      const host = parsed.hostname.toLowerCase();
      const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
      if (!isLoopback) {
        return 'Plain ws:// is only allowed for 127.0.0.1 or localhost. Use wss:// over Tailscale.';
      }
      return '';
    }
    return 'URL must start with wss:// (or ws://127.0.0.1 for local dev).';
  }

  function validateTokenValue(isWsMode) {
    if (!isWsMode) return '';
    const entered = authTokenInput.value.trim();
    const clearing = clearTokenCheck.checked;
    const keepsSaved = loadedSettings.hasToken && !clearing;
    if (!entered && !keepsSaved) {
      return 'Authentication token is required in WebSocket mode.';
    }
    return '';
  }

  function syncTokenPlaceholder() {
    if (loadedSettings.hasToken && !clearTokenCheck.checked) {
      const suffix = loadedSettings.tokenLast4 || '••••';
      authTokenInput.placeholder = `Saved (••••${suffix}) — leave blank to keep`;
    } else {
      authTokenInput.placeholder = 'Paste bearer token';
    }
  }

  function syncModeConstraints() {
    const isWs = getSelectedMode() === 'ws';
    serverUrlInput.required = isWs;
    authTokenInput.required = isWs && !(loadedSettings.hasToken && !clearTokenCheck.checked);
    if (!isWs) {
      setFieldError(serverUrlInput, serverUrlError, validateUrlValue(serverUrlInput.value, false));
      setFieldError(authTokenInput, authTokenError, '');
    }
  }

  function validateAllFields() {
    const isWs = getSelectedMode() === 'ws';
    const urlErr = validateUrlValue(serverUrlInput.value, isWs);
    const tokenErr = validateTokenValue(isWs);

    setFieldError(serverUrlInput, serverUrlError, urlErr);
    setFieldError(authTokenInput, authTokenError, tokenErr);

    if (urlErr) return serverUrlInput;
    if (tokenErr) return authTokenInput;
    return null;
  }

  function applySettingsToForm(cfg) {
    loadedSettings = {
      ...loadedSettings,
      ...(cfg || {})
    };

    profileBadge.textContent = `Profile: ${loadedSettings.profileName || 'default'}`;
    encryptionWarn.classList.toggle('hidden', loadedSettings.encryptionAvailable !== false);

    if (!dirtyFields.has('mode')) {
      if (loadedSettings.mode === 'mock') {
        modeMock.checked = true;
      } else {
        modeWs.checked = true;
      }
    }

    if (!dirtyFields.has('serverUrl')) {
      serverUrlInput.value = loadedSettings.serverUrl || '';
    }
    if (!dirtyFields.has('authToken')) {
      authTokenInput.value = '';
    }
    if (!dirtyFields.has('clearToken')) {
      clearTokenCheck.checked = false;
    }
    clearTokenRow.classList.toggle('hidden', !loadedSettings.hasToken);
    syncTokenPlaceholder();

    if (!dirtyFields.has('myDisplayName')) {
      myDisplayNameInput.value = loadedSettings.myDisplayName || '';
    }
    if (!dirtyFields.has('peerDisplayName')) {
      peerDisplayNameInput.value = loadedSettings.peerDisplayName || '';
    }

    syncModeConstraints();
    form.dataset.hydrated = 'true';
  }

  modeWs.addEventListener('change', () => {
    dirtyFields.add('mode');
    syncModeConstraints();
  });
  modeMock.addEventListener('change', () => {
    dirtyFields.add('mode');
    syncModeConstraints();
  });

  serverUrlInput.addEventListener('blur', () => {
    setFieldError(serverUrlInput, serverUrlError, validateUrlValue(serverUrlInput.value, getSelectedMode() === 'ws'));
  });
  serverUrlInput.addEventListener('input', () => {
    dirtyFields.add('serverUrl');
    showBannerError('');
    if (serverUrlInput.getAttribute('aria-invalid') === 'true') {
      const err = validateUrlValue(serverUrlInput.value, getSelectedMode() === 'ws');
      setFieldError(serverUrlInput, serverUrlError, err);
    }
  });

  authTokenInput.addEventListener('blur', () => {
    if (authTokenInput.value.trim().length === 0 && !loadedSettings.hasToken && getSelectedMode() === 'ws') {
      return;
    }
    setFieldError(authTokenInput, authTokenError, validateTokenValue(getSelectedMode() === 'ws'));
  });
  authTokenInput.addEventListener('input', () => {
    dirtyFields.add('authToken');
    showBannerError('');
    if (authTokenInput.value.trim().length > 0 && clearTokenCheck.checked) {
      clearTokenCheck.checked = false;
    }
    syncTokenPlaceholder();
    syncModeConstraints();
    if (authTokenInput.getAttribute('aria-invalid') === 'true') {
      setFieldError(authTokenInput, authTokenError, validateTokenValue(getSelectedMode() === 'ws'));
    }
  });

  myDisplayNameInput.addEventListener('input', () => {
    dirtyFields.add('myDisplayName');
  });
  peerDisplayNameInput.addEventListener('input', () => {
    dirtyFields.add('peerDisplayName');
  });

  clearTokenCheck.addEventListener('change', () => {
    dirtyFields.add('clearToken');
    showBannerError('');
    syncTokenPlaceholder();
    syncModeConstraints();
    setFieldError(authTokenInput, authTokenError, '');
  });

  toggleTokenBtn.addEventListener('click', () => {
    const showing = authTokenInput.type === 'text';
    authTokenInput.type = showing ? 'password' : 'text';
    toggleTokenBtn.textContent = showing ? 'Show' : 'Hide';
    toggleTokenBtn.setAttribute('aria-pressed', showing ? 'false' : 'true');
    toggleTokenBtn.setAttribute('aria-label', showing ? 'Show entered token' : 'Hide entered token');
  });

  cancelBtn.addEventListener('click', () => {
    if (settingsApi && typeof settingsApi.closeWindow === 'function') {
      settingsApi.closeWindow();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && settingsApi && typeof settingsApi.closeWindow === 'function') {
      settingsApi.closeWindow();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSaving) return;

    showBannerError('');
    const firstInvalid = validateAllFields();
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    if (!settingsApi || typeof settingsApi.saveSettings !== 'function') {
      showBannerError('Settings bridge is unavailable.');
      return;
    }

    isSaving = true;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const payload = {
        mode: getSelectedMode(),
        serverUrl: serverUrlInput.value.trim(),
        authToken: authTokenInput.value.trim() || undefined,
        clearToken: Boolean(loadedSettings.hasToken && clearTokenCheck.checked && !authTokenInput.value.trim()),
        myDisplayName: myDisplayNameInput.value.trim(),
        peerDisplayName: peerDisplayNameInput.value.trim()
      };

      const res = await settingsApi.saveSettings(payload);
      if (!res || !res.ok) {
        showBannerError((res && res.error) || 'Failed to save server settings.');
        return;
      }

      if (typeof settingsApi.closeWindow === 'function') {
        settingsApi.closeWindow();
      }
    } catch (err) {
      showBannerError((err && err.message) || 'Failed to save server settings.');
    } finally {
      isSaving = false;
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Settings';
    }
  });

  if (settingsApi && typeof settingsApi.getSettings === 'function') {
    Promise.resolve(settingsApi.getSettings())
      .then((cfg) => {
        if (cfg) applySettingsToForm(cfg);
      })
      .catch((err) => {
        showBannerError((err && err.message) || 'Could not load current settings.');
      });
  }
})();
