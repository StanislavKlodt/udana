const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('workShell', {
  action: (action, id) => ipcRenderer.send('shell-action', action, id),
  onState: callback => ipcRenderer.on('shell-state', (_event, state) => callback(state)),
});
