import { Block, BlockError, PageHead, TableSkeleton } from '../components/Block'
import { api } from '../lib/api'
import { num } from '../lib/format'
import { useNetwork, useQuery } from '../lib/state'
import type { Stats } from '../lib/types'

// Nama yang dimengerti pengguna untuk isi database; label lain (hierarki internal) tidak ditampilkan.
const CONTENTS: [kind: 'label' | 'rel', key: string, name: string][] = [
  ['label', 'Airport', 'Bandara'],
  ['label', 'City', 'Kota'],
  ['label', 'Country', 'Negara'],
  ['label', 'Airline', 'Maskapai'],
  ['label', 'AircraftType', 'Jenis pesawat'],
  ['rel', 'FLIES_TO', 'Koneksi langsung antar bandara'],
  ['label', 'RouteRecord', 'Rute per maskapai'],
  ['label', 'DisruptionScenario', 'Skenario tersimpan'],
]

const COUNTRY_ID: Record<string, string> = {
  Brunei: 'Brunei', Cambodia: 'Kamboja', Indonesia: 'Indonesia', Laos: 'Laos', Malaysia: 'Malaysia', Myanmar: 'Myanmar',
  Philippines: 'Filipina', Singapore: 'Singapura', Thailand: 'Thailand', 'Timor-Leste': 'Timor-Leste', Vietnam: 'Vietnam',
}

export default function DataPage() {
  const q = useQuery<Stats>('stats', () => api<Stats>('/stats'))
  const s = q.data
  const count = (kind: 'label' | 'rel', key: string) =>
    kind === 'label' ? s?.labels.find((l) => l.label === key)?.count : s?.relationships.find((r) => r.type === key)?.count
  const rows = CONTENTS.map(([kind, key, name]) => ({ name, value: count(kind, key) })).filter((r) => r.value != null)

  // Sebaran per negara: bandara dan rute langsung yang berangkat dari negara itu.
  const { net, byId, error: netError, reload: netReload } = useNetwork()
  const byCountry = new Map<string, { airports: number; routes: number }>()
  for (const a of net?.airports ?? []) {
    const c = byCountry.get(a.country ?? '–') ?? { airports: 0, routes: 0 }
    c.airports++; byCountry.set(a.country ?? '–', c)
  }
  for (const e of net?.edges ?? []) {
    const c = byCountry.get(byId.get(e.source)?.country ?? '–'); if (c) c.routes++
  }
  const countries = [...byCountry].sort((a, b) => b[1].routes - a[1].routes)

  return (
    <>
      <PageHead
        title="Tentang data"
        finding="Graph the Flight memakai rekaman rute penerbangan Juni 2014 untuk 11 negara Asia Tenggara. Data ini cocok untuk memahami pola jaringan, bukan untuk memesan tiket."
      />
      <div className="grid-half top">
        <div className="stack">
          <Block title="Isi data" flush>
            {q.error ? <BlockError error={q.error} what="Ringkasan isi data" onRetry={q.reload} lastOk={q.at} />
              : !s ? <TableSkeleton rows={7} cols={2} />
              : (
                <table className="data">
                  <thead><tr><th>Jenis</th><th className="num">Jumlah</th></tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}</td><td className="num">{num(r.value)}</td></tr>)}</tbody>
                </table>
              )}
          </Block>
          <Block title="Cara angka dihitung">
            <dl className="kv">
              <dt>Jarak</dt><dd>Garis lurus di permukaan bumi antara dua bandara, bukan jalur terbang sebenarnya.</dd>
              <dt>Skor transit</dt><dd>Seberapa sering sebuah bandara berada di rute terpendek antara bandara-bandara lain. Makin tinggi, makin penting perannya sebagai tempat transit.</dd>
              <dt>Konektivitas hilang</dt><dd>Persentase pasangan bandara yang tadinya bisa saling dicapai, langsung atau lewat transit, tetapi terputus setelah bandara tertentu ditutup.</dd>
              <dt>Rute satu maskapai</dt><dd>Koneksi langsung yang hanya tercatat dilayani satu maskapai.</dd>
            </dl>
          </Block>
        </div>
        <div className="stack">
          <Block title="Sebaran per negara" flush>
            {netError ? <BlockError error={netError} what="Sebaran per negara" onRetry={netReload} />
              : !net ? <TableSkeleton rows={11} cols={3} />
              : (
                <table className="data">
                  <thead><tr><th>Negara</th><th className="num">Bandara</th><th className="num">Rute langsung keluar</th></tr></thead>
                  <tbody>{countries.map(([c, v]) => <tr key={c}><td>{COUNTRY_ID[c] ?? c}</td><td className="num">{num(v.airports)}</td><td className="num">{num(v.routes)}</td></tr>)}</tbody>
                </table>
              )}
          </Block>
          <Block title="Sumber dan batasan">
            <dl className="kv">
              <dt>Sumber</dt><dd><a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a>, basis data bandara, maskapai, dan rute yang terbuka untuk umum</dd>
              <dt>Lisensi</dt><dd>Open Database License (ODbL)</dd>
              <dt>Periode</dt><dd>Rute yang tercatat pada Juni 2014</dd>
              <dt>Cakupan</dt><dd>Brunei, Filipina, Indonesia, Kamboja, Laos, Malaysia, Myanmar, Singapura, Thailand, Timor-Leste, dan Vietnam</dd>
              <dt>Batasan</dt><dd>Tidak ada jadwal, harga, frekuensi, atau kapasitas kursi. Rute yang dibuka atau ditutup setelah 2014 tidak tercermin.</dd>
            </dl>
          </Block>
        </div>
      </div>
    </>
  )
}
