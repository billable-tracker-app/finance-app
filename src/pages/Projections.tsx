import { useState, useMemo } from 'react'
import { Calculator } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Input, Select } from '../components/Card'
import { formatCurrency, formatCompactCurrency, calculateProjection } from '../utils'

const SCENARIOS = {
  conservative: { label: 'Conservative', rate: 5, color: '#f59e0b' },
  balanced: { label: 'Balanced', rate: 7, color: '#0c8ee7' },
  aggressive: { label: 'Aggressive', rate: 10, color: '#10b981' },
}

export default function Projections() {
  const { data, dispatch } = useStore()
  const settings = data.projectionSettings

  const currentBalance = useMemo(
    () => data.accounts.reduce((s, a) => s + a.balance, 0),
    [data.accounts]
  )

  const yearsToRetirement = Math.max(0, settings.retirementAge - settings.currentAge)

  const projections = useMemo(() => {
    const results: { age: number; year: number; conservative: number; balanced: number; aggressive: number }[] = []
    const conserv = calculateProjection(currentBalance, settings.annualContributions + settings.employerMatch, SCENARIOS.conservative.rate, yearsToRetirement, settings.expectedRaise)
    const balanced = calculateProjection(currentBalance, settings.annualContributions + settings.employerMatch, SCENARIOS.balanced.rate, yearsToRetirement, settings.expectedRaise)
    const aggress = calculateProjection(currentBalance, settings.annualContributions + settings.employerMatch, SCENARIOS.aggressive.rate, yearsToRetirement, settings.expectedRaise)

    const currentYear = new Date().getFullYear()
    for (let i = 0; i <= yearsToRetirement; i++) {
      results.push({
        age: settings.currentAge + i,
        year: currentYear + i,
        conservative: conserv[i],
        balanced: balanced[i],
        aggressive: aggress[i],
      })
    }
    return results
  }, [currentBalance, settings, yearsToRetirement])

  const retirementValues = projections.length > 0 ? projections[projections.length - 1] : null

  // 4% rule withdrawal calculation
  const withdrawals = useMemo(() => {
    if (!retirementValues) return null
    return {
      conservative: { annual: retirementValues.conservative * 0.04, monthly: (retirementValues.conservative * 0.04) / 12 },
      balanced: { annual: retirementValues.balanced * 0.04, monthly: (retirementValues.balanced * 0.04) / 12 },
      aggressive: { annual: retirementValues.aggressive * 0.04, monthly: (retirementValues.aggressive * 0.04) / 12 },
    }
  }, [retirementValues])

  // Inflation-adjusted values
  const inflationAdjusted = useMemo(() => {
    if (!retirementValues) return null
    const factor = Math.pow(1 + settings.inflationRate / 100, yearsToRetirement)
    return {
      conservative: retirementValues.conservative / factor,
      balanced: retirementValues.balanced / factor,
      aggressive: retirementValues.aggressive / factor,
    }
  }, [retirementValues, settings.inflationRate, yearsToRetirement])

  function updateSettings(updates: Partial<typeof settings>) {
    dispatch({ type: 'UPDATE_PROJECTION_SETTINGS', payload: updates })
  }

  return (
    <div>
      <PageHeader title="Projections" description="Model your portfolio growth through retirement" />

      <div className="grid grid-cols-3 gap-6">
        {/* Settings */}
        <Card>
          <CardHeader>
            <CardTitle>Parameters</CardTitle>
          </CardHeader>
          <div className="space-y-3">
            <Input label="Current Age" type="number" value={settings.currentAge} onChange={v => updateSettings({ currentAge: Number(v) })} />
            <Input label="Retirement Age" type="number" value={settings.retirementAge} onChange={v => updateSettings({ retirementAge: Number(v) })} />
            <Input label="Annual Contributions" type="number" value={settings.annualContributions} onChange={v => updateSettings({ annualContributions: Number(v) })} prefix="$" />
            <Input label="Employer Match (Annual)" type="number" value={settings.employerMatch} onChange={v => updateSettings({ employerMatch: Number(v) })} prefix="$" />
            <Input label="Expected Annual Raise" type="number" value={settings.expectedRaise} onChange={v => updateSettings({ expectedRaise: Number(v) })} suffix="%" />
            <Input label="Inflation Rate" type="number" value={settings.inflationRate} onChange={v => updateSettings({ inflationRate: Number(v) })} suffix="%" />
            <div className="pt-3 border-t border-slate-100">
              <div className="flex justify-between text-xs text-slate-500 mb-1">
                <span>Current Portfolio</span>
                <span className="font-semibold text-slate-800">{formatCurrency(currentBalance)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Years to Retirement</span>
                <span className="font-semibold text-slate-800">{yearsToRetirement}</span>
              </div>
            </div>
          </div>
        </Card>

        {/* Chart and Results */}
        <div className="col-span-2 space-y-4">
          {/* Projection Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Portfolio Growth</CardTitle>
            </CardHeader>
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={projections}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="age" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} label={{ value: 'Age', position: 'insideBottom', offset: -5, fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={formatCompactCurrency} width={65} />
                <Tooltip
                  formatter={(v: number, name: string) => [formatCurrency(v), name]}
                  labelFormatter={(age) => `Age ${age}`}
                  labelStyle={{ fontSize: 12 }}
                />
                <Legend iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine x={settings.retirementAge} stroke="#94a3b8" strokeDasharray="3 3" label={{ value: 'Retirement', fontSize: 10 }} />
                <Line type="monotone" dataKey="conservative" name="Conservative (5%)" stroke={SCENARIOS.conservative.color} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="balanced" name="Balanced (7%)" stroke={SCENARIOS.balanced.color} strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="aggressive" name="Aggressive (10%)" stroke={SCENARIOS.aggressive.color} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </Card>

          {/* Retirement Values */}
          {retirementValues && (
            <div className="grid grid-cols-3 gap-4">
              {Object.entries(SCENARIOS).map(([key, scenario]) => {
                const val = retirementValues[key as keyof typeof SCENARIOS]
                const withdrawal = withdrawals?.[key as keyof typeof SCENARIOS]
                const adjusted = inflationAdjusted?.[key as keyof typeof SCENARIOS]
                return (
                  <Card key={key}>
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: scenario.color }} />
                      <span className="text-xs font-semibold text-slate-600">{scenario.label} ({scenario.rate}%)</span>
                    </div>
                    <p className="text-2xl font-bold text-slate-900">{formatCurrency(val)}</p>
                    <p className="text-xs text-slate-500 mt-1">at age {settings.retirementAge}</p>

                    {adjusted && (
                      <div className="mt-3 pt-3 border-t border-slate-100">
                        <p className="text-xs text-slate-500">Inflation-Adjusted</p>
                        <p className="text-sm font-semibold text-slate-700">{formatCurrency(adjusted)}</p>
                      </div>
                    )}

                    {withdrawal && (
                      <div className="mt-2 pt-2 border-t border-slate-100">
                        <p className="text-xs text-slate-500">4% Rule Withdrawal</p>
                        <p className="text-sm font-semibold text-emerald-600">{formatCurrency(withdrawal.monthly)}/mo</p>
                        <p className="text-xs text-slate-400">{formatCurrency(withdrawal.annual)}/yr</p>
                      </div>
                    )}

                  </Card>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
