export type AccountType =
  // Employer-sponsored retirement
  | '401k'
  | 'roth_401k'
  | 'after_tax_401k'
  | '403b'
  | '457b'
  | '401a'
  // IRAs
  | 'traditional_ira'
  | 'roth_ira'
  | 'sep_ira'
  | 'simple_ira'
  | 'rollover_ira'
  // Tax-advantaged
  | 'hsa'
  | 'fsa'
  | 'dcfsa'
  | '529'
  | 'espp'
  // Taxable / cash
  | 'brokerage'
  | 'savings'
  | 'checking'
  | 'money_market'
  | 'cd'
  | 'i_bonds'
  | 'treasury'
  // Alternative
  | 'pension'
  | 'crypto'
  | 'crypto_wallet'
  | 'real_estate'
  | 'trust'
  | 'annuity'
  | 'other'

export interface Holding {
  symbol: string // ticker (AAPL, BTC, ETH, etc.)
  shares: number
  costBasis: number // total cost basis
  lastPrice: number // last fetched price per share
  lastUpdated: string // ISO date of last price fetch
}

export type WalletChain = 'ethereum' | 'bitcoin' | 'solana' | 'polygon' | 'arbitrum' | 'base'

export interface WalletToken {
  symbol: string
  name: string
  balance: number
  price: number
  valueUSD: number
}

export interface CryptoWallet {
  address: string
  chain: WalletChain
  label: string
  lastBalance: number // in native token
  lastValueUSD: number
  lastUpdated: string
  tokens: WalletToken[]
}

export interface Account {
  id: string
  name: string
  type: AccountType
  institution: string
  balance: number
  contributions: number // YTD contributions
  employerMatch: number // YTD employer match (for 401k etc)
  assetAllocation: AssetAllocation
  balanceHistory: BalanceEntry[]
  holdings: Holding[]
  wallets: CryptoWallet[]
  notes: string
}

export interface BalanceEntry {
  date: string // ISO date
  balance: number
}

export interface AssetAllocation {
  stocks: number // percentage
  bonds: number
  cash: number
  realEstate: number
  crypto: number
  other: number
}

export interface SpouseIncome {
  grossIncome: number
  federalTax: number
  stateTax: number
  socialSecurity: number
  medicare: number
  otherDeductions: number
  netIncome: number
  bonuses: number
  otherIncome: number
  employer: string
  expectedGross: number
  w2Uploaded: boolean
}

export const EMPTY_SPOUSE_INCOME: SpouseIncome = {
  grossIncome: 0, federalTax: 0, stateTax: 0, socialSecurity: 0,
  medicare: 0, otherDeductions: 0, netIncome: 0, bonuses: 0,
  otherIncome: 0, employer: '', expectedGross: 0, w2Uploaded: false,
}

export interface IncomeYear {
  year: number
  // YTD actuals
  grossIncome: number
  federalTax: number
  stateTax: number
  socialSecurity: number
  medicare: number
  otherDeductions: number
  netIncome: number
  bonuses: number
  rsuVesting: number
  otherIncome: number
  // Expected full-year salary (for current/future years — excludes discretionary bonuses)
  expectedGross: number
  expectedRSU: number
  expectedOtherIncome: number
  // Meta
  state: string
  filingStatus: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household'
  w2Uploaded: boolean
  // Spouse (for MFJ)
  spouse?: SpouseIncome
}

export interface NetWorthEntry {
  date: string
  totalAssets: number
  totalLiabilities: number
  netWorth: number
  breakdown: Record<AccountType, number>
}

export interface Liability {
  id: string
  name: string
  type: 'mortgage' | 'student_loan' | 'car_loan' | 'credit_card' | 'other'
  lender: string
  balance: number
  interestRate: number
  monthlyPayment: number
  originalBalance: number
  originationDate: string // ISO date
  maturityDate: string // ISO date
  autopay: boolean
  notes: string
  documentPath?: string // relative path in FinanceApp dir to attached PDF
}

export interface PaycheckContribution {
  accountId: string
  amount: number // per paycheck
  employerMatch: number // per paycheck employer match
  ytdContributions: number // actual YTD employee contributions
  ytdEmployerMatch: number // actual YTD employer match
}

export interface PaycheckDeduction {
  id: string
  label: string // e.g. "Federal Tax", "Health Insurance", "Dental"
  category: 'federal_tax' | 'state_tax' | 'social_security' | 'medicare' | 'insurance' | 'other'
  perPaycheck: number
  ytdAmount: number
}

export interface PaySchedule {
  frequency: 'biweekly' | 'semimonthly' | 'monthly'
  lastPayDate: string // ISO date of most recent paycheck
  periodsPerYear: number
  grossPayPerPeriod: number // gross pay per paycheck
  contributions: PaycheckContribution[]
  deductions: PaycheckDeduction[]
}

export interface IncomeEvent {
  id: string
  date: string // ISO date
  source: string // e.g. "Wife's freelance", "Unemployment", "Side gig"
  amount: number // gross amount
  taxWithheld: number // any tax already withheld (e.g. from unemployment)
  type: '1099' | 'unemployment' | 'side_income' | 'bonus' | 'other'
  notes: string
}

