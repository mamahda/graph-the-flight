import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router-dom'
import './styles.css'
import { Shell } from './components/Shell'
import { NetworkProvider, ToastProvider } from './lib/state'
import Summary from './pages/Summary'
import RoutesPage from './pages/Routes'
import Critical from './pages/Critical'
import Simulation from './pages/Simulation'
import Dependency from './pages/Dependency'
import AirportPage from './pages/Airport'
import Scenarios from './pages/Scenarios'
import DataPage from './pages/Data'
import Landing from './pages/Landing'

function LegacyRedirect() {
  const l = useLocation()
  return <Navigate to={'/app' + l.pathname + l.search} replace />
}

const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  {
    path: '/app',
    element: <Shell />,
    children: [
      { index: true, element: <Summary /> },
      { path: 'rute', element: <RoutesPage /> },
      { path: 'kritis', element: <Critical /> },
      { path: 'simulasi', element: <Simulation tab="single" /> },
      { path: 'simulasi/ranking', element: <Simulation tab="ranking" /> },
      { path: 'ketergantungan', element: <Dependency /> },
      { path: 'bandara/:airportId', element: <AirportPage /> },
      { path: 'skenario', element: <Scenarios /> },
      { path: 'data', element: <DataPage /> },
      { path: '*', element: <p>Halaman tidak ditemukan. <a href="/app">Kembali ke Ringkasan</a></p> },
    ],
  },
  // Tautan lama sebelum aplikasi pindah ke /app
  ...['rute', 'kritis', 'simulasi', 'simulasi/ranking', 'ketergantungan', 'bandara/:airportId', 'skenario', 'data'].map((p) => ({ path: '/' + p, element: <LegacyRedirect /> })),
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <NetworkProvider>
        <RouterProvider router={router} />
      </NetworkProvider>
    </ToastProvider>
  </StrictMode>,
)
