import { useMemo } from 'react'
import { Wallet, TrendingUp, DollarSign, PiggyBank, Target, ArrowUpRight } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, StatCard, PageHeader } from '../components/Card'
import { formatCurrency, formatPercent, calculateNetWorth, formatCompactCurrency } from '../utils'
import { ACCOUNT_TYPE_LABELS, AccountType } from '../types'

const COLORS = ['#0c8ee7', '#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#ec4899', '#6366f1', '#84cc16']

export default function Dashboard() {
  const { data } = useStore()

  const totalAssets = useMemo(() => data.accounts.reduce((s, a) => s + a.balance, 0), [data.accounts])
  const totalLiabilities = useMemo(() => data.liabilities.reduce((s, l) => s + l.balance, 0), [data.liabilities])
  const netWorth = totalAssets - totalLiabilities

  const currentYearIncome = useMemo(() => {
    const thisYear = new Date().getFullYear()
    return data.incomeYears.find(y => y.year === thisYear)
  }, [data.incomeYears])

  const totalContributions = useMemo(() => {
    let total = 0
    const paycheckAccountIds = new Set<string>()

    // Your paycheck contributions (source of truth for linked accounts)
    for (const c of data.paySchedule?.contributions || []) {
      total += (c.ytdContributions || 0) + (c.ytdEmployerMatch || 0)
      if (c.accountId) paycheckAccountIds.add(c.accountId)
    }

    // Spouse paycheck contributions
    for (const c of (data.spousePaySchedule as any)?.contributions || []) {
      total += (c.ytdContributions || 0) + (c.ytdEmployerMatch || 0)
    }

    // Manual contributions from accounts NOT linked to a paycheck (e.g. IRA)
    for (const a of data.accounts) {
      if (!paycheckAccountIds.has(a.id) && (a.contributions > 0 || a.employerMatch > 0)) {
        total += a.contributions + a.employerMatch
      }
    }

    return total
  }, [data.accounts, data.paySchedule, data.spousePaySchedule])

  const savingsRate = useMemo(() => {
    if (!currentYearIncome || currentYearIncome.grossIncome === 0) return 0
    return (totalContributions / currentYearIncome.grossIncome) * 100
  }, [currentYearIncome, totalContributions])

  const accountsByType = useMemo(() => {
    const grouped: Record<string, number> = {}
    data.accounts.forEach(a => {
      grouped[a.type] = (grouped[a.type] || 0) + a.balance
    })
    return Object.entries(grouped)
      .map(([type, value]) => ({ name: ACCOUNT_TYPE_LABELS[type as AccountType], value }))
      .sort((a, b) => b.value - a.value)
  }, [data.accounts])

  const netWorthChartData = useMemo(() => {
    if (data.netWorthHistory.length === 0) return []
    return data.netWorthHistory.map(e => ({
      date: new Date(e.date).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
      netWorth: e.netWorth,
    }))
  }, [data.netWorthHistory])

  const recentIncomeData = useMemo(() => {
    return [...data.incomeYears]
      .sort((a, b) => a.year - b.year)
      .slice(-5)
      .map(y => ({
        year: y.year.toString(),
        gross: y.grossIncome,
        net: y.netIncome,
        tax: y.federalTax + y.stateTax + y.socialSecurity + y.medicare,
      }))
  }, [data.incomeYears])

  return (
    <div>
      <PageHeader title="Dashboard" description="Your financial overview at a glance" />

      {/* Stat cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard label="Net Worth" value={formatCurrency(netWorth)} icon={TrendingUp} />
        <StatCard label="Total Assets" value={formatCurrency(totalAssets)} icon={Wallet} />
        <StatCard
          label="Gross Income"
          value={formatCurrency(currentYearIncome?.grossIncome || 0)}
          subValue={currentYearIncome ? `${new Date().getFullYear()}` : 'No data'}
          icon={DollarSign}
        />
        <StatCard
          label="Savings Rate"
          value={formatPercent(savingsRate)}
          subValue={`${formatCurrency(totalContributions)} contributed YTD`}
          icon={PiggyBank}
        />
      </div>

      <div className="grid grid-cols-3 gap-4 mb-6">
        {/* Net Worth Chart */}
        <Card className="col-span-2">
          <CardHeader>
            <CardTitle>Net Worth Over Time</CardTitle>
          </CardHeader>
          {netWorthChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={netWorthChartData}>
                <defs>
                  <linearGradient id="netWorthGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0c8ee7" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#0c8ee7" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={formatCompactCurrency} width={60} />
                <Tooltip formatter={(v: number) => formatCurrency(v)} labelStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="netWorth" stroke="#0c8ee7" strokeWidth={2} fill="url(#netWorthGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-60 flex items-center justify-center text-sm text-slate-400">
              Add accounts and take snapshots to see your net worth trend
            </div>
          )}
        </Card>

        {/* Account Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle>Accounts Breakdown</CardTitle>
          </CardHeader>
          {accountsByType.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={accountsByType} cx="50%" cy="50%" innerRadius={45} outerRadius={70} dataKey="value" paddingAngle={2}>
                    {accountsByType.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => formatCurrency(v)} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2">
                {accountsByType.map((item, i) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                      <span className="text-slate-600">{item.name}</span>
                    </div>
                    <span className="font-medium text-slate-800">{formatCurrency(item.value)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="h-60 flex items-center justify-center text-sm text-slate-400">
              No accounts added yet
            </div>
          )}
        </Card>
      </div>

      {/* Income History & Quick Stats */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2">
          <CardHeader>
            <CardTitle>Income History</CardTitle>
          </CardHeader>
          {recentIncomeData.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="text-left text-xs font-medium text-slate-500 pb-2">Year</th>
                    <th className="text-right text-xs font-medium text-slate-500 pb-2">Gross</th>
                    <th className="text-right text-xs font-medium text-slate-500 pb-2">Total Tax</th>
                    <th className="text-right text-xs font-medium text-slate-500 pb-2">Net</th>
                    <th className="text-right text-xs font-medium text-slate-500 pb-2">Eff. Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {recentIncomeData.map(row => (
                    <tr key={row.year} className="border-b border-slate-50">
                      <td className="py-2 font-medium">{row.year}</td>
                      <td className="py-2 text-right">{formatCurrency(row.gross)}</td>
                      <td className="py-2 text-right text-red-500">{formatCurrency(row.tax)}</td>
                      <td className="py-2 text-right text-emerald-600">{formatCurrency(row.net)}</td>
                      <td className="py-2 text-right">{row.gross ? formatPercent((row.tax / row.gross) * 100) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="h-40 flex items-center justify-center text-sm text-slate-400">
              No income data yet — add your W2 or manual entry
            </div>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick Stats</CardTitle>
          </CardHeader>
          <div className="space-y-3">
            <div className="flex justify-between items-center py-2 border-b border-slate-50">
              <span className="text-xs text-slate-500">Total Accounts</span>
              <span className="text-sm font-semibold">{data.accounts.length}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-slate-50">
              <span className="text-xs text-slate-500">Liabilities</span>
              <span className="text-sm font-semibold text-red-500">{formatCurrency(totalLiabilities)}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-slate-50">
              <span className="text-xs text-slate-500">YTD Contributions</span>
              <span className="text-sm font-semibold text-emerald-600">{formatCurrency(totalContributions)}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-slate-50">
              <span className="text-xs text-slate-500">Retirement Accounts</span>
              <span className="text-sm font-semibold">
                {formatCurrency(data.accounts.filter(a => ['401k', 'roth_401k', 'traditional_ira', 'roth_ira'].includes(a.type)).reduce((s, a) => s + a.balance, 0))}
              </span>
            </div>
            <div className="flex justify-between items-center py-2">
              <span className="text-xs text-slate-500">Tax-Advantaged</span>
              <span className="text-sm font-semibold">
                {formatCurrency(data.accounts.filter(a => !['brokerage', 'savings', 'checking', 'crypto', 'other'].includes(a.type)).reduce((s, a) => s + a.balance, 0))}
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
