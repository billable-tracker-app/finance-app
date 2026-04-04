import { useMemo, useState } from 'react'
import { PieChart as PieChartIcon, ChevronDown, X, Globe, BarChart3 } from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, EmptyState } from '../components/Card'
import { formatCurrency, formatPercent, formatCompactCurrency } from '../utils'
import { ACCOUNT_TYPE_LABELS, AccountType } from '../types'

// ── Simple asset-level colors (for top cards + stacked bar) ──
const ASSET_COLORS: Record<string, string> = {
  stocks: '#0c8ee7', bonds: '#f59e0b', cash: '#10b981',
  realEstate: '#8b5cf6', crypto: '#ec4899', other: '#94a3b8', unallocated: '#cbd5e1',
}
const ASSET_LABELS: Record<string, string> = {
  stocks: 'Stocks', bonds: 'Bonds', cash: 'Cash', realEstate: 'Real Estate',
  crypto: 'Crypto', other: 'Other', unallocated: 'Unallocated',
}

// ── Hierarchical category system ──
// Each ticker maps to one or more { broad, sub, pct } entries.
// Factor/strategy ETFs live under "US Equity" with a descriptive sub-label.
interface CatEntry { broad: string; sub: string; pct: number }

const TICKER_CATS: Record<string, CatEntry[]> = {
  // Broad index
  VOO:    [{ broad: 'US Equity', sub: 'Large Cap Core', pct: 100 }],
  VT:     [{ broad: 'US Equity', sub: 'Large Cap Core', pct: 58 },
           { broad: 'US Equity', sub: 'Mid & Small Cap', pct: 8 },
           { broad: 'International', sub: 'Developed Markets', pct: 24 },
           { broad: 'International', sub: 'Emerging Markets', pct: 10 }],
  // Factor / strategy (all US large cap under the hood)
  SCHD:   [{ broad: 'US Equity', sub: 'Dividend', pct: 100 }],
  SPMO:   [{ broad: 'US Equity', sub: 'Momentum', pct: 100 }],
  SPHQ:   [{ broad: 'US Equity', sub: 'Quality', pct: 100 }],
  FNDX:   [{ broad: 'US Equity', sub: 'Large Cap Core', pct: 100 }],
  // Sector
  XAR:    [{ broad: 'US Equity', sub: 'Defense & Aero', pct: 100 }],
  FANG:   [{ broad: 'US Equity', sub: 'Energy', pct: 100 }],
  SCHW:   [{ broad: 'US Equity', sub: 'Financials', pct: 100 }],
  // Small / mid individual
  RUM:    [{ broad: 'US Equity', sub: 'Mid & Small Cap', pct: 100 }],
  B:      [{ broad: 'US Equity', sub: 'Mid & Small Cap', pct: 100 }],
  PENN:   [{ broad: 'US Equity', sub: 'Mid & Small Cap', pct: 100 }],
  PTON:   [{ broad: 'US Equity', sub: 'Mid & Small Cap', pct: 100 }],
  // Crypto ETFs & native tokens
  FBTC:   [{ broad: 'Crypto', sub: 'Bitcoin', pct: 100 }],
  ETH:    [{ broad: 'Crypto', sub: 'Ethereum', pct: 100 }],
  BTC:    [{ broad: 'Crypto', sub: 'Bitcoin', pct: 100 }],
  SOL:    [{ broad: 'Crypto', sub: 'Altcoins', pct: 100 }],
  AVAX:   [{ broad: 'Crypto', sub: 'Altcoins', pct: 100 }],
  CBETH:  [{ broad: 'Crypto', sub: 'Ethereum', pct: 100 }],
  WSTETH: [{ broad: 'Crypto', sub: 'Ethereum', pct: 100 }],
  WBTC:   [{ broad: 'Crypto', sub: 'Bitcoin', pct: 100 }],
  WEETH:  [{ broad: 'Crypto', sub: 'Ethereum', pct: 100 }],
  MOOBIFI:[{ broad: 'Crypto', sub: 'DeFi', pct: 100 }],
  JLP:    [{ broad: 'Crypto', sub: 'DeFi', pct: 100 }],
  POL:    [{ broad: 'Crypto', sub: 'Altcoins', pct: 100 }],
  CBBTC:  [{ broad: 'Crypto', sub: 'Bitcoin', pct: 100 }],
  // Gold / commodities
  GLDM:   [{ broad: 'Gold & Commodities', sub: 'Gold', pct: 100 }],
  PAXG:   [{ broad: 'Gold & Commodities', sub: 'Gold (Tokenized)', pct: 100 }],
  XAUT:   [{ broad: 'Gold & Commodities', sub: 'Gold (Tokenized)', pct: 100 }],
  // Cash & stablecoins
  FDRXX:  [{ broad: 'Cash', sub: 'Money Market', pct: 100 }],
  USDC:   [{ broad: 'Cash', sub: 'Stablecoins', pct: 100 }],
  USDZ:   [{ broad: 'Cash', sub: 'Stablecoins', pct: 100 }],
  EUSD:   [{ broad: 'Cash', sub: 'Stablecoins', pct: 100 }],
}

