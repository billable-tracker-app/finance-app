import { useEffect, useCallback, useRef } from 'react'
import { useStore } from './store'
import { Holding, CryptoWallet } from './types'

// Common crypto ticker → CoinGecko ID mapping (shared with Portfolio)
export const CRYPTO_ID_MAP: Record<string, string> = {
  BTC: 'bitcoin', SOL: 'solana', ADA: 'cardano',
  DOT: 'polkadot', AVAX: 'avalanche-2', MATIC: 'matic-network',
  LINK: 'chainlink', UNI: 'uniswap', AAVE: 'aave', XRP: 'ripple',
  DOGE: 'dogecoin', SHIB: 'shiba-inu', LTC: 'litecoin', ATOM: 'cosmos',
  NEAR: 'near', APT: 'aptos', ARB: 'arbitrum', OP: 'optimism',
  SUI: 'sui', SEI: 'sei-network', TIA: 'celestia', INJ: 'injective-protocol',
  PEPE: 'pepe', WIF: 'dogwifcoin', BONK: 'bonk',
  // Wrapped / DeFi tokens
  CBETH: 'coinbase-wrapped-staked-eth', WSTETH: 'wrapped-steth',
  WBTC: 'wrapped-bitcoin', WEETH: 'wrapped-eeth', CBBTC: 'coinbase-wrapped-btc',
  PAXG: 'pax-gold', WETH: 'weth', POL: 'polygon-ecosystem-token',
  JLP: 'jupiter-perpetuals-liquidity-provider-token',
  MOOBIFI: 'beefy-finance', XAUT: 'tether-gold', USDC: 'usd-coin',
  EUSD: 'electronic-usd', USDZ: 'usdz',
}

const REFRESH_INTERVAL = 12 * 60 * 60 * 1000 // 12 hours

export function usePriceRefresh() {
  const { data, dispatch } = useStore()
  const refreshingRef = useRef(false)

  const refreshPrices = useCallback(async () => {
    if (!window.electronAPI?.fetchStockQuotes) return
    if (refreshingRef.current) return

    const hasHoldings = data.accounts.some(a => (a.holdings?.length || 0) > 0)
    const hasWallets = data.accounts.some(a => (a.wallets?.length || 0) > 0)
    if (!hasHoldings && !hasWallets) return

    refreshingRef.current = true

    try {
      const stockSymbols: string[] = []
      const cryptoSymbols = new Map<string, string>()

      data.accounts.forEach(a => {
        (a.holdings || []).forEach(h => {
          const upper = h.symbol.toUpperCase()
          if (CRYPTO_ID_MAP[upper]) {
            cryptoSymbols.set(upper, CRYPTO_ID_MAP[upper])
          } else {
            if (!stockSymbols.includes(upper)) stockSymbols.push(upper)
          }
        })
      })

      let stockPrices: Record<string, { price: number }> = {}
      if (stockSymbols.length > 0) {
        stockPrices = await window.electronAPI!.fetchStockQuotes(stockSymbols)
      }

      let cryptoPrices: Record<string, { usd: number }> = {}
      if (cryptoSymbols.size > 0) {
        cryptoPrices = await window.electronAPI!.fetchCryptoPrices([...cryptoSymbols.values()])
      }

      const now = new Date().toISOString()
      const updatedAccounts: (typeof data.accounts[0] | null)[] = []

      for (const account of data.accounts) {
        if (!account.holdings?.length && !account.wallets?.length) {
          updatedAccounts.push(null)
          continue
        }

        const updatedHoldings = (account.holdings || []).map(h => {
          const upper = h.symbol.toUpperCase()
          let newPrice = h.lastPrice

          if (CRYPTO_ID_MAP[upper] && cryptoPrices[CRYPTO_ID_MAP[upper]]) {
            newPrice = cryptoPrices[CRYPTO_ID_MAP[upper]].usd
          } else if (stockPrices[upper]) {
            newPrice = stockPrices[upper].price
          }

          return { ...h, lastPrice: newPrice, lastUpdated: now }
        })

        // Fetch wallet balances — store tokens on wallet, not as holdings
        let updatedWallets = account.wallets || []
        if (updatedWallets.length > 0 && window.electronAPI) {
          updatedWallets = await Promise.all(
            updatedWallets.map(async (w) => {
              try {
                const result = await window.electronAPI!.fetchWalletBalance(w.address, w.chain)
                // Filter out dust/airdrop tokens (< $5)
                const tokens = (result.tokens || []).filter(t => t.valueUSD >= 5)
                const filteredValueUSD = tokens.reduce((s, t) => s + t.valueUSD, 0)
                return { ...w, lastBalance: result.balance, lastValueUSD: filteredValueUSD, lastUpdated: now, tokens }
              } catch {
                return w
              }
            })
          )
        }

        const holdingsVal = updatedHoldings.reduce((s, h) => s + h.lastPrice * h.shares, 0)
        const walletsVal = updatedWallets.reduce((s, w) => s + w.lastValueUSD, 0)

        updatedAccounts.push({
          ...account,
          holdings: updatedHoldings,
          wallets: updatedWallets,
          balance: holdingsVal + walletsVal,
        })
      }

      updatedAccounts.forEach(account => {
        if (account) dispatch({ type: 'UPDATE_ACCOUNT', payload: account })
      })
    } catch (e) {
      console.error('Auto price refresh failed:', e)
    }

    refreshingRef.current = false
  }, [data.accounts, dispatch])

  // Refresh on app startup + every 15 minutes
  useEffect(() => {
    // Small delay to let app fully load
    const initialTimeout = setTimeout(refreshPrices, 2000)

    const interval = setInterval(refreshPrices, REFRESH_INTERVAL)

    return () => {
      clearTimeout(initialTimeout)
      clearInterval(interval)
    }
  }, [refreshPrices])

  return { refreshPrices }
}
