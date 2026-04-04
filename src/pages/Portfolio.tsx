import { useState, useMemo, useEffect, useCallback } from 'react'
import { LineChart, Plus, RefreshCw, Trash2, Wallet } from 'lucide-react'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select, Modal } from '../components/Card'
import { formatCurrency, generateId } from '../utils'
import { Account, Holding, CryptoWallet, WalletChain, ACCOUNT_TYPE_LABELS, AccountType } from '../types'
import { CRYPTO_ID_MAP, usePriceRefresh } from '../usePriceRefresh'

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
  const { refreshPrices: globalRefresh } = usePriceRefresh()

  // Collect all holdings, split into stocks vs crypto
  const { stockHoldings, cryptoHoldings } = useMemo(() => {
    const stocks: { account: Account; holding: Holding }[] = []
    const crypto: { account: Account; holding: Holding }[] = []
    data.accounts.forEach(a => {
      (a.holdings || []).forEach(h => {
        if (isCryptoSymbol(h.symbol) || a.type === 'crypto' || a.type === 'crypto_wallet') {
          crypto.push({ account: a, holding: h })
        } else {
          stocks.push({ account: a, holding: h })
        }
      })
    })
    return { stockHoldings: stocks, cryptoHoldings: crypto }
  }, [data.accounts])

  const allHoldings = useMemo(() => [...stockHoldings, ...cryptoHoldings], [stockHoldings, cryptoHoldings])

  // Totals
  const totalHoldingsValue = useMemo(
    () => allHoldings.reduce((s, h) => s + (h.holding.lastPrice * h.holding.shares), 0),
    [allHoldings]
  )
  const totalStockValue = useMemo(
    () => stockHoldings.reduce((s, h) => s + (h.holding.lastPrice * h.holding.shares), 0),
    [stockHoldings]
  )
  const totalCryptoValue = useMemo(
    () => cryptoHoldings.reduce((s, h) => s + (h.holding.lastPrice * h.holding.shares), 0),
    [cryptoHoldings]
  )

  // Refresh all prices
  const refreshPrices = useCallback(async () => {
    if (!isElectron) return
    setRefreshing(true)
    await globalRefresh()
    setLastRefresh(new Date().toLocaleTimeString())
    setRefreshing(false)
  }, [globalRefresh, isElectron])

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
        tokens: [],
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
      tokens: [],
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
      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Portfolio</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{formatCurrency(totalHoldingsValue)}</p>
          <p className="text-xs text-slate-500">{allHoldings.length} positions</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Stocks / Funds</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{formatCurrency(totalStockValue)}</p>
          <p className="text-xs text-slate-500">{stockHoldings.length} positions</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Crypto</p>
          <p className="text-2xl font-bold text-purple-600 mt-1">{formatCurrency(totalCryptoValue)}</p>
          <p className="text-xs text-slate-500">{cryptoHoldings.length} positions</p>
        </Card>
      </div>

      {/* Stocks table */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Stocks & Funds</CardTitle>
          <span className="text-xs text-slate-400">{stockHoldings.length} positions</span>
        </CardHeader>

        {stockHoldings.length === 0 ? (
          <div className="text-center py-10">
            <LineChart size={24} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm text-slate-400">No stock holdings yet.</p>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100">
              <div className="col-span-2">Symbol</div>
              <div className="col-span-3">Account</div>
              <div className="col-span-2 text-right">Shares</div>
              <div className="col-span-2 text-right">Price</div>
              <div className="col-span-2 text-right">Value</div>
              <div className="col-span-1"></div>
            </div>

            {stockHoldings.map(({ account, holding }) => {
              const value = holding.lastPrice * holding.shares
              return (
                <div key={`${account.id}-${holding.symbol}`} className="grid grid-cols-12 gap-2 px-3 py-2.5 items-center border-b border-slate-50 last:border-0">
                  <div className="col-span-2">
                    <span className="text-sm font-bold text-slate-800">{holding.symbol}</span>
                  </div>
                  <div className="col-span-3">
                    <p className="text-xs text-slate-500 truncate">{account.name}</p>
                  </div>
                  <div className="col-span-2 text-right">
                    <p className="text-xs font-medium text-slate-700">{holding.shares.toLocaleString(undefined, { maximumFractionDigits: 4 })}</p>
                  </div>
                  <div className="col-span-2 text-right">
                    <p className="text-xs text-slate-700">{holding.lastPrice > 0 ? formatCurrency(holding.lastPrice) : '—'}</p>
                  </div>
                  <div className="col-span-2 text-right">
                    <p className="text-sm font-semibold text-slate-800">{holding.lastPrice > 0 ? formatCurrency(value) : '—'}</p>
                  </div>
                  <div className="col-span-1 text-right">
                    <button onClick={() => removeHolding(account.id, holding.symbol)} className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Crypto table */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Crypto</CardTitle>
          <span className="text-xs text-slate-400">{cryptoHoldings.length} positions</span>
        </CardHeader>

        {cryptoHoldings.length === 0 ? (
          <div className="text-center py-10">
            <Wallet size={24} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm text-slate-400">No crypto holdings yet.</p>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100">
              <div className="col-span-2">Token</div>
              <div className="col-span-3">Wallet / Exchange</div>
              <div className="col-span-2 text-right">Amount</div>
              <div className="col-span-2 text-right">Price</div>
              <div className="col-span-2 text-right">Value</div>
              <div className="col-span-1"></div>
            </div>

            {cryptoHoldings.map(({ account, holding }) => {
              const value = holding.lastPrice * holding.shares
              if (value < 20 && holding.lastPrice > 0) return null
              return (
                <div key={`${account.id}-${holding.symbol}`} className="grid grid-cols-12 gap-2 px-3 py-2.5 items-center border-b border-slate-50 last:border-0">
                  <div className="col-span-2">
                    <span className="text-sm font-bold text-purple-700">{holding.symbol}</span>
                  </div>
                  <div className="col-span-3">
                    <p className="text-xs text-slate-500 truncate">{account.name}</p>
                  </div>
                  <div className="col-span-2 text-right">
                    <p className="text-xs font-medium text-slate-700">{holding.shares < 1 ? holding.shares.toPrecision(4) : holding.shares.toLocaleString(undefined, { maximumFractionDigits: 4 })}</p>
                  </div>
                  <div className="col-span-2 text-right">
                    <p className="text-xs text-slate-700">{holding.lastPrice > 0 ? formatCurrency(holding.lastPrice) : '—'}</p>
                  </div>
                  <div className="col-span-2 text-right">
                    <p className="text-sm font-semibold text-slate-800">{holding.lastPrice > 0 ? formatCurrency(value) : '—'}</p>
                  </div>
                  <div className="col-span-1 text-right">
                    <button onClick={() => removeHolding(account.id, holding.symbol)} className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            })}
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

    </div>
  )
}