// ── Color palettes ──
const BROAD_COLORS: Record<string, string> = {
  'US Equity':          '#0c8ee7',
  'International':      '#8b5cf6',
  'Crypto':             '#ec4899',
  'Gold & Commodities': '#eab308',
  'Cash':               '#10b981',
  'Other':              '#94a3b8',
}

// Subcategory colors — shades within each broad family
const SUB_COLORS: Record<string, string> = {
  // US Equity
  'US Equity|Large Cap Core': '#0c8ee7',
  'US Equity|Dividend':       '#0891b2',
  'US Equity|Momentum':       '#6366f1',
  'US Equity|Quality':        '#818cf8',
  'US Equity|Mid & Small Cap':'#38bdf8',
  'US Equity|Energy':         '#f97316',
  'US Equity|Defense & Aero': '#475569',
  'US Equity|Financials':     '#0ea5e9',
  // International
  'International|Developed Markets': '#8b5cf6',
  'International|Emerging Markets':  '#c084fc',
  // Crypto
  'Crypto|Bitcoin':   '#ec4899',
  'Crypto|Ethereum':  '#f472b6',
  'Crypto|Altcoins':  '#fb7185',
  'Crypto|DeFi':      '#fda4af',
  // Gold
  'Gold & Commodities|Gold':            '#eab308',
  'Gold & Commodities|Gold (Tokenized)':'#ca8a04',
  // Cash
  'Cash|Money Market': '#10b981',
  'Cash|Stablecoins':  '#34d399',
  'Cash|Savings':      '#6ee7b7',
}

function getSubColor(broad: string, sub: string): string {
  return SUB_COLORS[`${broad}|${sub}`] || BROAD_COLORS[broad] || '#94a3b8'
}

// ── Types for breakdown data ──
interface BroadSlice { name: string; value: number; color: string; pct: number }
interface SubSlice   { name: string; broad: string; value: number; color: string; pct: number }
interface HoldingItem { symbol: string; shares: number; lastPrice: number; value: number; broad: string; sub: string; color: string }

interface BreakdownResult {
  broad: BroadSlice[]
  sub: SubSlice[]
  holdings: HoldingItem[]
  totalValue: number
}

