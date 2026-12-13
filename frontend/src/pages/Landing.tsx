import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Mark } from '../components/Icons'
import { RouteSearch } from '../components/RouteSearch'
import { MapView } from '../components/MapView'
import { api, post } from '../lib/api'
import { num, pct } from '../lib/format'
import { useNetwork, useQuery } from '../lib/state'
import type { SimulationResult, Summary } from '../lib/types'

// Foto berlisensi terbuka dari Wikimedia Commons; kreditnya wajib tampil (lihat footer).
const PHOTO_CREDITS = [
  { title: 'Soekarno-Hatta Airport aerial view', by: 'Gunawan Kartapranata', license: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/w/index.php?curid=44842703' },
  { title: 'Changi Airport Terminal 3', by: 'RoB', license: 'CC BY-SA 3.0', page: 'https://commons.wikimedia.org/w/index.php?curid=7850309' },
  { title: 'Suvarnabhumi Airport, Hall, Bangkok', by: 'Vyacheslav Argenberg', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/w/index.php?curid=100019848' },
  { title: 'Planes at Ngurah Rai Airport, Bali', by: 'BxHxTxCx', license: 'CC BY-SA 2.0', page: 'https://commons.wikimedia.org/w/index.php?curid=51711122' },
]

const PHOTOS = [
  { img: 'soekarno-hatta-airport-aerial-view.jpg', alt: 'Bandara Soekarno-Hatta, Jakarta, dilihat dari udara', caption: 'Soekarno-Hatta, Jakarta' },
  { img: 'changi-airport-terminal-3.jpg', alt: 'Aula Terminal 3 Bandara Changi, Singapura', caption: 'Changi, Singapura' },
  { img: 'suvarnabhumi-airport-hall-bangkok-thailand.jpg', alt: 'Aula keberangkatan Bandara Suvarnabhumi, Bangkok', caption: 'Suvarnabhumi, Bangkok' },
]

export default function Landing() {
  const summary = useQuery<Summary>('summary', () => api<Summary>('/summary'))
  const d = summary.data
  const hub = d?.critical.items[0]
  const { net } = useNetwork()
  const allIds = useMemo(() => net?.airports.map((a) => a.airportId), [net])
  const [sim, setSim] = useState<SimulationResult | null>(null)

  useEffect(() => {
    if (!hub) return
    let alive = true
    post<SimulationResult>('/simulate', { closed: [hub.airportId] }).then((r) => alive && setSim(r)).catch(() => {})
    return () => { alive = false }
  }, [hub])

  // Isi "struk" jaringan; nilai kosong tampil sebagai elipsis sampai data tiba.
  const slip: [string, string][] = [
    ['Bandara', d ? num(d.airports) : '…'],
    ['Rute langsung', d ? num(d.connections) : '…'],
    ['Maskapai', d ? num(d.airlines) : '…'],
    ['Negara', '11'],
    ['Rute dengan satu maskapai', d ? num(d.singleAirline) : '…'],
    ['Periode data', 'Juni 2014'],
  ]

  return (
    <div className="landing">
      <header className="l-nav">
        <Link to="/" className="brand"><Mark /><span className="brand-name">Graph the Flight</span></Link>
        <nav aria-label="Bagian halaman">
          <a href="#jaringan">Jaringan</a>
          <a href="#fitur">Fitur</a>
          <a href="#cara">Cara pakai</a>
          <a href="#data">Tentang data</a>
        </nav>
        <Link to="/app" className="btn primary">Buka aplikasi</Link>
      </header>

      <main>
        {/* Hero: foto satu layar penuh, judul dan boarding pass pencari rute di sisi kanan */}
        <section className="l-hero">
          <img className="l-hero-bg" src="/images/pesawat-landasan.jpg" width="2000" height="1206" alt="" fetchPriority="high" />
          <div className="l-hero-inner">
            <h1>Graph the Flight</h1>
            <p className="l-hero-sub">
              Cari rute penerbangan di Asia Tenggara dan lihat ke mana Anda masih bisa terbang ketika satu bandara tutup.
            </p>
            <div className="l-ticket">
              <div className="l-ticket-head">
                <span>Mau terbang ke mana?</span>
                <Mark />
              </div>
              <RouteSearch />
            </div>
          </div>
        </section>

        {/* Jaringan: peta separuh kiri, struk data dan titik transit terpenting di kanan */}
        <section className="l-net" id="jaringan">
          <div className="l-net-map" data-ui>
            <MapView height="tall" fit={allIds} marked={d?.critical.items.slice(0, 5).map((i) => i.airportId) ?? []} label="Peta semua rute langsung di Asia Tenggara" />
          </div>
          <div className="l-net-text">
            <h2>Jaringan dalam angka</h2>
            <ul className="l-slip" aria-label="Ringkasan data jaringan">
              {slip.map(([k, v]) => <li key={k}><span>{k}</span><i aria-hidden /><b>{v}</b></li>)}
            </ul>
            {hub && (
              <div className="l-hub">
                <h3>Titik transit terpenting: {hub.code}</h3>
                <p>
                  {hub.city} menjadi tempat transit paling sering di kawasan ini.{' '}
                  {sim ? (
                    <>
                      Jika bandara ini tutup, <b className="neg">{pct(sim.reachability.lossPct)}</b> pasangan kota tidak lagi bisa saling dijangkau, dan{' '}
                      <b>{num(sim.isolated.length)}</b> bandara kehilangan semua penerbangannya.
                    </>
                  ) : 'Menghitung dampak penutupannya…'}
                </p>
                <div className="l-actions">
                  <Link className="btn primary" to={`/app/simulasi?closed=${hub.airportId}&run=1`}>Lihat simulasinya</Link>
                  <Link className="btn" to={`/app/bandara/${hub.airportId}`}>Profil bandara {hub.code}</Link>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Fitur: dicetak seperti daftar menu, berdampingan dengan foto bandara */}
        <section className="l-menu-sec" id="fitur">
          <div className="l-wrap l-menu-grid">
            <div className="l-menu">
              <h2>Yang bisa Anda lakukan</h2>
              <ul>
                <li>
                  <Link to="/app/rute"><span>Cari rute transit</span><i aria-hidden /><b>{d ? num(d.connections) : '1.123'} rute</b></Link>
                  <p>Rute dengan transit paling sedikit atau jarak terpendek, beserta maskapai di tiap penerbangan.</p>
                </li>
                <li>
                  <Link to="/app/bandara"><span>Kenali bandara penting</span><i aria-hidden /><b>{d ? num(d.airports) : '212'} bandara</b></Link>
                  <p>Bandara mana yang paling sering jadi tempat transit, dan seberapa besar perannya.</p>
                </li>
                <li>
                  <Link to="/app/simulasi"><span>Simulasikan bandara tutup</span><i aria-hidden /><b>maks. 5 bandara</b></Link>
                  <p>Misalnya karena cuaca atau erupsi: lihat kota yang terputus dan rute penggantinya.</p>
                </li>
              </ul>
            </div>
            <div className="l-plates">
              {PHOTOS.map((p) => (
                <figure key={p.img}>
                  <img src={`/images/${p.img}`} alt={p.alt} width="1200" height="800" loading="lazy" decoding="async" />
                  <figcaption>{p.caption}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* Cara pakai: tiga sobekan tiket */}
        <section className="l-wrap l-steps-sec" id="cara">
          <h2>Cara pakai</h2>
          <ol className="l-stubs">
            <li><b>Pilih bandara</b>Ketik nama kota atau kode tiga huruf, misalnya "Bali" atau DPS.</li>
            <li><b>Bandingkan rute</b>Urutkan menurut jumlah transit atau jarak, lalu lihat jalurnya di peta.</li>
            <li><b>Uji gangguan</b>Tutup bandara transit dengan satu klik dan lihat rute pengganti beserta tambahan jaraknya.</li>
          </ol>
        </section>

        {/* Tentang data: lembar di atas foto Ngurah Rai, dengan sobekan berisi tautan rincian */}
        <section className="l-data-sec" id="data">
          <img className="l-data-bg" src="/images/planes-at-ngurah-rai-airport-bali-indonesia.jpg" alt="" width="1200" height="700" loading="lazy" decoding="async" />
          <div className="l-sheet">
            <h2>Tentang data</h2>
            <p>
              Rute berasal dari <a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a>, basis data penerbangan yang terbuka untuk umum.
              Data ini menggambarkan jaringan penerbangan pada saat itu, bukan jadwal hari ini: gunakan untuk memahami pola jaringan, bukan untuk memesan tiket.
            </p>
            <dl className="l-data-facts">
              <dt>Periode</dt><dd>Rute yang tercatat pada Juni 2014</dd>
              <dt>Cakupan</dt><dd>{d ? num(d.airports) : '212'} bandara, {d ? num(d.connections) : '1.123'} rute langsung, dan {d ? num(d.airlines) : '73'} maskapai di 11 negara Asia Tenggara</dd>
              <dt>Tidak termasuk</dt><dd>Jadwal, harga tiket, frekuensi penerbangan, dan ketersediaan kursi</dd>
              <dt>Jarak</dt><dd>Garis lurus di permukaan bumi antara dua bandara, bukan jalur terbang sebenarnya</dd>
              <dt>Lisensi</dt><dd>Open Database License (ODbL)</dd>
            </dl>
            <div className="l-sheet-stub">
              <Link to="/app/data">Rincian data dan cara angka dihitung →</Link>
            </div>
          </div>
        </section>

        {/* Ajakan: kartu balasan di atas bidang biru */}
        <section className="l-reply">
          <p className="l-reply-note">Tanpa daftar akun. Buka aplikasinya dan mulai dari kota tempat Anda berada sekarang.</p>
          <div className="l-reply-card">
            <h2>Mulai dari kota Anda</h2>
            <p>Cari rute, kenali bandara penting, dan uji apa yang terjadi saat satu bandara tutup.</p>
            <Link to="/app" className="btn primary">Buka aplikasi</Link>
          </div>
        </section>
      </main>

      <footer className="l-foot">
        <div className="l-wrap">
          <p className="l-foot-name"><Mark /> Graph the Flight</p>
          <div className="l-foot-cols">
            <nav aria-label="Tautan footer">
              <Link to="/app">Dashboard</Link>
              <Link to="/app/rute">Rute</Link>
              <Link to="/app/bandara">Bandara</Link>
              <Link to="/app/simulasi">Simulasi</Link>
              <Link to="/app/data">Tentang data</Link>
            </nav>
            <div className="l-foot-credits">
              <p>
                Data rute <a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a> (ODbL), Juni 2014 ·
                Peta © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, Esri
              </p>
              <p>
                Foto via Wikimedia Commons:{' '}
                {PHOTO_CREDITS.map((c, i) => (
                  <span key={c.page}>{i > 0 && ' · '}<a href={c.page} target="_blank" rel="noreferrer">{c.title}</a>, {c.by} ({c.license})</span>
                ))}
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
