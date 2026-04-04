import { useState, useMemo } from 'react'
import { Banknote, CheckCircle2, Calendar, ArrowUpRight, Target, Plus, Trash2, Users } from 'lucide-react'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Input, Select } from '../components/Card'
import { formatCurrency, formatPercent, generateId } from '../utils'
import { ACCOUNT_TYPE_LABELS, CONTRIBUTION_LIMITS_2026, PaycheckContribution, PaycheckDeduction, PaySchedule } from '../types'

const LIMIT_MAP: Record<string, number> = {
  '401k': CONTRIBUTION_LIMITS_2026['401k_employee'],        // $24,500 (pre-tax + roth share limit)
  'roth_401k': CONTRIBUTION_LIMITS_2026['401k_employee'],   // $24,500
  'after_tax_401k': CONTRIBUTION_LIMITS_2026['401k_total'], // $72,000 (415c total)
  '403b': CONTRIBUTION_LIMITS_2026['403b'],                 // $24,500
  '457b': CONTRIBUTION_LIMITS_2026['457b'],                 // $24,500
  'traditional_ira': CONTRIBUTION_LIMITS_2026.traditional_ira, // $7,500
  'roth_ira': CONTRIBUTION_LIMITS_2026.roth_ira,            // $7,500
  'sep_ira': CONTRIBUTION_LIMITS_2026.sep_ira,              // $72,000
  'simple_ira': CONTRIBUTION_LIMITS_2026.simple_ira,        // $16,500
  'hsa': CONTRIBUTION_LIMITS_2026.hsa_individual,           // $4,400
  'fsa': CONTRIBUTION_LIMITS_2026.fsa,                      // $3,400
  'dcfsa': CONTRIBUTION_LIMITS_2026.dcfsa,                  // $5,000
  'espp': CONTRIBUTION_LIMITS_2026.espp,                    // $25,000
  '529': CONTRIBUTION_LIMITS_2026['529'],                   // $19,000
}

function getPayPeriodsElapsed(lastPayDate: string, periodsPerYear: number): number {
  const yearStart = new Date(new Date().getFullYear(), 0, 1)
  const lastPay = new Date(lastPayDate)
  const msPerPeriod = (365.25 / periodsPerYear) * 24 * 60 * 60 * 1000
  const elapsed = Math.floor((lastPay.getTime() - yearStart.getTime()) / msPerPeriod) + 1
  return Math.max(1, Math.min(elapsed, periodsPerYear))
}

function getPayDates(lastPayDate: string, periodsPerYear: number): Date[] {
  const daysBetween = Math.round(365.25 / periodsPerYear)
  const lastPay = new Date(lastPayDate)
  const year = lastPay.getFullYear()
  const dates: Date[] = []

  let d = new Date(lastPay)
  while (d.getFullYear() === year) {
    d = new Date(d.getTime() - daysBetween * 24 * 60 * 60 * 1000)
  }
  d = new Date(d.getTime() + daysBetween * 24 * 60 * 60 * 1000)

  while (d.getFullYear() === year && dates.length < periodsPerYear) {
    dates.push(new Date(d))
    d = new Date(d.getTime() + daysBetween * 24 * 60 * 60 * 1000)
  }

  return dates
}

type PaycheckTab = 'you' | 'spouse' | 'household'