/** Compute hierarchical breakdown from a list of holdings + optional cash-type balance */
function computeBreakdown(
  allHoldings: { symbol: string; shares: number; lastPrice: number }[],
  accountBalance: number,
  assetAllocation?: any,
): BreakdownResult {
  const broadTotals: Record<string, number> = {}
  const subTotals: Record<string, Record<string, number>> = {}
  const holdingItems: HoldingItem[] = []
  let totalValue = 0

  for (const h of allHoldings) {
    const val = (h.shares || 0) * (h.lastPrice || 0)
    if (val <= 0) continue
    totalValue += val

    const cats = TICKER_CATS[h.symbol]
    if (cats) {
      for (const c of cats) {
        const amt = val * (c.pct / 100)
        broadTotals[c.broad] = (broadTotals[c.broad] || 0) + amt
        if (!subTotals[c.broad]) subTotals[c.broad] = {}
        subTotals[c.broad][c.sub] = (subTotals[c.broad][c.sub] || 0) + amt
      }
      const primary = cats[0]
      holdingItems.push({ symbol: h.symbol, shares: h.shares, lastPrice: h.lastPrice, value: val, broad: primary.broad, sub: primary.sub, color: getSubColor(primary.broad, primary.sub) })
    } else {
      broadTotals['Other'] = (broadTotals['Other'] || 0) + val
      if (!subTotals['Other']) subTotals['Other'] = {}
      subTotals['Other'][h.symbol] = (subTotals['Other'][h.symbol] || 0) + val
      holdingItems.push({ symbol: h.symbol, shares: h.shares, lastPrice: h.lastPrice, value: val, broad: 'Other', sub: h.symbol, color: '#94a3b8' })
    }
  }

  // Cash remainder (balance minus holdings value)
  const cashRemainder = accountBalance - totalValue
  if (cashRemainder > 1) {
    broadTotals['Cash'] = (broadTotals['Cash'] || 0) + cashRemainder
    if (!subTotals['Cash']) subTotals['Cash'] = {}
    subTotals['Cash']['Savings'] = (subTotals['Cash']['Savings'] || 0) + cashRemainder
    totalValue += cashRemainder
  }

  // Handle accounts with no holdings — use assetAllocation
  if (allHoldings.length === 0 && assetAllocation) {
    const alloc = assetAllocation
    const allocSum = (alloc.stocks || 0) + (alloc.bonds || 0) + (alloc.cash || 0) +
                     (alloc.realEstate || 0) + (alloc.crypto || 0) + (alloc.other || 0)
    if (allocSum > 0) {
      totalValue = accountBalance
      if (alloc.stocks > 0) { broadTotals['US Equity'] = (broadTotals['US Equity'] || 0) + accountBalance * alloc.stocks / 100; if (!subTotals['US Equity']) subTotals['US Equity'] = {}; subTotals['US Equity']['Stocks'] = (subTotals['US Equity']['Stocks'] || 0) + accountBalance * alloc.stocks / 100 }
      if (alloc.cash > 0) { broadTotals['Cash'] = (broadTotals['Cash'] || 0) + accountBalance * alloc.cash / 100; if (!subTotals['Cash']) subTotals['Cash'] = {}; subTotals['Cash']['Savings'] = (subTotals['Cash']['Savings'] || 0) + accountBalance * alloc.cash / 100 }
      if (alloc.crypto > 0) { broadTotals['Crypto'] = (broadTotals['Crypto'] || 0) + accountBalance * alloc.crypto / 100; if (!subTotals['Crypto']) subTotals['Crypto'] = {}; subTotals['Crypto']['Crypto'] = (subTotals['Crypto']['Crypto'] || 0) + accountBalance * alloc.crypto / 100 }
      if (alloc.bonds > 0) { broadTotals['Other'] = (broadTotals['Other'] || 0) + accountBalance * alloc.bonds / 100; if (!subTotals['Other']) subTotals['Other'] = {}; subTotals['Other']['Bonds'] = (subTotals['Other']['Bonds'] || 0) + accountBalance * alloc.bonds / 100 }
      if (alloc.realEstate > 0) { broadTotals['Other'] = (broadTotals['Other'] || 0) + accountBalance * alloc.realEstate / 100; if (!subTotals['Other']) subTotals['Other'] = {}; subTotals['Other']['Real Estate'] = (subTotals['Other']['Real Estate'] || 0) + accountBalance * alloc.realEstate / 100 }
      if (alloc.other > 0) { broadTotals['Other'] = (broadTotals['Other'] || 0) + accountBalance * alloc.other / 100; if (!subTotals['Other']) subTotals['Other'] = {}; subTotals['Other']['Other'] = (subTotals['Other']['Other'] || 0) + accountBalance * alloc.other / 100 }
    } else if (accountBalance > 0) {
      totalValue = accountBalance
      broadTotals['Other'] = accountBalance
      subTotals['Other'] = { Unallocated: accountBalance }
    }
  }

  if (totalValue === 0) return { broad: [], sub: [], holdings: [], totalValue: 0 }

  const broad = Object.entries(broadTotals)
    .filter(([, v]) => v > 0.5)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: BROAD_COLORS[name] || '#94a3b8', pct: (value / totalValue) * 100 }))

  const sub: SubSlice[] = []
  // Keep subcategories in same order as their broad parent
  for (const b of broad) {
    const subs = subTotals[b.name] || {}
    Object.entries(subs)
      .filter(([, v]) => v > 0.5)
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, value]) => {
        sub.push({ name, broad: b.name, value, color: getSubColor(b.name, name), pct: (value / totalValue) * 100 })
      })
  }

  holdingItems.sort((a, b) => b.value - a.value)

  return { broad, sub, holdings: holdingItems, totalValue }
}

