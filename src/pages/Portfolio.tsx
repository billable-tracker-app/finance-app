import { useState, useMemo, useEffect, useCallback } from 'react'
import { LineChart, Plus, RefreshCw, Trash2, Wallet, TrendingUp, TrendingDown, ExternalLink } from 'lucide-react'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select, Modal } from '../components/Card'
import { formatCurrency, formatPercent, generateId } from '../utils'
import { Account, Holding, CryptoWallet, WalletChain, ACCOUNT_TYPE_LABELS, AccountType } from '../types'

// Common crypto ticker → CoinGecko ID mapping
const CRYPTO_ID_MAP: Record<string, string> = {
  BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', ADA: 'cardano',
  DOT: 'polkadot', AVAX: 'avalanche-2', MATIC: 'matic-network',
  LINK: 'chainlink', UNI: 'uniswap', AAVE: 'aave', XRP: 'ripple',
  DOGE: 'dogecoin', SHIB: 'shiba-inu', LTC: 'litecoin', ATOM: 'cosmos',
  NEAR: 'near', APT: 'aptos', ARB: 'arbitrum', OP: 'optimism',
  SUI: 'sui', SEI: 'sei-network', TIA: 'celestia', INJ: 'injective-protocol',
  PEPE: 'pepe', WIF: 'dogwifcoin', BONK: 'bonk',
}

const CHAIN_OPTIONS: { value: WalletChain; label: string }[] = [
  { value: 'ethereum', label: 'Ethereum' },
  { value: 'bitcoin', label: 'Bitcoin' },
  { value: 'solana', label: 'Solana' },
  { value: 'polygon', label: 'Polygon' },
  { value: 'arbitrum', label: 'Arbitrum' },
  { value: 'base', label: 'Base' },
]

function isCryptoSymbol(symbol: string): boolean {
  return !!CRYPTO_ID_MAP[symbol.toUpperCase()]
}

