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

// Save W2 PDF to data directory
ipcMain.handle('save-w2', (_event, year, base64Data) => {
  try {
    const w2Dir = path.join(DATA_DIR, 'w2s');
    if (!fs.existsSync(w2Dir)) fs.mkdirSync(w2Dir, { recursive: true });
    const filePath = path.join(w2Dir, `${year}-W2.pdf`);
    fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
    return filePath;
  } catch (e) {
    console.error('Failed to save W2:', e);
    return null;
  }
});

// Get W2 file path if it exists
ipcMain.handle('get-w2-path', (_event, year) => {
  const filePath = path.join(DATA_DIR, 'w2s', `${year}-W2.pdf`);
  return fs.existsSync(filePath) ? filePath : null;
});

// Save a document (PDF) for a debt/liability
ipcMain.handle('save-debt-doc', (_event, debtId, base64Data, filename) => {
  try {
    const docsDir = path.join(DATA_DIR, 'docs');
    if (!fs.existsSync(docsDir)) fs.mkdirSync(docsDir, { recursive: true });
    const ext = path.extname(filename) || '.pdf';
    const filePath = path.join(docsDir, `${debtId}${ext}`);
    fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
    return `docs/${debtId}${ext}`;
  } catch (e) {
    console.error('Failed to save debt doc:', e);
    return null;
  }
});