// ── Account type grouping ──
function getAccountGroupLabel(type: AccountType): string {
  switch (type) {
    case '401k': case 'roth_401k': case 'after_tax_401k': return '401(k)'
    case '403b': return '403(b)'
    case '457b': return '457(b)'
    case 'traditional_ira': case 'roth_ira': case 'sep_ira': case 'simple_ira': case 'rollover_ira': return 'IRA'
    default: return ACCOUNT_TYPE_LABELS[type]
  }
}

// ── Custom tooltip for the two-ring chart ──
function RingTooltip({ active, payload }: any) {
  if (!active || !payload?.[0]) return null
  const d = payload[0].payload
  return (
    <div className="bg-white rounded-lg shadow-lg border border-slate-200 px-3 py-2 text-xs">
      <p className="font-semibold text-slate-700">{d.broad ? `${d.broad} \u203a ${d.name}` : d.name}</p>
      <p className="text-slate-500 mt-0.5">{formatCurrency(d.value)} &middot; {formatPercent(d.pct)}</p>
    </div>
  )
}

// ── Two-ring donut component ──
function TwoRingChart({ breakdown }: { breakdown: BreakdownResult }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        {/* Inner ring — broad categories */}
        <Pie data={breakdown.broad} cx="50%" cy="50%" innerRadius={45} outerRadius={72} dataKey="value" paddingAngle={3} stroke="white" strokeWidth={2}>
          {breakdown.broad.map((e, i) => <Cell key={i} fill={e.color} />)}
        </Pie>
        {/* Outer ring — subcategories */}
        <Pie data={breakdown.sub} cx="50%" cy="50%" innerRadius={76} outerRadius={110} dataKey="value" paddingAngle={1.5} cornerRadius={2} stroke="white" strokeWidth={1.5}>
          {breakdown.sub.map((e, i) => <Cell key={i} fill={e.color} />)}
        </Pie>
        <Tooltip content={<RingTooltip />} />
      </PieChart>
    </ResponsiveContainer>
  )
}

