import { useState, useMemo } from 'react'
import { Wallet, Plus, Pencil, Trash2, Building2 } from 'lucide-react'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader, Button, Input, Select, Modal, EmptyState } from '../components/Card'
import { formatCurrency, generateId } from '../utils'
import { Account, AccountType, ACCOUNT_TYPE_LABELS } from '../types'

const EMPTY_ACCOUNT: Account = {
  id: '',
  name: '',
  type: '401k',
  institution: '',
  balance: 0,
  contributions: 0,
  employerMatch: 0,
  assetAllocation: { stocks: 80, bonds: 15, cash: 5, realEstate: 0, crypto: 0, other: 0 },
  balanceHistory: [],
  holdings: [],
  wallets: [],
  notes: '',
}

const ACCOUNT_TYPE_OPTIONS = Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => ({ value, label }))

export default function Accounts() {
  const { data, dispatch } = useStore()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [form, setForm] = useState<Account>(EMPTY_ACCOUNT)

  const totalBalance = useMemo(() => data.accounts.reduce((s, a) => s + a.balance, 0), [data.accounts])

  function openAdd() {
    setEditing(null)
    setForm({ ...EMPTY_ACCOUNT, id: generateId() })
    setModalOpen(true)
  }

  function openEdit(account: Account) {
    setEditing(account)
    setForm({ ...account })
    setModalOpen(true)
  }

  function handleSave() {
    const updated = {
      ...form,
      balance: Number(form.balance),
      contributions: Number(form.contributions),
      employerMatch: Number(form.employerMatch),
    }

    // Add to balance history
    const today = new Date().toISOString().split('T')[0]
    const existingEntry = updated.balanceHistory.find(e => e.date === today)
    if (!existingEntry) {
      updated.balanceHistory = [...updated.balanceHistory, { date: today, balance: updated.balance }]
    } else {
      updated.balanceHistory = updated.balanceHistory.map(e =>
        e.date === today ? { ...e, balance: updated.balance } : e
      )
    }

    if (editing) {
      dispatch({ type: 'UPDATE_ACCOUNT', payload: updated })
    } else {
      dispatch({ type: 'ADD_ACCOUNT', payload: updated })
    }
    setModalOpen(false)
  }

  function handleDelete(id: string) {
    dispatch({ type: 'DELETE_ACCOUNT', payload: id })
  }

  // Group accounts by type category
  const grouped = useMemo(() => {
    const groups: Record<string, Account[]> = {
      Retirement: [],
      'Tax-Advantaged': [],
      Taxable: [],
    }
    data.accounts.forEach(a => {
      if (['401k', 'roth_401k', 'traditional_ira', 'roth_ira', 'pension'].includes(a.type)) {
        groups.Retirement.push(a)
      } else if (['hsa', '529'].includes(a.type)) {
        groups['Tax-Advantaged'].push(a)
      } else {
        groups.Taxable.push(a)
      }
    })
    return Object.entries(groups).filter(([, accts]) => accts.length > 0)
  }, [data.accounts])

  return (
    <div>
      <PageHeader
        title="Accounts"
        description={`${data.accounts.length} accounts · ${formatCurrency(totalBalance)} total`}
        actions={
          <Button onClick={openAdd}>
            <Plus size={14} /> Add Account
          </Button>
        }
      />

      {data.accounts.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No accounts yet"
          description="Add your investment accounts, bank accounts, and other financial accounts to start tracking."
          action={<Button onClick={openAdd}><Plus size={14} /> Add Your First Account</Button>}
        />
      ) : (
        <div className="space-y-6">
          {grouped.map(([group, accounts]) => (
            <div key={group}>
              <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">{group}</h2>
              <div className="space-y-2">
                {accounts.map(account => (
                  <Card key={account.id} className="hover:border-slate-300 transition-colors">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-brand-50 flex items-center justify-center">
                          <Building2 size={18} className="text-brand-600" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-800">{account.name}</p>
                          <p className="text-xs text-slate-500">
                            {ACCOUNT_TYPE_LABELS[account.type]}
                            {account.institution && ` · ${account.institution}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        {(account.contributions > 0 || account.employerMatch > 0) && (
                          <div className="text-right">
                            <p className="text-xs text-slate-500">YTD Contributions</p>
                            <p className="text-sm font-medium text-emerald-600">
                              {formatCurrency(account.contributions + account.employerMatch)}
                            </p>
                          </div>
                        )}
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Balance</p>
                          <p className="text-lg font-bold text-slate-900">{formatCurrency(account.balance)}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => openEdit(account)} className="p-1.5 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600">
                            <Pencil size={14} />
                          </button>
                          <button onClick={() => handleDelete(account.id)} className="p-1.5 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-500">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Account' : 'Add Account'}>
        <div className="space-y-4">
          <Input label="Account Name" value={form.name} onChange={v => setForm({ ...form, name: v })} placeholder="e.g. Fidelity 401(k)" />
          <Select label="Account Type" value={form.type} onChange={v => setForm({ ...form, type: v as AccountType })} options={ACCOUNT_TYPE_OPTIONS} />
          <Input label="Institution" value={form.institution} onChange={v => setForm({ ...form, institution: v })} placeholder="e.g. Fidelity, Schwab, Vanguard" />
          <Input label="Current Balance" type="number" value={form.balance} onChange={v => setForm({ ...form, balance: Number(v) })} prefix="$" />
          <div className="grid grid-cols-2 gap-3">
            <Input label="YTD Contributions" type="number" value={form.contributions} onChange={v => setForm({ ...form, contributions: Number(v) })} prefix="$" />
            <Input label="YTD Employer Match" type="number" value={form.employerMatch} onChange={v => setForm({ ...form, employerMatch: Number(v) })} prefix="$" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
            <textarea
              value={form.notes}
              onChange={e => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100 h-20 resize-none"
              placeholder="Optional notes..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.name}>{editing ? 'Save Changes' : 'Add Account'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
