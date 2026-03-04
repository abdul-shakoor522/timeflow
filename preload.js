const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('timeflow', {

    // ─── Timer API ─────────────────────────────────────────────────────────────
    timer: {
        start: (data) => ipcRenderer.invoke('timer:start', data),
        pause: () => ipcRenderer.invoke('timer:pause'),
        reset: () => ipcRenderer.invoke('timer:reset'),
        getState: () => ipcRenderer.invoke('timer:get-state'),
        setMode: (mode) => ipcRenderer.invoke('timer:setMode', { mode }),
        updateSettings: (data) => ipcRenderer.invoke('timer:updateSettings', data),

        onTick: (cb) => ipcRenderer.on('timer:tick', (_, d) => cb(d)),
        onSessionEnd: (cb) => ipcRenderer.on('timer:session-end', (_, d) => cb(d)),
        offAll: () => {
            ipcRenderer.removeAllListeners('timer:tick');
            ipcRenderer.removeAllListeners('timer:session-end');
        },
    },

    // ─── Window API ────────────────────────────────────────────────────────────
    window: {
        minimize: () => ipcRenderer.invoke('window:minimize'),
        maximize: () => ipcRenderer.invoke('window:maximize'),
        hide: () => ipcRenderer.invoke('window:hide'),
        setAlwaysOnTop: (value) => ipcRenderer.invoke('window:setAlwaysOnTop', { value }),
        setMiniMode: (enabled) => ipcRenderer.invoke('window:setMiniMode', { enabled }),
    },

    // ─── Database API ──────────────────────────────────────────────────────────
    db: {
        query: (sql, params) => ipcRenderer.invoke('db:query', { sql, params }),
        getStatus: () => ipcRenderer.invoke('db:getStatus'),
        getConfig: () => ipcRenderer.invoke('db:getConfig'),
        saveConfig: (config) => ipcRenderer.invoke('db:saveConfig', { config }),
    },

    summary: {
        exportPDF: (html) => ipcRenderer.invoke('export-pdf', html),
    },

    // ─── Audio API ─────────────────────────────────────────────────────────────
    audio: {
        onPlay: (cb) => ipcRenderer.on('audio:play', (_, d) => cb(d.type)),
        offAll: () => ipcRenderer.removeAllListeners('audio:play'),
    },
});
