import { useState, useRef, useEffect } from 'react'
import { Send, Loader2, Bot, User, Sparkles, Paperclip, FileText, Image as ImageIcon, X, CheckCircle2, Circle, AlertCircle, Download, Cpu, HardDrive, RefreshCw } from 'lucide-react'
import { useStore } from '../store'
import { Card, PageHeader } from '../components/Card'
import { formatCurrency, formatPercent } from '../utils'
import { ACCOUNT_TYPE_LABELS, CONTRIBUTION_LIMITS_2026 } from '../types'

interface Message {
  role: 'user' | 'assistant'
  content: string
  attachment?: { name: string; type: 'pdf' | 'image' }
}

interface PendingFile {
  file: File
  type: 'pdf' | 'image'
  name: string
}

interface SetupStatus {
  ollamaRunning: boolean
  installedModels: { name: string; size: number; modified: string }[]
  systemMemoryGB: number
  loading: boolean
}

// Model recommendations based on available RAM
function getRecommendedModels(memoryGB: number): { chat: string; description: string; pullCmd: string }[] {
  if (memoryGB >= 64) return [
    { chat: 'qwen2.5:32b', description: 'Best quality — 32B parameters, excellent reasoning', pullCmd: 'ollama pull qwen2.5:32b' },
    { chat: 'qwen2.5:14b', description: 'Great balance of speed and quality', pullCmd: 'ollama pull qwen2.5:14b' },
  ]
  if (memoryGB >= 24) return [
    { chat: 'qwen2.5:14b', description: 'Recommended — 14B parameters, strong reasoning and finance knowledge', pullCmd: 'ollama pull qwen2.5:14b' },
    { chat: 'llama3.1:8b', description: 'Faster alternative — good general knowledge', pullCmd: 'ollama pull llama3.1:8b' },
  ]
  if (memoryGB >= 16) return [
    { chat: 'qwen2.5:7b', description: 'Recommended — 7B parameters, good quality for 16GB', pullCmd: 'ollama pull qwen2.5:7b' },
    { chat: 'llama3.2:3b', description: 'Faster alternative — lighter but capable', pullCmd: 'ollama pull llama3.2:3b' },
  ]
  return [
    { chat: 'qwen2.5:3b', description: 'Recommended — 3B parameters, best for 8GB', pullCmd: 'ollama pull qwen2.5:3b' },
    { chat: 'llama3.2:3b', description: 'Alternative — Meta\'s compact model', pullCmd: 'ollama pull llama3.2:3b' },
  ]
}

