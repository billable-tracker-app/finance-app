import { useState, useMemo, useCallback } from 'react'
import { DollarSign, Plus, Upload, Pencil, Trash2, FileText } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select, Modal, EmptyState } from '../components/Card'
import { formatCurrency, formatPercent } from '../utils'
import { IncomeYear } from '../types'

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
          return {
            year: y.year.toString(),
            salary,
            bonus,
            net: y.netIncome,
            federalTax: y.federalTax,
            stateTax: y.stateTax,
            fica: y.socialSecurity + y.medicare,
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

  function openAdd() {
    setEditing(false)
    setForm({ ...EMPTY_INCOME, year: currentYear, filingStatus: data.profile.filingStatus, state: data.profile.state })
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
    setModalOpen(false)
  }

  const handleW2Upload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const pdfjsLib = await import('pdfjs-dist')
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`

      const arrayBuffer = await file.arrayBuffer()
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
      let fullText = ''

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i)
        const textContent = await page.getTextContent()
        const pageText = textContent.items.map((item: any) => item.str).join(' ')
        fullText += pageText + '\n'
      }

      const extractNumber = (patterns: RegExp[]): number => {
        for (const pattern of patterns) {
          const match = fullText.match(pattern)
          if (match) {
            const num = parseFloat(match[1].replace(/,/g, ''))
            if (!isNaN(num)) return num
          }
        }
        return 0
      }

      const wages = extractNumber([
        /wages.*?tips.*?[\$]?\s*([\d,]+\.?\d*)/i,
        /box\s*1.*?[\$]?\s*([\d,]+\.?\d*)/i,
        /[\$]?\s*([\d,]+\.?\d{2})\s+federal\s+income/i,
      ])

      const fedTax = extractNumber([
        /federal\s+income\s+tax.*?[\$]?\s*([\d,]+\.?\d*)/i,
        /box\s*2.*?[\$]?\s*([\d,]+\.?\d*)/i,
      ])

      const ssTax = extractNumber([
        /social\s+security\s+tax.*?[\$]?\s*([\d,]+\.?\d*)/i,
        /box\s*4.*?[\$]?\s*([\d,]+\.?\d*)/i,
      ])

      const medicareTax = extractNumber([
        /medicare\s+tax.*?[\$]?\s*([\d,]+\.?\d*)/i,
        /box\s*6.*?[\$]?\s*([\d,]+\.?\d*)/i,
      ])

      const stateTax = extractNumber([
        /state\s+income\s+tax.*?[\$]?\s*([\d,]+\.?\d*)/i,
        /box\s*17.*?[\$]?\s*([\d,]+\.?\d*)/i,
      ])

      const extracted: Partial<IncomeYear> = {
        grossIncome: wages,
        federalTax: fedTax,
        socialSecurity: ssTax,
        medicare: medicareTax,
        stateTax: stateTax,
        w2Uploaded: true,
      }

      updateForm(extracted)
    } catch (err) {
      console.error('PDF parsing failed:', err)
      alert('Could not parse the PDF. Please enter values manually.')
    }
  }, [form])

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
            const totalTax = year.federalTax + year.stateTax + year.socialSecurity + year.medicare
            const ytdTotal = getYTDTotal(year)
            const expectedBase = getExpectedBase(year)
            const isCurrentOrFuture = year.year >= currentYear
            const hasExpected = isCurrentOrFuture && expectedBase > 0
            const effectiveRate = ytdTotal > 0 ? (totalTax / ytdTotal) * 100 : 0
            const ytdPct = hasExpected && expectedBase > 0 ? (ytdTotal / expectedBase) * 100 : null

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
                        {year.filingStatus.replace('_', ' ')} · {year.state}
                        {year.w2Uploaded && ' · W2'}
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
                          <p className="text-xs text-slate-500">Total</p>
                          <p className="text-sm font-bold">{formatCurrency(ytdTotal)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Tax</p>
                          <p className="text-sm font-semibold text-red-500">{formatCurrency(totalTax)}</p>
                          <p className="text-[10px] text-slate-400">{formatPercent(effectiveRate)} eff.</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Net</p>
                          <p className="text-sm font-semibold text-emerald-600">{formatCurrency(year.netIncome)}</p>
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
            <p className="text-xs text-slate-600 mb-2">Upload W2 PDF to auto-fill</p>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 cursor-pointer hover:text-brand-700">
              <Upload size={12} /> Choose File
              <input type="file" accept=".pdf" onChange={handleW2Upload} className="hidden" />
            </label>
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

          <div className="bg-slate-50 rounded-lg p-3 flex justify-between items-center">
            <span className="text-sm font-medium text-slate-600">
              {form.year >= currentYear ? 'YTD Net Income' : 'Net Income'}
            </span>
            <span className="text-lg font-bold text-emerald-600">{formatCurrency(form.netIncome)}</span>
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