// Open a document file (PDF, etc.) in default app
ipcMain.handle('open-file', (_event, relativePath) => {
  const { shell } = require('electron');
  const filePath = path.join(DATA_DIR, relativePath);
  if (fs.existsSync(filePath)) {
    shell.openPath(filePath);
    return true;
  }
  return false;
});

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

      // Resolve ENS/Basename if address is not a hex address
      let resolvedAddress = address;
      if (!address.startsWith('0x')) {
        // Use ENS universal resolver via eth_call
        // For .base.eth names, resolve on Base; for .eth names, resolve on Ethereum
        const resolverChain = address.endsWith('.base.eth') ? 'base' : 'ethereum';
        const resolverRpc = rpcUrls[resolverChain];

        // ENS namehash + addr(bytes32) resolver call via universal resolver
        // Simpler approach: use the Base public resolver API
        try {
          const ensData = await httpsGet(`https://resolver-api.basename.app/v1/addresses?name=${encodeURIComponent(address)}`);
          if (ensData && ensData.length > 0 && ensData[0].address) {
            resolvedAddress = ensData[0].address;
          }
        } catch (e) {
          // Fallback: try ENS via eth mainnet
          try {
            const ensData2 = await httpsGet(`https://api.ensdata.net/${encodeURIComponent(address)}`);
            if (ensData2 && ensData2.address) {
              resolvedAddress = ensData2.address;
            }
          } catch { /* leave as-is */ }
        }
      }

      // JSON-RPC eth_getBalance
      const rpcUrl = new URL(rpcUrls[chain]);
      const postData = JSON.stringify({
        jsonrpc: '2.0', method: 'eth_getBalance',
        params: [resolvedAddress, 'latest'], id: 1,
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

      // Get native token price
      const priceData = await httpsGet(`https://api.coingecko.com/api/v3/simple/price?ids=${coinIds[chain]}&vs_currencies=usd`);
      tokenPrice = priceData[coinIds[chain]]?.usd || 0;

      // Fetch ERC-20 token balances via direct RPC balanceOf calls (more reliable than Blockscout indexer)
      // Known major tokens per chain with contract addresses and decimals
      const KNOWN_TOKENS = {
        base: [
          { symbol: 'cbETH', name: 'Coinbase Wrapped Staked ETH', contract: '0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22', decimals: 18, coingeckoId: 'coinbase-wrapped-staked-eth' },
          { symbol: 'CBBTC', name: 'Coinbase Wrapped BTC', contract: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', decimals: 8, coingeckoId: 'coinbase-wrapped-btc' },
          { symbol: 'USDC', name: 'USD Coin', contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6, coingeckoId: 'usd-coin' },
          { symbol: 'WSTETH', name: 'Wrapped Staked Ether', contract: '0xc1CBa3fCea344f92D9239c08C0568f6F2F0ee452', decimals: 18, coingeckoId: 'wrapped-steth' },
          { symbol: 'WEETH', name: 'Wrapped eETH', contract: '0x04C0599Ae5A44757c0af6F9eC3b93da8976c150A', decimals: 18, coingeckoId: 'wrapped-eeth' },
          { symbol: 'WETH', name: 'Wrapped Ether', contract: '0x4200000000000000000000000000000000000006', decimals: 18, coingeckoId: 'weth' },
          { symbol: 'DAI', name: 'Dai Stablecoin', contract: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb', decimals: 18, coingeckoId: 'dai' },
          { symbol: 'USDT', name: 'Tether', contract: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', decimals: 6, coingeckoId: 'tether' },
          { symbol: 'AERO', name: 'Aerodrome', contract: '0x940181a94A35A4569E4529A3CDfB74e38FD98631', decimals: 18, coingeckoId: 'aerodrome-finance' },
          { symbol: 'USDz', name: 'USDz', contract: '0x04D5ddf5f3a8939889F11E97f8c4BB48317F1938', decimals: 18, coingeckoId: 'usdz' },
          { symbol: 'mooBIFI', name: 'Moo BIFI', contract: '0xd7fa8003fDab6683cadf3e1e96050bfCaD8e4ca0', decimals: 18, coingeckoId: 'beefy-finance' },
        ],
        ethereum: [
          { symbol: 'WETH', name: 'Wrapped Ether', contract: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', decimals: 18, coingeckoId: 'weth' },
          { symbol: 'USDC', name: 'USD Coin', contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6, coingeckoId: 'usd-coin' },
          { symbol: 'USDT', name: 'Tether', contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6, coingeckoId: 'tether' },
          { symbol: 'WBTC', name: 'Wrapped Bitcoin', contract: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', decimals: 8, coingeckoId: 'wrapped-bitcoin' },
          { symbol: 'stETH', name: 'Lido Staked ETH', contract: '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84', decimals: 18, coingeckoId: 'staked-ether' },
          { symbol: 'cbETH', name: 'Coinbase Wrapped Staked ETH', contract: '0xBe9895146f7AF43049ca1c1AE358B0541Ea49704', decimals: 18, coingeckoId: 'coinbase-wrapped-staked-eth' },
        ],
        arbitrum: [
          { symbol: 'WETH', name: 'Wrapped Ether', contract: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', decimals: 18, coingeckoId: 'weth' },
          { symbol: 'USDC', name: 'USD Coin', contract: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', decimals: 6, coingeckoId: 'usd-coin' },
          { symbol: 'ARB', name: 'Arbitrum', contract: '0x912CE59144191C1204E64559FE8253a0e49E6548', decimals: 18, coingeckoId: 'arbitrum' },
        ],
        polygon: [
          { symbol: 'WMATIC', name: 'Wrapped MATIC', contract: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270', decimals: 18, coingeckoId: 'wmatic' },
          { symbol: 'USDC', name: 'USD Coin', contract: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', decimals: 6, coingeckoId: 'usd-coin' },
        ],
      };

      let erc20ValueUSD = 0;
      const tokens = []; // individual token breakdown
      const chainTokens = KNOWN_TOKENS[chain] || [];
      if (chainTokens.length > 0) {
        try {
          // balanceOf(address) selector = 0x70a08231
          const addrPadded = resolvedAddress.replace('0x', '').toLowerCase().padStart(64, '0');
          const callData = '0x70a08231' + addrPadded;

          // Batch RPC calls for all token balances
          const batchCalls = chainTokens.map((tk, i) => ({
            jsonrpc: '2.0', method: 'eth_call',
            params: [{ to: tk.contract, data: callData }, 'latest'],
            id: i + 1,
          }));

          const batchResults = await new Promise((resolve, reject) => {
            const reqUrl = new URL(rpcUrls[chain]);
            const body = JSON.stringify(batchCalls);
            const req = https.request(reqUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
            }, (res) => {
              let data = '';
              res.on('data', (chunk) => { data += chunk; });
              res.on('end', () => { try { resolve(JSON.parse(data)); } catch { reject(new Error('batch parse error')); } });
            });
            req.on('error', reject);
            req.write(body);
            req.end();
          });

          // Parse balances
          const balances = {};
          if (Array.isArray(batchResults)) {
            for (const r of batchResults) {
              const idx = r.id - 1;
              if (idx >= 0 && idx < chainTokens.length && r.result) {
                const raw = BigInt(r.result);
                const tk = chainTokens[idx];
                const bal = Number(raw) / Math.pow(10, tk.decimals);
                if (bal > 0.000001) {
                  balances[tk.symbol] = { ...tk, balance: bal };
                }
              }
            }
          }

          // Fetch prices from CoinGecko for tokens that have balances
          const tokensWithBalance = Object.values(balances);
          if (tokensWithBalance.length > 0) {
            const cgIds = [...new Set(tokensWithBalance.map(t => t.coingeckoId))].join(',');
            try {
              const priceData = await httpsGet(`https://api.coingecko.com/api/v3/simple/price?ids=${cgIds}&vs_currencies=usd`);
              for (const tk of tokensWithBalance) {
                const price = priceData[tk.coingeckoId]?.usd || 0;
                const valueUSD = tk.balance * price;
                tokens.push({
                  symbol: tk.symbol,
                  name: tk.name,
                  balance: tk.balance,
                  price,
                  valueUSD,
                });
                erc20ValueUSD += valueUSD;
              }
            } catch (e) {
              console.error('CoinGecko price fetch error:', e.message);
              // Still add tokens without prices
              for (const tk of tokensWithBalance) {
                tokens.push({ symbol: tk.symbol, name: tk.name, balance: tk.balance, price: 0, valueUSD: 0 });
              }
            }
          }
        } catch (e) {
          console.error('RPC token balance fetch error:', e.message);
        }
      }

      // Add native token as first entry
      const nativeValueUSD = balance * tokenPrice;
      if (balance > 0) {
        tokens.unshift({ symbol: nativeToken, name: nativeToken, balance, price: tokenPrice, valueUSD: nativeValueUSD });
      }

      return {
        balance,
        nativeToken,
        tokenPrice,
        valueUSD: nativeValueUSD + erc20ValueUSD,
        tokens,
      };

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

function isNewerVersion(latest, current) {
  const l = latest.split('.').map(Number);
  const c = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((l[i] || 0) > (c[i] || 0)) return true;
    if ((l[i] || 0) < (c[i] || 0)) return false;
  }
  return false;
}

ipcMain.handle('check-for-updates', async () => {
  try {
    const data = await httpsGet(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`);
    if (!data.tag_name) return null;
    const latest = data.tag_name.replace(/^v/, '');
    if (isNewerVersion(latest, CURRENT_VERSION)) {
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
