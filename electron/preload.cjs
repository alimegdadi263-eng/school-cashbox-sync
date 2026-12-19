const { contextBridge, ipcRenderer } = require('electron');

let appVersion = '2.6.2';
try {
  const pkg = require('../package.json');
  appVersion = pkg.version || appVersion;
} catch {}

contextBridge.exposeInMainWorld('electronAPI', {
  appName: 'الادارة المدرسية - Ali Megdadi',
  appVersion,
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkForUpdates: () => ipcRenderer.send('check-for-updates'),
  runUpdateAction: () => ipcRenderer.send('run-update-action'),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),
  onUpdateStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },

  // ── LAN Network APIs ──
  lan: {
    /** Start as server */
    startServer: () => ipcRenderer.invoke('lan-start-server'),
    /** Stop server */
    stopServer: () => ipcRenderer.invoke('lan-stop-server'),
    /** Get server info (IPs, port, running status) */
    getServerInfo: () => ipcRenderer.invoke('lan-get-server-info'),
    /** Connect to a server as client */
    connect: (ip, port) => ipcRenderer.invoke('lan-connect', ip, port),
    /** Disconnect client */
    disconnect: () => ipcRenderer.invoke('lan-disconnect'),
    /** Get current network mode */
    getMode: () => ipcRenderer.invoke('lan-get-mode'),
    /** Get data from server */
    getData: (key) => ipcRenderer.invoke('lan-get-data', key),
    /** Set data on server */
    setData: (key, data) => ipcRenderer.invoke('lan-set-data', key, data),
    /** Ping server */
    ping: () => ipcRenderer.invoke('lan-ping'),
    /** Check if connected */
    isConnected: () => ipcRenderer.invoke('lan-is-connected'),
  },

  // ── Ajyal Integration APIs ──
  ajyal: {
    /** Open Ajyal embedded in main window */
    openWindow: (username, password, loginMethod = 'credentials') => ipcRenderer.invoke('ajyal-open-embedded', username, password, loginMethod),
    /** Check if user completed login */
    checkLogin: () => ipcRenderer.invoke('ajyal-check-login'),
    /** Submit a single absence record */
    submitAbsence: (data) => ipcRenderer.invoke('ajyal-submit-absence', data),
    /** Import students from Ajyal current page */
    importStudents: () => ipcRenderer.invoke('ajyal-import-students'),
    downloadRoster: () => ipcRenderer.invoke('ajyal-download-roster'),
    /** Close the Ajyal view */
    closeWindow: () => ipcRenderer.invoke('ajyal-close-window'),
    /** Hide Ajyal view but keep session alive in background (headless mode) */
    hideView: () => ipcRenderer.invoke('ajyal-hide-view'),
    /** Show Ajyal view again (after hideView) */
    showView: () => ipcRenderer.invoke('ajyal-show-view'),
    /** Check if Ajyal view is open */
    isOpen: () => ipcRenderer.invoke('ajyal-is-open'),
    /** Listen for toolbar actions from Ajyal page */
    onAction: (callback) => {
      const listener = (_event, data) => callback(data);
      ipcRenderer.on('ajyal-action', listener);
      return () => ipcRenderer.removeListener('ajyal-action', listener);
    },
  },

  // ── SMS (Traccar SMS Gateway) ──
  // Executes the HTTP request from the main process to avoid browser CORS
  // restrictions when contacting the Android phone on the local network.
  sms: {
    request: (options) => ipcRenderer.invoke('sms-http-request', options),
  },
});

