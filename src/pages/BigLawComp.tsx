import { useMemo } from 'react'
import { Scale, TrendingUp, Star } from 'lucide-react'
import { useStore } from '../store'
import { Card, CardHeader, CardTitle, PageHeader } from '../components/Card'
import { formatCurrency } from '../utils'

interface ClassYear {
  year: number
  label: string
  salary: number
  specialBonus: number
  annualBonus: number
}

// 2025 Cravath scale (source: biglawinvestor.com)
// Special bonus only paid if annual bonus is achieved — not counted in base total
const CRAVATH_SCALE: ClassYear[] = [
  { year: 1, label: '1st Year', salary: 225000, specialBonus: 6000, annualBonus: 20000 },
  { year: 2, label: '2nd Year', salary: 235000, specialBonus: 10000, annualBonus: 30000 },
  { year: 3, label: '3rd Year', salary: 260000, specialBonus: 15000, annualBonus: 57500 },
  { year: 4, label: '4th Year', salary: 310000, specialBonus: 20000, annualBonus: 75000 },
  { year: 5, label: '5th Year', salary: 365000, specialBonus: 25000, annualBonus: 90000 },
  { year: 6, label: '6th Year', salary: 390000, specialBonus: 25000, annualBonus: 105000 },
  { year: 7, label: '7th Year', salary: 420000, specialBonus: 25000, annualBonus: 115000 },
  { year: 8, label: '8th Year+', salary: 435000, specialBonus: 25000, annualBonus: 115000 },
]

