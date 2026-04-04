import { useState, useRef } from 'react'
import { Settings as SettingsIcon, Download, Upload, Trash2, User } from 'lucide-react'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select } from '../components/Card'
import { Liability } from '../types'
import { formatCurrency, generateId } from '../utils'

const FILING_OPTIONS = [
  { value: 'single', label: 'Single' },
  { value: 'married_jointly', label: 'Married Filing Jointly' },
  { value: 'married_separately', label: 'Married Filing Separately' },
  { value: 'head_of_household', label: 'Head of Household' },
]

const LIABILITY_TYPE_OPTIONS = [
  { value: 'mortgage', label: 'Mortgage' },
  { value: 'student_loan', label: 'Student Loan' },
  { value: 'car_loan', label: 'Car Loan' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'other', label: 'Other' },
]

export default function Settings() {
  const { data, dispatch, exportData, importData } = useStore()
  const importRef = useRef<HTMLInputElement>(null)
  const [newLiability, setNewLiability] = useState<Partial<Liability>>({
    name: '',
    type: 'mortgage',
    balance: 0,
    interestRate: 0,
    monthlyPayment: 0,
    originalBalance: 0,
  })

  function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) importData(file)
  }

  function addLiability() {
    if (!newLiability.name) return
    const liability: Liability = {
      id: generateId(),
      name: newLiability.name || '',
      type: (newLiability.type as Liability['type']) || 'other',
      lender: '',
      balance: Number(newLiability.balance) || 0,
      interestRate: Number(newLiability.interestRate) || 0,
      monthlyPayment: Number(newLiability.monthlyPayment) || 0,
      originalBalance: Number(newLiability.originalBalance) || 0,
      originationDate: '',
      maturityDate: '',
      autopay: false,
      notes: '',
    }
    dispatch({ type: 'ADD_LIABILITY', payload: liability })
    setNewLiability({ name: '', type: 'mortgage', balance: 0, interestRate: 0, monthlyPayment: 0, originalBalance: 0 })
  }

  return (
    <div>
      <PageHeader title="Settings" description="Profile, liabilities, and data management" />

      <div className="grid grid-cols-2 gap-6">
        {/* Profile */}
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <div className="space-y-3">
            <Input
              label="Name"
              value={data.profile.name}
              onChange={v => dispatch({ type: 'UPDATE_PROFILE', payload: { name: v } })}
              placeholder="Your name"
            />
            <Input
              label="Birth Year"
              type="number"
              value={data.profile.birthYear}
              onChange={v => dispatch({ type: 'UPDATE_PROFILE', payload: { birthYear: Number(v) } })}
            />
            <Input
              label="State"
              value={data.profile.state}
              onChange={v => dispatch({ type: 'UPDATE_PROFILE', payload: { state: v } })}
              placeholder="e.g. CA"
            />
            <Select
              label="Filing Status"
              value={data.profile.filingStatus}
              onChange={v => dispatch({ type: 'UPDATE_PROFILE', payload: { filingStatus: v as any } })}
              options={FILING_OPTIONS}
            />
          </div>
        </Card>

        {/* Data Management */}
        <Card>
          <CardHeader>
            <CardTitle>Data Management</CardTitle>
          </CardHeader>
          <div className="space-y-4">
            <p className="text-xs text-slate-500">All your data is stored locally in your browser. Export regularly for backup.</p>

            <div className="flex gap-2">
              <Button variant="secondary" onClick={exportData}>
                <Download size={14} /> Export Backup
              </Button>
              <Button variant="secondary" onClick={() => importRef.current?.click()}>
                <Upload size={14} /> Import Backup
              </Button>
              <input ref={importRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
            </div>

            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs text-slate-500 mb-2">Last updated: {new Date(data.lastUpdated).toLocaleString()}</p>
              <p className="text-xs text-slate-500">
                {data.accounts.length} accounts · {data.incomeYears.length} income years · {data.liabilities.length} liabilities · {data.netWorthHistory.length} snapshots
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <Button
                variant="danger"
                onClick={() => {
                  if (confirm('Are you sure you want to delete all data? This cannot be undone.')) {
                    localStorage.removeItem('finance-app-data')
                    window.location.reload()
                  }
                }}
              >
                <Trash2 size={14} /> Reset All Data
              </Button>
            </div>
          </div>
        </Card>

        {/* Liabilities */}
        <Card className="col-span-2">
          <CardHeader>
            <CardTitle>Liabilities</CardTitle>
          </CardHeader>

          {data.liabilities.length > 0 && (
            <div className="mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="text-left text-xs font-medium text-slate-500 pb-2">Name</th>
                    <th className="text-left text-xs font-medium text-slate-500 pb-2">Type</th>
                    <th className="text-right text-xs font-medium text-slate-500 pb-2">Balance</th>
                    <th className="text-right text-xs font-medium text-slate-500 pb-2">Rate</th>
                    <th className="text-right text-xs font-medium text-slate-500 pb-2">Monthly</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {data.liabilities.map(l => (
                    <tr key={l.id} className="border-b border-slate-50">
                      <td className="py-2 font-medium">{l.name}</td>
                      <td className="py-2 text-slate-500 capitalize">{l.type.replace('_', ' ')}</td>
                      <td className="py-2 text-right text-red-500">{formatCurrency(l.balance)}</td>
                      <td className="py-2 text-right">{l.interestRate}%</td>
                      <td className="py-2 text-right">{formatCurrency(l.monthlyPayment)}</td>
                      <td className="py-2 text-right">
                        <button
                          onClick={() => dispatch({ type: 'DELETE_LIABILITY', payload: l.id })}
                          className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t border-slate-100 pt-4">
            <p className="text-xs font-medium text-slate-500 mb-3">ADD LIABILITY</p>
            <div className="grid grid-cols-6 gap-3">
              <Input label="Name" value={newLiability.name || ''} onChange={v => setNewLiability({ ...newLiability, name: v })} placeholder="e.g. Mortgage" />
              <Select label="Type" value={newLiability.type || 'mortgage'} onChange={v => setNewLiability({ ...newLiability, type: v as any })} options={LIABILITY_TYPE_OPTIONS} />
              <Input label="Balance" type="number" value={newLiability.balance || 0} onChange={v => setNewLiability({ ...newLiability, balance: Number(v) })} prefix="$" />
              <Input label="Interest Rate" type="number" value={newLiability.interestRate || 0} onChange={v => setNewLiability({ ...newLiability, interestRate: Number(v) })} suffix="%" />
              <Input label="Monthly Payment" type="number" value={newLiability.monthlyPayment || 0} onChange={v => setNewLiability({ ...newLiability, monthlyPayment: Number(v) })} prefix="$" />
              <div className="flex items-end">
                <Button onClick={addLiability} disabled={!newLiability.name}>Add</Button>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
