const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  loadData: () => ipcRenderer.invoke('load-data'),
  saveData: (json) => ipcRenderer.invoke('save-data', json),
  getDataPath: () => ipcRenderer.invoke('get-data-path'),
  ollamaChat: (messages, model) => ipcRenderer.invoke('ollama-chat', messages, model),
  ollamaVision: (prompt, imageBase64, model) => ipcRenderer.invoke('ollama-vision', prompt, imageBase64, model),
  // System & Ollama
  getSystemMemory: () => ipcRenderer.invoke('get-system-memory'),
  listOllamaModels: () => ipcRenderer.invoke('list-ollama-models'),
  checkOllamaStatus: () => ipcRenderer.invoke('check-ollama-status'),
  // Updates
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  // W2 storage
  saveW2: (year, base64Data) => ipcRenderer.invoke('save-w2', year, base64Data),
  getW2Path: (year) => ipcRenderer.invoke('get-w2-path', year),
  // Document storage
  saveDebtDoc: (debtId, base64Data, filename) => ipcRenderer.invoke('save-debt-doc', debtId, base64Data, filename),
  openFile: (relativePath) => ipcRenderer.invoke('open-file', relativePath),
  // Price feeds
  fetchStockQuotes: (symbols) => ipcRenderer.invoke('fetch-stock-quotes', symbols),
  fetchCryptoPrices: (coinIds) => ipcRenderer.invoke('fetch-crypto-prices', coinIds),
  searchCrypto: (query) => ipcRenderer.invoke('search-crypto', query),
  fetchWalletBalance: (address, chain) => ipcRenderer.invoke('fetch-wallet-balance', address, chain),
});
