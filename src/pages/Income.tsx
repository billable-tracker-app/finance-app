import { useState, useMemo, useCallback } from 'react'
import { DollarSign, Plus, Upload, Pencil, Trash2, FileText } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select, Modal, EmptyState } from '../components/Card'
import { formatCurrency, formatPercent } from '../utils'
import { IncomeYear, SpouseIncome, EMPTY_SPOUSE_INCOME } from '../types'

const FILING_OPTIONS = [
  { value: 'single', label: 'Single' },
  { value: 'married_jointly', label: 'Married Filing Jointly' },
  { value: 'married_separately', label: 'Married Filing Separately' },
  { value: 'head_of_household', label: 'Head of Household' },
]

const EMPTY_INCOME: IncomeYear = {
  year: new Date().getFullYear(),
  grossIncome: 0,
  federalTax: 0,
  stateTax: 0,
  socialSecurity: 0,
  medicare: 0,
  otherDeductions: 0,
  netIncome: 0,
  bonuses: 0,
  rsuVesting: 0,
  otherIncome: 0,
  expectedGross: 0,
  expectedRSU: 0,
  expectedOtherIncome: 0,
  state: 'CA',
  filingStatus: 'single',
  w2Uploaded: false,
}

function getExpectedBase(y: IncomeYear): number {
  return (y.expectedGross || 0) + (y.expectedRSU || 0) + (y.expectedOtherIncome || 0)
}

function getExpectedWithBonus(y: IncomeYear): number {
  return getExpectedBase(y) + y.bonuses
}

function getYTDTotal(y: IncomeYear): number {
  return y.grossIncome + y.bonuses + y.rsuVesting + y.otherIncome
}

function getSpouseTotal(s?: SpouseIncome): number {
  if (!s) return 0
  return s.grossIncome + s.bonuses + s.otherIncome
}

function getSpouseTax(s?: SpouseIncome): number {
  if (!s) return 0
  return s.federalTax + s.stateTax + s.socialSecurity + s.medicare
}

function getHouseholdGross(y: IncomeYear): number {
  return getYTDTotal(y) + getSpouseTotal(y.spouse)
}

function updateSpouseNet(s: SpouseIncome): SpouseIncome {
  return {
    ...s,
    netIncome: s.grossIncome + s.bonuses + s.otherIncome -
      s.federalTax - s.stateTax - s.socialSecurity - s.medicare - s.otherDeductions,
  }
}

