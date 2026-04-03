import { NavLink, useLocation } from 'react-router-dom'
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
  Scale,
  MessageCircle,
  Settings,
} from 'lucide-react'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/income', label: 'Income', icon: DollarSign },
  { to: '/net-worth', label: 'Net Worth', icon: TrendingUp },
  { to: '/projections', label: 'Projections', icon: Calculator },
  { to: '/tax', label: 'Tax & Limits', icon: Receipt },
  { to: '/allocation', label: 'Allocation', icon: PieChart },
  { to: '/portfolio', label: 'Portfolio', icon: LineChart },
  { to: '/paycheck', label: 'Paycheck', icon: Banknote },
  { to: '/biglaw', label: 'BigLaw Comp', icon: Scale },
  { to: '/chat', label: 'AI Assistant', icon: MessageCircle },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation()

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
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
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
        <div className="px-8 pb-8">
          {children}
        </div>
      </main>
    </div>
  )
}