function buildFinancialContext(data: ReturnType<typeof useStore>['data']): string {
  const totalAssets = data.accounts.reduce((s, a) => s + a.balance, 0)
  const totalLiabilities = data.liabilities.reduce((s, l) => s + l.balance, 0)
  const netWorth = totalAssets - totalLiabilities
  const currentYear = new Date().getFullYear()
  const currentIncome = data.incomeYears.find(y => y.year === currentYear)
  const totalContributions = data.accounts.reduce((s, a) => s + a.contributions + a.employerMatch, 0)

  const accountSummary = data.accounts
    .map(a => `- ${a.name} (${ACCOUNT_TYPE_LABELS[a.type]}, id="${a.id}"): balance ${formatCurrency(a.balance)}, YTD contributions ${formatCurrency(a.contributions)}, employer match ${formatCurrency(a.employerMatch)}`)
    .join('\n')

  const incomeSummary = [...data.incomeYears]
    .sort((a, b) => b.year - a.year)
    .map(y => {
      const totalTax = y.federalTax + y.stateTax + y.socialSecurity + y.medicare
      return `- ${y.year}: gross ${formatCurrency(y.grossIncome)}, bonuses ${formatCurrency(y.bonuses)}, total tax ${formatCurrency(totalTax)}, net ${formatCurrency(y.netIncome)}, filing ${y.filingStatus}, state ${y.state}`
    })
    .join('\n')

  const liabilitySummary = data.liabilities.length > 0
    ? data.liabilities.map(l => `- ${l.name} (${l.type}): balance ${formatCurrency(l.balance)}, rate ${l.interestRate}%, monthly payment ${formatCurrency(l.monthlyPayment)}`).join('\n')
    : 'None'

  return `You are a helpful financial assistant for a personal finance app. All data is local and private.

USER PROFILE:
- Birth year: ${data.profile.birthYear} (age ${currentYear - data.profile.birthYear})
- State: ${data.profile.state}
- Filing status: ${data.profile.filingStatus.replace('_', ' ')}

ACCOUNTS (${data.accounts.length} total, ${formatCurrency(totalAssets)} assets):
${accountSummary || 'No accounts yet'}

INCOME HISTORY:
${incomeSummary || 'No income data yet'}

LIABILITIES (${formatCurrency(totalLiabilities)} total):
${liabilitySummary}

NET WORTH: ${formatCurrency(netWorth)}
YTD CONTRIBUTIONS: ${formatCurrency(totalContributions)}

CONTRIBUTION LIMITS (2026):
- 401(k): ${formatCurrency(CONTRIBUTION_LIMITS_2026['401k_employee'])}
- IRA: ${formatCurrency(CONTRIBUTION_LIMITS_2026.roth_ira)}
- HSA individual: ${formatCurrency(CONTRIBUTION_LIMITS_2026.hsa_individual)}
- HSA family: ${formatCurrency(CONTRIBUTION_LIMITS_2026.hsa_family)}

PROJECTION SETTINGS:
- Current age: ${data.projectionSettings.currentAge}, retirement age: ${data.projectionSettings.retirementAge}
- Annual contributions: ${formatCurrency(data.projectionSettings.annualContributions)}
- Expected raise: ${data.projectionSettings.expectedRaise}%

IMPORTANT INSTRUCTIONS:
1. Answer questions about the user's finances using the data above. Be concise and specific with numbers.
2. If the user wants to UPDATE data (e.g., "my 401k balance is $50,000" or "I made $57,500 bonus"), OR if you extract data from an uploaded document, respond with your confirmation AND include a JSON block at the end in this exact format:

\`\`\`json:update
{
  "action": "update_account" | "update_income" | "add_account" | "add_income" | "update_profile" | "add_liability",
  "data": { ... the fields to update ... }
}
\`\`\`

For update_account: include "id" (the account id) and any fields to change (balance, contributions, employerMatch, institution, name).
For update_income: include "year" and any fields to change (grossIncome, bonuses, federalTax, stateTax, socialSecurity, medicare, otherDeductions).
For update_profile: include any profile fields to change.
For add_account: include all required account fields (name, type, institution, balance, etc).
For add_income: include all income year fields.
For add_liability: include name, type, balance, interestRate, monthlyPayment.

3. When the user uploads a W2, tax filing, or financial document, extract ALL relevant numbers and create the appropriate update.

Only include the JSON block when updating or adding data. For questions, just answer normally.`
}

async function extractPdfText(file: File): Promise<string> {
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

  return fullText
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      resolve(result.split(',')[1])
    }
    reader.readAsDataURL(file)
  })
}

function parseDataUpdate(response: string): { action: string; data: any } | null {
  const match = response.match(/```json:update\s*\n([\s\S]*?)\n```/)
  if (!match) return null
  try {
    return JSON.parse(match[1])
  } catch {
    return null
  }
}

function cleanResponse(response: string): string {
  return response.replace(/```json:update\s*\n[\s\S]*?\n```/g, '').trim()
}

const SUGGESTIONS = [
  "What's my effective tax rate this year?",
  "How much 401k room do I have left?",
  "My 401k balance is $25,000",
  "What will my net worth be at age 40?",
  "How has my income grown year over year?",
  "I made bonus this year — $57,500",
]

