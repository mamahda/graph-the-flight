import { Link, useNavigate } from 'react-router-dom'
import { Bar, Block, BlockError, PageHead, Skel, TableSkeleton } from '../components/Block'
import { KpiStrip } from '../components/Kpi'
import { MapView } from '../components/MapView'
import { RouteSearch } from '../components/RouteSearch'
import { RouteStrip } from '../components/RouteStrip'
import { Term, TIPS } from '../components/Term'
import { api } from '../lib/api'
import { date, num, pct } from '../lib/format'
import { useQuery } from '../lib/state'
import type { Summary as S } from '../lib/types'

export default function Summary() {
  const q = useQuery<S>('summary', () => api<S>('/summary'))
  const navigate = useNavigate()
  const d = q.data
  const items = d?.critical.items ?? []
  const [hub, second] = items
  const ratio = hub && second && second.score ? hub.score / second.score : null

  return (
    <>
      <PageHead
        title="Ringkasan"
        finding={
          d ? (
            <>
              <b>{num(d.airports)}</b> bandara dan <b>{num(d.connections)}</b> koneksi langsung
              {hub ? <>; <span className="mono">{hub.code}</span> adalah titik transit terpenting, perannya <b>{num(ratio, 1)}×</b> bandara kedua.</> : '.'}
            </>
          ) : q.loading ? <Skel w={420} /> : null
        }
        actions={hub && <button className="btn" onClick={() => navigate(`/app/simulasi?closed=${hub.airportId}`)}>Simulasikan penutupan <span className="mono">{hub.code}</span></button>}
      />
      <Block title="Mau terbang ke mana?" className="search-block"><RouteSearch /></Block>
      {q.error && !d ? (
        <Block><BlockError error={q.error} what="Ringkasan" onRetry={q.reload} lastOk={q.at} /></Block>
      ) : (
        <>
          <KpiStrip
            loading={q.loading && !d}
            items={[
              { label: 'Bandara', value: d && num(d.airports) },
              { label: 'Koneksi langsung', value: d && num(d.connections) },
              { label: 'Maskapai tercatat', value: d && num(d.airlines) },
              { label: <Term tip={TIPS.groups}>Kelompok jaringan</Term>, value: d?.components != null ? num(d.components) : undefined, sub: d && !d.gds ? 'Butuh GDS' : undefined },
              { label: <Term tip={TIPS.single}>Rute satu maskapai</Term>, value: d && num(d.singleAirline), sub: d && pct((100 * d.singleAirline) / d.connections) + ' dari koneksi langsung' },
            ]}
          />
          <div className="grid-2-1">
            <Block title="Peta jaringan" flush className="map-col">
              <MapView fit={hub ? undefined : undefined} marked={items.map((i) => i.airportId)} />
            </Block>
            <Block title="Bandara transit terpenting" actions={<Link to="/app/kritis" className="small">Lihat semua</Link>} flush>
              {q.loading && !d ? <TableSkeleton rows={5} cols={3} /> : !d?.gds ? (
                <p className="block-note">Ranking butuh plugin Graph Data Science. Pasang dari tab Plugins di Neo4j Desktop, lalu muat ulang.</p>
              ) : (
                <table className="data">
                  <thead><tr><th>#</th><th>Bandara</th><th className="num"><Term tip={TIPS.transit}>Skor transit</Term></th></tr></thead>
                  <tbody>
                    {items.map((c, i) => (
                      <tr key={c.airportId} className="clickable" tabIndex={0} onClick={() => navigate(`/app/bandara/${c.airportId}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/bandara/${c.airportId}`)}>
                        <td className="muted">{c.rank}</td>
                        <td><span className="mono">{c.code}</span> <span className="muted small">{c.city}</span></td>
                        <td className="num" style={{ width: 120 }}>{num(c.score)}<Bar value={c.normalized} top={i === 0} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Block>
          </div>
          <div className="grid-half">
            <Block title="Rute yang hanya dilayani satu maskapai" actions={<Link to="/app/ketergantungan" className="small">Lihat semua</Link>} flush>
              {q.loading && !d ? <TableSkeleton rows={5} cols={2} /> : (
                <div className="strips">
                  {d?.fragileRoutes.map((r) => (
                    <RouteStrip key={r.airports.map((a) => a.airportId).join('-')} route={r} showAirlines={false} rightNote={`hanya ${r.airline.code || r.airline.name || '1 maskapai'}`} />
                  ))}
                </div>
              )}
            </Block>
            <Block title="Skenario terakhir" actions={<Link to="/app/skenario" className="small">Lihat semua</Link>} flush>
              {q.loading && !d ? <TableSkeleton rows={3} cols={3} /> : d && d.scenarios.length === 0 ? (
                <p className="block-note">Belum ada skenario tersimpan. Jalankan simulasi lalu pilih Simpan.</p>
              ) : (
                <table className="data">
                  <thead><tr><th>Skenario</th><th>Ditutup</th><th className="num"><Term tip={TIPS.loss}>Konektivitas hilang</Term></th></tr></thead>
                  <tbody>
                    {d?.scenarios.map((s) => (
                      <tr key={s.scenarioId} className="clickable" onClick={() => navigate(scenarioUrl(s))}>
                        <td>{s.name}<span className="sub">{date(s.createdAt)}</span></td>
                        <td>{s.closed.map((c) => <span key={c.airportId} className="chip static mono" style={{ marginRight: 4 }}>{c.code}</span>)}</td>
                        <td className="num neg">{pct(s.lossPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Block>
          </div>
        </>
      )}
    </>
  )
}

export function scenarioUrl(s: { closed: { airportId: number }[]; fromId: number | null; toId: number | null }) {
  const p = new URLSearchParams()
  p.set('closed', s.closed.map((c) => c.airportId).join(','))
  if (s.fromId != null && s.toId != null) { p.set('from', String(s.fromId)); p.set('to', String(s.toId)) }
  p.set('run', '1')
  return `/app/simulasi?${p.toString()}`
}