export default function BigLawComp() {
  const { data } = useStore()

  // Determine current class year from profile birth year and typical BigLaw start age
  // User started in 2024 as 1st year, so class = currentYear - 2023
  const currentYear = new Date().getFullYear()
  const currentClass = currentYear - 2023 // 2024=1, 2025=2, 2026=3, etc.

  // Build projection for remaining years
  const projectionYears = useMemo(() => {
    return CRAVATH_SCALE.map(c => {
      const calendarYear = 2023 + c.year
      const isCurrentYear = c.year === currentClass
      const isPast = c.year < currentClass
      // Total = salary + annual bonus (no special — special only comes if bonus is hit)
      const total = c.salary + c.annualBonus
      // Max = salary + annual bonus + special bonus
      const totalMax = c.salary + c.annualBonus + c.specialBonus

      return {
        ...c,
        calendarYear,
        isCurrentYear,
        isPast,
        total,
        totalMax,
      }
    })
  }, [currentClass])

  // Cumulative earnings
  const cumulativeData = useMemo(() => {
    let cumSalary = 0
    let cumBonus = 0
    let cumTotal = 0
    return projectionYears.map(y => {
      cumSalary += y.salary
      cumBonus += y.annualBonus + y.specialBonus
      cumTotal += y.total
      return { ...y, cumSalary, cumBonus, cumTotal }
    })
  }, [projectionYears])

  const totalEarnings8Years = cumulativeData[cumulativeData.length - 1]?.cumTotal || 0

  return (
    <div>
      <PageHeader
        title="BigLaw Compensation"
        description="Cravath scale reference — salary, special bonuses, and annual bonuses by class year"
      />

      {/* Summary cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Current Class</p>
          <p className="text-2xl font-bold text-brand-600 mt-1">{currentClass > 8 ? '8+' : `Year ${currentClass}`}</p>
          <p className="text-xs text-slate-500">Calendar year {currentYear}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Current Salary</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {formatCurrency(CRAVATH_SCALE[Math.min(currentClass, 8) - 1]?.salary || 0)}
          </p>
          <p className="text-xs text-slate-500">base (no bonus)</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total w/ Bonus ({currentYear})</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">
            {formatCurrency((CRAVATH_SCALE[Math.min(currentClass, 8) - 1]?.salary || 0) + (CRAVATH_SCALE[Math.min(currentClass, 8) - 1]?.annualBonus || 0))}
          </p>
          <p className="text-xs text-slate-500">salary + annual bonus (no special)</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">8-Year Total</p>
          <p className="text-2xl font-bold text-indigo-600 mt-1">{formatCurrency(totalEarnings8Years)}</p>
          <p className="text-xs text-slate-500">cumulative if max bonus every year</p>
        </Card>
      </div>

      {/* Main scale table */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Cravath Scale (2025–2026)</CardTitle>
          <p className="text-xs text-slate-400">Annual bonus is discretionary — based on hours billed</p>
        </CardHeader>

        <div className="overflow-hidden rounded-lg border border-slate-100">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs font-medium text-slate-500 uppercase tracking-wide">
                <th className="text-left px-4 py-2.5">Class</th>
                <th className="text-left px-4 py-2.5">Year</th>
                <th className="text-right px-4 py-2.5">Salary</th>
                <th className="text-right px-4 py-2.5">Special Bonus*</th>
                <th className="text-right px-4 py-2.5">Annual Bonus</th>
                <th className="text-right px-4 py-2.5">Total</th>
                <th className="text-right px-4 py-2.5">Total + Special</th>
                <th className="text-right px-4 py-2.5">Cumulative</th>
              </tr>
            </thead>
            <tbody>
              {cumulativeData.map(row => (
                <tr
                  key={row.year}
                  className={`border-t border-slate-50 ${
                    row.isCurrentYear
                      ? 'bg-brand-50 border-brand-100'
                      : row.isPast
                        ? 'bg-slate-25 opacity-60'
                        : ''
                  }`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {row.isCurrentYear && <Star size={12} className="text-brand-500 fill-brand-500" />}
                      <span className={`font-medium ${row.isCurrentYear ? 'text-brand-700' : 'text-slate-800'}`}>
                        {row.label}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{row.calendarYear}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-800">
                    {formatCurrency(row.salary)}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600">
                    {formatCurrency(row.specialBonus)}
                  </td>
                  <td className="px-4 py-3 text-right text-amber-600 font-medium">
                    {formatCurrency(row.annualBonus)}
                    <span className="text-[10px] text-amber-400 ml-1">*</span>
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-emerald-600">
                    {formatCurrency(row.total)}
                  </td>
                  <td className="px-4 py-3 text-right text-indigo-500 font-medium">
                    {formatCurrency(row.totalMax)}
                  </td>
                  <td className="px-4 py-3 text-right text-indigo-600 font-medium">
                    {formatCurrency(row.cumTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-[10px] text-slate-400 mt-3">
          <span className="text-amber-400">*</span> Special bonus is only paid if the annual bonus is achieved.
          Annual bonus is discretionary and typically requires meeting minimum billable hours.
          "Total" = salary + annual bonus. "Total + Special" includes special bonus on top.
        </p>
      </Card>

      {/* Year-over-year raises */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Salary Progression</CardTitle>
        </CardHeader>
        <div className="space-y-2">
          {CRAVATH_SCALE.map((c, i) => {
            const prev = i > 0 ? CRAVATH_SCALE[i - 1].salary : 0
            const raise = prev > 0 ? ((c.salary - prev) / prev) * 100 : 0
            const raiseAmt = prev > 0 ? c.salary - prev : 0
            const isPast = c.year < currentClass
            const isCurrent = c.year === currentClass

            return (
              <div
                key={c.year}
                className={`flex items-center justify-between py-2.5 px-3 rounded-lg ${
                  isCurrent ? 'bg-brand-50' : ''
                } ${isPast ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-3">
                  {isCurrent && <Star size={12} className="text-brand-500 fill-brand-500" />}
                  <span className={`text-sm font-medium ${isCurrent ? 'text-brand-700' : 'text-slate-700'}`}>
                    {c.label}
                  </span>
                  <span className="text-sm font-bold text-slate-800">{formatCurrency(c.salary)}</span>
                </div>
                <div className="flex items-center gap-4">
                  {raise > 0 && (
                    <>
                      <span className="text-xs text-emerald-600 font-medium">
                        +{formatCurrency(raiseAmt)}
                      </span>
                      <span className="text-xs bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-medium">
                        +{raise.toFixed(1)}%
                      </span>
                    </>
                  )}
                  {i === 0 && <span className="text-xs text-slate-400">Starting</span>}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Biweekly breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>Per-Paycheck Breakdown (Biweekly)</CardTitle>
          <p className="text-xs text-slate-400">26 pay periods / year, pre-tax</p>
        </CardHeader>
        <div className="overflow-hidden rounded-lg border border-slate-100">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs font-medium text-slate-500 uppercase tracking-wide">
                <th className="text-left px-4 py-2.5">Class</th>
                <th className="text-right px-4 py-2.5">Gross / Check</th>
                <th className="text-right px-4 py-2.5">Monthly (approx)</th>
                <th className="text-right px-4 py-2.5">Annual Salary</th>
              </tr>
            </thead>
            <tbody>
              {CRAVATH_SCALE.map(c => {
                const perCheck = c.salary / 26
                const monthly = c.salary / 12
                const isCurrent = c.year === currentClass
                return (
                  <tr key={c.year} className={`border-t border-slate-50 ${isCurrent ? 'bg-brand-50' : ''}`}>
                    <td className="px-4 py-2.5">
                      <span className={`font-medium ${isCurrent ? 'text-brand-700' : 'text-slate-700'}`}>{c.label}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{formatCurrency(perCheck)}</td>
                    <td className="px-4 py-2.5 text-right text-slate-600">{formatCurrency(monthly)}</td>
                    <td className="px-4 py-2.5 text-right text-slate-500">{formatCurrency(c.salary)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
