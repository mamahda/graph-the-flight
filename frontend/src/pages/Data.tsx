import { Block, BlockError, PageHead, TableSkeleton } from '../components/Block'
import { api } from '../lib/api'
import { num } from '../lib/format'
import { useQuery } from '../lib/state'
import type { Stats } from '../lib/types'

const MAIN = ['Airport', 'City', 'Country', 'Region', 'Airline', 'AircraftType', 'RouteRecord', 'DisruptionScenario']

export default function DataPage() {
  const q = useQuery<Stats>('stats', () => api<Stats>('/stats'))
  const s = q.data
  return (
    <>
      <PageHead title="Tentang data" finding={s ? <><b>{num(s.totalNodes)}</b> node, <b>{num(s.totalRelationships)}</b> relasi, <b>{s.labels.length}</b> label, dan <b>{s.propertyKeys.length}</b> property key di database Neo4j.</> : 'Data apa yang dipakai aplikasi ini, dan apa batasannya?'} />
      {q.error ? <Block><BlockError error={q.error} what="Statistik database" onRetry={q.reload} lastOk={q.at} /></Block> : (
        <>
          <div className="grid-half">
            <Block title="Jumlah node per label" flush>
              {!s ? <TableSkeleton rows={8} cols={2} /> : (
                <table className="data">
                  <thead><tr><th>Label</th><th>Jenis</th><th className="num">Node</th></tr></thead>
                  <tbody>{s.labels.map((l) => <tr key={l.label}><td className="mono">{l.label}</td><td className="small muted">{MAIN.includes(l.label) ? 'utama' : 'hierarki'}</td><td className="num">{num(l.count)}</td></tr>)}</tbody>
                </table>
              )}
            </Block>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <Block title="Jumlah relasi per tipe" flush>
                {!s ? <TableSkeleton rows={8} cols={2} /> : (
                  <table className="data">
                    <thead><tr><th>Tipe</th><th className="num">Relasi</th></tr></thead>
                    <tbody>{s.relationships.map((r) => <tr key={r.type}><td className="mono">{r.type}</td><td className="num">{num(r.count)}</td></tr>)}</tbody>
                  </table>
                )}
              </Block>
              <Block title="Property key">
                {s ? <p className="mono small" style={{ lineHeight: '22px' }}>{s.propertyKeys.join(', ')}</p> : <TableSkeleton rows={2} cols={1} />}
              </Block>
            </div>
          </div>
          <Block title="Sumber dan batasan">
            <dl className="kv">
              <dt>Sumber</dt><dd><a href="https://openflights.org/data.html" target="_blank" rel="noreferrer">OpenFlights</a>: airports.dat, airlines.dat, routes.dat, planes.dat, countries.dat</dd>
              <dt>Lisensi</dt><dd>Open Database License (ODbL)</dd>
              <dt>Snapshot</dt><dd>Rute Juni 2014; dump Neo4j graphtheflight-2026-12-13</dd>
              <dt>Cakupan</dt><dd>Asia Tenggara, 11 negara</dd>
              <dt>Batasan</dt><dd>Data historis. Bukan jadwal, harga, frekuensi, atau kapasitas. distanceKm adalah jarak great-circle Haversine; airlineCount adalah jumlah maskapai tercatat.</dd>
            </dl>
          </Block>
        </>
      )}
    </>
  )
}