export default function Income() {
  const { data, dispatch } = useStore()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<IncomeYear>(EMPTY_INCOME)

  const currentYear = new Date().getFullYear()

  const sortedYears = useMemo(
    () => [...data.incomeYears].sort((a, b) => b.year - a.year),
    [data.incomeYears]
  )

  const chartData = useMemo(
    () =>
      [...data.incomeYears]
        .sort((a, b) => a.year - b.year)
        .slice(-8)
        .map(y => {
          const isCurrentOrFuture = y.year >= currentYear
          const expectedBase = getExpectedBase(y)
          const salary = isCurrentOrFuture && expectedBase > 0 ? (y.expectedGross || 0) : y.grossIncome
          const bonus = isCurrentOrFuture && expectedBase > 0
            ? (y.expectedRSU || 0) + (y.expectedOtherIncome || 0)
            : y.bonuses + y.rsuVesting + y.otherIncome
          const spouseGross = getSpouseTotal(y.spouse)
          return {
            year: y.year.toString(),
            salary: salary + (y.spouse?.grossIncome || 0),
            bonus: bonus + (y.spouse?.bonuses || 0) + (y.spouse?.otherIncome || 0),
            net: y.netIncome + (y.spouse?.netIncome || 0),
            federalTax: y.federalTax + (y.spouse?.federalTax || 0),
            stateTax: y.stateTax + (y.spouse?.stateTax || 0),
            fica: y.socialSecurity + y.medicare + (y.spouse?.socialSecurity || 0) + (y.spouse?.medicare || 0),
          }
        }),
    [data.incomeYears, currentYear]
  )

  function updateForm(updates: Partial<IncomeYear>) {
    const updated = { ...form, ...updates }
    // Auto-calculate net income from YTD actuals
    updated.netIncome =
      updated.grossIncome + updated.bonuses + updated.rsuVesting + updated.otherIncome -
      updated.federalTax - updated.stateTax - updated.socialSecurity -
      updated.medicare - updated.otherDeductions
    setForm(updated)
  }

  // Get the most recent filing status — latest year's status, or profile default
  const latestFilingStatus = useMemo(() => {
    if (sortedYears.length > 0) return sortedYears[0].filingStatus
    return data.profile.filingStatus
  }, [sortedYears, data.profile.filingStatus])

  const latestState = useMemo(() => {
    if (sortedYears.length > 0) return sortedYears[0].state
    return data.profile.state
  }, [sortedYears, data.profile.state])

  function openAdd() {
    setEditing(false)
    setForm({ ...EMPTY_INCOME, year: currentYear, filingStatus: latestFilingStatus, state: latestState })
    setModalOpen(true)
  }

  function openEdit(year: IncomeYear) {
    setEditing(true)
    setForm({ ...EMPTY_INCOME, ...year })
    setModalOpen(true)
  }

  function handleSave() {
    const numericForm: IncomeYear = {
      ...form,
      grossIncome: Number(form.grossIncome),
      federalTax: Number(form.federalTax),
      stateTax: Number(form.stateTax),
      socialSecurity: Number(form.socialSecurity),
      medicare: Number(form.medicare),
      otherDeductions: Number(form.otherDeductions),
      bonuses: Number(form.bonuses),
      rsuVesting: Number(form.rsuVesting),
      otherIncome: Number(form.otherIncome),
      netIncome: Number(form.netIncome),
      expectedGross: Number(form.expectedGross || 0),
      expectedRSU: Number(form.expectedRSU || 0),
      expectedOtherIncome: Number(form.expectedOtherIncome || 0),
    }

    if (editing) {
      dispatch({ type: 'UPDATE_INCOME_YEAR', payload: numericForm })
    } else {
      if (data.incomeYears.some(y => y.year === numericForm.year)) {
        dispatch({ type: 'UPDATE_INCOME_YEAR', payload: numericForm })
      } else {
        dispatch({ type: 'ADD_INCOME_YEAR', payload: numericForm })
      }
    }

    // If this is the current or latest year, sync filing status to profile
    // so tax page and future years pick it up automatically
    const isLatestYear = !data.incomeYears.some(y => y.year > numericForm.year)
    if (isLatestYear && numericForm.filingStatus !== data.profile.filingStatus) {
      dispatch({ type: 'UPDATE_PROFILE', payload: { filingStatus: numericForm.filingStatus } })
    }

    setModalOpen(false)
  }

  const [w2Saved, setW2Saved] = useState(false)

  const handleW2Upload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      if (window.electronAPI?.saveW2) {
        const arrayBuffer = await file.arrayBuffer()
        const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)))
        const savedPath = await window.electronAPI.saveW2(form.year, base64)
        if (savedPath) {
          updateForm({ w2Uploaded: true })
          setW2Saved(true)
        }
      } else {
        // Web fallback — just mark as uploaded
        updateForm({ w2Uploaded: true })
        setW2Saved(true)
      }
    } catch (err) {
      console.error('W2 save failed:', err)
      alert('Could not save the W2 PDF.')
    }
  }, [form.year])

  return (
    <div>
      <PageHeader
        title="Income"
        description="Track your annual income, taxes, and compensation"
        actions={
          <Button onClick={openAdd}>
            <Plus size={14} /> Add Year
          </Button>
        }
      />

      {/* Chart */}
      {chartData.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Income & Tax Breakdown</CardTitle>
          </CardHeader>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData}>
              <XAxis dataKey="year" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}K`} width={55} />
              <Tooltip formatter={(v: number) => formatCurrency(v)} />
              <Legend iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="salary" name="Salary" stackId="income" fill="#0c8ee7" radius={[0, 0, 0, 0]} />
              <Bar dataKey="bonus" name="Bonus/Other" stackId="income" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              <Bar dataKey="federalTax" name="Federal Tax" fill="#ef4444" radius={[3, 3, 0, 0]} />
              <Bar dataKey="fica" name="FICA" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Year list */}
      {sortedYears.length === 0 ? (
        <EmptyState
          icon={DollarSign}
          title="No income data"
          description="Add your annual income manually or upload a W2 PDF to auto-populate."
          action={<Button onClick={openAdd}><Plus size={14} /> Add Income Year</Button>}
        />
      ) : (
        <div className="space-y-3">
          {sortedYears.map(year => {
            const totalTax = year.federalTax + year.stateTax + year.socialSecurity + year.medicare + getSpouseTax(year.spouse)
            const ytdTotal = getYTDTotal(year)
            const spouseTotal = getSpouseTotal(year.spouse)
            const householdTotal = ytdTotal + spouseTotal
            const expectedBase = getExpectedBase(year)
            const isCurrentOrFuture = year.year >= currentYear
            const hasExpected = isCurrentOrFuture && expectedBase > 0
            const effectiveRate = householdTotal > 0 ? (totalTax / householdTotal) * 100 : 0
            const ytdPct = hasExpected && expectedBase > 0 ? (ytdTotal / expectedBase) * 100 : null
            const hasSpouse = year.spouse && spouseTotal > 0

            return (
              <Card key={year.year}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                      isCurrentOrFuture ? 'bg-brand-50' : 'bg-emerald-50'
                    }`}>
                      <span className={`text-sm font-bold ${
                        isCurrentOrFuture ? 'text-brand-700' : 'text-emerald-700'
                      }`}>{year.year.toString().slice(2)}</span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">
                        {year.year}
                        {year.year === currentYear && (
                          <span className="ml-2 text-[10px] font-medium text-brand-600 bg-brand-50 px-1.5 py-0.5 rounded">CURRENT</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {year.filingStatus === 'married_jointly' ? 'MFJ' : year.filingStatus === 'married_separately' ? 'MFS' : year.filingStatus === 'head_of_household' ? 'HoH' : 'Single'} · {year.state}
                        {year.w2Uploaded && ' · W2'}
                        {hasSpouse && ` · ${year.spouse?.employer || 'Spouse'}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    {hasExpected ? (
                      <>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">YTD Salary</p>
                          <p className="text-sm font-semibold text-slate-800">{formatCurrency(year.grossIncome)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">YTD Bonus</p>
                          <p className="text-sm font-semibold text-amber-600">{formatCurrency(year.bonuses)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">YTD Total</p>
                          <p className="text-sm font-bold text-slate-800">{formatCurrency(ytdTotal)}</p>
                          {ytdPct !== null && (
                            <div className="w-16 h-1 bg-slate-100 rounded-full mt-1 overflow-hidden ml-auto">
                              <div className="h-full bg-brand-400 rounded-full" style={{ width: `${Math.min(100, ytdPct)}%` }} />
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Expected Salary</p>
                          <p className="text-sm font-bold text-brand-600">{formatCurrency(expectedBase)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">YTD Net</p>
                          <p className="text-sm font-semibold text-emerald-600">{formatCurrency(year.netIncome)}</p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Salary</p>
                          <p className="text-sm font-semibold">{formatCurrency(year.grossIncome)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Bonus</p>
                          <p className="text-sm font-semibold text-amber-600">{formatCurrency(year.bonuses)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">{hasSpouse ? 'Household' : 'Total'}</p>
                          <p className="text-sm font-bold">{formatCurrency(householdTotal)}</p>
                          {hasSpouse && <p className="text-[10px] text-slate-400">you: {formatCurrency(ytdTotal)}</p>}
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Tax</p>
                          <p className="text-sm font-semibold text-red-500">{formatCurrency(totalTax)}</p>
                          <p className="text-[10px] text-slate-400">{formatPercent(effectiveRate)} eff.</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Net</p>
                          <p className="text-sm font-semibold text-emerald-600">{formatCurrency(year.netIncome + (year.spouse?.netIncome || 0))}</p>
                        </div>
                      </>
                    )}
                    <div className="flex items-center gap-1">
                      <button onClick={() => openEdit(year)} className="p-1.5 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => dispatch({ type: 'DELETE_INCOME_YEAR', payload: year.year })} className="p-1.5 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-500">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Income Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${form.year}` : 'Add Income Year'}>
        <div className="space-y-4">
          {/* W2 Upload */}
          <div className="border-2 border-dashed border-slate-200 rounded-lg p-4 text-center hover:border-brand-300 transition-colors">
            <FileText size={20} className="mx-auto text-slate-400 mb-2" />
            {w2Saved || form.w2Uploaded ? (
              <>
                <p className="text-xs text-green-600 font-medium mb-1">W2 saved for reference</p>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer hover:text-brand-600">
                  <Upload size={12} /> Replace
                  <input type="file" accept=".pdf" onChange={handleW2Upload} className="hidden" />
                </label>
              </>
            ) : (
              <>
                <p className="text-xs text-slate-600 mb-2">Save W2 PDF for reference</p>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 cursor-pointer hover:text-brand-700">
                  <Upload size={12} /> Choose File
                  <input type="file" accept=".pdf" onChange={handleW2Upload} className="hidden" />
                </label>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input label="Year" type="number" value={form.year} onChange={v => updateForm({ year: Number(v) })} />
            <Select label="Filing Status" value={form.filingStatus} onChange={v => updateForm({ filingStatus: v as any })} options={FILING_OPTIONS} />
          </div>

          <Input label="State" value={form.state} onChange={v => updateForm({ state: v })} placeholder="e.g. CA, NY, TX" />

          {/* Expected Annual — shown for current/future years */}
          {form.year >= currentYear && (
            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs font-medium text-brand-600 mb-3">EXPECTED ANNUAL (full year projection)</p>
              <div className="grid grid-cols-2 gap-3">
                <Input label="Expected Salary" type="number" value={form.expectedGross || ''} onChange={v => updateForm({ expectedGross: Number(v) })} prefix="$" />
                <Input label="Expected RSU" type="number" value={form.expectedRSU || ''} onChange={v => updateForm({ expectedRSU: Number(v) })} prefix="$" />
                <Input label="Expected Other" type="number" value={form.expectedOtherIncome || ''} onChange={v => updateForm({ expectedOtherIncome: Number(v) })} prefix="$" />
              </div>
              {getExpectedBase(form) > 0 && (
                <div className="bg-brand-50 rounded-lg p-2.5 mt-2 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-medium text-brand-700">Expected Salary</span>
                    <span className="text-sm font-bold text-brand-700">{formatCurrency(getExpectedBase(form))}</span>
                  </div>
                  {form.bonuses > 0 && (
                    <div className="flex justify-between items-center pt-1 border-t border-brand-100">
                      <span className="text-xs text-amber-600">+ YTD Bonus received</span>
                      <span className="text-xs font-semibold text-amber-600">{formatCurrency(form.bonuses)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs font-medium text-slate-500 mb-3">
              {form.year >= currentYear ? 'YTD ACTUALS (what you\'ve received so far)' : 'COMPENSATION'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Input label={form.year >= currentYear ? 'YTD Wages & Salary' : 'Wages & Salary'} type="number" value={form.grossIncome} onChange={v => updateForm({ grossIncome: Number(v) })} prefix="$" />
              <Input label={form.year >= currentYear ? 'YTD Bonuses' : 'Bonuses'} type="number" value={form.bonuses} onChange={v => updateForm({ bonuses: Number(v) })} prefix="$" />
              <Input label={form.year >= currentYear ? 'YTD RSU Vesting' : 'RSU Vesting'} type="number" value={form.rsuVesting} onChange={v => updateForm({ rsuVesting: Number(v) })} prefix="$" />
              <Input label={form.year >= currentYear ? 'YTD Other Income' : 'Other Income'} type="number" value={form.otherIncome} onChange={v => updateForm({ otherIncome: Number(v) })} prefix="$" />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs font-medium text-slate-500 mb-3">
              {form.year >= currentYear ? 'YTD TAXES & DEDUCTIONS' : 'TAXES & DEDUCTIONS'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Federal Income Tax" type="number" value={form.federalTax} onChange={v => updateForm({ federalTax: Number(v) })} prefix="$" />
              <Input label="State Income Tax" type="number" value={form.stateTax} onChange={v => updateForm({ stateTax: Number(v) })} prefix="$" />
              <Input label="Social Security" type="number" value={form.socialSecurity} onChange={v => updateForm({ socialSecurity: Number(v) })} prefix="$" />
              <Input label="Medicare" type="number" value={form.medicare} onChange={v => updateForm({ medicare: Number(v) })} prefix="$" />
              <Input label="Other Deductions" type="number" value={form.otherDeductions} onChange={v => updateForm({ otherDeductions: Number(v) })} prefix="$" />
            </div>
          </div>

          {/* Spouse income — show when MFJ */}
          {form.filingStatus === 'married_jointly' && (
            <div className="border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-pink-600">SPOUSE INCOME</p>
                {!form.spouse && (
                  <button
                    onClick={() => updateForm({ spouse: { ...EMPTY_SPOUSE_INCOME } })}
                    className="text-xs text-brand-600 hover:text-brand-700 font-medium"
                  >
                    + Add Spouse Income
                  </button>
                )}
              </div>
              {form.spouse && (
                <div className="space-y-3">
                  <Input label="Employer" value={form.spouse.employer} onChange={v => updateForm({ spouse: { ...form.spouse!, employer: v } })} placeholder="e.g. Company name" />
                  {form.year >= currentYear && (
                    <Input label="Expected Annual Salary" type="number" value={form.spouse.expectedGross || ''} onChange={v => updateForm({ spouse: { ...form.spouse!, expectedGross: Number(v) } })} prefix="$" />
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <Input label={form.year >= currentYear ? 'YTD Wages' : 'Wages'} type="number" value={form.spouse.grossIncome || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, grossIncome: Number(v) }) })} prefix="$" />
                    <Input label={form.year >= currentYear ? 'YTD Bonuses' : 'Bonuses'} type="number" value={form.spouse.bonuses || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, bonuses: Number(v) }) })} prefix="$" />
                    <Input label={form.year >= currentYear ? 'YTD Other' : 'Other Income'} type="number" value={form.spouse.otherIncome || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, otherIncome: Number(v) }) })} prefix="$" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="Federal Tax" type="number" value={form.spouse.federalTax || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, federalTax: Number(v) }) })} prefix="$" />
                    <Input label="State Tax" type="number" value={form.spouse.stateTax || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, stateTax: Number(v) }) })} prefix="$" />
                    <Input label="Social Security" type="number" value={form.spouse.socialSecurity || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, socialSecurity: Number(v) }) })} prefix="$" />
                    <Input label="Medicare" type="number" value={form.spouse.medicare || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, medicare: Number(v) }) })} prefix="$" />
                    <Input label="Other Deductions" type="number" value={form.spouse.otherDeductions || ''} onChange={v => updateForm({ spouse: updateSpouseNet({ ...form.spouse!, otherDeductions: Number(v) }) })} prefix="$" />
                  </div>
                  <div className="bg-pink-50 rounded-lg p-2.5 flex justify-between items-center">
                    <span className="text-xs font-medium text-pink-700">Spouse Net</span>
                    <span className="text-sm font-bold text-pink-700">{formatCurrency(form.spouse.netIncome)}</span>
                  </div>
                  <button
                    onClick={() => updateForm({ spouse: undefined })}
                    className="text-[10px] text-red-400 hover:text-red-600"
                  >
                    Remove spouse income
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="bg-slate-50 rounded-lg p-3">
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium text-slate-600">
                {form.year >= currentYear ? 'YTD Net Income' : 'Net Income'} (You)
              </span>
              <span className="text-lg font-bold text-emerald-600">{formatCurrency(form.netIncome)}</span>
            </div>
            {form.spouse && getSpouseTotal(form.spouse) > 0 && (
              <div className="flex justify-between items-center mt-1.5 pt-1.5 border-t border-slate-200">
                <span className="text-sm font-medium text-slate-600">Household Net</span>
                <span className="text-lg font-bold text-slate-900">{formatCurrency(form.netIncome + form.spouse.netIncome)}</span>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSave}>{editing ? 'Save Changes' : 'Add Year'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
