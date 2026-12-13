import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconDep, IconHub, IconRoute, IconSim, Mark } from '../components/Icons'
import { RouteSearch } from '../components/RouteSearch'
import { MapView } from '../components/MapView'
import { api, post } from '../lib/api'
import { num, pct } from '../lib/format'
import { useQuery } from '../lib/state'
import type { SimulationResult, Summary } from '../lib/types'

const FEATURES = [
  {
    icon: IconRoute,
    title: 'Cari rute transit',
    text: 'Pilih kota asal dan tujuan. Kami tunjukkan rute dengan transit paling sedikit atau jarak terpendek, beserta maskapai di tiap segmen.',
    to: '/app/rute',
    cta: 'Cari rute',
  },
  {
    icon: IconHub,
    title: 'Kenali bandara penting',
    text: 'Bandara mana yang paling sering jadi tempat transit di kawasan ini? Lihat peringkatnya dan seberapa besar perannya.',
    to: '/app/kritis',
    cta: 'Lihat peringkat',
  },
  {
    icon: IconSim,
    title: 'Simulasikan bandara tutup',
    text: 'Tutup satu sampai lima bandara, misalnya karena cuaca atau erupsi, lalu lihat kota mana yang terputus dan rute penggantinya.',
    to: '/app/simulasi',
    cta: 'Coba simulasi',
  },
  {
    icon: IconDep,
    title: 'Rute yang bergantung satu maskapai',
    text: 'Temukan rute langsung yang hanya dilayani satu maskapai: rute ini paling mudah hilang bila maskapainya berhenti terbang.',
    to: '/app/ketergantungan',
    cta: 'Lihat daftarnya',
  },
]

export default function Landing() {
  const summary = useQuery<Summary>('summary', () => api<Summary>('/summary'))
  const d = summary.data
  const hub = d?.critical.items[0]
  const [sim, setSim] = useState<SimulationResult | null>(null)

  useEffect(() => {
    document.title = 'AirRoute Resilience: rute penerbangan Asia Tenggara'
    return () => { document.title = 'AirRoute Resilience' }
  }, [])

  useEffect(() => {
    if (!hub) return
    let alive = true
    post<SimulationResult>('/simulate', { closed: [hub.airportId] }).then((r) => alive && setSim(r)).catch(() => {})
    return () => { alive = false }
  }, [hub])


  return (
    <div className="landing">
      <header className="l-nav">
        <Link to="/" className="brand"><Mark /><span className="brand-name">AirRoute Resilience</span></Link>
        <nav aria-label="Bagian halaman">
          <a href="#fitur">Fitur</a>
          <a href="#cara">Cara pakai</a>
          <a href="#data">Tentang data</a>
        </nav>
        <Link to="/app" className="btn primary">Buka aplikasi</Link>
      </header>

      <main>
        <section className="l-hero">
          <div className="l-hero-text">
            <p className="l-eyebrow">Jaringan penerbangan Asia Tenggara</p>
            <h1>Kalau satu bandara tutup, ke mana Anda masih bisa terbang?</h1>
            <p className="l-lead">
              AirRoute Resilience memetakan {d ? num(d.connections) : '1.123'} rute langsung antara {d ? num(d.airports) : '212'} bandara di 11 negara.
              Cari rute transit, kenali bandara yang paling penting, dan lihat apa yang terjadi saat sebuah bandara berhenti beroperasi.
            </p>

            <RouteSearch />
          </div>
          <div className="l-hero-map">
            <MapView height={440} marked={d?.critical.items.slice(0, 5).map((i) => i.airportId) ?? []} label="Peta semua rute langsung di Asia Tenggara" />
          </div>
        </section>

        <section className="l-stats" aria-label="Angka utama">
          <div><b>{d ? num(d.airports) : '…'}</b><span>bandara</span></div>
          <div><b>{d ? num(d.connections) : '…'}</b><span>rute langsung</span></div>
          <div><b>{d ? num(d.airlines) : '…'}</b><span>maskapai</span></div>
          <div><b>11</b><span>negara</span></div>
        </section>

        {hub && (
          <section className="l-finding">
            <p className="l-eyebrow">Temuan dari data</p>
            <h2>
              {hub.city} (<span className="mono">{hub.code}</span>) adalah titik transit terpenting di kawasan ini.
            </h2>
            <p className="l-lead">
              {sim ? (
                <>
                  Jika bandara ini tutup, <b className="neg">{pct(sim.reachability.lossPct)}</b> pasangan kota tidak lagi bisa saling dijangkau, dan{' '}
                  <b>{num(sim.isolated.length)}</b> bandara kehilangan semua penerbangannya.
                </>
              ) : 'Menghitung dampak penutupannya…'}{' '}
              {d && <>Selain itu, {pct((100 * d.singleAirline) / d.connections)} rute langsung hanya dilayani satu maskapai.</>}
            </p>
            <div className="l-actions">
              <Link className="btn primary" to={`/app/simulasi?closed=${hub.airportId}&run=1`}>Lihat simulasinya</Link>
              <Link className="btn" to={`/app/bandara/${hub.airportId}`}>Profil bandara {hub.code}</Link>
            </div>
          </section>
        )}

        <section className="l-section" id="fitur">
          <h2>Yang bisa Anda lakukan</h2>
          <div className="l-cards">
            {FEATURES.map(({ icon: I, title, text, to, cta }) => (
              <Link key={to} to={to} className="l-card">
                <span className="l-card-icon"><I /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                <span className="l-card-cta">{cta} →</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="l-section" id="cara">
          <h2>Cara pakai</h2>
          <ol className="l-steps">
            <li><b>Pilih bandara.</b> Ketik nama kota atau kode tiga huruf, misalnya "Bali" atau DPS.</li>
            <li><b>Bandingkan rute.</b> Urutkan menurut jumlah transit atau jarak, lalu lihat jalurnya di peta.</li>
            <li><b>Uji gangguan.</b> Tutup bandara transit dengan satu klik dan lihat rute pengganti beserta tambahan jaraknya.</li>
          </ol>
        </section>

        <section className="l-section l-data" id="data">
          <h2>Tentang data</h2>
          <p>
            Rute berasal dari <a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a> (lisensi ODbL), rekaman Juni 2014.
            Data ini menggambarkan jaringan penerbangan saat itu, bukan jadwal hari ini: tidak ada jam terbang, harga, atau ketersediaan kursi.
            Gunakan untuk memahami pola jaringan, bukan untuk memesan tiket.
          </p>
          <p className="small muted">Jarak dihitung sebagai garis lurus di permukaan bumi antara dua bandara. Peta: © OpenStreetMap, basemap Esri.</p>
        </section>

        <section className="l-cta">
          <h2>Mulai jelajahi jaringannya</h2>
          <Link to="/app" className="btn primary">Buka aplikasi</Link>
        </section>
      </main>

      <footer className="l-foot small muted">AirRoute Resilience · Data rute OpenFlights (ODbL), Juni 2014</footer>
    </div>
  )
}
