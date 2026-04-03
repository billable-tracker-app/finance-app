export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatCurrencyDetailed(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`
}

export function formatCompactCurrency(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`
  return formatCurrency(amount)
}

export function generateId(): string {
  return crypto.randomUUID()
}

export function calculateNetWorth(
  accounts: { balance: number }[],
  liabilities: { balance: number }[]
): number {
  const assets = accounts.reduce((sum, a) => sum + a.balance, 0)
  const debts = liabilities.reduce((sum, l) => sum + l.balance, 0)
  return assets - debts
}

export function calculateProjection(
  currentBalance: number,
  annualContribution: number,
  annualReturn: number,
  years: number,
  annualRaise: number = 0
): number[] {
  const balances: number[] = [currentBalance]
  let contribution = annualContribution
  for (let i = 1; i <= years; i++) {
    const prev = balances[i - 1]
    const newBalance = (prev + contribution) * (1 + annualReturn / 100)
    balances.push(Math.round(newBalance))
    contribution *= 1 + annualRaise / 100
  }
  return balances
}

export function getFederalTaxBrackets2026(filingStatus: string): { min: number; max: number; rate: number }[] {
  if (filingStatus === 'married_jointly') {
    return [
      { min: 0, max: 23850, rate: 10 },
      { min: 23850, max: 96950, rate: 12 },
      { min: 96950, max: 206700, rate: 22 },
      { min: 206700, max: 394600, rate: 24 },
      { min: 394600, max: 501050, rate: 32 },
      { min: 501050, max: 751600, rate: 35 },
      { min: 751600, max: Infinity, rate: 37 },
    ]
  }
  return [
    { min: 0, max: 11925, rate: 10 },
    { min: 11925, max: 48475, rate: 12 },
    { min: 48475, max: 103350, rate: 22 },
    { min: 103350, max: 197300, rate: 24 },
    { min: 197300, max: 250525, rate: 32 },
    { min: 250525, max: 626350, rate: 35 },
    { min: 626350, max: Infinity, rate: 37 },
  ]
}

export function calculateFederalTax(taxableIncome: number, filingStatus: string): number {
  const brackets = getFederalTaxBrackets2026(filingStatus)
  let tax = 0
  for (const bracket of brackets) {
    if (taxableIncome <= bracket.min) break
    const taxable = Math.min(taxableIncome, bracket.max) - bracket.min
    tax += taxable * (bracket.rate / 100)
  }
  return Math.round(tax)
}

export function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ')
}

// 2026 standard deductions
export function getStandardDeduction(filingStatus: string): number {
  switch (filingStatus) {
    case 'married_jointly': return 30550
    case 'married_separately': return 15275
    case 'head_of_household': return 22800
    default: return 15275 // single
  }
}

// 2026 FICA thresholds
const SS_WAGE_BASE_2026 = 176100
const SS_RATE = 0.062
const MEDICARE_RATE = 0.0145
const MEDICARE_SURTAX_THRESHOLD_MFJ = 250000
const MEDICARE_SURTAX_RATE = 0.009

// Self-employment tax on 1099 income (both halves of FICA)
export function calculateSelfEmploymentTax(netSelfEmployment: number): { ssTax: number; medicareTax: number; total: number; deduction: number } {
  if (netSelfEmployment <= 0) return { ssTax: 0, medicareTax: 0, total: 0, deduction: 0 }
  const taxableBase = netSelfEmployment * 0.9235 // 92.35% of net SE income
  const ssTax = Math.min(taxableBase, SS_WAGE_BASE_2026) * SS_RATE * 2 // both halves
  const medicareTax = taxableBase * MEDICARE_RATE * 2
  const total = ssTax + medicareTax
  return { ssTax, medicareTax, total, deduction: total / 2 } // half is deductible
}

// Full household tax estimation
export interface TaxEstimate {
  totalIncome: number
  w2Income: number
  otherIncome: number
  standardDeduction: number
  seDeduction: number
  taxableIncome: number
  federalTax: number
  seTax: number
  medicareSurtax: number
  totalTaxOwed: number
  totalWithheld: number
  totalEstimatedPaid: number
  gap: number // positive = you owe more, negative = overpaid
  monthsRemaining: number
  monthlySetAside: number
  marginalRate: number
  effectiveRate: number
}

export function estimateHouseholdTax(params: {
  w2Gross: number
  otherIncome: number // 1099, unemployment, etc.
  selfEmploymentIncome: number // subset of otherIncome that's subject to SE tax
  filingStatus: string
  ytdFederalWithheld: number
  ytdStateWithheld: number
  estimatedPaymentsMade: number
  pre401k: number // pre-tax 401k deductions (reduce W2 taxable)
  preHSA: number // HSA deductions
}): TaxEstimate {
  const {
    w2Gross, otherIncome, selfEmploymentIncome, filingStatus,
    ytdFederalWithheld, ytdStateWithheld, estimatedPaymentsMade,
    pre401k, preHSA,
  } = params

  const totalIncome = w2Gross + otherIncome
  const standardDeduction = getStandardDeduction(filingStatus)

  // Self-employment tax and deduction
  const se = calculateSelfEmploymentTax(selfEmploymentIncome)

  // Taxable income
  const adjustedGross = totalIncome - pre401k - preHSA - se.deduction
  const taxableIncome = Math.max(0, adjustedGross - standardDeduction)

  // Federal income tax
  const federalTax = calculateFederalTax(taxableIncome, filingStatus)

  // Medicare surtax (0.9% on income over threshold)
  const surtaxThreshold = filingStatus === 'married_jointly' ? MEDICARE_SURTAX_THRESHOLD_MFJ : 200000
  const medicareSurtax = Math.max(0, (totalIncome - surtaxThreshold) * MEDICARE_SURTAX_RATE)

  // Total tax owed
  const totalTaxOwed = federalTax + se.total + medicareSurtax

  // What's been paid so far
  const totalWithheld = ytdFederalWithheld
  const totalEstimatedPaid = estimatedPaymentsMade

  // Gap
  const gap = totalTaxOwed - totalWithheld - totalEstimatedPaid

  // Months remaining in year
  const now = new Date()
  const monthsRemaining = Math.max(1, 12 - now.getMonth())
  const monthlySetAside = gap > 0 ? Math.ceil(gap / monthsRemaining) : 0

  // Marginal rate
  const brackets = getFederalTaxBrackets2026(filingStatus)
  let marginalRate = 10
  for (const b of brackets) {
    if (taxableIncome > b.min) marginalRate = b.rate
  }

  const effectiveRate = totalIncome > 0 ? (totalTaxOwed / totalIncome) * 100 : 0

  return {
    totalIncome,
    w2Income: w2Gross,
    otherIncome,
    standardDeduction,
    seDeduction: se.deduction,
    taxableIncome,
    federalTax,
    seTax: se.total,
    medicareSurtax,
    totalTaxOwed,
    totalWithheld,
    totalEstimatedPaid,
    gap,
    monthsRemaining,
    monthlySetAside,
    marginalRate,
    effectiveRate,
  }
}

// Quarterly estimated tax due dates for 2026
export const QUARTERLY_DUE_DATES_2026 = [
  { quarter: 'Q1', due: '2026-04-15', period: 'Jan 1 – Mar 31' },
  { quarter: 'Q2', due: '2026-06-15', period: 'Apr 1 – May 31' },
  { quarter: 'Q3', due: '2026-09-15', period: 'Jun 1 – Aug 31' },
  { quarter: 'Q4', due: '2027-01-15', period: 'Sep 1 – Dec 31' },
]
