import { useMemo, useEffect } from 'react'
import { TrendingUp } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, EmptyState } from '../components/Card'
import { formatCurrency, formatCompactCurrency, calculateNetWorth } from '../utils'
import { AccountType, NetWorthEntry } from '../types'

export default function NetWorth() {
  const { data, dispatch } = useStore()

  const currentNetWorth = useMemo(() => calculateNetWorth(data.accounts, data.liabilities), [data.accounts, data.liabilities])
  const totalAssets = useMemo(() => data.accounts.reduce((s, a) => s + a.balance, 0), [data.accounts])
  const totalLiabilities = useMemo(() => data.liabilities.reduce((s, l) => s + l.balance, 0), [data.liabilities])

  // Auto-snapshot: save a net worth entry whenever balances change (max once per day)
  useEffect(() => {
    if (totalAssets === 0 && totalLiabilities === 0) return

    const today = new Date().toISOString().split('T')[0]
    const existingToday = data.netWorthHistory.find(e => e.date.startsWith(today))

    const breakdown: Record<AccountType, number> = {} as any
    data.accounts.forEach(a => {
      breakdown[a.type] = (breakdown[a.type] || 0) + a.balance
    })

    const entry: NetWorthEntry = {
      date: new Date().toISOString(),
      totalAssets,
      totalLiabilities,
      netWorth: currentNetWorth,
      breakdown,
    }

    if (existingToday) {
      // Update today's snapshot if values changed
      if (existingToday.totalAssets !== totalAssets || existingToday.totalLiabilities !== totalLiabilities) {
        const updated = data.netWorthHistory.map(e =>
          e.date.startsWith(today) ? entry : e
        )
        dispatch({ type: 'SET_NET_WORTH_HISTORY', payload: updated })
      }
    } else {
      dispatch({ type: 'ADD_NET_WORTH_SNAPSHOT', payload: entry })
    }
  }, [totalAssets, totalLiabilities])

  const chartData = useMemo(() => {
    return data.netWorthHistory
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map(e => ({
        date: new Date(e.date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        rawDate: e.date,
        assets: e.totalAssets,
        liabilities: e.totalLiabilities,
        netWorth: e.netWorth,
      }))
  }, [data.netWorthHistory])

  const growth = useMemo(() => {
    if (chartData.length < 2) return null
    const first = chartData[0].netWorth
    const last = chartData[chartData.length - 1].netWorth
    const change = last - first
    const pct = first !== 0 ? (change / Math.abs(first)) * 100 : 0
    return { change, pct }
  }, [chartData])

  return (
    <div>
      <PageHeader
        title="Net Worth"
        description="Automatically tracked as you update account balances"
      />

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Net Worth</p>
          <p className="text-3xl font-bold text-slate-900 mt-1">{formatCurrency(currentNetWorth)}</p>
          {growth && (
            <p className={`text-sm font-medium mt-1 ${growth.change >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
              {growth.change >= 0 ? '+' : ''}{formatCurrency(growth.change)} ({growth.pct.toFixed(1)}%) all time
            </p>
          )}
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Assets</p>
          <p className="text-3xl font-bold text-emerald-600 mt-1">{formatCurrency(totalAssets)}</p>
          <p className="text-xs text-slate-500 mt-1">{data.accounts.length} accounts</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Liabilities</p>
          <p className="text-3xl font-bold text-red-500 mt-1">{formatCurrency(totalLiabilities)}</p>
          <p className="text-xs text-slate-500 mt-1">{data.liabilities.length} debts</p>
        </Card>
      </div>

      {/* Chart */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Net Worth History</CardTitle>
          <span className="text-xs text-slate-500">{data.netWorthHistory.length} data points</span>
        </CardHeader>
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={350}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="nwAssets" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.1} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="nwNet" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0c8ee7" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="#0c8ee7" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={formatCompactCurrency} width={65} />
              <Tooltip formatter={(v: number) => formatCurrency(v)} labelStyle={{ fontSize: 12 }} />
              <Area type="monotone" dataKey="assets" name="Assets" stroke="#10b981" strokeWidth={1.5} fill="url(#nwAssets)" />
              <Area type="monotone" dataKey="netWorth" name="Net Worth" stroke="#0c8ee7" strokeWidth={2} fill="url(#nwNet)" />
              <Area type="monotone" dataKey="liabilities" name="Liabilities" stroke="#ef4444" strokeWidth={1.5} fill="none" strokeDasharray="4 4" />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState
            icon={TrendingUp}
            title="No data yet"
            description="Add account balances and your net worth will be tracked automatically over time."
          />
        )}
      </Card>

      {/* Snapshot History */}
      {data.netWorthHistory.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <div className="space-y-2">
            {[...data.netWorthHistory]
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .map((entry, i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b border-slate-50 last:border-0">
                <div>
                  <p className="text-sm font-medium text-slate-700">
                    {new Date(entry.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                  </p>
                  <p className="text-xs text-slate-500">
                    Assets: {formatCurrency(entry.totalAssets)} · Liabilities: {formatCurrency(entry.totalLiabilities)}
                  </p>
                </div>
                <p className="text-lg font-bold text-slate-900">{formatCurrency(entry.netWorth)}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
