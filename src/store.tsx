import React, { createContext, useContext, useReducer, useEffect, useCallback, useState } from 'react'
import { AppData, DEFAULT_APP_DATA, Account, IncomeYear, Liability, NetWorthEntry, TaxTracker, AISettings } from './types'

const STORAGE_KEY = 'finance-app-data'

// Electron exposes this on window via preload script
declare global {
  interface Window {
    electronAPI?: {
      loadData: () => Promise<string | null>
      saveData: (json: string) => Promise<boolean>
      getDataPath: () => Promise<string>
      ollamaChat: (messages: { role: string; content: string }[], model?: string) => Promise<string>
      ollamaVision: (prompt: string, imageBase64: string, model?: string) => Promise<string>
      saveW2: (year: number, base64Data: string) => Promise<string | null>
      getW2Path: (year: number) => Promise<string | null>
      saveDebtDoc: (debtId: string, base64Data: string, filename: string) => Promise<string | null>
      openFile: (relativePath: string) => Promise<boolean>
      fetchStockQuotes: (symbols: string[]) => Promise<Record<string, { price: number; change: number; changePercent: number; name: string }>>
      fetchCryptoPrices: (coinIds: string[]) => Promise<Record<string, { usd: number; usd_24h_change: number }>>
      searchCrypto: (query: string) => Promise<{ id: string; symbol: string; name: string }[]>
      fetchWalletBalance: (address: string, chain: string) => Promise<{ balance: number; nativeToken: string; tokenPrice: number; valueUSD: number; tokens?: { symbol: string; name: string; balance: number; price: number; valueUSD: number }[] }>
      getSystemMemory: () => Promise<number>
      listOllamaModels: () => Promise<{ name: string; size: number; modified: string }[]>
      checkOllamaStatus: () => Promise<boolean>
      checkForUpdates: () => Promise<{ currentVersion: string; latestVersion: string; releaseUrl: string; downloadUrl: string; releaseNotes: string } | null>
      getAppVersion: () => Promise<string>
    }
  }
}

const isElectron = !!window.electronAPI

function loadDataSync(): AppData {
  // Synchronous fallback for initial render (web/localStorage)
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      return { ...DEFAULT_APP_DATA, ...JSON.parse(raw) }
    }
  } catch (e) {
    console.error('Failed to load data:', e)
  }
  return { ...DEFAULT_APP_DATA }
}

async function loadDataFromFile(): Promise<AppData> {
  if (!window.electronAPI) return loadDataSync()
  try {
    const raw = await window.electronAPI.loadData()
    if (raw) {
      return { ...DEFAULT_APP_DATA, ...JSON.parse(raw) }
    }
  } catch (e) {
    console.error('Failed to load data from file:', e)
  }
  return { ...DEFAULT_APP_DATA }
}

function saveData(data: AppData) {
  const json = JSON.stringify({ ...data, lastUpdated: new Date().toISOString() }, null, 2)
  if (window.electronAPI) {
    window.electronAPI.saveData(json)
  } else {
    try {
      localStorage.setItem(STORAGE_KEY, json)
    } catch (e) {
      console.error('Failed to save data:', e)
    }
  }
}

type Action =
  | { type: 'SET_DATA'; payload: AppData }
  | { type: 'UPDATE_PROFILE'; payload: Partial<AppData['profile']> }
  | { type: 'ADD_ACCOUNT'; payload: Account }
  | { type: 'UPDATE_ACCOUNT'; payload: Account }
  | { type: 'DELETE_ACCOUNT'; payload: string }
  | { type: 'ADD_INCOME_YEAR'; payload: IncomeYear }
  | { type: 'UPDATE_INCOME_YEAR'; payload: IncomeYear }
  | { type: 'DELETE_INCOME_YEAR'; payload: number }
  | { type: 'ADD_LIABILITY'; payload: Liability }
  | { type: 'UPDATE_LIABILITY'; payload: Liability }
  | { type: 'DELETE_LIABILITY'; payload: string }
  | { type: 'ADD_NET_WORTH_SNAPSHOT'; payload: NetWorthEntry }
  | { type: 'SET_NET_WORTH_HISTORY'; payload: NetWorthEntry[] }
  | { type: 'UPDATE_PROJECTION_SETTINGS'; payload: Partial<AppData['projectionSettings']> }
  | { type: 'UPDATE_PAY_SCHEDULE'; payload: Partial<AppData['paySchedule']> }
  | { type: 'UPDATE_SPOUSE_PAY_SCHEDULE'; payload: Partial<AppData['spousePaySchedule']> }
  | { type: 'UPDATE_TAX_TRACKER'; payload: Partial<TaxTracker> }
  | { type: 'UPDATE_AI_SETTINGS'; payload: Partial<AISettings> }
  | { type: 'IMPORT_DATA'; payload: AppData }