function SetupGuide({ status, onRefresh, onSelectModel }: {
  status: SetupStatus
  onRefresh: () => void
  onSelectModel: (model: string) => void
}) {
  const recommended = getRecommendedModels(status.systemMemoryGB)
  const hasOllama = status.ollamaRunning
  const hasModels = status.installedModels.length > 0

  const steps = [
    {
      title: 'Install Ollama',
      description: 'Ollama runs AI models locally on your Mac. Your data never leaves your machine.',
      done: hasOllama,
      content: (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            Download and install from the official site, then make sure it's running:
          </p>
          <div className="bg-slate-800 text-slate-100 rounded-lg px-4 py-3 font-mono text-xs space-y-1">
            <p className="text-slate-400"># Download from https://ollama.com</p>
            <p className="text-slate-400"># Or install with Homebrew:</p>
            <p>brew install ollama</p>
            <p className="mt-2 text-slate-400"># Start Ollama (runs in background):</p>
            <p>ollama serve</p>
          </div>
        </div>
      ),
    },
    {
      title: 'Pull a language model',
      description: `Based on your ${status.systemMemoryGB}GB RAM, here are the best models for your machine:`,
      done: hasModels,
      content: (
        <div className="space-y-3">
          {recommended.map((rec, i) => (
            <div key={rec.chat} className={`border rounded-lg p-3 ${i === 0 ? 'border-brand-300 bg-brand-50/50' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-slate-800">{rec.chat}</span>
                {i === 0 && <span className="text-[10px] font-medium text-brand-600 bg-brand-100 rounded px-1.5 py-0.5">RECOMMENDED</span>}
              </div>
              <p className="text-xs text-slate-500 mb-2">{rec.description}</p>
              <div className="bg-slate-800 text-slate-100 rounded px-3 py-2 font-mono text-xs">
                {rec.pullCmd}
              </div>
            </div>
          ))}
          <p className="text-xs text-slate-400">
            For document scanning (W2s, statements), also pull a vision model:
          </p>
          <div className="bg-slate-800 text-slate-100 rounded px-3 py-2 font-mono text-xs">
            ollama pull moondream
          </div>
        </div>
      ),
    },
    {
      title: 'Select your model',
      description: 'Choose which installed model to use for the AI assistant:',
      done: false,
      content: hasModels ? (
        <div className="space-y-2">
          {status.installedModels.map(m => (
            <button
              key={m.name}
              onClick={() => onSelectModel(m.name)}
              className="w-full flex items-center justify-between border border-slate-200 rounded-lg px-3 py-2.5 hover:bg-brand-50 hover:border-brand-300 transition-colors text-left"
            >
              <div>
                <span className="text-sm font-medium text-slate-800">{m.name}</span>
                <span className="text-xs text-slate-400 ml-2">{m.size}GB</span>
              </div>
              <span className="text-xs text-brand-600 font-medium">Use this model</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">Pull a model first, then come back to select it.</p>
      ),
    },
  ]

  return (
    <div className="max-w-2xl mx-auto py-8">
      <div className="text-center mb-8">
        <div className="w-14 h-14 rounded-full bg-brand-50 flex items-center justify-center mx-auto mb-4">
          <Cpu size={28} className="text-brand-500" />
        </div>
        <h2 className="text-lg font-semibold text-slate-800 mb-1">Set Up Local AI Assistant</h2>
        <p className="text-sm text-slate-500">
          This app uses Ollama to run AI models entirely on your Mac. No data ever leaves your device.
        </p>
      </div>

      {/* System info bar */}
      <div className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-2.5 mb-6 text-xs">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <HardDrive size={12} /> {status.systemMemoryGB}GB RAM detected
          </span>
          <span className={`flex items-center gap-1.5 ${hasOllama ? 'text-emerald-600' : 'text-amber-600'}`}>
            {hasOllama ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
            Ollama {hasOllama ? 'running' : 'not detected'}
          </span>
          {hasModels && (
            <span className="text-slate-600">
              {status.installedModels.length} model{status.installedModels.length !== 1 ? 's' : ''} installed
            </span>
          )}
        </div>
        <button
          onClick={onRefresh}
          disabled={status.loading}
          className="flex items-center gap-1 text-slate-500 hover:text-brand-600 transition-colors"
        >
          <RefreshCw size={12} className={status.loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Steps */}
      <div className="space-y-4">
        {steps.map((step, i) => {
          // Determine if this step is active
          const prevDone = i === 0 || steps.slice(0, i).every(s => s.done)
          const isActive = prevDone && !step.done
          const isDone = step.done

          return (
            <div key={i} className={`border rounded-xl p-5 transition-colors ${
              isDone ? 'border-emerald-200 bg-emerald-50/30' :
              isActive ? 'border-brand-300 bg-white shadow-sm' :
              'border-slate-200 bg-slate-50/50 opacity-60'
            }`}>
              <div className="flex items-start gap-3">
                <div className="mt-0.5">
                  {isDone ? (
                    <CheckCircle2 size={20} className="text-emerald-500" />
                  ) : (
                    <Circle size={20} className={isActive ? 'text-brand-400' : 'text-slate-300'} />
                  )}
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-slate-800 mb-0.5">
                    Step {i + 1}: {step.title}
                  </h3>
                  <p className="text-xs text-slate-500 mb-3">{step.description}</p>
                  {(isActive || isDone) && step.content}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function Chat() {
  const { data, dispatch } = useStore()
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [setupStatus, setSetupStatus] = useState<SetupStatus>({
    ollamaRunning: false,
    installedModels: [],
    systemMemoryGB: 0,
    loading: true,
  })

  const isElectron = !!window.electronAPI
  const aiSettings = data.aiSettings || { chatModel: '', visionModel: 'moondream', setupComplete: false }
  const showSetup = isElectron && !aiSettings.setupComplete

  // Check Ollama status on mount
  useEffect(() => {
    if (isElectron) {
      refreshSetupStatus()
    }
  }, [])

  async function refreshSetupStatus() {
    setSetupStatus(prev => ({ ...prev, loading: true }))
    try {
      const [memory, ollamaOk, models] = await Promise.all([
        window.electronAPI!.getSystemMemory(),
        window.electronAPI!.checkOllamaStatus(),
        window.electronAPI!.listOllamaModels(),
      ])
      setSetupStatus({
        systemMemoryGB: memory,
        ollamaRunning: ollamaOk,
        installedModels: models,
        loading: false,
      })
    } catch {
      setSetupStatus(prev => ({ ...prev, loading: false }))
    }
  }

  function handleSelectModel(model: string) {
    dispatch({
      type: 'UPDATE_AI_SETTINGS',
      payload: { chatModel: model, setupComplete: true },
    })
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  function applyUpdate(update: { action: string; data: any }) {
    switch (update.action) {
      case 'update_account': {
        const existing = data.accounts.find(a => a.id === update.data.id)
        if (existing) {
          const updated = { ...existing, ...update.data }
          if (update.data.balance !== undefined) {
            const today = new Date().toISOString().split('T')[0]
            const hist = updated.balanceHistory.filter((e: any) => e.date !== today)
            hist.push({ date: today, balance: Number(update.data.balance) })
            updated.balanceHistory = hist
          }
          dispatch({ type: 'UPDATE_ACCOUNT', payload: updated })
        }
        break
      }
      case 'update_income': {
        const existing = data.incomeYears.find(y => y.year === update.data.year)
        if (existing) {
          const updated = { ...existing, ...update.data }
          updated.netIncome = updated.grossIncome + updated.bonuses + updated.rsuVesting + updated.otherIncome
            - updated.federalTax - updated.stateTax - updated.socialSecurity - updated.medicare - updated.otherDeductions
          dispatch({ type: 'UPDATE_INCOME_YEAR', payload: updated })
        } else {
          const newYear = {
            year: update.data.year,
            grossIncome: Number(update.data.grossIncome) || 0,
            bonuses: Number(update.data.bonuses) || 0,
            rsuVesting: Number(update.data.rsuVesting) || 0,
            otherIncome: Number(update.data.otherIncome) || 0,
            federalTax: Number(update.data.federalTax) || 0,
            stateTax: Number(update.data.stateTax) || 0,
            socialSecurity: Number(update.data.socialSecurity) || 0,
            medicare: Number(update.data.medicare) || 0,
            otherDeductions: Number(update.data.otherDeductions) || 0,
            netIncome: 0,
            expectedGross: 0,
            expectedRSU: 0,
            expectedOtherIncome: 0,
            state: update.data.state || data.profile.state,
            filingStatus: update.data.filingStatus || data.profile.filingStatus,
            w2Uploaded: !!update.data.w2Uploaded,
          }
          newYear.netIncome = newYear.grossIncome + newYear.bonuses + newYear.rsuVesting + newYear.otherIncome
            - newYear.federalTax - newYear.stateTax - newYear.socialSecurity - newYear.medicare - newYear.otherDeductions
          dispatch({ type: 'ADD_INCOME_YEAR', payload: newYear })
        }
        break
      }
      case 'add_income': {
        const newYear = {
          year: update.data.year,
          grossIncome: Number(update.data.grossIncome) || 0,
          bonuses: Number(update.data.bonuses) || 0,
          rsuVesting: Number(update.data.rsuVesting) || 0,
          otherIncome: Number(update.data.otherIncome) || 0,
          federalTax: Number(update.data.federalTax) || 0,
          stateTax: Number(update.data.stateTax) || 0,
          socialSecurity: Number(update.data.socialSecurity) || 0,
          medicare: Number(update.data.medicare) || 0,
          otherDeductions: Number(update.data.otherDeductions) || 0,
          netIncome: 0,
          expectedGross: 0,
          expectedRSU: 0,
          expectedOtherIncome: 0,
          state: update.data.state || data.profile.state,
          filingStatus: update.data.filingStatus || data.profile.filingStatus,
          w2Uploaded: !!update.data.w2Uploaded,
        }
        newYear.netIncome = newYear.grossIncome + newYear.bonuses + newYear.rsuVesting + newYear.otherIncome
          - newYear.federalTax - newYear.stateTax - newYear.socialSecurity - newYear.medicare - newYear.otherDeductions
        dispatch({ type: 'ADD_INCOME_YEAR', payload: newYear })
        break
      }
      case 'update_profile': {
        dispatch({ type: 'UPDATE_PROFILE', payload: update.data })
        break
      }
      case 'add_account': {
        dispatch({
          type: 'ADD_ACCOUNT',
          payload: {
            id: crypto.randomUUID(),
            name: update.data.name || 'New Account',
            type: update.data.type || 'other',
            institution: update.data.institution || '',
            balance: Number(update.data.balance) || 0,
            contributions: Number(update.data.contributions) || 0,
            employerMatch: Number(update.data.employerMatch) || 0,
            assetAllocation: update.data.assetAllocation || { stocks: 80, bonds: 10, cash: 10, realEstate: 0, crypto: 0, other: 0 },
            balanceHistory: [{ date: new Date().toISOString().split('T')[0], balance: Number(update.data.balance) || 0 }],
            holdings: [],
            wallets: [],
            notes: update.data.notes || '',
          },
        })
        break
      }
      case 'add_liability': {
        dispatch({
          type: 'ADD_LIABILITY',
          payload: {
            id: crypto.randomUUID(),
            name: update.data.name || 'New Liability',
            type: update.data.type || 'other',
            lender: update.data.lender || '',
            balance: Number(update.data.balance) || 0,
            interestRate: Number(update.data.interestRate) || 0,
            monthlyPayment: Number(update.data.monthlyPayment) || 0,
            originalBalance: Number(update.data.originalBalance) || Number(update.data.balance) || 0,
            originationDate: update.data.originationDate || '',
            maturityDate: update.data.maturityDate || '',
            autopay: update.data.autopay || false,
            notes: update.data.notes || '',
          },
        })
        break
      }
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    const isPdf = file.type === 'application/pdf' || file.name.endsWith('.pdf')
    const isImage = file.type.startsWith('image/')

    if (!isPdf && !isImage) {
      alert('Please upload a PDF or image file.')
      return
    }

    setPendingFile({ file, type: isPdf ? 'pdf' : 'image', name: file.name })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleSend(text?: string) {
    const msg = text || input.trim()
    const file = pendingFile

    if ((!msg && !file) || loading) return

    const displayContent = file
      ? `${msg || `Uploaded: ${file.name}`}`
      : msg

    const userMessage: Message = {
      role: 'user',
      content: displayContent,
      attachment: file ? { name: file.name, type: file.type } : undefined,
    }

    setMessages(prev => [...prev, userMessage])
    setInput('')
    setPendingFile(null)
    setLoading(true)

    const chatModel = aiSettings.chatModel || undefined
    const visionModel = aiSettings.visionModel || undefined

    try {
      let response: string

      if (file?.type === 'image' && isElectron && window.electronAPI?.ollamaVision) {
        const base64 = await fileToBase64(file.file)
        const visionPrompt = `${msg || 'Extract all financial data from this document.'}\n\nPlease identify what type of financial document this is (W2, tax return, account statement, etc.) and extract ALL numbers, amounts, and relevant data you can see.`
        const visionResult = await window.electronAPI.ollamaVision(visionPrompt, base64, visionModel)

        const systemPrompt = buildFinancialContext(data)
        const chatMessages = [
          { role: 'system', content: systemPrompt },
          ...messages.map(m => ({ role: m.role, content: m.content })),
          { role: 'user', content: `I uploaded an image of a financial document. Here's what was extracted from it:\n\n${visionResult}\n\n${msg || 'Please process this and update my data accordingly.'}` },
        ]
        response = await window.electronAPI!.ollamaChat(chatMessages, chatModel)

      } else if (file?.type === 'pdf') {
        const pdfText = await extractPdfText(file.file)
        const truncatedText = pdfText.slice(0, 8000)

        if (isElectron) {
          const systemPrompt = buildFinancialContext(data)
          const chatMessages = [
            { role: 'system', content: systemPrompt },
            ...messages.map(m => ({ role: m.role, content: m.content })),
            { role: 'user', content: `I uploaded a PDF document "${file.name}". Here is the extracted text:\n\n---\n${truncatedText}\n---\n\n${msg || 'Please extract all financial data from this document and update my records accordingly.'}` },
          ]
          response = await window.electronAPI!.ollamaChat(chatMessages, chatModel)
        } else {
          response = `PDF text extracted (${pdfText.length} characters). Use the Electron app with Ollama for full AI processing.`
        }

      } else {
        if (isElectron) {
          const systemPrompt = buildFinancialContext(data)
          const chatMessages = [
            { role: 'system', content: systemPrompt },
            ...messages.map(m => ({ role: m.role, content: m.content })),
            { role: 'user', content: msg },
          ]
          response = await window.electronAPI!.ollamaChat(chatMessages, chatModel)
        } else {
          response = getLocalResponse(msg, data)
        }
      }

      const update = parseDataUpdate(response)
      const cleanedResponse = cleanResponse(response)

      if (update) {
        applyUpdate(update)
      }

      setMessages(prev => [...prev, {
        role: 'assistant',
        content: cleanedResponse + (update ? '\n\n✓ *Data updated*' : ''),
      }])

    } catch (e) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Sorry, something went wrong. Make sure Ollama is running.',
      }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-5rem)]">
      <PageHeader
        title="AI Assistant"
        description={
          showSetup
            ? 'Set up your local AI to get started'
            : isElectron
              ? `Powered by ${aiSettings.chatModel || 'Ollama'} (local) — your data never leaves your machine`
              : 'Running in web mode — install Ollama for full AI features'
        }
      />

      {/* Model selector for users who have completed setup */}
      {isElectron && aiSettings.setupComplete && (
        <div className="flex items-center gap-2 mb-3 text-xs">
          <span className="text-slate-400">Model:</span>
          <span className="font-medium text-slate-600">{aiSettings.chatModel}</span>
          <button
            onClick={() => {
              refreshSetupStatus()
              dispatch({ type: 'UPDATE_AI_SETTINGS', payload: { setupComplete: false } })
            }}
            className="text-brand-500 hover:text-brand-700 ml-1"
          >
            Change
          </button>
        </div>
      )}

      {showSetup ? (
        <Card className="flex-1 overflow-y-auto" padding={true}>
          <SetupGuide
            status={setupStatus}
            onRefresh={refreshSetupStatus}
            onSelectModel={handleSelectModel}
          />
        </Card>
      ) : (
        <Card className="flex-1 flex flex-col overflow-hidden" padding={false}>
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <div className="w-12 h-12 rounded-full bg-brand-50 flex items-center justify-center mb-3">
                  <Sparkles size={22} className="text-brand-500" />
                </div>
                <h3 className="text-sm font-medium text-slate-700 mb-1">Ask me anything about your finances</h3>
                <p className="text-xs text-slate-500 mb-4 max-w-sm">
                  I can answer questions, update your data, and read uploaded W2s, tax filings, and account statements.
                </p>
                <div className="flex items-center gap-3 mb-5">
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <FileText size={12} /> Upload PDFs
                  </div>
                  <div className="w-px h-3 bg-slate-200" />
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <ImageIcon size={12} /> Upload screenshots
                  </div>
                  <div className="w-px h-3 bg-slate-200" />
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <Send size={12} /> Natural language updates
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 max-w-lg justify-center">
                  {SUGGESTIONS.map(s => (
                    <button
                      key={s}
                      onClick={() => handleSend(s)}
                      className="text-xs px-3 py-1.5 rounded-full border border-slate-200 text-slate-600 hover:bg-brand-50 hover:border-brand-200 hover:text-brand-700 transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : ''}`}>
                {msg.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-full bg-brand-50 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Bot size={14} className="text-brand-600" />
                  </div>
                )}
                <div
                  className={`max-w-[75%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-brand-600 text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {msg.attachment && (
                    <div className={`flex items-center gap-1.5 text-xs mb-1.5 ${msg.role === 'user' ? 'text-brand-200' : 'text-slate-500'}`}>
                      {msg.attachment.type === 'pdf' ? <FileText size={12} /> : <ImageIcon size={12} />}
                      {msg.attachment.name}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                </div>
                {msg.role === 'user' && (
                  <div className="w-7 h-7 rounded-full bg-slate-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <User size={14} className="text-slate-600" />
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex gap-3">
                <div className="w-7 h-7 rounded-full bg-brand-50 flex items-center justify-center flex-shrink-0">
                  <Bot size={14} className="text-brand-600" />
                </div>
                <div className="bg-slate-100 rounded-xl px-4 py-2.5">
                  <Loader2 size={16} className="text-slate-400 animate-spin" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Pending file indicator */}
          {pendingFile && (
            <div className="px-4 pt-2">
              <div className="inline-flex items-center gap-2 bg-brand-50 text-brand-700 rounded-lg px-3 py-1.5 text-xs font-medium">
                {pendingFile.type === 'pdf' ? <FileText size={12} /> : <ImageIcon size={12} />}
                {pendingFile.name}
                <button onClick={() => setPendingFile(null)} className="hover:text-brand-900">
                  <X size={12} />
                </button>
              </div>
            </div>
          )}

          {/* Input */}
          <div className="border-t border-slate-100 p-4">
            <form
              onSubmit={(e) => { e.preventDefault(); handleSend() }}
              className="flex gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="px-3 py-2.5 rounded-lg border border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition-colors"
                title="Upload PDF or image"
              >
                <Paperclip size={16} />
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={pendingFile ? `Add a message about ${pendingFile.name}...` : 'Ask about your finances or tell me updates...'}
                disabled={loading}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100 transition-colors disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={(!input.trim() && !pendingFile) || loading}
                className="px-4 py-2.5 bg-brand-600 text-white rounded-lg hover:bg-brand-700 disabled:opacity-50 transition-colors"
              >
                <Send size={16} />
              </button>
            </form>
          </div>
        </Card>
      )}
    </div>
  )
}

// Simple fallback for web mode (no Ollama)
function getLocalResponse(msg: string, data: ReturnType<typeof useStore>['data']): string {
  const lower = msg.toLowerCase()
  const totalAssets = data.accounts.reduce((s, a) => s + a.balance, 0)
  const totalLiabilities = data.liabilities.reduce((s, l) => s + l.balance, 0)
  const currentYear = new Date().getFullYear()
  const currentIncome = data.incomeYears.find(y => y.year === currentYear)

  if (lower.includes('net worth')) {
    return `Your current net worth is ${formatCurrency(totalAssets - totalLiabilities)} (${formatCurrency(totalAssets)} assets - ${formatCurrency(totalLiabilities)} liabilities).`
  }
  if (lower.includes('tax rate') || lower.includes('effective')) {
    if (currentIncome) {
      const totalTax = currentIncome.federalTax + currentIncome.stateTax + currentIncome.socialSecurity + currentIncome.medicare
      const rate = (totalTax / (currentIncome.grossIncome + currentIncome.bonuses)) * 100
      return `Your ${currentYear} effective tax rate is ${formatPercent(rate)} (${formatCurrency(totalTax)} on ${formatCurrency(currentIncome.grossIncome + currentIncome.bonuses)} total comp).`
    }
    return 'No income data for the current year.'
  }
  if (lower.includes('401k') && lower.includes('room')) {
    const contributed = data.accounts.filter(a => a.type === '401k').reduce((s, a) => s + a.contributions, 0)
    const remaining = CONTRIBUTION_LIMITS_2026['401k_employee'] - contributed
    return `You've contributed ${formatCurrency(contributed)} to your 401(k). You have ${formatCurrency(remaining)} of room left (limit: ${formatCurrency(CONTRIBUTION_LIMITS_2026['401k_employee'])}).`
  }
  return 'For full AI capabilities, run the app via Electron with Ollama. In web mode, I can answer basic questions about net worth, tax rates, and contribution limits.'
}
