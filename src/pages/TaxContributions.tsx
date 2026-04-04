import { useState, useMemo } from 'react'
import { Receipt, AlertTriangle, CheckCircle2, Plus, Trash2, DollarSign, TrendingUp, Banknote } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select, Modal } from '../components/Card'
import {
  formatCurrency, formatPercent, getFederalTaxBrackets2026, calculateFederalTax,
  estimateHouseholdTax, getStandardDeduction, QUARTERLY_DUE_DATES_2026, generateId,
} from '../utils'
import { CONTRIBUTION_LIMITS_2026, IncomeEvent } from '../types'

function getPayPeriodsElapsedForTax(lastPayDate: string, periodsPerYear: number): number {
  const yearStart = new Date(new Date().getFullYear(), 0, 1)
  const lastPay = new Date(lastPayDate)
  const msPerPeriod = (365.25 / periodsPerYear) * 24 * 60 * 60 * 1000
  const elapsed = Math.floor((lastPay.getTime() - yearStart.getTime()) / msPerPeriod) + 1
  return Math.max(1, Math.min(elapsed, periodsPerYear))
}

const EVENT_TYPE_OPTIONS = [
  { value: '1099', label: '1099 Income' },
  { value: 'unemployment', label: 'Unemployment' },
  { value: 'side_income', label: 'Side Income' },
  { value: 'bonus', label: 'Bonus' },
  { value: 'other', label: 'Other' },
]

