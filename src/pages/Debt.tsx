import { useState, useMemo, useRef } from 'react'
import { CreditCard, Plus, Trash2, FileText, Upload } from 'lucide-react'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select, Modal } from '../components/Card'
import { formatCurrency, generateId } from '../utils'
import { Liability } from '../types'

const DEBT_TYPE_LABELS: Record<string, string> = {
  mortgage: 'Mortgage',
  student_loan: 'Student Loan',
  car_loan: 'Auto Loan',
  credit_card: 'Credit Card',
  other: 'Other',
}

const DEBT_TYPE_OPTIONS = Object.entries(DEBT_TYPE_LABELS).map(([value, label]) => ({ value, label }))

function monthsBetween(start: string, end: string): number {
  const s = new Date(start)
  const e = new Date(end)
  return (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth())
}

function buildAmortization(balance: number, annualRate: number, monthlyPayment: number, months: number) {
  const schedule: { month: number; payment: number; principal: number; interest: number; remaining: number }[] = []
  let remaining = balance
  const monthlyRate = annualRate / 100 / 12

  for (let i = 1; i <= months && remaining > 0; i++) {
    const interest = remaining * monthlyRate
    const principal = Math.min(monthlyPayment - interest, remaining)
    remaining = Math.max(0, remaining - principal)
    schedule.push({
      month: i,
      payment: principal + interest,
      principal,
      interest,
      remaining,
    })
  }
  return schedule
}

