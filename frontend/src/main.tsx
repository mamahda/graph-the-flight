import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router-dom'
import './styles.css'
import { Shell } from './components/Shell'
import { NetworkProvider, ToastProvider } from './lib/state'
import Summary from './pages/Summary'
import RoutesPage from './pages/Routes'
import Airports from './pages/Airports'
import Simulation from './pages/Simulation'
import AirportPage from './pages/Airport'
import Scenarios from './pages/Scenarios'
import DataPage from './pages/Data'
import Landing from './pages/Landing'
import Analysis from './pages/Analysis'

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
      { path: 'bandara', element: <Airports tab="daftar" /> },
      { path: 'bandara/hub', element: <Airports tab="hub" /> },
      { path: 'kritis', element: <Navigate to="/app/bandara" replace /> },
      { path: 'ketergantungan', element: <Navigate to="/app/rute?list=satu" replace /> },
      { path: 'simulasi', element: <Simulation tab="single" /> },
      { path: 'simulasi/transit', element: <Simulation tab="transit" /> },
      { path: 'simulasi/ranking', element: <Simulation tab="ranking" /> },
      { path: 'bandara/:airportId', element: <AirportPage /> },
      { path: 'analisis', element: <Navigate to="/app/analisis/rute-baru" replace /> },
      { path: 'analisis/rute-baru', element: <Analysis tab="rute-baru" /> },
      { path: 'analisis/ketergantungan', element: <Analysis tab="ketergantungan" /> },
      { path: 'analisis/pengganti', element: <Analysis tab="pengganti" /> },
      { path: 'analisis/pesawat', element: <Analysis tab="pesawat" /> },
      { path: 'skenario', element: <Scenarios /> },
      { path: 'data', element: <DataPage /> },
      { path: '*', element: <div className="not-found"><h1>Halaman tidak ditemukan</h1><p className="muted">Alamat ini tidak ada di Graph the Flight. Mungkin tautannya salah ketik atau halamannya sudah dipindah.</p><a className="btn primary" href="/app">Kembali ke Dashboard</a></div> },
    ],
  },
  // Tautan lama sebelum aplikasi pindah ke /app
  ...['rute', 'kritis', 'simulasi', 'simulasi/transit', 'simulasi/ranking', 'ketergantungan', 'bandara/:airportId', 'skenario', 'data'].map((p) => ({ path: '/' + p, element: <LegacyRedirect /> })),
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
