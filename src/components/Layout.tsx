import { useState, useEffect } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { usePriceRefresh } from '../usePriceRefresh'
import { usePaydayTracker } from '../usePaydayTracker'
import {
  LayoutDashboard,
  Wallet,
  DollarSign,
  TrendingUp,
  Calculator,
  Receipt,
  PieChart,
  Banknote,
  LineChart,
  CreditCard,
  Scale,
  MessageCircle,
  Settings,
  Download,
  X,
} from 'lucide-react'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/income', label: 'Income', icon: DollarSign },
  { to: '/net-worth', label: 'Net Worth', icon: TrendingUp },
  { to: '/projections', label: 'Projections', icon: Calculator },
  { to: '/tax', label: 'Tax & Limits', icon: Receipt, badge: 'Beta' },
  { to: '/allocation', label: 'Allocation', icon: PieChart },
  { to: '/portfolio', label: 'Portfolio', icon: LineChart },
  { to: '/debt', label: 'Debt', icon: CreditCard },
  { to: '/paycheck', label: 'Paycheck', icon: Banknote },
  { to: '/biglaw', label: 'BigLaw Comp', icon: Scale },

  { to: '/chat', label: 'AI Assistant', icon: MessageCircle },
  { to: '/settings', label: 'Settings', icon: Settings },
]

interface UpdateInfo {
  currentVersion: string
  latestVersion: string
  releaseUrl: string
  downloadUrl: string
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [dismissed, setDismissed] = useState(false)

  // Auto-apply missed paydays on startup
  usePaydayTracker()
  // Auto-refresh portfolio prices on startup + every 12 hours
  usePriceRefresh()

  useEffect(() => {
    if (window.electronAPI?.checkForUpdates) {
      window.electronAPI.checkForUpdates().then(result => {
        if (result) setUpdate(result)
      })
    }
  }, [])

  return (
    <div className="flex h-screen bg-slate-50">
      {/* Sidebar */}
      <aside className="w-56 bg-white border-r border-slate-200 flex flex-col">
        <div className="drag-region h-14 flex items-center pl-[78px] pr-4 border-b border-slate-100">
          <div className="no-drag flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center">
              <DollarSign className="w-4.5 h-4.5 text-white" size={18} />
            </div>
            <span className="font-semibold text-slate-800 text-[15px]">FinanceApp</span>
          </div>
        </div>

        <nav className="flex-1 py-3 px-3 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, badge }: any) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                }`
              }
            >
              <Icon size={16} />
              {label}
              {badge && (
                <span className="ml-auto text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-600">
                  {badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-100">
          <div className="text-[11px] text-slate-400 px-3">
            All data stored locally
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        <div className="drag-region h-10" />

        {/* Update banner */}
        {update && !dismissed && (
          <div className="mx-8 mb-4 flex items-center justify-between bg-brand-50 border border-brand-200 rounded-lg px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <Download size={14} className="text-brand-600" />
              <span className="text-sm text-brand-800">
                <span className="font-semibold">v{update.latestVersion}</span> is available
                <span className="text-brand-500 ml-1">(you have v{update.currentVersion})</span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={update.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium bg-brand-600 text-white px-3 py-1 rounded-md hover:bg-brand-700 transition-colors"
              >
                Download Update
              </a>
              <button onClick={() => setDismissed(true)} className="text-brand-400 hover:text-brand-600 p-0.5">
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <div className="px-8 pb-8">
          {children}
        </div>
      </main>
    </div>
  )
}