export interface TaxTracker {
  // YTD W2 withholding (from your paychecks)
  ytdFederalWithheld: number
  ytdStateWithheld: number
  ytdFICA: number // SS + Medicare combined
  // Estimated quarterly payments already made
  estimatedPayments: { date: string; amount: number }[]
  // 1099 / other income events
  incomeEvents: IncomeEvent[]
  // Manual override for expected total household income
  expectedHouseholdIncome: number
  // Tax set-aside savings account balance
  taxSavingsBalance: number
}

export interface ProjectionSettings {
  retirementAge: number
  currentAge: number
  annualContributions: number
  employerMatch: number
  expectedRaise: number // annual raise %
  inflationRate: number
  socialSecurityAge: number
  socialSecurityMonthly: number
}

export interface UserProfile {
  name: string
  birthYear: number
  state: string
  filingStatus: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household'
}

export interface AISettings {
  chatModel: string // e.g. 'qwen2.5:14b'
  visionModel: string // e.g. 'moondream'
  setupComplete: boolean
}

export interface AppData {
  profile: UserProfile
  accounts: Account[]
  incomeYears: IncomeYear[]
  liabilities: Liability[]
  netWorthHistory: NetWorthEntry[]
  projectionSettings: ProjectionSettings
  paySchedule: PaySchedule
  spousePaySchedule: PaySchedule
  taxTracker: TaxTracker
  aiSettings: AISettings
  lastUpdated: string
}

export const DEFAULT_APP_DATA: AppData = {
  profile: {
    name: '',
    birthYear: 1990,
    state: 'CA',
    filingStatus: 'single',
  },
  accounts: [],
  incomeYears: [],
  liabilities: [],
  netWorthHistory: [],
  projectionSettings: {
    retirementAge: 65,
    currentAge: 35,
    annualContributions: 23500,
    employerMatch: 6000,
    expectedRaise: 3,
    inflationRate: 2.5,
    socialSecurityAge: 67,
    socialSecurityMonthly: 3500,
  },
  paySchedule: {
    frequency: 'biweekly',
    lastPayDate: new Date().toISOString().split('T')[0],
    periodsPerYear: 26,
    grossPayPerPeriod: 0,
    contributions: [],
    deductions: [],
  },
  spousePaySchedule: {
    frequency: 'biweekly',
    lastPayDate: '',
    periodsPerYear: 26,
    grossPayPerPeriod: 0,
    contributions: [],
    deductions: [],
  },
  taxTracker: {
    ytdFederalWithheld: 0,
    ytdStateWithheld: 0,
    ytdFICA: 0,
    estimatedPayments: [],
    incomeEvents: [],
    expectedHouseholdIncome: 0,
    taxSavingsBalance: 0,
  },
  aiSettings: {
    chatModel: '',
    visionModel: 'moondream',
    setupComplete: false,
  },
  lastUpdated: new Date().toISOString(),
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  // Employer-sponsored
  '401k': '401(k) Pre-Tax',
  roth_401k: 'Roth 401(k)',
  after_tax_401k: 'After-Tax 401(k)',
  '403b': '403(b)',
  '457b': '457(b)',
  '401a': '401(a)',
  // IRAs
  traditional_ira: 'Traditional IRA',
  roth_ira: 'Roth IRA',
  sep_ira: 'SEP IRA',
  simple_ira: 'SIMPLE IRA',
  rollover_ira: 'Rollover IRA',
  // Tax-advantaged
  hsa: 'HSA',
  fsa: 'FSA',
  dcfsa: 'Dependent Care FSA',
  '529': '529 Plan',
  espp: 'ESPP',
  // Taxable / cash
  brokerage: 'Brokerage',
  savings: 'Savings',
  checking: 'Checking',
  money_market: 'Money Market',
  cd: 'CD',
  i_bonds: 'I Bonds',
  treasury: 'Treasury',
  // Alternative
  pension: 'Pension',
  crypto: 'Crypto',
  crypto_wallet: 'Crypto Wallet',
  real_estate: 'Real Estate',
  trust: 'Trust',
  annuity: 'Annuity',
  other: 'Other',
}

export const CONTRIBUTION_LIMITS_2026: Record<string, number> = {
  // 401k employee elective deferral (pre-tax + Roth 401k combined)
  '401k_employee': 24500,
  '401k_employee_catchup_50': 32500, // 24500 + 8000
  '401k_employee_catchup_60': 35750, // 24500 + 11250 (ages 60-63 super catch-up)
  // 415(c) total limit (employee + employer + after-tax)
  '401k_total': 72000,
  '401k_total_catchup_50': 80000,
  // 403b / 457b same employee deferral as 401k
  '403b': 24500,
  '457b': 24500,
  // IRAs
  traditional_ira: 7500,
  'traditional_ira_catchup': 8600, // 7500 + 1100
  roth_ira: 7500,
  'roth_ira_catchup': 8600,
  sep_ira: 72000,
  simple_ira: 16500,
  'simple_ira_catchup': 21000,
  // HSA
  hsa_individual: 4400,
  hsa_family: 8750,
  // FSA
  fsa: 3400,
  dcfsa: 5000,
  // ESPP (IRS Section 423 — $25K of stock FMV per year)
  espp: 25000,
  // 529 (gift tax exclusion per beneficiary)
  '529': 19000,
}
