const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(require('os').homedir(), 'Documents', 'FinanceApp');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// IPC handlers for file-based data storage
ipcMain.handle('load-data', () => {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return fs.readFileSync(DATA_FILE, 'utf-8');
    }
  } catch (e) {
    console.error('Failed to load data:', e);
  }
  return null;
});

ipcMain.handle('save-data', (_event, json) => {
  try {
    fs.writeFileSync(DATA_FILE, json, 'utf-8');
    return true;
  } catch (e) {
    console.error('Failed to save data:', e);
    return false;
  }
});

ipcMain.handle('get-data-path', () => DATA_FILE);

// Ollama helper — sends a chat request to Ollama
function ollamaRequest(model, messages) {
  const http = require('http');
  return new Promise((resolve) => {
    const postData = JSON.stringify({ model, messages, stream: false });
    const req = http.request(
      { hostname: '127.0.0.1', port: 11434, path: '/api/chat', method: 'POST',
        headers: { 'Content-Type': 'application/json' } },
      (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            resolve(parsed.message?.content || 'No response from model.');
          } catch {
            resolve('Error parsing Ollama response.');
          }
        });
      }
    );
    req.on('error', (e) => resolve(`Ollama is not running. Please start Ollama and try again. (${e.message})`));
    req.write(postData);
    req.end();
  });
}

// Text chat — model passed from renderer (falls back to qwen2.5:14b)
ipcMain.handle('ollama-chat', async (_event, messages, model) => {
  return ollamaRequest(model || 'qwen2.5:14b', messages);
});

// Vision chat — model passed from renderer (falls back to moondream)
ipcMain.handle('ollama-vision', async (_event, prompt, imageBase64, model) => {
  const messages = [
    { role: 'user', content: prompt, images: [imageBase64] },
  ];
  return ollamaRequest(model || 'moondream', messages);
});

// System info — total RAM in GB
ipcMain.handle('get-system-memory', () => {
  const os = require('os');
  return Math.round(os.totalmem() / (1024 ** 3));
});

// Check if Ollama is running
ipcMain.handle('check-ollama-status', () => {
  const http = require('http');
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:11434/api/tags', (res) => {
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => { req.destroy(); resolve(false); });
  });
});

// List installed Ollama models
ipcMain.handle('list-ollama-models', () => {
  const http = require('http');
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:11434/api/tags', (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          resolve((data.models || []).map(m => ({
            name: m.name,
            size: Math.round((m.size || 0) / (1024 ** 3) * 10) / 10,
            modified: m.modified_at || '',
          })));
        } catch { resolve([]); }
      });
    });
    req.on('error', () => resolve([]));
    req.setTimeout(3000, () => { req.destroy(); resolve([]); });
  });
});

// ---- Price feed helpers ----
const https = require('https');

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'FinanceApp/1.0' } }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch { reject(new Error('Failed to parse response')); }
      });
    }).on('error', reject);
  });
}

// Yahoo Finance — fetch quotes for stock tickers
ipcMain.handle('fetch-stock-quotes', async (_event, symbols) => {
  try {
    const symbolStr = symbols.join(',');
    const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(symbolStr)}`;
    const data = await httpsGet(url);
    const results = {};
    if (data.quoteResponse?.result) {
      for (const q of data.quoteResponse.result) {
        results[q.symbol] = {
          price: q.regularMarketPrice || 0,
          change: q.regularMarketChange || 0,
          changePercent: q.regularMarketChangePercent || 0,
          name: q.shortName || q.longName || q.symbol,
          marketCap: q.marketCap || 0,
        };
      }
    }
    return results;
  } catch (e) {
    console.error('Yahoo Finance error:', e.message);
    return {};
  }
});

// CoinGecko — fetch crypto prices by coin IDs
ipcMain.handle('fetch-crypto-prices', async (_event, coinIds) => {
  try {
    const ids = coinIds.join(',');
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_24hr_change=true&include_market_cap=true`;
    const data = await httpsGet(url);
    return data; // { bitcoin: { usd: 60000, usd_24h_change: 2.5, usd_market_cap: ... }, ... }
  } catch (e) {
    console.error('CoinGecko error:', e.message);
    return {};
  }
});

