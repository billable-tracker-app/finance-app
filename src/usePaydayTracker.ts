import { useEffect, useRef } from 'react'
import { useStore } from './store'
import { PaySchedule } from './types'

/**
 * On app load, checks if any paydays have passed since the last tracked paydate.
 * For each missed payday, increments:
 *  - Account balances by per-paycheck contribution amounts
 *  - YTD contribution totals
 *  - YTD deduction totals
 *  - Advances lastPayDate forward
 * Also processes spouse paydays independently.
 */
export function usePaydayTracker() {
  const { data, dispatch } = useStore()
  const hasRun = useRef(false)

  useEffect(() => {
    if (hasRun.current) return
    hasRun.current = true

    // Process your paycheck
    processPayday(data.paySchedule, 'UPDATE_PAY_SCHEDULE', true)

    // Process spouse paycheck (if configured)
    const spouseSchedule = data.spousePaySchedule
    if (spouseSchedule?.lastPayDate && spouseSchedule?.grossPayPerPeriod) {
      processPayday(spouseSchedule, 'UPDATE_SPOUSE_PAY_SCHEDULE', false)
    }

    function processPayday(
      schedule: PaySchedule,
      actionType: 'UPDATE_PAY_SCHEDULE' | 'UPDATE_SPOUSE_PAY_SCHEDULE',
      updateAccounts: boolean
    ) {
      if (!schedule.lastPayDate || !schedule.grossPayPerPeriod) return

      const today = new Date()
      today.setHours(0, 0, 0, 0)

      const lastPay = new Date(schedule.lastPayDate + 'T00:00:00')
      const daysBetween = Math.round(365.25 / schedule.periodsPerYear) // 14 for biweekly

      // Calculate how many paydays have occurred since lastPayDate
      let nextPay = new Date(lastPay.getTime() + daysBetween * 24 * 60 * 60 * 1000)
      let missedPaydays = 0

      while (nextPay <= today) {
        missedPaydays++
        nextPay = new Date(nextPay.getTime() + daysBetween * 24 * 60 * 60 * 1000)
      }

      if (missedPaydays === 0) return

      const label = actionType === 'UPDATE_SPOUSE_PAY_SCHEDULE' ? 'Spouse' : 'You'
      console.log(`[PaydayTracker] ${label}: ${missedPaydays} payday(s) since ${schedule.lastPayDate}`)

      // Calculate the new lastPayDate (the most recent payday that has passed)
      const newLastPayDate = new Date(lastPay.getTime() + missedPaydays * daysBetween * 24 * 60 * 60 * 1000)
      const newLastPayDateStr = newLastPayDate.toISOString().split('T')[0]

      // Update contributions: increment YTD
      const updatedContributions = (schedule.contributions || []).map(c => ({
        ...c,
        ytdContributions: c.ytdContributions + (c.amount * missedPaydays),
        ytdEmployerMatch: c.ytdEmployerMatch + ((c.employerMatch || 0) * missedPaydays),
      }))

      // Update deductions: increment YTD
      const updatedDeductions = (schedule.deductions || []).map(d => ({
        ...d,
        ytdAmount: d.ytdAmount + (d.perPaycheck * missedPaydays),
      }))

      // Update pay schedule
      dispatch({
        type: actionType,
        payload: {
          lastPayDate: newLastPayDateStr,
          contributions: updatedContributions,
          deductions: updatedDeductions,
        },
      })

      // Update tax tracker with withholding from deductions
      let addedFederal = 0
      let addedState = 0
      let addedFICA = 0
      for (const d of schedule.deductions || []) {
        const added = d.perPaycheck * missedPaydays
        if (d.category === 'federal_tax') addedFederal += added
        else if (d.category === 'state_tax') addedState += added
        else if (d.category === 'social_security' || d.category === 'medicare') addedFICA += added
      }
      if (addedFederal > 0 || addedState > 0 || addedFICA > 0) {
        const tracker = data.taxTracker
        dispatch({
          type: 'UPDATE_TAX_TRACKER',
          payload: {
            ytdFederalWithheld: (tracker.ytdFederalWithheld || 0) + addedFederal,
            ytdStateWithheld: (tracker.ytdStateWithheld || 0) + addedState,
            ytdFICA: (tracker.ytdFICA || 0) + addedFICA,
          },
        })
        console.log(`[PaydayTracker] ${label} Tax: +${addedFederal.toFixed(2)} fed, +${addedState.toFixed(2)} state, +${addedFICA.toFixed(2)} FICA`)
      }

      // Update account balances for each contribution (only for your accounts, not spouse's label-based ones)
      if (updateAccounts) {
        for (const c of schedule.contributions || []) {
          const account = data.accounts.find(a => a.id === c.accountId)
          if (account && c.amount > 0) {
            const addedAmount = c.amount * missedPaydays
            const addedMatch = (c.employerMatch || 0) * missedPaydays
            dispatch({
              type: 'UPDATE_ACCOUNT',
              payload: {
                ...account,
                balance: account.balance + addedAmount + addedMatch,
                contributions: (account.contributions || 0) + addedAmount,
                employerMatch: (account.employerMatch || 0) + addedMatch,
              },
            })
            console.log(`[PaydayTracker] ${account.name}: +${addedAmount} (${missedPaydays} x ${c.amount})`)
          }
        }
      }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}