export default function Portfolio() {
  const { data, dispatch } = useStore()
  const [refreshing, setRefreshing] = useState(false)
  const [lastRefresh, setLastRefresh] = useState<string | null>(null)

  // Modal state for adding holdings
  const [holdingModal, setHoldingModal] = useState(false)
  const [holdingAccountId, setHoldingAccountId] = useState('')
  const [holdingForm, setHoldingForm] = useState({ symbol: '', shares: 0, costBasis: 0 })

  // Modal state for adding wallets
  const [walletModal, setWalletModal] = useState(false)
  const [walletAccountId, setWalletAccountId] = useState('')
  const [walletForm, setWalletForm] = useState({ address: '', chain: 'ethereum' as WalletChain, label: '' })

  const isElectron = !!window.electronAPI?.fetchStockQuotes

  // Collect all holdings across accounts
  const allHoldings = useMemo(() => {
    const holdings: { account: Account; holding: Holding }[] = []
    data.accounts.forEach(a => {
      (a.holdings || []).forEach(h => holdings.push({ account: a, holding: h }))
    })
    return holdings
  }, [data.accounts])

  // Collect all wallets
  const allWallets = useMemo(() => {
    const wallets: { account: Account; wallet: CryptoWallet }[] = []
    data.accounts.forEach(a => {
      (a.wallets || []).forEach(w => wallets.push({ account: a, wallet: w }))
    })
    return wallets
  }, [data.accounts])

  // Totals
  const totalHoldingsValue = useMemo(
    () => allHoldings.reduce((s, h) => s + (h.holding.lastPrice * h.holding.shares), 0),
    [allHoldings]
  )
  const totalCostBasis = useMemo(
    () => allHoldings.reduce((s, h) => s + h.holding.costBasis, 0),
    [allHoldings]
  )
  const totalWalletValue = useMemo(
    () => allWallets.reduce((s, w) => s + w.wallet.lastValueUSD, 0),
    [allWallets]
  )
  const totalGainLoss = totalHoldingsValue - totalCostBasis
  const totalGainPct = totalCostBasis > 0 ? (totalGainLoss / totalCostBasis) * 100 : 0
  const grandTotal = totalHoldingsValue + totalWalletValue

  // Refresh all prices
  const refreshPrices = useCallback(async () => {
    if (!isElectron) return
    setRefreshing(true)

    try {
      // Separate stock and crypto symbols
      const stockSymbols: string[] = []
      const cryptoSymbols: Map<string, string> = new Map() // symbol → coinGeckoId

      allHoldings.forEach(({ holding }) => {
        const upper = holding.symbol.toUpperCase()
        if (CRYPTO_ID_MAP[upper]) {
          cryptoSymbols.set(upper, CRYPTO_ID_MAP[upper])
        } else {
          stockSymbols.push(upper)
        }
      })

      // Fetch stock quotes
      let stockPrices: Record<string, { price: number }> = {}
      if (stockSymbols.length > 0) {
        stockPrices = await window.electronAPI!.fetchStockQuotes(stockSymbols)
      }

      // Fetch crypto prices
      let cryptoPrices: Record<string, { usd: number }> = {}
      if (cryptoSymbols.size > 0) {
        cryptoPrices = await window.electronAPI!.fetchCryptoPrices([...cryptoSymbols.values()])
      }

      // Update holdings in accounts
      const now = new Date().toISOString()
      const updatedAccounts = data.accounts.map(account => {
        if (!account.holdings?.length && !account.wallets?.length) return account

        const updatedHoldings = (account.holdings || []).map(h => {
          const upper = h.symbol.toUpperCase()
          let newPrice = h.lastPrice

          if (CRYPTO_ID_MAP[upper] && cryptoPrices[CRYPTO_ID_MAP[upper]]) {
            newPrice = cryptoPrices[CRYPTO_ID_MAP[upper]].usd
          } else if (stockPrices[upper]) {
            newPrice = stockPrices[upper].price
          }

          return { ...h, lastPrice: newPrice, lastUpdated: now }
        })

        return { ...account, holdings: updatedHoldings }
      })

      // Fetch wallet balances
      for (const account of updatedAccounts) {
        if (!account.wallets?.length) continue
        const updatedWallets = await Promise.all(
          account.wallets.map(async (w) => {
            try {
              const result = await window.electronAPI!.fetchWalletBalance(w.address, w.chain)
              return { ...w, lastBalance: result.balance, lastValueUSD: result.valueUSD, lastUpdated: now }
            } catch {
              return w
            }
          })
        )
        account.wallets = updatedWallets
      }

      // Update account balances to include holdings + wallets value
      updatedAccounts.forEach(account => {
        const holdingsVal = (account.holdings || []).reduce((s, h) => s + h.lastPrice * h.shares, 0)
        const walletsVal = (account.wallets || []).reduce((s, w) => s + w.lastValueUSD, 0)
        if (holdingsVal > 0 || walletsVal > 0) {
          account.balance = holdingsVal + walletsVal
        }
      })

      // Dispatch all updates
      updatedAccounts.forEach(account => {
        dispatch({ type: 'UPDATE_ACCOUNT', payload: account })
      })

      setLastRefresh(new Date().toLocaleTimeString())
    } catch (e) {
      console.error('Refresh failed:', e)
    }

    setRefreshing(false)
  }, [allHoldings, allWallets, data.accounts, dispatch, isElectron])

  // Auto-refresh on mount
  useEffect(() => {
    if (isElectron && allHoldings.length + allWallets.length > 0) {
      refreshPrices()
    }
  }, []) // Only on mount

  // Add holding
  function addHolding() {
    if (!holdingAccountId || !holdingForm.symbol) return

    let accountId = holdingAccountId
    if (accountId === '__new__') {
      accountId = createAccountAndGetId()
      // Need to add holding after dispatch — use setTimeout to let state update
      const newHolding: Holding = {
        symbol: holdingForm.symbol.toUpperCase(),
        shares: Number(holdingForm.shares),
        costBasis: Number(holdingForm.costBasis),
        lastPrice: 0,
        lastUpdated: '',
      }
      // Dispatch directly since createAccountAndGetId already dispatched ADD_ACCOUNT
      // We need to dispatch UPDATE_ACCOUNT with the holding added
      const name = newAccountName.trim() || ACCOUNT_TYPE_LABELS[newAccountType]
      dispatch({
        type: 'UPDATE_ACCOUNT',
        payload: {
          id: accountId,
          name,
          type: newAccountType,
          institution: '',
          balance: 0,
          contributions: 0,
          employerMatch: 0,
          assetAllocation: { stocks: 0, bonds: 0, cash: 0, realEstate: 0, crypto: newAccountType.includes('crypto') ? 100 : 0, other: 0 },
          balanceHistory: [],
          holdings: [newHolding],
          wallets: [],
          notes: '',
        },
      })
      setHoldingModal(false)
      setHoldingForm({ symbol: '', shares: 0, costBasis: 0 })
      setHoldingAccountId('')
      return
    }

    const account = data.accounts.find(a => a.id === accountId)
    if (!account) return

    const newHolding: Holding = {
      symbol: holdingForm.symbol.toUpperCase(),
      shares: Number(holdingForm.shares),
      costBasis: Number(holdingForm.costBasis),
      lastPrice: 0,
      lastUpdated: '',
    }

    dispatch({
      type: 'UPDATE_ACCOUNT',
      payload: { ...account, holdings: [...(account.holdings || []), newHolding] },
    })

    setHoldingModal(false)
    setHoldingForm({ symbol: '', shares: 0, costBasis: 0 })
    setHoldingAccountId('')
  }

  // Remove holding
  function removeHolding(accountId: string, symbol: string) {
    const account = data.accounts.find(a => a.id === accountId)
    if (!account) return
    dispatch({
      type: 'UPDATE_ACCOUNT',
      payload: { ...account, holdings: (account.holdings || []).filter(h => h.symbol !== symbol) },
    })
  }

  // Add wallet
  function addWallet() {
    if (!walletAccountId || !walletForm.address) return

    let accountId = walletAccountId
    if (accountId === '__new__') {
      accountId = generateId()
      const name = newAccountName.trim() || `${walletForm.label || walletForm.chain} Wallet`
      const newWallet: CryptoWallet = {
        address: walletForm.address,
        chain: walletForm.chain,
        label: walletForm.label || `${walletForm.chain} wallet`,
        lastBalance: 0,
        lastValueUSD: 0,
        lastUpdated: '',
      }
      dispatch({
        type: 'ADD_ACCOUNT',
        payload: {
          id: accountId,
          name,
          type: 'crypto_wallet',
          institution: '',
          balance: 0,
          contributions: 0,
          employerMatch: 0,
          assetAllocation: { stocks: 0, bonds: 0, cash: 0, realEstate: 0, crypto: 100, other: 0 },
          balanceHistory: [],
          holdings: [],
          wallets: [newWallet],
          notes: '',
        },
      })
      setWalletModal(false)
      setWalletForm({ address: '', chain: 'ethereum', label: '' })
      setNewAccountName('')
      setWalletAccountId('')
      return
    }

    const account = data.accounts.find(a => a.id === accountId)
    if (!account) return

    const newWallet: CryptoWallet = {
      address: walletForm.address,
      chain: walletForm.chain,
      label: walletForm.label || `${walletForm.chain} wallet`,
      lastBalance: 0,
      lastValueUSD: 0,
      lastUpdated: '',
    }

    dispatch({
      type: 'UPDATE_ACCOUNT',
      payload: { ...account, wallets: [...(account.wallets || []), newWallet] },
    })

    setWalletModal(false)
    setWalletForm({ address: '', chain: 'ethereum', label: '' })
    setWalletAccountId('')
  }

  // Remove wallet
  function removeWallet(accountId: string, address: string) {
    const account = data.accounts.find(a => a.id === accountId)
    if (!account) return
    dispatch({
      type: 'UPDATE_ACCOUNT',
      payload: { ...account, wallets: (account.wallets || []).filter(w => w.address !== address) },
    })
  }

  // For holdings: show all accounts + option to create new
  const holdingAccountOptions = [
    ...data.accounts.map(a => ({ value: a.id, label: `${a.name} (${ACCOUNT_TYPE_LABELS[a.type]})` })),
    { value: '__new__', label: '+ Create New Account' },
  ]

  // For wallets: show crypto-relevant accounts + option to create new crypto wallet
  const walletAccountOptions = [
    ...data.accounts
      .filter(a => ['crypto', 'crypto_wallet', 'brokerage', 'other'].includes(a.type))
      .map(a => ({ value: a.id, label: `${a.name} (${ACCOUNT_TYPE_LABELS[a.type]})` })),
    ...data.accounts
      .filter(a => !['crypto', 'crypto_wallet', 'brokerage', 'other'].includes(a.type))
      .map(a => ({ value: a.id, label: `${a.name} (${ACCOUNT_TYPE_LABELS[a.type]})` })),
    { value: '__new__', label: '+ Create New Crypto Wallet' },
  ]

  // New account inline state
  const [newAccountName, setNewAccountName] = useState('')
  const [newAccountType, setNewAccountType] = useState<AccountType>('crypto_wallet')

  const NEW_ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
    { value: 'crypto_wallet', label: 'Crypto Wallet' },
    { value: 'crypto', label: 'Crypto Exchange' },
    { value: 'brokerage', label: 'Brokerage' },
    { value: 'roth_ira', label: 'Roth IRA' },
    { value: 'traditional_ira', label: 'Traditional IRA' },
    { value: '401k', label: '401(k)' },
    { value: 'roth_401k', label: 'Roth 401(k)' },
    { value: 'hsa', label: 'HSA' },
    { value: 'other', label: 'Other' },
  ]

  function createAccountAndGetId(): string {
    const id = generateId()
    const name = newAccountName.trim() || ACCOUNT_TYPE_LABELS[newAccountType]
    dispatch({
      type: 'ADD_ACCOUNT',
      payload: {
        id,
        name,
        type: newAccountType,
        institution: '',
        balance: 0,
        contributions: 0,
        employerMatch: 0,
        assetAllocation: { stocks: 0, bonds: 0, cash: 0, realEstate: 0, crypto: newAccountType.includes('crypto') ? 100 : 0, other: 0 },
        balanceHistory: [],
        holdings: [],
        wallets: [],
        notes: '',
      },
    })
    setNewAccountName('')
    setNewAccountType('crypto_wallet')
    return id
  }

  return (
    <div>
      <PageHeader
        title="Portfolio"
        description="Live holdings, crypto wallets, and price tracking"
        actions={
          <div className="flex items-center gap-2">
            {lastRefresh && <span className="text-[10px] text-slate-400">Updated {lastRefresh}</span>}
            <Button variant="secondary" onClick={refreshPrices} disabled={refreshing || !isElectron}>
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Refreshing...' : 'Refresh Prices'}
            </Button>
            <Button variant="secondary" onClick={() => { setWalletAccountId(data.accounts[0]?.id || ''); setWalletModal(true) }}>
              <Wallet size={13} /> Add Wallet
            </Button>
            <Button onClick={() => { setHoldingAccountId(data.accounts[0]?.id || ''); setHoldingModal(true) }}>
              <Plus size={13} /> Add Holding
            </Button>
          </div>
        }
      />

      {!isElectron && (
        <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
          Live prices require the desktop app. Prices won't update in the browser.
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Portfolio</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{formatCurrency(grandTotal)}</p>
          <p className="text-xs text-slate-500">
            {allHoldings.length} holdings · {allWallets.length} wallets
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Holdings Value</p>
          <p className="text-2xl font-bold text-brand-600 mt-1">{formatCurrency(totalHoldingsValue)}</p>
          <p className="text-xs text-slate-500">cost basis: {formatCurrency(totalCostBasis)}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Gain/Loss</p>
          <p className={`text-2xl font-bold mt-1 ${totalGainLoss >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
            {totalGainLoss >= 0 ? '+' : ''}{formatCurrency(totalGainLoss)}
          </p>
          <p className={`text-xs ${totalGainLoss >= 0 ? 'text-emerald-500' : 'text-red-400'}`}>
            {totalGainLoss >= 0 ? '+' : ''}{formatPercent(totalGainPct)}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Wallet Value</p>
          <p className="text-2xl font-bold text-indigo-600 mt-1">{formatCurrency(totalWalletValue)}</p>
          <p className="text-xs text-slate-500">{allWallets.length} connected</p>
        </Card>
      </div>

      {/* Holdings table */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Holdings</CardTitle>
          <span className="text-xs text-slate-400">{allHoldings.length} positions</span>
        </CardHeader>

        {allHoldings.length === 0 ? (
          <div className="text-center py-10">
            <LineChart size={24} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm text-slate-400">No holdings yet. Add stock or crypto positions to track.</p>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100">
              <div className="col-span-2">Symbol</div>
              <div className="col-span-2">Account</div>
              <div className="col-span-1 text-right">Shares</div>
              <div className="col-span-1 text-right">Price</div>
              <div className="col-span-2 text-right">Value</div>
              <div className="col-span-1 text-right">Cost</div>
              <div className="col-span-2 text-right">Gain/Loss</div>
              <div className="col-span-1"></div>
            </div>

            {allHoldings.map(({ account, holding }) => {
              const value = holding.lastPrice * holding.shares
              const gain = value - holding.costBasis
              const gainPct = holding.costBasis > 0 ? (gain / holding.costBasis) * 100 : 0
              const isCrypto = isCryptoSymbol(holding.symbol)

              return (
                <div key={`${account.id}-${holding.symbol}`} className="grid grid-cols-12 gap-2 px-3 py-2.5 items-center border-b border-slate-50 last:border-0">
                  <div className="col-span-2">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                        isCrypto ? 'bg-purple-50 text-purple-600' : 'bg-blue-50 text-blue-600'
                      }`}>
                        {isCrypto ? 'CRYPTO' : 'STOCK'}
                      </span>
                      <span className="text-sm font-bold text-slate-800">{holding.symbol}</span>
                    </div>
                  </div>
                  <div className="col-span-2">
                    <p className="text-xs text-slate-500 truncate">{account.name}</p>
                  </div>
                  <div className="col-span-1 text-right">
                    <p className="text-xs font-medium text-slate-700">{holding.shares.toLocaleString()}</p>
                  </div>
                  <div className="col-span-1 text-right">
                    <p className="text-xs text-slate-700">
                      {holding.lastPrice > 0 ? formatCurrency(holding.lastPrice) : '—'}
                    </p>
                  </div>
                  <div className="col-span-2 text-right">
                    <p className="text-sm font-semibold text-slate-800">
                      {holding.lastPrice > 0 ? formatCurrency(value) : '—'}
                    </p>
                  </div>
                  <div className="col-span-1 text-right">
                    <p className="text-xs text-slate-500">{formatCurrency(holding.costBasis)}</p>
                  </div>
                  <div className="col-span-2 text-right">
                    {holding.lastPrice > 0 ? (
                      <div className="flex items-center justify-end gap-1">
                        {gain >= 0 ? <TrendingUp size={11} className="text-emerald-500" /> : <TrendingDown size={11} className="text-red-500" />}
                        <span className={`text-xs font-semibold ${gain >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          {gain >= 0 ? '+' : ''}{formatCurrency(gain)} ({gainPct >= 0 ? '+' : ''}{gainPct.toFixed(1)}%)
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </div>
                  <div className="col-span-1 text-right">
                    <button
                      onClick={() => removeHolding(account.id, holding.symbol)}
                      className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Wallets */}
      <Card>
        <CardHeader>
          <CardTitle>Crypto Wallets</CardTitle>
          <span className="text-xs text-slate-400">{allWallets.length} wallets</span>
        </CardHeader>

        {allWallets.length === 0 ? (
          <div className="text-center py-10">
            <Wallet size={24} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm text-slate-400">No wallets connected. Add a wallet address to auto-track balances.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {allWallets.map(({ account, wallet }) => (
              <div key={`${account.id}-${wallet.address}`} className="flex items-center justify-between py-3 px-3 border-b border-slate-50 last:border-0">
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-indigo-50 text-indigo-600 uppercase">
                    {wallet.chain}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-slate-800">{wallet.label}</p>
                    <p className="text-[10px] text-slate-400 font-mono">
                      {wallet.address.slice(0, 8)}...{wallet.address.slice(-6)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-xs text-slate-500">
                      {wallet.lastBalance > 0 ? `${wallet.lastBalance.toFixed(4)} ${wallet.chain === 'bitcoin' ? 'BTC' : wallet.chain === 'solana' ? 'SOL' : 'ETH'}` : 'Not fetched'}
                    </p>
                    <p className="text-sm font-bold text-slate-800">
                      {wallet.lastValueUSD > 0 ? formatCurrency(wallet.lastValueUSD) : '—'}
                    </p>
                  </div>
                  <div className="text-xs text-slate-400">{account.name}</div>
                  <button
                    onClick={() => removeWallet(account.id, wallet.address)}
                    className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Add Holding Modal */}
      <Modal open={holdingModal} onClose={() => setHoldingModal(false)} title="Add Holding">
        <div className="space-y-4">
          <Select
            label="Account"
            value={holdingAccountId}
            onChange={v => { setHoldingAccountId(v); if (v !== '__new__') setNewAccountName('') }}
            options={holdingAccountOptions}
          />
          {holdingAccountId === '__new__' && (
            <div className="p-3 bg-slate-50 rounded-lg space-y-3">
              <Select
                label="Account Type"
                value={newAccountType}
                onChange={v => setNewAccountType(v as AccountType)}
                options={NEW_ACCOUNT_TYPES}
              />
              <Input
                label="Account Name (optional)"
                value={newAccountName}
                onChange={setNewAccountName}
                placeholder={ACCOUNT_TYPE_LABELS[newAccountType]}
              />
            </div>
          )}
          <Input
            label="Symbol (e.g. AAPL, MSFT, BTC, ETH)"
            value={holdingForm.symbol}
            onChange={v => setHoldingForm({ ...holdingForm, symbol: v })}
            placeholder="AAPL"
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Shares / Quantity"
              type="number"
              value={holdingForm.shares || ''}
              onChange={v => setHoldingForm({ ...holdingForm, shares: Number(v) })}
            />
            <Input
              label="Total Cost Basis"
              type="number"
              value={holdingForm.costBasis || ''}
              onChange={v => setHoldingForm({ ...holdingForm, costBasis: Number(v) })}
              prefix="$"
            />
          </div>
          {holdingForm.symbol && isCryptoSymbol(holdingForm.symbol) && (
            <p className="text-xs text-purple-600 bg-purple-50 px-3 py-2 rounded">
              Detected as crypto — will use CoinGecko for price data
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setHoldingModal(false)}>Cancel</Button>
            <Button onClick={addHolding}>Add Holding</Button>
          </div>
        </div>
      </Modal>

      {/* Add Wallet Modal */}
      <Modal open={walletModal} onClose={() => setWalletModal(false)} title="Add Crypto Wallet">
        <div className="space-y-4">
          <Select
            label="Account"
            value={walletAccountId}
            onChange={v => { setWalletAccountId(v); if (v !== '__new__') setNewAccountName('') }}
            options={walletAccountOptions}
          />
          {walletAccountId === '__new__' && (
            <div className="p-3 bg-slate-50 rounded-lg">
              <Input
                label="Wallet Account Name (optional)"
                value={newAccountName}
                onChange={setNewAccountName}
                placeholder="e.g. Solflare Wallet, Phantom, Ledger"
              />
              <p className="text-[10px] text-slate-400 mt-1">Creates a new Crypto Wallet account</p>
            </div>
          )}
          <Select
            label="Blockchain"
            value={walletForm.chain}
            onChange={v => setWalletForm({ ...walletForm, chain: v as WalletChain })}
            options={CHAIN_OPTIONS}
          />
          <Input
            label="Wallet Address"
            value={walletForm.address}
            onChange={v => setWalletForm({ ...walletForm, address: v })}
            placeholder="0x... or bc1... or ..."
          />
          <Input
            label="Label (optional)"
            value={walletForm.label}
            onChange={v => setWalletForm({ ...walletForm, label: v })}
            placeholder="e.g. Main ETH Wallet"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setWalletModal(false)}>Cancel</Button>
            <Button onClick={addWallet}>Add Wallet</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