// CoinGecko search — map ticker symbols to coin IDs
ipcMain.handle('search-crypto', async (_event, query) => {
  try {
    const url = `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(query)}`;
    const data = await httpsGet(url);
    return (data.coins || []).slice(0, 10).map(c => ({
      id: c.id,
      symbol: c.symbol,
      name: c.name,
      thumb: c.thumb,
    }));
  } catch (e) {
    console.error('CoinGecko search error:', e.message);
    return [];
  }
});

// Blockchain wallet balance APIs
ipcMain.handle('fetch-wallet-balance', async (_event, address, chain) => {
  try {
    let balance = 0;
    let nativeToken = '';
    let tokenPrice = 0;

    if (chain === 'ethereum' || chain === 'polygon' || chain === 'arbitrum' || chain === 'base') {
      // Use public RPC endpoints
      const rpcUrls = {
        ethereum: 'https://eth.llamarpc.com',
        polygon: 'https://polygon-rpc.com',
        arbitrum: 'https://arb1.arbitrum.io/rpc',
        base: 'https://mainnet.base.org',
      };
      const coinIds = {
        ethereum: 'ethereum',
        polygon: 'matic-network',
        arbitrum: 'ethereum',
        base: 'ethereum',
      };
      nativeToken = chain === 'polygon' ? 'MATIC' : 'ETH';

      // JSON-RPC eth_getBalance
      const rpcUrl = new URL(rpcUrls[chain]);
      const postData = JSON.stringify({
        jsonrpc: '2.0', method: 'eth_getBalance',
        params: [address, 'latest'], id: 1,
      });

      const rpcResult = await new Promise((resolve, reject) => {
        const req = https.request(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }, (res) => {
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => {
            try { resolve(JSON.parse(body)); }
            catch { reject(new Error('RPC parse error')); }
          });
        });
        req.on('error', reject);
        req.write(postData);
        req.end();
      });

      if (rpcResult.result) {
        balance = parseInt(rpcResult.result, 16) / 1e18;
      }

      // Get price
      const priceData = await httpsGet(`https://api.coingecko.com/api/v3/simple/price?ids=${coinIds[chain]}&vs_currencies=usd`);
      tokenPrice = priceData[coinIds[chain]]?.usd || 0;

    } else if (chain === 'bitcoin') {
      nativeToken = 'BTC';
      const data = await httpsGet(`https://blockchain.info/balance?active=${address}`);
      if (data[address]) {
        balance = data[address].final_balance / 1e8; // satoshis to BTC
      }
      const priceData = await httpsGet('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd');
      tokenPrice = priceData.bitcoin?.usd || 0;

    } else if (chain === 'solana') {
      nativeToken = 'SOL';
      const postData = JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'getBalance',
        params: [address],
      });
      const solResult = await new Promise((resolve, reject) => {
        const url = new URL('https://api.mainnet-beta.solana.com');
        const req = https.request(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }, (res) => {
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => {
            try { resolve(JSON.parse(body)); }
            catch { reject(new Error('Solana RPC parse error')); }
          });
        });
        req.on('error', reject);
        req.write(postData);
        req.end();
      });

      if (solResult.result?.value) {
        balance = solResult.result.value / 1e9; // lamports to SOL
      }
      const priceData = await httpsGet('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd');
      tokenPrice = priceData.solana?.usd || 0;
    }

    return {
      balance,
      nativeToken,
      tokenPrice,
      valueUSD: balance * tokenPrice,
    };
  } catch (e) {
    console.error('Wallet balance error:', e.message);
    return { balance: 0, nativeToken: '', tokenPrice: 0, valueUSD: 0 };
  }
});

// Check for updates on GitHub releases
const UPDATE_REPO = 'billable-tracker-app/finance-app';
const CURRENT_VERSION = require('../package.json').version;

ipcMain.handle('check-for-updates', async () => {
  try {
    const data = await httpsGet(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`);
    if (!data.tag_name) return null;
    const latest = data.tag_name.replace(/^v/, '');
    if (latest !== CURRENT_VERSION) {
      return {
        currentVersion: CURRENT_VERSION,
        latestVersion: latest,
        releaseUrl: data.html_url,
        downloadUrl: (data.assets || []).find(a => a.name.includes('mac'))?.browser_download_url || data.html_url,
        releaseNotes: data.body || '',
      };
    }
    return null; // up to date
  } catch (e) {
    console.error('Update check failed:', e.message);
    return null;
  }
});

ipcMain.handle('get-app-version', () => CURRENT_VERSION);

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
