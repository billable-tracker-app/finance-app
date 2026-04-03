import { useMemo } from 'react'
import { PieChart as PieChartIcon } from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, EmptyState } from '../components/Card'
import { formatCurrency, formatPercent, formatCompactCurrency } from '../utils'
import { ACCOUNT_TYPE_LABELS, AccountType } from '../types'

const ASSET_COLORS = {
  stocks: '#0c8ee7',
  bonds: '#f59e0b',
  cash: '#10b981',
  realEstate: '#8b5cf6',
  crypto: '#ec4899',
  other: '#94a3b8',
}

const ASSET_LABELS: Record<string, string> = {
  stocks: 'Stocks',
  bonds: 'Bonds',
  cash: 'Cash',
  realEstate: 'Real Estate',
  crypto: 'Crypto',
  other: 'Other',
}

export default function Allocation() {
  const { data } = useStore()

  const totalBalance = useMemo(() => data.accounts.reduce((s, a) => s + a.balance, 0), [data.accounts])

  // Overall asset allocation (weighted by account balance)
  const overallAllocation = useMemo(() => {
    if (totalBalance === 0) return []
    const totals: Record<string, number> = { stocks: 0, bonds: 0, cash: 0, realEstate: 0, crypto: 0, other: 0 }

    data.accounts.forEach(a => {
      const alloc = a.assetAllocation
      totals.stocks += a.balance * (alloc.stocks / 100)
      totals.bonds += a.balance * (alloc.bonds / 100)
      totals.cash += a.balance * (alloc.cash / 100)
      totals.realEstate += a.balance * (alloc.realEstate / 100)
      totals.crypto += a.balance * (alloc.crypto / 100)
      totals.other += a.balance * (alloc.other / 100)
    })

    return Object.entries(totals)
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({
        name: ASSET_LABELS[key],
        value: Math.round(value),
        pct: (value / totalBalance) * 100,
        color: ASSET_COLORS[key as keyof typeof ASSET_COLORS],
      }))
  }, [data.accounts, totalBalance])

  // Per-account allocation breakdown
  const accountAllocations = useMemo(() => {
    return data.accounts
      .filter(a => a.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .map(a => ({
        name: a.name,
        type: ACCOUNT_TYPE_LABELS[a.type],
        balance: a.balance,
        stocks: a.balance * (a.assetAllocation.stocks / 100),
        bonds: a.balance * (a.assetAllocation.bonds / 100),
        cash: a.balance * (a.assetAllocation.cash / 100),
        realEstate: a.balance * (a.assetAllocation.realEstate / 100),
        crypto: a.balance * (a.assetAllocation.crypto / 100),
        other: a.balance * (a.assetAllocation.other / 100),
      }))
  }, [data.accounts])

  // Account type breakdown
  const accountTypeBreakdown = useMemo(() => {
    const groups: Record<string, number> = {}
    data.accounts.forEach(a => {
      const label = ACCOUNT_TYPE_LABELS[a.type]
      groups[label] = (groups[label] || 0) + a.balance
    })
    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
  }, [data.accounts])

  const ACCOUNT_COLORS = ['#0c8ee7', '#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#ec4899']

  if (data.accounts.length === 0) {
    return (
      <div>
        <PageHeader title="Asset Allocation" description="Portfolio breakdown across all accounts" />
        <EmptyState
          icon={PieChartIcon}
          title="No accounts to analyze"
          description="Add accounts with balances and asset allocations to see your portfolio breakdown."
        />
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="Asset Allocation" description={`${formatCurrency(totalBalance)} across ${data.accounts.length} accounts`} />

      <div className="grid grid-cols-3 gap-6">
        {/* Overall Pie Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Overall Allocation</CardTitle>
          </CardHeader>
          {overallAllocation.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={overallAllocation} cx="50%" cy="50%" innerRadius={55} outerRadius={85} dataKey="value" paddingAngle={2}>
                    {overallAllocation.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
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
            <CardTitle>By Account Type</CardTitle>
          </CardHeader>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={accountTypeBreakdown} cx="50%" cy="50%" innerRadius={55} outerRadius={85} dataKey="value" paddingAngle={2}>
                {accountTypeBreakdown.map((_, i) => (
                  <Cell key={i} fill={ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]} />
                ))}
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

        {/* Tax Efficiency */}
        <Card>
          <CardHeader>
            <CardTitle>Tax Efficiency</CardTitle>
          </CardHeader>
          <div className="space-y-4">
            {[
              { label: 'Tax-Deferred', types: ['401k', 'traditional_ira'], color: '#0c8ee7' },
              { label: 'Tax-Free (Roth)', types: ['roth_401k', 'roth_ira'], color: '#10b981' },
              { label: 'Tax-Advantaged', types: ['hsa', '529'], color: '#8b5cf6' },
              { label: 'Taxable', types: ['brokerage', 'savings', 'checking', 'crypto', 'other', 'real_estate'], color: '#f59e0b' },
            ].map(group => {
              const amount = data.accounts
                .filter(a => group.types.includes(a.type))
                .reduce((s, a) => s + a.balance, 0)
              const pct = totalBalance > 0 ? (amount / totalBalance) * 100 : 0
              return (
                <div key={group.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: group.color }} />
                      <span className="text-slate-600">{group.label}</span>
                    </div>
                    <span className="font-medium text-slate-800">{formatPercent(pct)}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{ backgroundColor: group.color, width: `${pct}%` }} />
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{formatCurrency(amount)}</p>
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      {/* Per-Account Stacked Bar */}
      {accountAllocations.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Allocation by Account</CardTitle>
          </CardHeader>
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
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}
    </div>
  )
}
