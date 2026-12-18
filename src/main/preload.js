const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petApi', {
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:set-ignore-mouse', Boolean(ignore)),
  focusWindow: () => ipcRenderer.send('window:focus'),
  beginDrag: () => ipcRenderer.send('window:begin-drag'),
  endDrag: () => ipcRenderer.invoke('window:end-drag'),
  onDragStep: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('pet:drag-step', listener);
    return () => ipcRenderer.removeListener('pet:drag-step', listener);
  },
  sendMessage: (text, clientMsgId) => ipcRenderer.invoke('chat:send', text, clientMsgId),
  sendTyping: (isTyping) => ipcRenderer.send('chat:typing', Boolean(isTyping)),
  ackMessage: (seq) => ipcRenderer.send('chat:ack', seq),
  getConnectionStatus: () => ipcRenderer.invoke('chat:status'),
  openSettings: () => ipcRenderer.send('window:open-settings'),
  reconnect: () => ipcRenderer.send('transport:reconnect'),
  showContextMenu: () => ipcRenderer.send('window:context-menu'),
  onIncomingMessage: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('chat:incoming', listener);
    return () => ipcRenderer.removeListener('chat:incoming', listener);
  },
  onFriendTyping: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('chat:friend-typing', listener);
    return () => ipcRenderer.removeListener('chat:friend-typing', listener);
  },
  onMessageDelivered: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('chat:delivered', listener);
    return () => ipcRenderer.removeListener('chat:delivered', listener);
  },
  onConnectionStatus: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('chat:connection-status', listener);
    return () => ipcRenderer.removeListener('chat:connection-status', listener);
  },
  onResetState: (handler) => {
    const listener = () => handler();
    ipcRenderer.on('pet:reset', listener);
    return () => ipcRenderer.removeListener('pet:reset', listener);
  }
});
