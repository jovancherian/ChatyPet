const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petApi', {
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:set-ignore-mouse', Boolean(ignore)),
  focusWindow: () => ipcRenderer.send('window:focus'),
  beginDrag: () => ipcRenderer.send('window:begin-drag'),
  moveDrag: () => ipcRenderer.invoke('window:move-drag'),
  endDrag: () => ipcRenderer.send('window:end-drag'),
  sendMessage: (text) => ipcRenderer.invoke('chat:send', text),
  sendTyping: (isTyping) => ipcRenderer.send('chat:typing', Boolean(isTyping)),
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
  onResetState: (handler) => {
    const listener = () => handler();
    ipcRenderer.on('pet:reset', listener);
    return () => ipcRenderer.removeListener('pet:reset', listener);
  }
});
