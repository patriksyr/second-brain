const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('brain', {
  info: () => ipcRenderer.invoke('vault:info'),
  read: () => ipcRenderer.invoke('vault:read'),
  pick: () => ipcRenderer.invoke('vault:pick'),
  write: (rel, content) => ipcRenderer.invoke('vault:write', rel, content),
  create: (rel, content) => ipcRenderer.invoke('vault:create', rel, content),
  rename: (from, to) => ipcRenderer.invoke('vault:rename', from, to),
  onChange: (cb) => {
    const listener = (_e, paths) => cb(paths)
    ipcRenderer.on('vault-changed', listener)
    return () => ipcRenderer.removeListener('vault-changed', listener)
  },
})
