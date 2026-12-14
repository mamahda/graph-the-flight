import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useToast } from '../lib/state'
import type { Health } from '../lib/types'
import { AirportCombobox, type ComboHandle } from './AirportCombobox'
import { Dialog } from './Controls'
import { IconAnalysis, IconHelp, IconHub, IconMenu, IconRoute, IconScenario, IconSim, IconSummary, Mark } from './Icons'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: IconSummary, end: true },
  { to: '/app/rute', label: 'Rute', icon: IconRoute },
  { to: '/app/bandara', label: 'Bandara', icon: IconHub },
  { to: '/app/simulasi', label: 'Simulasi', icon: IconSim },
  { to: '/app/analisis', label: 'Analisis', icon: IconAnalysis },
  { to: '/app/skenario', label: 'Skenario', icon: IconScenario },
]

function useHealth() {
  const [h, setH] = useState<Health | null>(null)
  useEffect(() => {
    let alive = true
    const tick = () =>
      fetch('/api/health')
        .then((r) => r.json())
        .then((j) => alive && setH(j))
        .catch(() => alive && setH({ status: 'down', neo4j: false, gds: null, error: { code: 'NETWORK', message: 'Server tidak bisa dihubungi' } }))
    tick()
    const t = window.setInterval(tick, 30000)
    return () => { alive = false; window.clearInterval(t) }
  }, [])
  return h
}

export function Shell() {
  const health = useHealth()
  const [explain, setExplain] = useState(false)
  const [help, setHelp] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const search = useRef<ComboHandle>(null)
  const navigate = useNavigate()
  const loc = useLocation()
  const { toast } = useToast()

  useEffect(() => setMenuOpen(false), [loc.pathname])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) {
        e.preventDefault()
        search.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const ok = health?.status === 'ok'
  const setParam = (path: string, key: string, id: number) => {
    const onPage = loc.pathname === path
    const p = new URLSearchParams(onPage ? loc.search : '')
    if (key === 'closed') {
      const list = (p.get('closed') || '').split(',').filter(Boolean)
      if (!list.includes(String(id)) && list.length < 5) list.push(String(id))
      p.set('closed', list.join(','))
    } else p.set(key, String(id))
    navigate(`${path}?${p.toString()}`)
  }
  const routeTarget = loc.pathname === '/app/simulasi' ? '/app/simulasi' : '/app/rute'

  return (
    <div className="shell">
      <aside className={'sidebar' + (menuOpen ? ' open' : '')} aria-label="Navigasi utama">
        <Link to="/" className="brand"><Mark /><span className="brand-name">Graph the Flight</span></Link>
        <nav className="nav">
          {NAV.map(({ to, label, icon: I, end }) => (
            <NavLink key={to} to={to} end={end}><I />{label}</NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="scope">
            <span className="small">Data rute Juni 2014</span>
            <span className="small muted">Asia Tenggara · 11 negara · <NavLink to="/app/data" className="foot-link">Tentang data</NavLink></span>
          </div>
          <button className="status" onClick={() => !ok && setExplain(true)} aria-live="polite">
            <span className={'dot ' + (health ? (ok ? 'ok' : 'bad') : '')} />
            {!health ? 'Memeriksa data…' : ok ? 'Data siap' : health.neo4j ? 'Sebagian fitur tidak tersedia' : 'Data tidak bisa dimuat'}
          </button>
        </div>
      </aside>

      <header className="topbar">
        <button className="btn icon menu-btn" aria-label="Buka menu" onClick={() => setMenuOpen((o) => !o)}><IconMenu /></button>
        <div className="search">
          <AirportCombobox
            ref={search}
            ariaLabel="Cari bandara"
            placeholder="Cari bandara atau kota"
            clearOnSelect
            onSelect={(h) => navigate(`/app/bandara/${h.airportId}`)}
            renderActions={(h, close) => (
              <>
                <button className="mini-btn" onClick={() => { close(); setParam(routeTarget, 'from', h.airportId) }}>Asal</button>
                <button className="mini-btn" onClick={() => { close(); setParam(routeTarget, 'to', h.airportId) }}>Tujuan</button>
                <button className="mini-btn" onClick={() => { close(); setParam('/app/simulasi', 'closed', h.airportId) }}>Tutup</button>
              </>
            )}
          />
          <kbd className="kbd" aria-hidden>/</kbd>
        </div>
        <div className="topbar-right">
          <button className="link-btn" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }} onClick={() => setHelp(true)}><IconHelp /> Bantuan</button>
        </div>
      </header>

      <main className="sheet" id="main">
        <div className="sheet-inner">
          <Outlet />
        </div>
        <footer className="sheet-foot">
          <span>Graph the Flight · Rute penerbangan Juni 2014, bukan jadwal terkini</span>
          <span>Data rute <a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a> (ODbL) · Peta © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, Esri</span>
        </footer>
      </main>

      {explain && (
        <Dialog title={health?.neo4j ? 'Sebagian fitur belum tersedia' : 'Data tidak bisa dimuat'} onClose={() => setExplain(false)} actions={<button className="btn primary" onClick={() => setExplain(false)}>Tutup</button>}>
          {health?.neo4j ? (
            <p>Peringkat bandara dan analisis kelompok jaringan sedang tidak tersedia. Pencarian rute dan simulasi tetap bisa dipakai.</p>
          ) : (
            <p>Server data sedang tidak bisa dihubungi, jadi peta dan angka belum bisa ditampilkan. Kami memeriksa ulang otomatis setiap 30 detik; Anda tidak perlu memuat ulang halaman.</p>
          )}
        </Dialog>
      )}
      {help && (
        <Dialog title="Cara pakai" onClose={() => setHelp(false)} actions={<button className="btn primary" onClick={() => setHelp(false)}>Mengerti</button>}>
          <ol className="help-list">
            <li>Cari rute: pilih kota asal dan tujuan, lalu bandingkan rute menurut jumlah transit atau jarak.</li>
            <li>Di Dashboard, klik bandara transit mana pun untuk membuka profilnya.</li>
            <li>Tutup satu sampai lima bandara di Simulasi untuk melihat kota yang terputus dan rute penggantinya. Hasilnya bisa disimpan sebagai skenario.</li>
            <li>Di Analisis, lihat usulan rute langsung baru, ketergantungan negara pada satu hub, bandara pengganti bila sebuah bandara ditutup, dan jenis pesawat pada rute jarak jauh.</li>
            <li>Tekan <span className="mono">/</span> untuk mencari bandara dari halaman mana pun.</li>
          </ol>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast.text}
          {toast.link && <Link to={toast.link.to}>{toast.link.label}</Link>}
        </div>
      )}
    </div>
  )
}
