import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Mark } from '../components/Icons'
import { RouteSearch } from '../components/RouteSearch'
import { MapView } from '../components/MapView'
import { api, post } from '../lib/api'
import { num, pct } from '../lib/format'
import { useQuery } from '../lib/state'
import type { SimulationResult, Summary } from '../lib/types'

// Foto berlisensi terbuka dari Wikimedia Commons; kreditnya wajib tampil (lihat PHOTO_CREDITS).
const PHOTO_CREDITS = [
  { title: 'Soekarno-Hatta Airport aerial view', by: 'Gunawan Kartapranata', license: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/w/index.php?curid=44842703' },
  { title: 'Changi Airport Terminal 3', by: 'RoB', license: 'CC BY-SA 3.0', page: 'https://commons.wikimedia.org/w/index.php?curid=7850309' },
  { title: 'Suvarnabhumi Airport, Hall, Bangkok', by: 'Vyacheslav Argenberg', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/w/index.php?curid=100019848' },
  { title: 'Planes at Ngurah Rai Airport, Bali', by: 'BxHxTxCx', license: 'CC BY-SA 2.0', page: 'https://commons.wikimedia.org/w/index.php?curid=51711122' },
]

const FEATURES = [
  {
    title: 'Cari rute transit',
    text: 'Pilih kota asal dan tujuan. Kami tunjukkan rute dengan transit paling sedikit atau jarak terpendek, beserta maskapai di tiap segmen.',
    img: 'soekarno-hatta-airport-aerial-view.jpg',
    alt: 'Bandara Soekarno-Hatta, Jakarta, dilihat dari udara',
    to: '/app/rute',
    cta: 'Cari rute',
  },
  {
    title: 'Kenali bandara penting',
    text: 'Bandara mana yang paling sering jadi tempat transit di kawasan ini? Lihat peringkatnya dan seberapa besar perannya.',
    img: 'changi-airport-terminal-3.jpg',
    alt: 'Aula Terminal 3 Bandara Changi, Singapura',
    to: '/app/bandara?view=kritis',
    cta: 'Lihat peringkat',
  },
  {
    title: 'Simulasikan bandara tutup',
    text: 'Tutup satu sampai lima bandara, misalnya karena cuaca atau erupsi, lalu lihat kota mana yang terputus dan rute penggantinya.',
    img: 'suvarnabhumi-airport-hall-bangkok-thailand.jpg',
    alt: 'Aula keberangkatan Bandara Suvarnabhumi, Bangkok',
    to: '/app/simulasi',
    cta: 'Coba simulasi',
  },
]

export default function Landing() {
  const summary = useQuery<Summary>('summary', () => api<Summary>('/summary'))
  const d = summary.data
  const hub = d?.critical.items[0]
  const [sim, setSim] = useState<SimulationResult | null>(null)

  useEffect(() => {
    document.title = 'Graph the Flight: rute penerbangan Asia Tenggara'
    return () => { document.title = 'Graph the Flight' }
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
        <Link to="/" className="brand"><Mark /><span className="brand-name">Graph the Flight</span></Link>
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
            <h1>Peta rute udara Asia Tenggara</h1>
            <p className="l-lead">
              Kalau satu bandara tutup, ke mana Anda masih bisa terbang? Graph the Flight memetakan {d ? num(d.connections) : '1.123'} rute langsung
              antara {d ? num(d.airports) : '212'} bandara di 11 negara, lengkap dengan rute transit dan dampak setiap penutupan.
            </p>

            <RouteSearch />
          </div>
          <figure className="l-hero-photo">
            <img src="/images/pesawat-landasan.jpg" width="2000" height="1206" alt="Jet bermesin ganda bersiap di landasan dengan pegunungan di belakangnya" fetchPriority="high" />
          </figure>
        </section>

        <section className="l-stats" aria-label="Angka utama">
          <div><b>{d ? num(d.airports) : '…'}</b><span>bandara</span></div>
          <div><b>{d ? num(d.connections) : '…'}</b><span>rute langsung</span></div>
          <div><b>{d ? num(d.airlines) : '…'}</b><span>maskapai</span></div>
          <div><b>11</b><span>negara</span></div>
        </section>

        {hub && (
          <section className="l-finding">
            <div className="l-finding-map" data-ui>
              <MapView height={440} marked={d?.critical.items.slice(0, 5).map((i) => i.airportId) ?? []} label="Peta semua rute langsung di Asia Tenggara" />
            </div>
            <div className="l-finding-text">
            <h2>Titik transit terpenting: {hub.code}</h2>
            <p className="l-lead">
              {hub.city} menjadi tempat transit paling sering di kawasan ini.{' '}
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
            </div>
          </section>
        )}

        <section className="l-section" id="fitur">
          <h2>Yang bisa Anda lakukan</h2>
          <ul className="l-features">
            {FEATURES.map(({ title, text, to, cta, img, alt }) => (
              <li key={to}>
                <Link to={to} className="l-feature">
                  <img src={`/images/${img}`} alt={alt} width="1200" height="800" loading="lazy" decoding="async" />
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <span className="l-feature-cta">{cta} →</span>
                </Link>
              </li>
            ))}
          </ul>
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
          <div>
            <h2>Tentang data</h2>
            <img className="l-data-photo" src="/images/planes-at-ngurah-rai-airport-bali-indonesia.jpg" alt="Pesawat beberapa maskapai parkir di Bandara Ngurah Rai, Bali" width="1200" height="700" loading="lazy" decoding="async" />
          </div>
          <div>
            <p>
              Rute berasal dari <a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a>, basis data penerbangan yang terbuka untuk umum.
              Data ini menggambarkan jaringan penerbangan pada saat itu, bukan jadwal hari ini, jadi gunakan untuk memahami pola jaringan, bukan untuk memesan tiket.
            </p>
            <dl className="l-data-facts">
              <dt>Periode</dt><dd>Rute yang tercatat pada Juni 2014</dd>
              <dt>Cakupan</dt><dd>{d ? num(d.airports) : '212'} bandara, {d ? num(d.connections) : '1.123'} rute langsung, dan {d ? num(d.airlines) : '73'} maskapai di 11 negara Asia Tenggara</dd>
              <dt>Tidak termasuk</dt><dd>Jadwal, harga tiket, frekuensi penerbangan, dan ketersediaan kursi</dd>
              <dt>Jarak</dt><dd>Garis lurus di permukaan bumi antara dua bandara, bukan jalur terbang sebenarnya</dd>
              <dt>Lisensi</dt><dd>Open Database License (ODbL)</dd>
            </dl>
            <p className="small"><Link to="/app/data">Rincian data dan cara angka dihitung →</Link></p>
          </div>
        </section>

        <section className="l-cta">
          <div>
            <h2>Mulai dari kota Anda</h2>
            <p>Gratis, tanpa daftar akun.</p>
          </div>
          <Link to="/app" className="btn primary">Buka aplikasi</Link>
        </section>
      </main>

      <footer className="l-foot">
        <p className="l-foot-name"><Mark /> Graph the Flight</p>
        <p className="small muted">
          Data rute <a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a> (ODbL), Juni 2014 ·
          Peta © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, Esri
        </p>
        <p className="small muted l-credits">
          Foto via Wikimedia Commons:{' '}
          {PHOTO_CREDITS.map((c, i) => (
            <span key={c.page}>{i > 0 && ' · '}<a href={c.page} target="_blank" rel="noreferrer">{c.title}</a>, {c.by} ({c.license})</span>
          ))}
        </p>
      </footer>
    </div>
  )
}