export default function TaxContributions() {
  const { data, dispatch } = useStore()
  const currentYear = new Date().getFullYear()
  const currentIncome = data.incomeYears.find(y => y.year === currentYear)
  const tracker = data.taxTracker || { ytdFederalWithheld: 0, ytdStateWithheld: 0, ytdFICA: 0, estimatedPayments: [], incomeEvents: [], expectedHouseholdIncome: 0, taxSavingsBalance: 0 }

  // Modal for adding income events
  const [eventModal, setEventModal] = useState(false)
  const [eventForm, setEventForm] = useState<Partial<IncomeEvent>>({ type: '1099', amount: 0, taxWithheld: 0, source: '', notes: '', date: new Date().toISOString().split('T')[0] })
  const [paymentModal, setPaymentModal] = useState(false)
  const [paymentForm, setPaymentForm] = useState({ date: new Date().toISOString().split('T')[0], amount: 0 })

  // Calculate all income sources
  const w2Gross = useMemo(() => {
    if (!currentIncome) return 0
    return currentIncome.expectedGross || currentIncome.grossIncome || 0
  }, [currentIncome])

  const incomeEvents = tracker.incomeEvents || []
  const otherIncome = useMemo(() => incomeEvents.reduce((s, e) => s + e.amount, 0), [incomeEvents])
  const otherWithheld = useMemo(() => incomeEvents.reduce((s, e) => s + e.taxWithheld, 0), [incomeEvents])

  // Determine which income is self-employment (1099, side_income)
  const selfEmploymentIncome = useMemo(
    () => incomeEvents.filter(e => e.type === '1099' || e.type === 'side_income').reduce((s, e) => s + e.amount, 0),
    [incomeEvents]
  )

  // Pre-tax deductions — project to annual total (not just YTD) since we compare against annual income
  const pre401k = useMemo(() => {
    const schedule = data.paySchedule
    const contributions = schedule?.contributions || []
    const periodsPerYear = schedule?.periodsPerYear || 26
    const elapsed = schedule?.lastPayDate ? getPayPeriodsElapsedForTax(schedule.lastPayDate, periodsPerYear) : 0
    const remaining = periodsPerYear - elapsed

    let total = contributions.reduce((s, c) => {
      const acct = data.accounts.find(a => a.id === c.accountId)
      if (acct?.type === '401k') {
        // Project: YTD + (per-paycheck × remaining periods), capped at 401k limit
        const projected = (c.ytdContributions || 0) + ((c.amount || 0) * remaining)
        return s + Math.min(projected, CONTRIBUTION_LIMITS_2026['401k_employee'])
      }
      return s
    }, 0)
    // Spouse 401k contributions
    const spouseSchedule = data.spousePaySchedule
    const spouseContribs = spouseSchedule?.contributions || []
    const spousePeriodsPerYear = spouseSchedule?.periodsPerYear || 26
    const spouseElapsed = spouseSchedule?.lastPayDate ? getPayPeriodsElapsedForTax(spouseSchedule.lastPayDate, spousePeriodsPerYear) : 0
    const spouseRemaining = spousePeriodsPerYear - spouseElapsed
    total += spouseContribs.reduce((s, c) => {
      if (c.accountId.toLowerCase().includes('401')) {
        const projected = (c.ytdContributions || 0) + ((c.amount || 0) * spouseRemaining)
        return s + Math.min(projected, CONTRIBUTION_LIMITS_2026['401k_employee'])
      }
      return s
    }, 0)
    return total
  }, [data.paySchedule, data.spousePaySchedule, data.accounts])

  const preHSA = useMemo(() => {
    const schedule = data.paySchedule
    const contributions = schedule?.contributions || []
    const periodsPerYear = schedule?.periodsPerYear || 26
    const elapsed = schedule?.lastPayDate ? getPayPeriodsElapsedForTax(schedule.lastPayDate, periodsPerYear) : 0
    const remaining = periodsPerYear - elapsed

    let total = contributions.reduce((s, c) => {
      const acct = data.accounts.find(a => a.id === c.accountId)
      if (acct?.type === 'hsa') {
        const projected = (c.ytdContributions || 0) + ((c.amount || 0) * remaining)
        return s + Math.min(projected, CONTRIBUTION_LIMITS_2026.hsa_family)
      }
      return s
    }, 0)
    // Spouse HSA contributions
    const spouseSchedule = data.spousePaySchedule
    const spouseContribs = spouseSchedule?.contributions || []
    const spousePeriodsPerYear = spouseSchedule?.periodsPerYear || 26
    const spouseElapsed = spouseSchedule?.lastPayDate ? getPayPeriodsElapsedForTax(spouseSchedule.lastPayDate, spousePeriodsPerYear) : 0
    const spouseRemaining = spousePeriodsPerYear - spouseElapsed
    total += spouseContribs.reduce((s, c) => {
      if (c.accountId.toLowerCase().includes('hsa')) {
        const projected = (c.ytdContributions || 0) + ((c.amount || 0) * spouseRemaining)
        return s + projected
      }
      return s
    }, 0)
    return total
  }, [data.paySchedule, data.spousePaySchedule, data.accounts])

  const estimatedPaymentsTotal = useMemo(
    () => (tracker.estimatedPayments || []).reduce((s, p) => s + p.amount, 0),
    [tracker.estimatedPayments]
  )

  // Use current year's filing status if available, otherwise profile default
  const filingStatus = currentIncome?.filingStatus || data.profile.filingStatus

  // Full tax estimate — project withholding to annual inline
  const taxEstimate = useMemo(() => {
    // Project federal/state withholding to full year
    let projFed = 0
    let projState = 0

    // Your withholding projection
    const schedule = data.paySchedule
    if (schedule?.lastPayDate && schedule?.deductions) {
      const ppy = schedule.periodsPerYear || 26
      const elapsed = getPayPeriodsElapsedForTax(schedule.lastPayDate, ppy)
      const rem = ppy - elapsed
      for (const d of schedule.deductions) {
        if (d.category === 'federal_tax') projFed += d.ytdAmount + (d.perPaycheck * rem)
        if (d.category === 'state_tax') projState += d.ytdAmount + (d.perPaycheck * rem)
      }
    }

    // Spouse withholding projection
    const sp = data.spousePaySchedule
    if (sp?.lastPayDate && sp?.grossPayPerPeriod && sp?.deductions) {
      const spPpy = sp.periodsPerYear || 26
      const spElapsed = getPayPeriodsElapsedForTax(sp.lastPayDate, spPpy)
      const spRem = spPpy - spElapsed
      for (const d of sp.deductions) {
        if (d.category === 'federal_tax') projFed += d.ytdAmount + (d.perPaycheck * spRem)
        if (d.category === 'state_tax') projState += d.ytdAmount + (d.perPaycheck * spRem)
      }
    }

    console.log('[TaxEst] projFed:', projFed, 'projState:', projState, 'pre401k:', pre401k, 'preHSA:', preHSA)

    return estimateHouseholdTax({
      w2Gross: tracker.expectedHouseholdIncome || w2Gross,
      otherIncome,
      selfEmploymentIncome,
      filingStatus,
      ytdFederalWithheld: projFed + otherWithheld,
      ytdStateWithheld: projState,
      estimatedPaymentsMade: estimatedPaymentsTotal,
      pre401k,
      preHSA,
    })
  }, [data.paySchedule, data.spousePaySchedule, w2Gross, otherIncome, selfEmploymentIncome, filingStatus, tracker, estimatedPaymentsTotal, pre401k, preHSA, otherWithheld])

  // Tax brackets visualization
  const taxBrackets = useMemo(() => {
    const brackets = getFederalTaxBrackets2026(filingStatus)
    return brackets.map(bracket => {
      const width = bracket.max === Infinity ? 200000 : bracket.max - bracket.min
      const filled = Math.max(0, Math.min(taxEstimate.taxableIncome - bracket.min, width))
      const pct = (filled / width) * 100
      return {
        range: `${formatCurrency(bracket.min)} – ${bracket.max === Infinity ? '∞' : formatCurrency(bracket.max)}`,
        rate: bracket.rate,
        filled: pct,
        taxInBracket: filled * (bracket.rate / 100),
        isCurrentBracket: taxEstimate.taxableIncome > bracket.min && taxEstimate.taxableIncome <= (bracket.max === Infinity ? Infinity : bracket.max),
      }
    })
  }, [taxEstimate.taxableIncome, filingStatus])

  // Contribution limit tracking
  const contributionStatus = useMemo(() => {
    const status: { label: string; contributed: number; limit: number; pct: number }[] = []

    const account401k = data.accounts.filter(a => a.type === '401k' || a.type === 'roth_401k')
    const total401k = account401k.reduce((s, a) => s + a.contributions, 0)
    if (account401k.length > 0)
      status.push({ label: '401(k) Employee Deferral', contributed: total401k, limit: CONTRIBUTION_LIMITS_2026['401k_employee'], pct: (total401k / CONTRIBUTION_LIMITS_2026['401k_employee']) * 100 })

    const all401k = data.accounts.filter(a => a.type === '401k' || a.type === 'roth_401k' || a.type === 'after_tax_401k')
    const total415c = all401k.reduce((s, a) => s + a.contributions + a.employerMatch, 0)
    if (all401k.length > 0)
      status.push({ label: '415(c) Total', contributed: total415c, limit: CONTRIBUTION_LIMITS_2026['401k_total'], pct: (total415c / CONTRIBUTION_LIMITS_2026['401k_total']) * 100 })

    const iraAccounts = data.accounts.filter(a => a.type === 'traditional_ira' || a.type === 'roth_ira')
    const totalIRA = iraAccounts.reduce((s, a) => s + a.contributions, 0)
    if (iraAccounts.length > 0)
      status.push({ label: 'IRA', contributed: totalIRA, limit: CONTRIBUTION_LIMITS_2026.roth_ira, pct: (totalIRA / CONTRIBUTION_LIMITS_2026.roth_ira) * 100 })

    const hsaAccounts = data.accounts.filter(a => a.type === 'hsa')
    const totalHSA = hsaAccounts.reduce((s, a) => s + a.contributions, 0)
    if (hsaAccounts.length > 0)
      status.push({ label: 'HSA', contributed: totalHSA, limit: CONTRIBUTION_LIMITS_2026.hsa_individual, pct: (totalHSA / CONTRIBUTION_LIMITS_2026.hsa_individual) * 100 })

    return status
  }, [data.accounts])

  function updateTracker(updates: Partial<typeof tracker>) {
    dispatch({ type: 'UPDATE_TAX_TRACKER', payload: updates })
  }

  function addIncomeEvent() {
    const event: IncomeEvent = {
      id: generateId(),
      date: eventForm.date || new Date().toISOString().split('T')[0],
      source: eventForm.source || '',
      amount: Number(eventForm.amount) || 0,
      taxWithheld: Number(eventForm.taxWithheld) || 0,
      type: (eventForm.type as any) || '1099',
      notes: eventForm.notes || '',
    }
    updateTracker({ incomeEvents: [...incomeEvents, event] })
    setEventModal(false)
    setEventForm({ type: '1099', amount: 0, taxWithheld: 0, source: '', notes: '', date: new Date().toISOString().split('T')[0] })
  }

  function removeIncomeEvent(id: string) {
    updateTracker({ incomeEvents: incomeEvents.filter(e => e.id !== id) })
  }

  function addEstimatedPayment() {
    const payments = [...(tracker.estimatedPayments || []), { date: paymentForm.date, amount: Number(paymentForm.amount) }]
    updateTracker({ estimatedPayments: payments })
    setPaymentModal(false)
    setPaymentForm({ date: new Date().toISOString().split('T')[0], amount: 0 })
  }

  function removeEstimatedPayment(index: number) {
    const payments = [...(tracker.estimatedPayments || [])]
    payments.splice(index, 1)
    updateTracker({ estimatedPayments: payments })
  }

  const gapIsOwing = taxEstimate.gap > 0
  const gapColor = gapIsOwing ? 'text-red-600' : 'text-emerald-600'
  const gapBg = gapIsOwing ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'

  return (
    <div>
      <PageHeader title="Tax & Withholding" description={`${currentYear} real-time tax tracker, withholding analysis, and contribution limits`} />

      {/* Tax gap alert */}
      <div className={`mb-6 p-4 rounded-lg border ${gapBg}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {gapIsOwing ? (
              <AlertTriangle size={20} className="text-red-500" />
            ) : (
              <CheckCircle2 size={20} className="text-emerald-500" />
            )}
            <div>
              <p className={`text-sm font-bold ${gapColor}`}>
                {gapIsOwing
                  ? `You may owe ${formatCurrency(taxEstimate.gap)} more in taxes`
                  : taxEstimate.gap === 0
                    ? 'Your withholdings match your estimated tax'
                    : `You've overpaid by ${formatCurrency(Math.abs(taxEstimate.gap))}`
                }
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Based on {formatCurrency(taxEstimate.totalIncome)} projected household income ({filingStatus.replace('_', ' ')})
              </p>
            </div>
          </div>
          {gapIsOwing && taxEstimate.monthlySetAside > 0 && (
            <div className="text-right">
              <p className="text-xs text-slate-500">Set aside monthly</p>
              <p className="text-lg font-bold text-red-600">{formatCurrency(taxEstimate.monthlySetAside)}</p>
              <p className="text-[10px] text-slate-400">{taxEstimate.monthsRemaining} months remaining</p>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-4 mb-6">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Income</p>
          <p className="text-lg font-bold text-slate-900 mt-1">{formatCurrency(taxEstimate.totalIncome)}</p>
          <p className="text-[10px] text-slate-400">W2 + 1099/other</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Est. Federal Tax</p>
          <p className="text-lg font-bold text-red-500 mt-1">{formatCurrency(taxEstimate.totalTaxOwed)}</p>
          <p className="text-[10px] text-slate-400">{formatPercent(taxEstimate.effectiveRate)} effective</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Withheld</p>
          <p className="text-lg font-bold text-emerald-600 mt-1">{formatCurrency(taxEstimate.totalWithheld + taxEstimate.totalEstimatedPaid)}</p>
          <p className="text-[10px] text-slate-400">W2 + estimated payments</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Marginal Rate</p>
          <p className="text-lg font-bold text-slate-900 mt-1">{taxEstimate.marginalRate}%</p>
          <p className="text-[10px] text-slate-400">federal bracket</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Tax Savings</p>
          <p className="text-lg font-bold text-indigo-600 mt-1">{formatCurrency(tracker.taxSavingsBalance || 0)}</p>
          <p className="text-[10px] text-slate-400">
            <input
              type="number"
              value={tracker.taxSavingsBalance || ''}
              onChange={e => updateTracker({ taxSavingsBalance: Number(e.target.value) || 0 })}
              placeholder="Update balance"
              className="w-full bg-transparent outline-none text-[10px]"
            />
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Left: Withholding & Income inputs */}
        <div className="col-span-2 space-y-4">

          {/* W2 Withholding */}
          <Card>
            <CardHeader>
              <CardTitle>Household W2 Withholding (YTD)</CardTitle>
            </CardHeader>
            <div className="grid grid-cols-4 gap-4 mb-4">
              <Input
                label="Expected Household Income"
                type="number"
                value={tracker.expectedHouseholdIncome || ''}
                onChange={v => updateTracker({ expectedHouseholdIncome: Number(v) || 0 })}
                prefix="$"
              />
              <Input
                label="Federal Withheld (Combined)"
                type="number"
                value={tracker.ytdFederalWithheld || ''}
                onChange={v => updateTracker({ ytdFederalWithheld: Number(v) || 0 })}
                prefix="$"
              />
              <Input
                label="State Withheld (Combined)"
                type="number"
                value={tracker.ytdStateWithheld || ''}
                onChange={v => updateTracker({ ytdStateWithheld: Number(v) || 0 })}
                prefix="$"
              />
              <Input
                label="FICA (Combined)"
                type="number"
                value={tracker.ytdFICA || ''}
                onChange={v => updateTracker({ ytdFICA: Number(v) || 0 })}
                prefix="$"
              />
            </div>
            {filingStatus === 'married_jointly' && (
              <div className="bg-slate-50 rounded-lg p-3">
                <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wide mb-2">Withholding Sources</p>
                <div className="grid grid-cols-4 gap-4 text-xs">
                  <div>
                    <p className="text-slate-400">Your Federal</p>
                    <p className="font-semibold text-slate-700">
                      {formatCurrency((data.paySchedule?.deductions || []).filter(d => d.category === 'federal_tax').reduce((s, d) => s + d.ytdAmount, 0))}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Spouse Federal</p>
                    <p className="font-semibold text-slate-700">
                      {formatCurrency((data.spousePaySchedule?.deductions || []).filter(d => d.category === 'federal_tax').reduce((s, d) => s + d.ytdAmount, 0))}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Your State</p>
                    <p className="font-semibold text-slate-700">
                      {formatCurrency((data.paySchedule?.deductions || []).filter(d => d.category === 'state_tax').reduce((s, d) => s + d.ytdAmount, 0))}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Spouse State</p>
                    <p className="font-semibold text-slate-700">
                      {formatCurrency((data.spousePaySchedule?.deductions || []).filter(d => d.category === 'state_tax').reduce((s, d) => s + d.ytdAmount, 0))}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </Card>

          {/* 1099 / Other Income Events */}
          <Card>
            <CardHeader>
              <CardTitle>1099 & Other Income</CardTitle>
              <Button onClick={() => setEventModal(true)}>
                <Plus size={13} /> Add Income
              </Button>
            </CardHeader>

            {incomeEvents.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No additional income logged. Add 1099s, unemployment checks, or other income as received.</p>
            ) : (
              <div>
                <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100">
                  <div className="col-span-2">Date</div>
                  <div className="col-span-3">Source</div>
                  <div className="col-span-2">Type</div>
                  <div className="col-span-2 text-right">Amount</div>
                  <div className="col-span-2 text-right">Tax W/H</div>
                  <div className="col-span-1"></div>
                </div>
                {incomeEvents.sort((a, b) => b.date.localeCompare(a.date)).map(event => (
                  <div key={event.id} className="grid grid-cols-12 gap-2 px-3 py-2.5 items-center border-b border-slate-50 last:border-0">
                    <div className="col-span-2 text-xs text-slate-600">
                      {new Date(event.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </div>
                    <div className="col-span-3 text-xs font-medium text-slate-800">{event.source}</div>
                    <div className="col-span-2">
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-600">
                        {event.type}
                      </span>
                    </div>
                    <div className="col-span-2 text-right text-xs font-semibold text-slate-800">
                      {formatCurrency(event.amount)}
                    </div>
                    <div className="col-span-2 text-right text-xs text-slate-500">
                      {event.taxWithheld > 0 ? formatCurrency(event.taxWithheld) : '—'}
                    </div>
                    <div className="col-span-1 text-right">
                      <button onClick={() => removeIncomeEvent(event.id)} className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500">
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="px-3 py-2 bg-slate-50 rounded-b-lg flex justify-between text-xs">
                  <span className="text-slate-500">Total additional income</span>
                  <span className="font-bold text-slate-800">{formatCurrency(otherIncome)}</span>
                </div>
              </div>
            )}
          </Card>

          {/* Estimated payments */}
          <Card>
            <CardHeader>
              <CardTitle>Estimated Tax Payments</CardTitle>
              <Button variant="secondary" onClick={() => setPaymentModal(true)}>
                <Plus size={13} /> Add Payment
              </Button>
            </CardHeader>

            <div className="grid grid-cols-4 gap-4 mb-4">
              {QUARTERLY_DUE_DATES_2026.map(q => {
                const isPast = new Date(q.due) < new Date()
                return (
                  <div key={q.quarter} className={`p-3 rounded-lg border ${isPast ? 'border-slate-200 bg-slate-50' : 'border-brand-200 bg-brand-50'}`}>
                    <p className={`text-xs font-bold ${isPast ? 'text-slate-500' : 'text-brand-700'}`}>{q.quarter}</p>
                    <p className="text-[10px] text-slate-400">{q.period}</p>
                    <p className={`text-[10px] mt-1 ${isPast ? 'text-slate-400' : 'text-brand-600 font-medium'}`}>
                      Due: {new Date(q.due).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>
                  </div>
                )
              })}
            </div>

            {(tracker.estimatedPayments || []).length > 0 && (
              <div className="space-y-1">
                {(tracker.estimatedPayments || []).map((p, i) => (
                  <div key={i} className="flex items-center justify-between py-2 px-3 border-b border-slate-50">
                    <div className="text-xs text-slate-600">
                      {new Date(p.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-emerald-600">{formatCurrency(p.amount)}</span>
                      <button onClick={() => removeEstimatedPayment(i)} className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-500">
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="px-3 py-2 flex justify-between text-xs">
                  <span className="text-slate-500">Total estimated payments</span>
                  <span className="font-bold text-emerald-600">{formatCurrency(estimatedPaymentsTotal)}</span>
                </div>
              </div>
            )}
          </Card>

          {/* Tax Brackets */}
          <Card>
            <CardHeader>
              <CardTitle>Federal Tax Brackets</CardTitle>
              <span className="text-xs text-slate-500">Marginal: <span className="font-semibold text-slate-700">{taxEstimate.marginalRate}%</span></span>
            </CardHeader>
            <div className="space-y-2.5">
              {taxBrackets.map((bracket, i) => (
                <div key={i} className={`rounded-lg p-2.5 ${bracket.isCurrentBracket ? 'bg-brand-50 border border-brand-200' : ''}`}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className={`font-medium ${bracket.isCurrentBracket ? 'text-brand-700' : 'text-slate-600'}`}>
                      {bracket.rate}% — {bracket.range}
                    </span>
                    {bracket.taxInBracket > 0 && (
                      <span className="text-red-500 font-medium">{formatCurrency(bracket.taxInBracket)}</span>
                    )}
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${bracket.isCurrentBracket ? 'bg-brand-500' : 'bg-slate-300'}`}
                      style={{ width: `${bracket.filled}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-4">
          {/* Tax breakdown */}
          <Card>
            <CardHeader>
              <CardTitle>Tax Breakdown</CardTitle>
            </CardHeader>
            <div className="space-y-2">
              <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                <span className="text-slate-500">W2 / Expected Income</span>
                <span className="font-semibold">{formatCurrency(taxEstimate.w2Income)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                <span className="text-slate-500">1099 / Other Income</span>
                <span className="font-semibold">{formatCurrency(taxEstimate.otherIncome)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                <span className="text-slate-500">Total Gross</span>
                <span className="font-bold">{formatCurrency(taxEstimate.totalIncome)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                <span className="text-slate-500">Standard Deduction</span>
                <span className="text-emerald-600">-{formatCurrency(taxEstimate.standardDeduction)}</span>
              </div>
              {taxEstimate.seDeduction > 0 && (
                <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                  <span className="text-slate-500">SE Tax Deduction</span>
                  <span className="text-emerald-600">-{formatCurrency(taxEstimate.seDeduction)}</span>
                </div>
              )}
              {pre401k > 0 && (
                <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                  <span className="text-slate-500">401(k) Pre-Tax</span>
                  <span className="text-emerald-600">-{formatCurrency(pre401k)}</span>
                </div>
              )}
              {preHSA > 0 && (
                <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                  <span className="text-slate-500">HSA</span>
                  <span className="text-emerald-600">-{formatCurrency(preHSA)}</span>
                </div>
              )}
              <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                <span className="text-slate-600 font-medium">Taxable Income</span>
                <span className="font-bold">{formatCurrency(taxEstimate.taxableIncome)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                <span className="text-slate-500">Federal Income Tax</span>
                <span className="text-red-500 font-semibold">{formatCurrency(taxEstimate.federalTax)}</span>
              </div>
              {taxEstimate.seTax > 0 && (
                <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                  <span className="text-slate-500">Self-Employment Tax</span>
                  <span className="text-red-500 font-semibold">{formatCurrency(taxEstimate.seTax)}</span>
                </div>
              )}
              {taxEstimate.medicareSurtax > 0 && (
                <div className="flex justify-between py-1.5 border-b border-slate-50 text-xs">
                  <span className="text-slate-500">Medicare Surtax</span>
                  <span className="text-red-500">{formatCurrency(taxEstimate.medicareSurtax)}</span>
                </div>
              )}
              <div className="flex justify-between py-2 text-sm border-t border-slate-200 mt-2">
                <span className="font-bold text-slate-800">Total Tax Owed</span>
                <span className="font-bold text-red-600">{formatCurrency(taxEstimate.totalTaxOwed)}</span>
              </div>
              <div className="flex justify-between py-1 text-xs">
                <span className="text-slate-500">Already Withheld</span>
                <span className="text-emerald-600 font-semibold">-{formatCurrency(taxEstimate.totalWithheld)}</span>
              </div>
              <div className="flex justify-between py-1 text-xs">
                <span className="text-slate-500">Estimated Payments</span>
                <span className="text-emerald-600 font-semibold">-{formatCurrency(taxEstimate.totalEstimatedPaid)}</span>
              </div>
              <div className={`flex justify-between py-2 text-sm border-t border-slate-200 mt-1 ${gapColor}`}>
                <span className="font-bold">{gapIsOwing ? 'Still Owe' : 'Overpaid'}</span>
                <span className="font-bold">{formatCurrency(Math.abs(taxEstimate.gap))}</span>
              </div>
            </div>
          </Card>

          {/* Contribution Limits */}
          {contributionStatus.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Contribution Limits</CardTitle>
              </CardHeader>
              <div className="space-y-4">
                {contributionStatus.map(item => (
                  <div key={item.label}>
                    <div className="flex justify-between text-xs mb-1.5">
                      <div className="flex items-center gap-2">
                        {item.pct >= 100 ? (
                          <CheckCircle2 size={12} className="text-emerald-500" />
                        ) : item.pct >= 80 ? (
                          <AlertTriangle size={12} className="text-amber-500" />
                        ) : null}
                        <span className="font-medium text-slate-700">{item.label}</span>
                      </div>
                      <span className="text-slate-500">
                        {formatCurrency(item.contributed)} / {formatCurrency(item.limit)}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          item.pct >= 100 ? 'bg-emerald-500' : item.pct >= 80 ? 'bg-amber-400' : 'bg-brand-500'
                        }`}
                        style={{ width: `${Math.min(100, item.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Key Numbers */}
          <Card>
            <CardHeader>
              <CardTitle>Key Limits ({currentYear})</CardTitle>
            </CardHeader>
            <div className="space-y-2">
              {[
                ['401(k) Employee', CONTRIBUTION_LIMITS_2026['401k_employee']],
                ['415(c) Total', CONTRIBUTION_LIMITS_2026['401k_total']],
                ['IRA', CONTRIBUTION_LIMITS_2026.roth_ira],
                ['HSA (Individual)', CONTRIBUTION_LIMITS_2026.hsa_individual],
                ['HSA (Family)', CONTRIBUTION_LIMITS_2026.hsa_family],
                ['FSA', CONTRIBUTION_LIMITS_2026.fsa],
                ['Std Deduction (MFJ)', getStandardDeduction('married_jointly')],
                ['SS Wage Base', 176100],
              ].map(([label, val]) => (
                <div key={label as string} className="flex justify-between py-1 border-b border-slate-50 text-xs">
                  <span className="text-slate-500">{label}</span>
                  <span className="font-semibold">{formatCurrency(val as number)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Add Income Event Modal */}
      <Modal open={eventModal} onClose={() => setEventModal(false)} title="Add Income Event">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Date" type="date" value={eventForm.date || ''} onChange={v => setEventForm({ ...eventForm, date: v })} />
            <Select label="Type" value={eventForm.type || '1099'} onChange={v => setEventForm({ ...eventForm, type: v as any })} options={EVENT_TYPE_OPTIONS} />
          </div>
          <Input label="Source" value={eventForm.source || ''} onChange={v => setEventForm({ ...eventForm, source: v })} placeholder="e.g. Wife's freelance, Unemployment" />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Gross Amount" type="number" value={eventForm.amount || ''} onChange={v => setEventForm({ ...eventForm, amount: Number(v) })} prefix="$" />
            <Input label="Tax Already Withheld" type="number" value={eventForm.taxWithheld || ''} onChange={v => setEventForm({ ...eventForm, taxWithheld: Number(v) })} prefix="$" />
          </div>
          {eventForm.amount && Number(eventForm.amount) > 0 && (
            <div className="bg-amber-50 rounded-lg p-3 text-xs">
              <p className="text-amber-700 font-medium">Tax impact estimate:</p>
              <p className="text-amber-600 mt-1">
                At your {taxEstimate.marginalRate}% marginal rate, set aside ~{formatCurrency(Number(eventForm.amount) * taxEstimate.marginalRate / 100)} for federal taxes
                {(eventForm.type === '1099' || eventForm.type === 'side_income') && (
                  <span> + ~{formatCurrency(Number(eventForm.amount) * 0.153)} for SE tax</span>
                )}
              </p>
            </div>
          )}
          <Input label="Notes (optional)" value={eventForm.notes || ''} onChange={v => setEventForm({ ...eventForm, notes: v })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEventModal(false)}>Cancel</Button>
            <Button onClick={addIncomeEvent}>Add Income</Button>
          </div>
        </div>
      </Modal>

      {/* Add Estimated Payment Modal */}
      <Modal open={paymentModal} onClose={() => setPaymentModal(false)} title="Add Estimated Tax Payment">
        <div className="space-y-4">
          <Input label="Date" type="date" value={paymentForm.date} onChange={v => setPaymentForm({ ...paymentForm, date: v })} />
          <Input label="Amount" type="number" value={paymentForm.amount || ''} onChange={v => setPaymentForm({ ...paymentForm, amount: Number(v) })} prefix="$" />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPaymentModal(false)}>Cancel</Button>
            <Button onClick={addEstimatedPayment}>Add Payment</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