// ── Legend with grouped subcategories ──
function CategoryLegend({ breakdown }: { breakdown: BreakdownResult }) {
  return (
    <div className="space-y-4">
      {breakdown.broad.map(b => {
        const subs = breakdown.sub.filter(s => s.broad === b.name)
        return (
          <div key={b.name}>
            {/* Broad category header */}
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: b.color }} />
                <span className="text-[13px] font-semibold text-slate-700">{b.name}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-slate-400">{formatPercent(b.pct)}</span>
                <span className="text-[13px] font-semibold text-slate-800 w-24 text-right">{formatCurrency(b.value)}</span>
              </div>
            </div>
            {/* Subcategories indented */}
            {subs.length > 1 && (
              <div className="ml-5 space-y-1">
                {subs.map(s => (
                  <div key={s.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: s.color }} />
                      <span className="text-xs text-slate-500">{s.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] text-slate-400">{formatPercent(s.pct)}</span>
                      <span className="text-xs text-slate-600 w-24 text-right">{formatCurrency(s.value)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ══════════════════════════════════════════════════════
// Main component
// ══════════════════════════════════════════════════════
export default function Allocation() {
  const { data } = useStore()
  const [showDetailedTypes, setShowDetailedTypes] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>('__overall__')

  const totalBalance = useMemo(() => data.accounts.reduce((s, a) => s + a.balance, 0), [data.accounts])

  // ── Overall breakdown (all accounts combined) ──
  const overallBreakdown = useMemo(() => {
    const allHoldings: { symbol: string; shares: number; lastPrice: number }[] = []
    let totalBal = 0
    for (const a of data.accounts) {
      totalBal += a.balance
      for (const h of a.holdings || []) allHoldings.push(h)
      for (const w of a.wallets || []) for (const h of (w as any).holdings || []) allHoldings.push(h)
    }
    // For accounts with no holdings, add their balance categorized by assetAllocation
    // We handle this by computing each account separately and merging
    const broadTotals: Record<string, number> = {}
    const subTotals: Record<string, Record<string, number>> = {}
    const holdingItems: HoldingItem[] = []
    let totalValue = 0

    for (const a of data.accounts) {
      const acctResult = computeBreakdown(
        [...(a.holdings || []), ...(a.wallets || []).flatMap((w: any) => (w.holdings || []))],
        a.balance,
        a.assetAllocation,
      )
      totalValue += acctResult.totalValue
      for (const b of acctResult.broad) broadTotals[b.name] = (broadTotals[b.name] || 0) + b.value
      for (const s of acctResult.sub) {
        if (!subTotals[s.broad]) subTotals[s.broad] = {}
        subTotals[s.broad][s.name] = (subTotals[s.broad][s.name] || 0) + s.value
      }
      holdingItems.push(...acctResult.holdings)
    }

    if (totalValue === 0) return { broad: [], sub: [], holdings: [], totalValue: 0 } as BreakdownResult

    const broad = Object.entries(broadTotals)
      .filter(([, v]) => v > 0.5)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({ name, value, color: BROAD_COLORS[name] || '#94a3b8', pct: (value / totalValue) * 100 }))

    const sub: SubSlice[] = []
    for (const b of broad) {
      const subs = subTotals[b.name] || {}
      Object.entries(subs)
        .filter(([, v]) => v > 0.5)
        .sort((a, b) => b[1] - a[1])
        .forEach(([name, value]) => sub.push({ name, broad: b.name, value, color: getSubColor(b.name, name), pct: (value / totalValue) * 100 }))
    }

    // Dedupe holdings by symbol
    const merged: Record<string, HoldingItem> = {}
    for (const h of holdingItems) {
      if (merged[h.symbol]) { merged[h.symbol].shares += h.shares; merged[h.symbol].value += h.value }
      else merged[h.symbol] = { ...h }
    }
    const holdings = Object.values(merged).sort((a, b) => b.value - a.value)

    return { broad, sub, holdings, totalValue } as BreakdownResult
  }, [data.accounts])

  // ── Equities-only breakdown (US Equity + International from all accounts) ──
  const equitiesBreakdown = useMemo((): BreakdownResult => {
    const equityBroads = ['US Equity', 'International']
    const broad = overallBreakdown.broad.filter(b => equityBroads.includes(b.name))
    const sub = overallBreakdown.sub.filter(s => equityBroads.includes(s.broad))
    const holdings = overallBreakdown.holdings.filter(h => equityBroads.includes(h.broad))
    const totalValue = broad.reduce((s, b) => s + b.value, 0)
    if (totalValue === 0) return { broad: [], sub: [], holdings: [], totalValue: 0 }
    // Recalculate percentages relative to equities total
    return {
      broad: broad.map(b => ({ ...b, pct: (b.value / totalValue) * 100 })),
      sub: sub.map(s => ({ ...s, pct: (s.value / totalValue) * 100 })),
      holdings,
      totalValue,
    }
  }, [overallBreakdown])

  // ── Per-account breakdown ──
  const selectedBreakdown = useMemo(() => {
    if (selectedAccountId === '__overall__') return overallBreakdown
    if (selectedAccountId === '__equities__') return equitiesBreakdown
    const acct = data.accounts.find(a => a.id === selectedAccountId)
    if (!acct) return { broad: [], sub: [], holdings: [], totalValue: 0 } as BreakdownResult
    return computeBreakdown(
      [...(acct.holdings || []), ...(acct.wallets || []).flatMap((w: any) => (w.holdings || []))],
      acct.balance,
      acct.assetAllocation,
    )
  }, [selectedAccountId, data.accounts, overallBreakdown, equitiesBreakdown])

  // ── Simple overall allocation (for top card) ──
  const overallAllocation = useMemo(() => {
    if (totalBalance === 0) return []
    const totals: Record<string, number> = { stocks: 0, bonds: 0, cash: 0, realEstate: 0, crypto: 0, other: 0, unallocated: 0 }
    data.accounts.forEach(a => {
      const alloc = a.assetAllocation
      const allocSum = (alloc.stocks || 0) + (alloc.bonds || 0) + (alloc.cash || 0) +
                       (alloc.realEstate || 0) + (alloc.crypto || 0) + (alloc.other || 0)
      if (allocSum === 0 && a.balance > 0) totals.unallocated += a.balance
      else {
        totals.stocks += a.balance * (alloc.stocks / 100); totals.bonds += a.balance * (alloc.bonds / 100)
        totals.cash += a.balance * (alloc.cash / 100); totals.realEstate += a.balance * (alloc.realEstate / 100)
        totals.crypto += a.balance * (alloc.crypto / 100); totals.other += a.balance * (alloc.other / 100)
      }
    })
    return Object.entries(totals).filter(([, v]) => v > 0).map(([key, value]) => ({
      name: ASSET_LABELS[key], value: Math.round(value), pct: (value / totalBalance) * 100,
      color: ASSET_COLORS[key],
    }))
  }, [data.accounts, totalBalance])

  // ── Per-account stacked bar data ──
  const accountAllocations = useMemo(() => {
    return data.accounts.filter(a => a.balance > 0).sort((a, b) => b.balance - a.balance).map(a => {
      const alloc = a.assetAllocation
      const allocSum = (alloc.stocks || 0) + (alloc.bonds || 0) + (alloc.cash || 0) +
                       (alloc.realEstate || 0) + (alloc.crypto || 0) + (alloc.other || 0)
      return {
        id: a.id, name: a.name, type: ACCOUNT_TYPE_LABELS[a.type], balance: a.balance,
        stocks: allocSum > 0 ? a.balance * (alloc.stocks / 100) : 0,
        bonds: allocSum > 0 ? a.balance * (alloc.bonds / 100) : 0,
        cash: allocSum > 0 ? a.balance * (alloc.cash / 100) : 0,
        realEstate: allocSum > 0 ? a.balance * (alloc.realEstate / 100) : 0,
        crypto: allocSum > 0 ? a.balance * (alloc.crypto / 100) : 0,
        other: allocSum > 0 ? a.balance * (alloc.other / 100) : 0,
        unallocated: allocSum === 0 ? a.balance : 0,
      }
    })
  }, [data.accounts])

  // ── Account type breakdown ──
  const accountTypeBreakdown = useMemo(() => {
    const groups: Record<string, number> = {}
    data.accounts.forEach(a => {
      const label = showDetailedTypes ? ACCOUNT_TYPE_LABELS[a.type] : getAccountGroupLabel(a.type)
      groups[label] = (groups[label] || 0) + a.balance
    })
    return Object.entries(groups).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  }, [data.accounts, showDetailedTypes])

  const ACCOUNT_COLORS = ['#0c8ee7', '#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#ec4899', '#94a3b8']

  if (data.accounts.length === 0) {
    return (
      <div>
        <PageHeader title="Asset Allocation" description="Portfolio breakdown across all accounts" />
        <EmptyState icon={PieChartIcon} title="No accounts to analyze"
          description="Add accounts with balances and asset allocations to see your portfolio breakdown." />
      </div>
    )
  }

  const selectedAccount = selectedAccountId && selectedAccountId !== '__overall__'
    ? data.accounts.find(a => a.id === selectedAccountId) : null

  return (
    <div>
      <PageHeader title="Asset Allocation" description={`${formatCurrency(totalBalance)} across ${data.accounts.length} accounts`} />

      <div className="grid grid-cols-2 gap-6">
        {/* Overall Pie Chart */}
        <Card>
          <CardHeader><CardTitle>Overall Allocation</CardTitle></CardHeader>
          {overallAllocation.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={overallAllocation} cx="50%" cy="50%" innerRadius={55} outerRadius={85} dataKey="value" paddingAngle={2}>
                    {overallAllocation.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => formatCurrency(v)} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2 mt-3">
                {overallAllocation.map(item => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-slate-600">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-400">{formatPercent(item.pct)}</span>
                      <span className="font-medium text-slate-800 w-20 text-right">{formatCurrency(item.value)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-400 text-center py-8">Set asset allocations on your accounts</p>
          )}
        </Card>

        {/* By Account Type */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <CardTitle>By Account Type</CardTitle>
              <button onClick={() => setShowDetailedTypes(!showDetailedTypes)}
                className="text-[10px] font-medium text-brand-600 hover:text-brand-700 transition-colors">
                {showDetailedTypes ? 'Combined' : 'Detailed'}
              </button>
            </div>
          </CardHeader>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={accountTypeBreakdown} cx="50%" cy="50%" innerRadius={55} outerRadius={85} dataKey="value" paddingAngle={2}>
                {accountTypeBreakdown.map((_, i) => <Cell key={i} fill={ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={(v: number) => formatCurrency(v)} />
            </PieChart>
          </ResponsiveContainer>
          <div className="space-y-2 mt-3">
            {accountTypeBreakdown.map((item, i) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: ACCOUNT_COLORS[i % ACCOUNT_COLORS.length] }} />
                  <span className="text-slate-600">{item.name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-400">{formatPercent((item.value / totalBalance) * 100)}</span>
                  <span className="font-medium text-slate-800 w-20 text-right">{formatCurrency(item.value)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Per-Account Stacked Bar */}
      {accountAllocations.length > 0 && (
        <Card className="mt-6">
          <CardHeader><CardTitle>Allocation by Account</CardTitle></CardHeader>
          <ResponsiveContainer width="100%" height={Math.max(200, accountAllocations.length * 45)}>
            <BarChart data={accountAllocations} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={formatCompactCurrency} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={140} />
              <Tooltip formatter={(v: number) => formatCurrency(v)} />
              <Bar dataKey="stocks" name="Stocks" stackId="a" fill={ASSET_COLORS.stocks} />
              <Bar dataKey="bonds" name="Bonds" stackId="a" fill={ASSET_COLORS.bonds} />
              <Bar dataKey="cash" name="Cash" stackId="a" fill={ASSET_COLORS.cash} />
              <Bar dataKey="realEstate" name="Real Estate" stackId="a" fill={ASSET_COLORS.realEstate} />
              <Bar dataKey="crypto" name="Crypto" stackId="a" fill={ASSET_COLORS.crypto} />
              <Bar dataKey="other" name="Other" stackId="a" fill={ASSET_COLORS.other} />
              <Bar dataKey="unallocated" name="Unallocated" stackId="a" fill={ASSET_COLORS.unallocated} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* ═══ Deep Dive ═══ */}
      <Card className="mt-6">
        <CardHeader><CardTitle>Deep Dive</CardTitle></CardHeader>

        {/* Account selector pills */}
        <div className="flex flex-wrap gap-2 mb-5">
          {/* Overall pill */}
          <button
            onClick={() => setSelectedAccountId('__overall__')}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-all ${
              selectedAccountId === '__overall__'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Globe size={13} />
            All Accounts
          </button>
          <button
            onClick={() => setSelectedAccountId('__equities__')}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-all ${
              selectedAccountId === '__equities__'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <BarChart3 size={13} />
            Equities
          </button>
          {data.accounts
            .filter(a => a.balance > 0)
            .sort((a, b) => b.balance - a.balance)
            .map(a => {
              const isSelected = selectedAccountId === a.id
              return (
                <button
                  key={a.id}
                  onClick={() => setSelectedAccountId(isSelected ? '__overall__' : a.id)}
                  className={`px-4 py-2 rounded-full text-xs font-medium transition-all ${
                    isSelected
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {a.name}
                </button>
              )
            })}
        </div>

        {/* Detail panel */}
        {selectedBreakdown.broad.length > 0 && (
          <div>
            {/* Header */}
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-base font-semibold text-slate-800">
                  {selectedAccountId === '__overall__' ? 'Total Portfolio Exposure'
                    : selectedAccountId === '__equities__' ? 'Equity Exposure'
                    : selectedAccount?.name}
                </h3>
                <p className="text-xs text-slate-400">
                  {selectedAccountId === '__overall__'
                    ? `${formatCurrency(selectedBreakdown.totalValue)} across ${data.accounts.length} accounts`
                    : selectedAccountId === '__equities__'
                    ? `${formatCurrency(selectedBreakdown.totalValue)} in stocks across all accounts`
                    : `${ACCOUNT_TYPE_LABELS[selectedAccount!.type]}${selectedAccount!.institution ? ` \u00b7 ${selectedAccount!.institution}` : ''} \u00b7 ${formatCurrency(selectedAccount!.balance)}`
                  }
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8">
              {/* Two-ring donut */}
              <div>
                <TwoRingChart breakdown={selectedBreakdown} />
                <div className="flex items-center justify-center gap-6 -mt-2 text-[10px] text-slate-400">
                  <span>Inner ring: broad category</span>
                  <span>Outer ring: subcategory</span>
                </div>
              </div>

              {/* Grouped legend */}
              <div className="py-2">
                <CategoryLegend breakdown={selectedBreakdown} />

                {/* Holdings list */}
                {selectedBreakdown.holdings.length > 0 && (
                  <div className="border-t border-slate-100 mt-4 pt-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      {selectedAccountId === '__overall__' ? 'All Holdings' : selectedAccountId === '__equities__' ? 'Equity Holdings' : 'Holdings'}
                    </p>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                      {selectedBreakdown.holdings.map((h, i) => (
                        <div key={`${h.symbol}-${i}`} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: h.color }} />
                            <span className="font-medium text-slate-700">{h.symbol}</span>
                            <span className="text-slate-400">
                              {h.shares < 1 ? h.shares.toFixed(6) : h.shares < 100 ? h.shares.toFixed(2) : h.shares.toFixed(1)} sh
                            </span>
                          </div>
                          <span className="font-medium text-slate-600">{formatCurrency(h.value)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
