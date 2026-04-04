import { Routes, Route, Navigate } from 'react-router-dom'
import { StoreProvider } from './store'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Accounts from './pages/Accounts'
import Income from './pages/Income'
import NetWorth from './pages/NetWorth'
import Projections from './pages/Projections'
import TaxContributions from './pages/TaxContributions'
import Allocation from './pages/Allocation'
import Paycheck from './pages/Paycheck'

import Portfolio from './pages/Portfolio'
import Debt from './pages/Debt'
import BigLawComp from './pages/BigLawComp'
import Chat from './pages/Chat'
import Settings from './pages/Settings'

export default function App() {
  return (
    <StoreProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/income" element={<Income />} />
          <Route path="/net-worth" element={<NetWorth />} />
          <Route path="/projections" element={<Projections />} />
          <Route path="/tax" element={<TaxContributions />} />
          <Route path="/allocation" element={<Allocation />} />
          <Route path="/paycheck" element={<Paycheck />} />
          <Route path="/portfolio" element={<Portfolio />} />
          <Route path="/debt" element={<Debt />} />
          <Route path="/biglaw" element={<BigLawComp />} />

          <Route path="/chat" element={<Chat />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </StoreProvider>
  )
}