function reducer(state: AppData, action: Action): AppData {
  switch (action.type) {
    case 'SET_DATA':
      return action.payload
    case 'UPDATE_PROFILE':
      return { ...state, profile: { ...state.profile, ...action.payload } }
    case 'ADD_ACCOUNT':
      return { ...state, accounts: [...state.accounts, action.payload] }
    case 'UPDATE_ACCOUNT':
      return { ...state, accounts: state.accounts.map(a => a.id === action.payload.id ? action.payload : a) }
    case 'DELETE_ACCOUNT':
      return { ...state, accounts: state.accounts.filter(a => a.id !== action.payload) }
    case 'ADD_INCOME_YEAR':
      return { ...state, incomeYears: [...state.incomeYears, action.payload] }
    case 'UPDATE_INCOME_YEAR':
      return { ...state, incomeYears: state.incomeYears.map(y => y.year === action.payload.year ? action.payload : y) }
    case 'DELETE_INCOME_YEAR':
      return { ...state, incomeYears: state.incomeYears.filter(y => y.year !== action.payload) }
    case 'ADD_LIABILITY':
      return { ...state, liabilities: [...state.liabilities, action.payload] }
    case 'UPDATE_LIABILITY':
      return { ...state, liabilities: state.liabilities.map(l => l.id === action.payload.id ? action.payload : l) }
    case 'DELETE_LIABILITY':
      return { ...state, liabilities: state.liabilities.filter(l => l.id !== action.payload) }
    case 'ADD_NET_WORTH_SNAPSHOT':
      return { ...state, netWorthHistory: [...state.netWorthHistory, action.payload] }
    case 'SET_NET_WORTH_HISTORY':
      return { ...state, netWorthHistory: action.payload }
    case 'UPDATE_PROJECTION_SETTINGS':
      return { ...state, projectionSettings: { ...state.projectionSettings, ...action.payload } }
    case 'UPDATE_PAY_SCHEDULE':
      return { ...state, paySchedule: { ...state.paySchedule, ...action.payload } }
    case 'UPDATE_TAX_TRACKER':
      return { ...state, taxTracker: { ...(state.taxTracker || DEFAULT_APP_DATA.taxTracker), ...action.payload } }
    case 'UPDATE_SPOUSE_PAY_SCHEDULE':
      return { ...state, spousePaySchedule: { ...(state.spousePaySchedule || DEFAULT_APP_DATA.spousePaySchedule), ...action.payload } }
    case 'UPDATE_AI_SETTINGS':
      return { ...state, aiSettings: { ...(state.aiSettings || DEFAULT_APP_DATA.aiSettings), ...action.payload } }
    case 'IMPORT_DATA':
      return { ...DEFAULT_APP_DATA, ...action.payload }
    default:
      return state
  }
}

interface StoreContextType {
  data: AppData
  dispatch: React.Dispatch<Action>
  exportData: () => void
  importData: (file: File) => void
  dataPath: string | null
}

const StoreContext = createContext<StoreContextType | null>(null)

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, dispatch] = useReducer(reducer, null, loadDataSync)
  const [loaded, setLoaded] = useState(!isElectron) // web is loaded immediately
  const [dataPath, setDataPath] = useState<string | null>(null)

  // On mount in Electron, async-load file data
  useEffect(() => {
    if (isElectron) {
      loadDataFromFile().then(fileData => {
        dispatch({ type: 'SET_DATA', payload: fileData })
        setLoaded(true)
      })
      window.electronAPI!.getDataPath().then(setDataPath)
    }
  }, [])

  // Save on every change (after initial load)
  useEffect(() => {
    if (loaded) {
      saveData(data)
    }
  }, [data, loaded])

  const exportData = useCallback(() => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `finance-app-backup-${new Date().toISOString().split('T')[0]}.json`
    a.click()
    URL.revokeObjectURL(url)
  }, [data])

  const importData = useCallback((file: File) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target?.result as string)
        dispatch({ type: 'IMPORT_DATA', payload: imported })
      } catch {
        alert('Invalid backup file')
      }
    }
    reader.readAsText(file)
  }, [])

  if (!loaded) {
    return <div className="flex h-screen items-center justify-center text-sm text-slate-400">Loading...</div>
  }

  return (
    <StoreContext.Provider value={{ data, dispatch, exportData, importData, dataPath }}>
      {children}
    </StoreContext.Provider>
  )
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