export default function Debt() {
  const { data, dispatch } = useStore()
  const [modal, setModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState({
    name: '',
    type: 'student_loan',
    lender: '',
    balance: 0,
    interestRate: 0,
    monthlyPayment: 0,
    originalBalance: 0,
    originationDate: '',
    maturityDate: '',
    autopay: false,
    notes: '',
  })

  // Expanded amortization view
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const docInputRef = useRef<HTMLInputElement>(null)
  const [uploadingDocFor, setUploadingDocFor] = useState<string | null>(null)

  const liabilities = data.liabilities || []

  const totalDebt = useMemo(() => liabilities.reduce((s, l) => s + l.balance, 0), [liabilities])
  const totalMonthly = useMemo(() => liabilities.reduce((s, l) => s + l.monthlyPayment, 0), [liabilities])
  const totalInterest = useMemo(() => {
    return liabilities.reduce((s, l) => {
      const monthsLeft = l.maturityDate ? monthsBetween(new Date().toISOString().split('T')[0], l.maturityDate) : 0
      const amort = buildAmortization(l.balance, l.interestRate, l.monthlyPayment, monthsLeft)
      return s + amort.reduce((t, a) => t + a.interest, 0)
    }, 0)
  }, [liabilities])

  function openAdd() {
    setEditId(null)
    setForm({ name: '', type: 'student_loan', lender: '', balance: 0, interestRate: 0, monthlyPayment: 0, originalBalance: 0, originationDate: '', maturityDate: '', autopay: false, notes: '' })
    setModal(true)
  }

  function openEdit(l: Liability) {
    setEditId(l.id)
    setForm({
      name: l.name,
      type: l.type,
      lender: l.lender || '',
      balance: l.balance,
      interestRate: l.interestRate,
      monthlyPayment: l.monthlyPayment,
      originalBalance: l.originalBalance,
      originationDate: l.originationDate || '',
      maturityDate: l.maturityDate || '',
      autopay: l.autopay || false,
      notes: l.notes || '',
    })
    setModal(true)
  }

  function save() {
    const liability: Liability = {
      id: editId || generateId(),
      name: form.name,
      type: form.type as Liability['type'],
      lender: form.lender,
      balance: Number(form.balance),
      interestRate: Number(form.interestRate),
      monthlyPayment: Number(form.monthlyPayment),
      originalBalance: Number(form.originalBalance),
      originationDate: form.originationDate,
      maturityDate: form.maturityDate,
      autopay: form.autopay,
      notes: form.notes,
    }

    if (editId) {
      dispatch({ type: 'UPDATE_LIABILITY', payload: liability })
    } else {
      dispatch({ type: 'ADD_LIABILITY', payload: liability })
    }
    setModal(false)
  }

  function remove(id: string) {
    dispatch({ type: 'DELETE_LIABILITY', payload: id })
  }

  function openDocument(docPath: string) {
    window.electronAPI?.openFile(docPath)
  }

  function triggerDocUpload(debtId: string) {
    setUploadingDocFor(debtId)
    docInputRef.current?.click()
  }

  async function handleDocUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !uploadingDocFor) return

    const reader = new FileReader()
    reader.onload = async (ev) => {
      const base64 = (ev.target?.result as string).split(',')[1]
      const relativePath = await window.electronAPI?.saveDebtDoc(uploadingDocFor, base64, file.name)
      if (relativePath) {
        const liability = liabilities.find(l => l.id === uploadingDocFor)
        if (liability) {
          dispatch({ type: 'UPDATE_LIABILITY', payload: { ...liability, documentPath: relativePath } })
        }
      }
      setUploadingDocFor(null)
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  return (
    <div>
      <PageHeader
        title="Debt"
        description="Track loans, payments, and payoff progress"
        actions={
          <Button onClick={openAdd}>
            <Plus size={13} /> Add Debt
          </Button>
        }
      />

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Debt</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{formatCurrency(totalDebt)}</p>
          <p className="text-xs text-slate-500">{liabilities.length} active</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Monthly Payments</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{formatCurrency(totalMonthly)}</p>
          <p className="text-xs text-slate-500">combined autopay</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Remaining Interest</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{formatCurrency(totalInterest)}</p>
          <p className="text-xs text-slate-500">estimated total</p>
        </Card>
      </div>

      {/* Debts list */}
      {liabilities.length === 0 ? (
        <Card>
          <div className="text-center py-10">
            <CreditCard size={24} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm text-slate-400">No debts tracked yet. Add a loan or credit card to get started.</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {liabilities.map(l => {
            const paidOff = l.originalBalance > 0 ? ((l.originalBalance - l.balance) / l.originalBalance) * 100 : 0
            const monthsLeft = l.maturityDate ? monthsBetween(new Date().toISOString().split('T')[0], l.maturityDate) : 0
            const monthsTotal = l.originationDate && l.maturityDate ? monthsBetween(l.originationDate, l.maturityDate) : 0
            const amort = expandedId === l.id ? buildAmortization(l.balance, l.interestRate, l.monthlyPayment, Math.max(monthsLeft, 1)) : []

            return (
              <Card key={l.id} padding={false}>
                <div className="p-5">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-red-50 text-red-600 uppercase">
                          {DEBT_TYPE_LABELS[l.type] || l.type}
                        </span>
                        {l.lender && <span className="text-[10px] text-slate-400">{l.lender}</span>}
                        {l.autopay && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600">Autopay</span>}
                      </div>
                      <h3 className="text-base font-bold text-slate-900">{l.name}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => openEdit(l)}>Edit</Button>
                      <button onClick={() => remove(l.id)} className="p-1.5 rounded hover:bg-red-50 text-slate-300 hover:text-red-500">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="mb-4">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-500">{paidOff.toFixed(1)}% paid off</span>
                      <span className="font-medium text-slate-700">{formatCurrency(l.balance)} remaining</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${Math.min(paidOff, 100)}%` }} />
                    </div>
                  </div>

                  {/* Key stats */}
                  <div className="grid grid-cols-4 gap-4 text-xs">
                    <div>
                      <p className="text-slate-400 mb-0.5">Rate</p>
                      <p className="font-semibold text-slate-700">{l.interestRate}%</p>
                    </div>
                    <div>
                      <p className="text-slate-400 mb-0.5">Monthly</p>
                      <p className="font-semibold text-slate-700">{formatCurrency(l.monthlyPayment)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400 mb-0.5">Original</p>
                      <p className="font-semibold text-slate-700">{formatCurrency(l.originalBalance)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400 mb-0.5">Payoff</p>
                      <p className="font-semibold text-slate-700">
                        {monthsLeft > 0 ? `${Math.floor(monthsLeft / 12)}y ${monthsLeft % 12}m` : '—'}
                      </p>
                    </div>
                  </div>

                  {l.originationDate && (
                    <div className="flex gap-6 mt-3 text-[10px] text-slate-400">
                      <span>Originated: {new Date(l.originationDate + 'T00:00:00').toLocaleDateString()}</span>
                      {l.maturityDate && <span>Matures: {new Date(l.maturityDate + 'T00:00:00').toLocaleDateString()}</span>}
                    </div>
                  )}

                  {l.notes && <p className="text-[10px] text-slate-400 mt-2">{l.notes}</p>}

                  {/* Document + amortization actions */}
                  <div className="flex items-center gap-3 mt-3">
                    {l.documentPath ? (
                      <button
                        onClick={() => openDocument(l.documentPath!)}
                        className="flex items-center gap-1 text-xs text-brand-600 hover:text-brand-700 font-medium"
                      >
                        <FileText size={12} /> View Contract
                      </button>
                    ) : (
                      <button
                        onClick={() => triggerDocUpload(l.id)}
                        className="flex items-center gap-1 text-xs text-slate-400 hover:text-brand-600 font-medium"
                      >
                        <Upload size={12} /> Attach Document
                      </button>
                    )}
                    <span className="text-slate-200">|</span>
                    <button
                      onClick={() => setExpandedId(expandedId === l.id ? null : l.id)}
                      className="text-xs text-brand-600 hover:text-brand-700 font-medium"
                    >
                      {expandedId === l.id ? 'Hide' : 'Show'} amortization schedule
                    </button>
                  </div>
                </div>

                {/* Amortization table */}
                {expandedId === l.id && amort.length > 0 && (
                  <div className="border-t border-slate-100 px-5 py-3 max-h-64 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-400 text-left">
                          <th className="pb-1.5 font-medium">Month</th>
                          <th className="pb-1.5 font-medium text-right">Payment</th>
                          <th className="pb-1.5 font-medium text-right">Principal</th>
                          <th className="pb-1.5 font-medium text-right">Interest</th>
                          <th className="pb-1.5 font-medium text-right">Remaining</th>
                        </tr>
                      </thead>
                      <tbody>
                        {amort.map((row, i) => (
                          <tr key={i} className="border-t border-slate-50">
                            <td className="py-1.5 text-slate-600">{row.month}</td>
                            <td className="py-1.5 text-right text-slate-700">{formatCurrency(row.payment)}</td>
                            <td className="py-1.5 text-right text-emerald-600">{formatCurrency(row.principal)}</td>
                            <td className="py-1.5 text-right text-red-500">{formatCurrency(row.interest)}</td>
                            <td className="py-1.5 text-right font-medium text-slate-700">{formatCurrency(row.remaining)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {/* Hidden file input for doc uploads */}
      <input ref={docInputRef} type="file" accept=".pdf" className="hidden" onChange={handleDocUpload} />

      {/* Add/Edit Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title={editId ? 'Edit Debt' : 'Add Debt'}>
        <div className="space-y-4">
          <Input label="Name" value={form.name} onChange={v => setForm({ ...form, name: v })} placeholder="e.g. Student Loan Refi" />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Type" value={form.type} onChange={v => setForm({ ...form, type: v })} options={DEBT_TYPE_OPTIONS} />
            <Input label="Lender" value={form.lender} onChange={v => setForm({ ...form, lender: v })} placeholder="e.g. SoFi" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Current Balance" type="number" value={form.balance || ''} onChange={v => setForm({ ...form, balance: Number(v) })} prefix="$" />
            <Input label="Interest Rate" type="number" value={form.interestRate || ''} onChange={v => setForm({ ...form, interestRate: Number(v) })} suffix="%" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Monthly Payment" type="number" value={form.monthlyPayment || ''} onChange={v => setForm({ ...form, monthlyPayment: Number(v) })} prefix="$" />
            <Input label="Original Balance" type="number" value={form.originalBalance || ''} onChange={v => setForm({ ...form, originalBalance: Number(v) })} prefix="$" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Origination Date" type="date" value={form.originationDate} onChange={v => setForm({ ...form, originationDate: v })} />
            <Input label="Maturity Date" type="date" value={form.maturityDate} onChange={v => setForm({ ...form, maturityDate: v })} />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="autopay"
              checked={form.autopay}
              onChange={e => setForm({ ...form, autopay: e.target.checked })}
              className="rounded border-slate-300"
            />
            <label htmlFor="autopay" className="text-xs text-slate-600">Autopay enabled</label>
          </div>
          <Input label="Notes" value={form.notes} onChange={v => setForm({ ...form, notes: v })} placeholder="Account number, etc." />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModal(false)}>Cancel</Button>
            <Button onClick={save}>{editId ? 'Save' : 'Add Debt'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