export default function Paycheck() {
  const { data, dispatch } = useStore()
  const isMFJ = data.profile.filingStatus === 'married_jointly'
  const [activeTab, setActiveTab] = useState<PaycheckTab>('you')

  // If not MFJ, always show "you" tab
  const currentTab = isMFJ ? activeTab : 'you'

  return (
    <div>
      <PageHeader
        title="Paycheck Contributions"
        description="Track per-paycheck contributions, actual YTD totals, and max-out projections"
      />

      {/* Tabs for MFJ */}
      {isMFJ && (
        <div className="flex gap-1 mb-6 bg-slate-100 rounded-lg p-1 w-fit">
          {[
            { key: 'you' as const, label: 'Your Paycheck' },
            { key: 'spouse' as const, label: "Spouse's Paycheck" },
            { key: 'household' as const, label: 'Household Summary' },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 text-xs font-medium rounded-md transition-colors ${
                currentTab === tab.key
                  ? 'bg-white text-brand-700 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {currentTab === 'household' ? (
        <HouseholdSummary />
      ) : (
        <PaycheckSection isSpouse={currentTab === 'spouse'} />
      )}
    </div>
  )
}

function HouseholdSummary() {
  const { data } = useStore()
  const you = data.paySchedule
  const spouse = data.spousePaySchedule

  const yourGross = you.grossPayPerPeriod || 0
  const spouseGross = spouse?.grossPayPerPeriod || 0

  const yourPeriodsElapsed = you.lastPayDate ? getPayPeriodsElapsed(you.lastPayDate, you.periodsPerYear) : 0
  const spousePeriodsElapsed = spouse?.lastPayDate ? getPayPeriodsElapsed(spouse.lastPayDate, spouse.periodsPerYear) : 0

  const yourPeriodsRemaining = you.periodsPerYear - yourPeriodsElapsed
  const spousePeriodsRemaining = (spouse?.periodsPerYear || 0) - spousePeriodsElapsed

  const yourDeductions = (you.deductions || []).reduce((s, d) => s + d.perPaycheck, 0)
  const spouseDeductions = (spouse?.deductions || []).reduce((s, d) => s + d.perPaycheck, 0)

  const yourContributions = (you.contributions || []).reduce((s, c) => s + c.amount, 0)
  const spouseContributions = (spouse?.contributions || []).reduce((s, c) => s + c.amount, 0)

  const yourNet = yourGross - yourDeductions - yourContributions
  const spouseNet = spouseGross - spouseDeductions - spouseContributions

  const yourYtdDeductions = (you.deductions || []).reduce((s, d) => s + d.ytdAmount, 0)
  const spouseYtdDeductions = (spouse?.deductions || []).reduce((s, d) => s + d.ytdAmount, 0)

  const yourYtdContrib = (you.contributions || []).reduce((s, c) => s + c.ytdContributions + c.ytdEmployerMatch, 0)
  const spouseYtdContrib = (spouse?.contributions || []).reduce((s, c) => s + c.ytdContributions + c.ytdEmployerMatch, 0)

  // Project annual gross
  const yourAnnualGross = (yourGross * yourPeriodsElapsed) + (yourGross * yourPeriodsRemaining)
  const spouseAnnualGross = (spouseGross * spousePeriodsElapsed) + (spouseGross * spousePeriodsRemaining)

  return (
    <div className="space-y-6">
      {/* Household totals */}
      <div className="grid grid-cols-4 gap-4">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Household Gross / Period</p>
          <p className="text-lg font-bold text-slate-900 mt-1">{formatCurrency(yourGross + spouseGross)}</p>
          <p className="text-[10px] text-slate-400">combined per-paycheck</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Household Net / Period</p>
          <p className="text-lg font-bold text-emerald-600 mt-1">{formatCurrency(yourNet + spouseNet)}</p>
          <p className="text-[10px] text-slate-400">combined take-home</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">YTD Deductions</p>
          <p className="text-lg font-bold text-red-500 mt-1">{formatCurrency(yourYtdDeductions + spouseYtdDeductions)}</p>
          <p className="text-[10px] text-slate-400">taxes + insurance + other</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">YTD Contributions</p>
          <p className="text-lg font-bold text-brand-600 mt-1">{formatCurrency(yourYtdContrib + spouseYtdContrib)}</p>
          <p className="text-[10px] text-slate-400">employee + employer</p>
        </Card>
      </div>

      {/* Side by side comparison */}
      <Card>
        <CardHeader>
          <CardTitle>Side-by-Side Comparison</CardTitle>
        </CardHeader>
        <div className="space-y-1">
          <div className="grid grid-cols-3 gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100">
            <div></div>
            <div className="text-right">You</div>
            <div className="text-right">Spouse</div>
          </div>
          {[
            ['Pay Frequency', you.frequency, spouse?.frequency || '—'],
            ['Gross / Check', formatCurrency(yourGross), formatCurrency(spouseGross)],
            ['Deductions / Check', formatCurrency(yourDeductions), formatCurrency(spouseDeductions)],
            ['Contributions / Check', formatCurrency(yourContributions), formatCurrency(spouseContributions)],
            ['Net / Check', formatCurrency(yourNet), formatCurrency(spouseNet)],
            ['Periods Elapsed', `${yourPeriodsElapsed} / ${you.periodsPerYear}`, spouse?.lastPayDate ? `${spousePeriodsElapsed} / ${spouse.periodsPerYear}` : '—'],
            ['YTD Gross', formatCurrency(yourGross * yourPeriodsElapsed), formatCurrency(spouseGross * spousePeriodsElapsed)],
            ['Projected Annual Gross', formatCurrency(yourAnnualGross), formatCurrency(spouseAnnualGross)],
          ].map(([label, yours, theirs]) => (
            <div key={label as string} className="grid grid-cols-3 gap-2 px-3 py-2 text-xs border-b border-slate-50">
              <span className="text-slate-600 font-medium">{label}</span>
              <span className="text-right text-slate-800">{yours}</span>
              <span className="text-right text-slate-800">{theirs}</span>
            </div>
          ))}
          <div className="grid grid-cols-3 gap-2 px-3 py-3 text-sm font-bold border-t border-slate-200 mt-1">
            <span className="text-slate-800">Household Total</span>
            <span></span>
            <span className="text-right text-emerald-600">{formatCurrency(yourAnnualGross + spouseAnnualGross)}/yr</span>
          </div>
        </div>
      </Card>

      {/* Deduction breakdown comparison */}
      <Card>
        <CardHeader>
          <CardTitle>Tax Withholding Comparison</CardTitle>
        </CardHeader>
        <div className="space-y-1">
          <div className="grid grid-cols-4 gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100">
            <div>Category</div>
            <div className="text-right">You / Check</div>
            <div className="text-right">Spouse / Check</div>
            <div className="text-right">Combined YTD</div>
          </div>
          {(['federal_tax', 'state_tax', 'social_security', 'medicare', 'insurance', 'other'] as const).map(cat => {
            const yourCat = (you.deductions || []).filter(d => d.category === cat)
            const spouseCat = (spouse?.deductions || []).filter(d => d.category === cat)
            const yourPerCheck = yourCat.reduce((s, d) => s + d.perPaycheck, 0)
            const spousePerCheck = spouseCat.reduce((s, d) => s + d.perPaycheck, 0)
            const yourYtd = yourCat.reduce((s, d) => s + d.ytdAmount, 0)
            const spouseYtd = spouseCat.reduce((s, d) => s + d.ytdAmount, 0)
            if (yourPerCheck === 0 && spousePerCheck === 0 && yourYtd === 0 && spouseYtd === 0) return null
            const label = cat === 'federal_tax' ? 'Federal Tax' : cat === 'state_tax' ? 'State Tax' : cat === 'social_security' ? 'Social Security' : cat === 'medicare' ? 'Medicare' : cat === 'insurance' ? 'Insurance' : 'Other'
            return (
              <div key={cat} className="grid grid-cols-4 gap-2 px-3 py-2 text-xs border-b border-slate-50">
                <span className="text-slate-600">{label}</span>
                <span className="text-right text-red-500">{yourPerCheck > 0 ? `-${formatCurrency(yourPerCheck)}` : '—'}</span>
                <span className="text-right text-red-500">{spousePerCheck > 0 ? `-${formatCurrency(spousePerCheck)}` : '—'}</span>
                <span className="text-right font-semibold text-slate-800">{formatCurrency(yourYtd + spouseYtd)}</span>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

function PaycheckSection({ isSpouse }: { isSpouse: boolean }) {
  const { data, dispatch } = useStore()
  const schedule = isSpouse ? (data.spousePaySchedule || data.paySchedule) : data.paySchedule
  const actionType = isSpouse ? 'UPDATE_SPOUSE_PAY_SCHEDULE' as const : 'UPDATE_PAY_SCHEDULE' as const

  const periodsElapsed = useMemo(
    () => schedule.lastPayDate ? getPayPeriodsElapsed(schedule.lastPayDate, schedule.periodsPerYear) : 0,
    [schedule.lastPayDate, schedule.periodsPerYear]
  )

  const periodsRemaining = schedule.periodsPerYear - periodsElapsed

  const contributionRows = useMemo(() => {
    // For spouse, we use their own contributions list (not tied to main accounts)
    const contributions = schedule.contributions || []

    if (isSpouse) {
      // Spouse contributions are standalone (not tied to account objects)
      return contributions.map(c => {
        const perPaycheck = c.amount || 0
        const employerMatch = c.employerMatch || 0
        const ytdContributions = c.ytdContributions || 0
        const ytdEmployerMatch = c.ytdEmployerMatch || 0
        // Use the accountId as a label key for spouse
        const limit = null // Spouse limits would need separate tracking

        return {
          id: c.accountId,
          name: c.accountId, // For spouse, accountId stores the label
          typeName: '',
          perPaycheck,
          employerMatch,
          ytdContributions,
          ytdEmployerMatch,
          limit,
          remaining: null as number | null,
          projectedAnnual: ytdContributions + (perPaycheck * periodsRemaining),
          maxOutPeriod: null as number | null,
          maxOutDate: null as string | null,
          amountToMax: null as number | null,
          isMaxed: false,
          pctUsed: null as number | null,
        }
      })
    }

    return data.accounts.map(account => {
      const config = contributions.find(c => c.accountId === account.id)
      const perPaycheck = config?.amount || 0
      const employerMatch = config?.employerMatch || 0
      const ytdContributions = config?.ytdContributions || 0
      const ytdEmployerMatch = config?.ytdEmployerMatch || 0
      const limit = LIMIT_MAP[account.type] || null

      // Project forward from actual YTD
      const remaining = limit ? limit - ytdContributions : null
      let projectedAnnual = ytdContributions
      let maxOutPeriod: number | null = null

      if (perPaycheck > 0) {
        for (let i = 1; i <= periodsRemaining; i++) {
          const wouldBe = projectedAnnual + perPaycheck
          if (limit && wouldBe > limit) {
            if (maxOutPeriod === null) maxOutPeriod = periodsElapsed + i
            projectedAnnual = limit
            break
          }
          projectedAnnual += perPaycheck
        }
        // If no limit or didn't max out
        if (!limit) {
          projectedAnnual = ytdContributions + (perPaycheck * periodsRemaining)
        }
      }

      // Max out date
      let maxOutDate: string | null = null
      if (maxOutPeriod !== null) {
        const payDates = getPayDates(schedule.lastPayDate, schedule.periodsPerYear)
        if (maxOutPeriod <= payDates.length) {
          maxOutDate = payDates[maxOutPeriod - 1].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        }
      }

      // Amount needed per paycheck to max out by year end
      const amountToMax = (limit && periodsRemaining > 0 && remaining !== null && remaining > 0)
        ? Math.ceil(remaining / periodsRemaining)
        : null

      const isMaxed = limit ? ytdContributions >= limit : false
      const pctUsed = limit ? (Math.min(ytdContributions, limit) / limit) * 100 : null

      return {
        id: account.id,
        name: account.name,
        typeName: ACCOUNT_TYPE_LABELS[account.type],
        perPaycheck,
        employerMatch,
        ytdContributions,
        ytdEmployerMatch,
        limit,
        remaining,
        projectedAnnual,
        maxOutPeriod,
        maxOutDate,
        amountToMax,
        isMaxed,
        pctUsed,
      }
    })
  }, [data.accounts, schedule, periodsElapsed, periodsRemaining, isSpouse])

  const totalPerPaycheck = useMemo(
    () => contributionRows.reduce((s, r) => s + r.perPaycheck + r.employerMatch, 0),
    [contributionRows]
  )

  const totalYTD = useMemo(
    () => contributionRows.reduce((s, r) => s + r.ytdContributions + r.ytdEmployerMatch, 0),
    [contributionRows]
  )

  const totalProjected = useMemo(
    () => contributionRows.reduce((s, r) => s + r.projectedAnnual + (r.employerMatch * periodsRemaining) + r.ytdEmployerMatch, 0),
    [contributionRows, periodsRemaining]
  )

  function updateContribution(id: string, field: keyof PaycheckContribution, value: number) {
    const contributions = schedule.contributions || []
    const existing = contributions.find(c => c.accountId === id)
    let updated: PaycheckContribution[]

    if (existing) {
      updated = contributions.map(c =>
        c.accountId === id ? { ...c, [field]: value } : c
      )
    } else {
      updated = [
        ...contributions,
        { accountId: id, amount: 0, employerMatch: 0, ytdContributions: 0, ytdEmployerMatch: 0, [field]: value },
      ]
    }

    dispatch({ type: actionType, payload: { contributions: updated } })
  }

  function applyMaxOut(id: string, amount: number) {
    updateContribution(id, 'amount', amount)
  }

  const deductions = schedule.deductions || []

  const totalDeductionsPerCheck = useMemo(
    () => deductions.reduce((s, d) => s + d.perPaycheck, 0),
    [deductions]
  )

  const totalDeductionsYTD = useMemo(
    () => deductions.reduce((s, d) => s + d.ytdAmount, 0),
    [deductions]
  )

  const grossPay = schedule.grossPayPerPeriod || 0
  const netPay = grossPay - totalPerPaycheck - totalDeductionsPerCheck
  const savingsRate = grossPay > 0 ? (totalPerPaycheck / grossPay) * 100 : null

  function addDeduction(category: PaycheckDeduction['category'], label: string) {
    const updated = [...deductions, { id: generateId(), label, category, perPaycheck: 0, ytdAmount: 0 }]
    dispatch({ type: actionType, payload: { deductions: updated } })
  }

  function updateDeduction(id: string, field: keyof PaycheckDeduction, value: string | number) {
    const updated = deductions.map(d => d.id === id ? { ...d, [field]: value } : d)
    dispatch({ type: actionType, payload: { deductions: updated } })
  }

  function removeDeduction(id: string) {
    const updated = deductions.filter(d => d.id !== id)
    dispatch({ type: actionType, payload: { deductions: updated } })
  }

  // Spouse contribution management
  const [showAddSpouseContrib, setShowAddSpouseContrib] = useState(false)
  const [spouseContribLabel, setSpouseContribLabel] = useState('')

  function addSpouseContribution() {
    if (!spouseContribLabel.trim()) return
    const contributions = schedule.contributions || []
    const updated = [...contributions, {
      accountId: spouseContribLabel.trim(),
      amount: 0,
      employerMatch: 0,
      ytdContributions: 0,
      ytdEmployerMatch: 0,
    }]
    dispatch({ type: actionType, payload: { contributions: updated } })
    setSpouseContribLabel('')
    setShowAddSpouseContrib(false)
  }

  function removeSpouseContribution(id: string) {
    const contributions = schedule.contributions || []
    const updated = contributions.filter(c => c.accountId !== id)
    dispatch({ type: actionType, payload: { contributions: updated } })
  }

  const DEDUCTION_PRESETS: { category: PaycheckDeduction['category']; label: string }[] = [
    { category: 'federal_tax', label: 'Federal Income Tax' },
    { category: 'state_tax', label: 'State Income Tax' },
    { category: 'social_security', label: 'Social Security' },
    { category: 'medicare', label: 'Medicare' },
    { category: 'insurance', label: 'Health Insurance' },
    { category: 'insurance', label: 'Dental Insurance' },
    { category: 'insurance', label: 'Vision Insurance' },
    { category: 'insurance', label: 'Life Insurance' },
    { category: 'insurance', label: 'Disability Insurance' },
    { category: 'other', label: 'Other' },
  ]

  const CATEGORY_COLORS: Record<string, string> = {
    federal_tax: 'bg-red-100 text-red-700',
    state_tax: 'bg-orange-100 text-orange-700',
    social_security: 'bg-amber-100 text-amber-700',
    medicare: 'bg-yellow-100 text-yellow-700',
    insurance: 'bg-blue-100 text-blue-700',
    other: 'bg-slate-100 text-slate-600',
  }

  const [showAddDeduction, setShowAddDeduction] = useState(false)

  return (
    <>
      {/* Summary cards */}
      <div className="grid grid-cols-6 gap-4 mb-6">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Gross Pay</p>
          <p className="text-lg font-bold text-slate-900 mt-1">{grossPay > 0 ? formatCurrency(grossPay) : '—'}</p>
          <p className="text-xs text-slate-500">{schedule.frequency} ({schedule.periodsPerYear}/yr)</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Deductions</p>
          <p className="text-lg font-bold text-red-500 mt-1">-{formatCurrency(totalDeductionsPerCheck)}</p>
          <p className="text-xs text-slate-500">tax + insurance + other</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Contributions</p>
          <p className="text-lg font-bold text-brand-600 mt-1">-{formatCurrency(totalPerPaycheck)}</p>
          {savingsRate !== null && (
            <p className="text-xs text-slate-500">{formatPercent(savingsRate)} savings rate</p>
          )}
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Net Pay</p>
          <p className={`text-lg font-bold mt-1 ${netPay >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {grossPay > 0 ? formatCurrency(netPay) : '—'}
          </p>
          <p className="text-xs text-slate-500">take-home / check</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">YTD Contributions</p>
          <p className="text-lg font-bold text-emerald-600 mt-1">{formatCurrency(totalYTD)}</p>
          <p className="text-xs text-slate-500">employee + employer</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Periods</p>
          <p className="text-lg font-bold text-slate-900 mt-1">{periodsElapsed} / {schedule.periodsPerYear}</p>
          <p className="text-xs text-slate-500">{periodsRemaining} remaining</p>
        </Card>
      </div>

      {/* Pay schedule settings */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{isSpouse ? "Spouse's Pay Schedule" : 'Pay Schedule'}</CardTitle>
        </CardHeader>
        <div className="grid grid-cols-4 gap-4">
          <Select
            label="Frequency"
            value={schedule.frequency}
            onChange={v => dispatch({
              type: actionType,
              payload: {
                frequency: v as any,
                periodsPerYear: v === 'biweekly' ? 26 : v === 'semimonthly' ? 24 : 12,
              },
            })}
            options={[
              { value: 'biweekly', label: 'Biweekly (26/year)' },
              { value: 'semimonthly', label: 'Semi-monthly (24/year)' },
              { value: 'monthly', label: 'Monthly (12/year)' },
            ]}
          />
          <Input
            label="Last Pay Date"
            type="date"
            value={schedule.lastPayDate}
            onChange={v => dispatch({ type: actionType, payload: { lastPayDate: v } })}
          />
          <Input
            label="Periods Per Year"
            type="number"
            value={schedule.periodsPerYear}
            onChange={v => dispatch({ type: actionType, payload: { periodsPerYear: Number(v) } })}
          />
          <Input
            label="Gross Pay / Paycheck"
            type="number"
            value={schedule.grossPayPerPeriod || ''}
            onChange={v => dispatch({ type: actionType, payload: { grossPayPerPeriod: Number(v) || 0 } })}
          />
        </div>
      </Card>

      {/* Per-account contributions */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between w-full">
            <CardTitle>{isSpouse ? "Spouse's Contributions" : 'Per-Paycheck Contributions'}</CardTitle>
            {isSpouse && (
              <button
                onClick={() => setShowAddSpouseContrib(!showAddSpouseContrib)}
                className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 transition-colors"
              >
                <Plus size={14} /> Add Contribution
              </button>
            )}
          </div>
        </CardHeader>

        {/* Add spouse contribution form */}
        {isSpouse && showAddSpouseContrib && (
          <div className="mb-4 p-3 bg-slate-50 rounded-lg flex gap-2 items-end">
            <div className="flex-1">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Account Label</label>
              <input
                type="text"
                value={spouseContribLabel}
                onChange={e => setSpouseContribLabel(e.target.value)}
                placeholder="e.g. 401(k), Roth IRA, HSA"
                className="w-full rounded border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand-400"
                onKeyDown={e => e.key === 'Enter' && addSpouseContribution()}
              />
            </div>
            <button
              onClick={addSpouseContribution}
              className="px-4 py-1.5 bg-brand-600 text-white text-xs font-medium rounded hover:bg-brand-700 transition-colors"
            >
              Add
            </button>
          </div>
        )}

        <div className="space-y-1">
          {/* Header */}
          <div className={`grid ${isSpouse ? 'grid-cols-8' : 'grid-cols-12'} gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100`}>
            <div className={isSpouse ? 'col-span-2' : 'col-span-2'}>Account</div>
            <div className="col-span-1 text-right">Per Check</div>
            <div className="col-span-1 text-right">Employer</div>
            <div className="col-span-1 text-right">YTD</div>
            <div className="col-span-1 text-right">YTD Emp.</div>
            {!isSpouse && (
              <>
                <div className="col-span-1 text-right">Limit</div>
                <div className="col-span-2">Progress</div>
                <div className="col-span-1 text-right">Max Out</div>
                <div className="col-span-2 text-right">To Max</div>
              </>
            )}
            {isSpouse && <div className="col-span-2 text-right"></div>}
          </div>

          {contributionRows.map(row => (
            <div key={row.id} className={`grid ${isSpouse ? 'grid-cols-8' : 'grid-cols-12'} gap-2 px-3 py-2.5 items-center border-b border-slate-50 last:border-0`}>
              {/* Account name */}
              <div className="col-span-2">
                <p className="text-sm font-medium text-slate-800 truncate">{row.name}</p>
                {row.typeName && <p className="text-[10px] text-slate-400">{row.typeName}</p>}
              </div>

              {/* Per paycheck input */}
              <div className="col-span-1">
                <div className="relative">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]">$</span>
                  <input
                    type="number"
                    value={row.perPaycheck || ''}
                    onChange={e => updateContribution(row.id, 'amount', Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full rounded border border-slate-200 bg-white pl-4 pr-1 py-1.5 text-xs text-right text-slate-800 outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-100"
                  />
                </div>
              </div>

              {/* Employer match input */}
              <div className="col-span-1">
                <div className="relative">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]">$</span>
                  <input
                    type="number"
                    value={row.employerMatch || ''}
                    onChange={e => updateContribution(row.id, 'employerMatch', Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full rounded border border-slate-200 bg-white pl-4 pr-1 py-1.5 text-xs text-right text-slate-800 outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-100"
                  />
                </div>
              </div>

              {/* YTD employee */}
              <div className="col-span-1">
                <div className="relative">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]">$</span>
                  <input
                    type="number"
                    value={row.ytdContributions || ''}
                    onChange={e => updateContribution(row.id, 'ytdContributions', Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full rounded border border-slate-200 bg-white pl-4 pr-1 py-1.5 text-xs text-right text-slate-800 outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-100"
                  />
                </div>
              </div>

              {/* YTD employer */}
              <div className="col-span-1">
                <div className="relative">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]">$</span>
                  <input
                    type="number"
                    value={row.ytdEmployerMatch || ''}
                    onChange={e => updateContribution(row.id, 'ytdEmployerMatch', Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full rounded border border-slate-200 bg-white pl-4 pr-1 py-1.5 text-xs text-right text-slate-800 outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-100"
                  />
                </div>
              </div>

              {!isSpouse && (
                <>
                  {/* Limit */}
                  <div className="col-span-1 text-right">
                    <p className="text-xs text-slate-500">{row.limit ? formatCurrency(row.limit) : '—'}</p>
                  </div>

                  {/* Progress bar */}
                  <div className="col-span-2">
                    {row.limit && (row.ytdContributions > 0 || row.perPaycheck > 0) ? (
                      <div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              row.isMaxed ? 'bg-emerald-500' : (row.pctUsed || 0) >= 80 ? 'bg-amber-400' : 'bg-brand-500'
                            }`}
                            style={{ width: `${Math.min(100, row.pctUsed || 0)}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {row.isMaxed ? 'Maxed out!' : `${formatPercent(row.pctUsed || 0)} — ${formatCurrency(row.remaining || 0)} left`}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-300">—</p>
                    )}
                  </div>

                  {/* Max out date */}
                  <div className="col-span-1 text-right">
                    {row.isMaxed ? (
                      <div className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                        <CheckCircle2 size={11} /> Done
                      </div>
                    ) : row.maxOutDate ? (
                      <div className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                        <Calendar size={10} /> {row.maxOutDate}
                      </div>
                    ) : row.limit && row.perPaycheck > 0 ? (
                      <span className="text-[11px] text-amber-500">Won't max</span>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </div>

                  {/* Amount to max out */}
                  <div className="col-span-2 text-right">
                    {row.isMaxed ? (
                      <span className="text-[11px] text-emerald-500 font-medium">—</span>
                    ) : row.amountToMax ? (
                      <button
                        onClick={() => applyMaxOut(row.id, row.amountToMax!)}
                        className="inline-flex items-center gap-1 text-[11px] text-brand-600 hover:text-brand-700 font-medium hover:bg-brand-50 px-1.5 py-0.5 rounded transition-colors"
                        title="Click to set per-paycheck to this amount"
                      >
                        <Target size={10} />
                        {formatCurrency(row.amountToMax)}/chk
                        <ArrowUpRight size={9} />
                      </button>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </div>
                </>
              )}

              {/* Spouse: delete button */}
              {isSpouse && (
                <div className="col-span-2 text-right">
                  <button
                    onClick={() => removeSpouseContribution(row.id)}
                    className="text-slate-300 hover:text-red-500 transition-colors p-1"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )}
            </div>
          ))}

          {isSpouse && contributionRows.length === 0 && (
            <p className="text-sm text-slate-400 py-6 text-center">
              No contributions configured. Add spouse's retirement/savings contributions above.
            </p>
          )}
        </div>

      </Card>

      {/* Deductions: Tax, Insurance, Other */}
      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center justify-between w-full">
            <CardTitle>{isSpouse ? "Spouse's Deductions" : 'Paycheck Deductions'}</CardTitle>
            <button
              onClick={() => setShowAddDeduction(!showAddDeduction)}
              className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 transition-colors"
            >
              <Plus size={14} /> Add Deduction
            </button>
          </div>
        </CardHeader>

        {/* Add deduction dropdown */}
        {showAddDeduction && (
          <div className="mb-4 p-3 bg-slate-50 rounded-lg">
            <p className="text-xs font-medium text-slate-500 mb-2">Select a deduction type:</p>
            <div className="flex flex-wrap gap-2">
              {DEDUCTION_PRESETS.map((preset, i) => (
                <button
                  key={`${preset.category}-${i}`}
                  onClick={() => {
                    addDeduction(preset.category, preset.label)
                    setShowAddDeduction(false)
                  }}
                  className="text-xs px-3 py-1.5 rounded-full border border-slate-200 text-slate-600 hover:bg-brand-50 hover:border-brand-300 hover:text-brand-700 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {deductions.length === 0 ? (
          <p className="text-sm text-slate-400 py-4 text-center">
            No deductions added yet. Add federal tax, state tax, insurance, and other deductions to see your full paycheck breakdown.
          </p>
        ) : (
          <div className="space-y-1">
            {/* Header */}
            <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[10px] font-medium text-slate-500 uppercase tracking-wide border-b border-slate-100">
              <div className="col-span-1">Type</div>
              <div className="col-span-3">Label</div>
              <div className="col-span-2 text-right">Per Paycheck</div>
              <div className="col-span-2 text-right">YTD Total</div>
              <div className="col-span-2 text-right">Projected Annual</div>
              <div className="col-span-2 text-right"></div>
            </div>

            {deductions.map(d => {
              const projected = d.ytdAmount + (d.perPaycheck * periodsRemaining)
              return (
                <div key={d.id} className="grid grid-cols-12 gap-2 px-3 py-2.5 items-center border-b border-slate-50 last:border-0">
                  {/* Category badge */}
                  <div className="col-span-1">
                    <span className={`text-[9px] font-medium px-1.5 py-0.5 rounded-full ${CATEGORY_COLORS[d.category] || CATEGORY_COLORS.other}`}>
                      {d.category === 'federal_tax' ? 'FED' :
                       d.category === 'state_tax' ? 'STATE' :
                       d.category === 'social_security' ? 'SS' :
                       d.category === 'medicare' ? 'MED' :
                       d.category === 'insurance' ? 'INS' : 'OTHER'}
                    </span>
                  </div>

                  {/* Editable label */}
                  <div className="col-span-3">
                    <input
                      type="text"
                      value={d.label}
                      onChange={e => updateDeduction(d.id, 'label', e.target.value)}
                      className="w-full text-sm text-slate-800 bg-transparent border-0 outline-none focus:bg-white focus:border focus:border-brand-300 focus:rounded focus:px-2 transition-all"
                    />
                  </div>

                  {/* Per paycheck */}
                  <div className="col-span-2">
                    <div className="relative">
                      <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]">$</span>
                      <input
                        type="number"
                        value={d.perPaycheck || ''}
                        onChange={e => updateDeduction(d.id, 'perPaycheck', Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full rounded border border-slate-200 bg-white pl-4 pr-1 py-1.5 text-xs text-right text-slate-800 outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-100"
                      />
                    </div>
                  </div>

                  {/* YTD */}
                  <div className="col-span-2">
                    <div className="relative">
                      <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]">$</span>
                      <input
                        type="number"
                        value={d.ytdAmount || ''}
                        onChange={e => updateDeduction(d.id, 'ytdAmount', Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full rounded border border-slate-200 bg-white pl-4 pr-1 py-1.5 text-xs text-right text-slate-800 outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-100"
                      />
                    </div>
                  </div>

                  {/* Projected */}
                  <div className="col-span-2 text-right">
                    <p className="text-xs text-slate-500">{formatCurrency(projected)}</p>
                  </div>

                  {/* Delete */}
                  <div className="col-span-2 text-right">
                    <button
                      onClick={() => removeDeduction(d.id)}
                      className="text-slate-300 hover:text-red-500 transition-colors p-1"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            })}

            {/* Deductions summary */}
            <div className="pt-3 mt-2 border-t border-slate-100 px-3">
              <div className="grid grid-cols-12 gap-2 text-xs">
                <div className="col-span-4 font-medium text-slate-600">Total Deductions</div>
                <div className="col-span-2 text-right font-bold text-red-600">{formatCurrency(totalDeductionsPerCheck)}</div>
                <div className="col-span-2 text-right font-bold text-red-600">{formatCurrency(totalDeductionsYTD)}</div>
                <div className="col-span-2 text-right text-slate-500">
                  {formatCurrency(totalDeductionsYTD + (totalDeductionsPerCheck * periodsRemaining))}
                </div>
                <div className="col-span-2"></div>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Full paycheck breakdown summary */}
      {grossPay > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>{isSpouse ? "Spouse's Paycheck Breakdown" : 'Paycheck Breakdown'}</CardTitle>
          </CardHeader>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Gross Pay</span>
              <span className="font-semibold text-slate-900">{formatCurrency(grossPay)}</span>
            </div>
            {deductions.filter(d => ['federal_tax', 'state_tax', 'social_security', 'medicare'].includes(d.category)).length > 0 && (
              <>
                <div className="border-t border-slate-100 pt-2">
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wide mb-1">Taxes</p>
                </div>
                {deductions.filter(d => ['federal_tax', 'state_tax', 'social_security', 'medicare'].includes(d.category)).map(d => (
                  <div key={d.id} className="flex justify-between text-sm pl-4">
                    <span className="text-slate-500">{d.label}</span>
                    <span className="text-red-500">-{formatCurrency(d.perPaycheck)}</span>
                  </div>
                ))}
              </>
            )}
            {deductions.filter(d => d.category === 'insurance').length > 0 && (
              <>
                <div className="border-t border-slate-100 pt-2">
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wide mb-1">Insurance</p>
                </div>
                {deductions.filter(d => d.category === 'insurance').map(d => (
                  <div key={d.id} className="flex justify-between text-sm pl-4">
                    <span className="text-slate-500">{d.label}</span>
                    <span className="text-red-500">-{formatCurrency(d.perPaycheck)}</span>
                  </div>
                ))}
              </>
            )}
            {deductions.filter(d => d.category === 'other').length > 0 && (
              <>
                <div className="border-t border-slate-100 pt-2">
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wide mb-1">Other</p>
                </div>
                {deductions.filter(d => d.category === 'other').map(d => (
                  <div key={d.id} className="flex justify-between text-sm pl-4">
                    <span className="text-slate-500">{d.label}</span>
                    <span className="text-red-500">-{formatCurrency(d.perPaycheck)}</span>
                  </div>
                ))}
              </>
            )}
            {totalPerPaycheck > 0 && (
              <>
                <div className="border-t border-slate-100 pt-2">
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wide mb-1">Retirement & Savings</p>
                </div>
                <div className="flex justify-between text-sm pl-4">
                  <span className="text-slate-500">Total Contributions</span>
                  <span className="text-brand-600">-{formatCurrency(totalPerPaycheck)}</span>
                </div>
              </>
            )}
            <div className="border-t-2 border-slate-200 pt-2 mt-2">
              <div className="flex justify-between text-sm font-bold">
                <span className="text-slate-800">Net Take-Home Pay</span>
                <span className={netPay >= 0 ? 'text-emerald-600' : 'text-red-600'}>{formatCurrency(netPay)}</span>
              </div>
              {grossPay > 0 && (
                <p className="text-[10px] text-slate-400 text-right mt-0.5">
                  {formatPercent((netPay / grossPay) * 100)} of gross
                </p>
              )}
            </div>
          </div>
        </Card>
      )}
    </>
  )
}
