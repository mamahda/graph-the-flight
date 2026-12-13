import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Block, BlockError, PageHead, Skel, TableSkeleton } from '../components/Block'
import { KpiStrip } from '../components/Kpi'
import { Term, TIPS } from '../components/Term'
import { MapView } from '../components/MapView'
import { api } from '../lib/api'
import { km, num, pct } from '../lib/format'
import { useNetwork, useQuery } from '../lib/state'
import type { AirportDetail, NetEdge } from '../lib/types'

type Tab = 'koneksi' | 'maskapai' | 'dampak'

export default function AirportPage() {
  const { airportId } = useParams()
  const id = Number(airportId)
  const navigate = useNavigate()
  const { net } = useNetwork()
  const q = useQuery<AirportDetail>(Number.isFinite(id) ? `airport:${id}` : null, () => api(`/airports/${id}`))
  const [tab, setTab] = useState<Tab>('koneksi')
  const d = q.data
  const a = d?.airport

  const ego = useMemo(() => {
    if (!d || !net) return { ids: [] as number[], edges: [] as NetEdge[] }
    const nb = new Set([id, ...d.outgoing.map((o) => o.airportId), ...d.incoming.map((i) => i.airportId)])
    return { ids: [...nb], edges: net.edges.filter((e) => e.source === id || e.target === id) }
  }, [d, net, id])

  if (q.error) return <Block><BlockError error={q.error} what="Detail bandara" onRetry={q.reload} /></Block>

  return (
    <>
      <PageHead
        crumb={<><Link to="/app/bandara">Bandara</Link> / <span className="mono">{a?.code ?? '…'}</span></>}
        title={a ? <><span className="mono">{a.code}</span> · {a.name}</> : <Skel w={320} h={22} />}
        finding={a ? <>{[a.city, a.country].filter(Boolean).join(', ')} · {num(a.outDegree)} tujuan langsung, {num(d!.airlines.length)} maskapai tercatat berangkat dari sini{d!.betweennessRank ? <> · <span className="pill">Peringkat transit {d!.betweennessRank}</span></> : ''}</> : null}
        actions={a && (
          <>
            <button className="link-btn" onClick={() => navigate(`/app/rute?from=${id}`)}>Jadikan asal</button>
            <button className="link-btn" onClick={() => navigate(`/app/rute?to=${id}`)}>Jadikan tujuan</button>
            <button className="btn primary" onClick={() => navigate(`/app/simulasi?closed=${id}`)}>Simulasikan penutupan</button>
          </>
        )}
      />
      <div className="tabs" role="tablist">
        {([['koneksi', 'Koneksi'], ['maskapai', 'Maskapai'], ['dampak', 'Dampak penutupan']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'koneksi' && (
        <>
          <KpiStrip
            loading={q.loading && !d}
            items={[
              { label: 'Koneksi keluar', value: a && num(a.outDegree) },
              { label: 'Koneksi masuk', value: a && num(a.inDegree) },
              { label: 'Maskapai', value: d && num(d.airlines.length) },
              { label: <Term tip={TIPS.transit}>Peringkat transit</Term>, value: d?.betweennessRank ?? undefined },
            ]}
          />
          <div className="grid-2-1">
            <Block title="Peta koneksi langsung" flush className="map-col">
              <MapView height={420} airportIds={ego.ids} edges={ego.edges} marked={[id]} fit={ego.ids} label={`Peta koneksi langsung ${a?.code ?? ''}`} />
            </Block>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
              <Block title="Tujuan langsung" flush>
                {q.loading && !d ? <TableSkeleton rows={6} cols={3} /> : (
                  <div style={{ maxHeight: 300, overflow: 'auto' }} tabIndex={0} role="region" aria-label="Daftar tujuan langsung">
                    <table className="data">
                      <thead><tr><th>Kode</th><th>Kota</th><th className="num">km</th><th className="num">Maskapai</th></tr></thead>
                      <tbody>
                        {d?.outgoing.map((o) => (
                          <tr key={o.airportId} className="clickable" onClick={() => navigate(`/app/bandara/${o.airportId}`)}>
                            <td className="mono">{o.code}</td><td>{o.city}</td><td className="num">{km(o.distanceKm)}</td><td className="num">{num(o.airlineCount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Block>
              <Block title="Info bandara">
                {a ? (
                  <dl className="kv">
                    <dt>Kota</dt><dd>{a.city ?? '–'}</dd>
                    <dt>Negara</dt><dd>{a.country ?? '–'}</dd>
                    <dt>IATA / ICAO</dt><dd className="mono">{a.iata || '–'} / {a.icao || '–'}</dd>
                    <dt>Koordinat</dt><dd>{num(a.lat, 4)}, {num(a.lon, 4)}</dd>
                    <dt>Ketinggian</dt><dd>{num(a.altitude)} kaki</dd>
                    <dt>Zona waktu</dt><dd>{a.timezone}</dd>
                    <dt>ID</dt><dd className="mono">{a.airportId}</dd>
                  </dl>
                ) : <Skel w={200} />}
              </Block>
            </div>
          </div>
        </>
      )}

      {tab === 'maskapai' && (
        <Block title="Maskapai yang tercatat berangkat dari bandara ini" flush>
          {q.loading && !d ? <TableSkeleton rows={6} cols={4} /> : d && d.airlines.length === 0 ? <p className="block-note">Tidak ada maskapai tercatat.</p> : (
            <table className="data">
              <thead><tr><th>Kode</th><th>Nama</th><th className="num">Jumlah rute</th><th>Status</th></tr></thead>
              <tbody>
                {d?.airlines.map((al) => (
                  <tr key={al.airlineId}>
                    <td className="mono">{al.code || '–'}</td><td>{al.name}</td><td className="num">{num(al.routes)}</td>
                    <td>{al.active ? <span className="pill pos">Aktif</span> : <span className="pill">Tidak aktif</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Block>
      )}

      {tab === 'dampak' && (
        <Block title="Dampak penutupan">
          {d?.impact ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <KpiStrip items={[
                { label: <Term tip={TIPS.loss}>Konektivitas hilang</Term>, hero: true, value: <span className="neg">{pct(d.impact.lossPct, 2)}</span>, sub: `${num(d.impact.R0 - d.impact.R1)} dari ${num(d.impact.R0)} pasangan` },
                { label: <Term tip={TIPS.isolated}>Bandara terisolasi</Term>, value: num(d.impact.isolated) },
                { label: <Term tip={TIPS.groups}>Kelompok jaringan sesudah</Term>, value: num(d.impact.componentsAfter) },
              ]} />
              <div><button className="btn" onClick={() => navigate(`/app/simulasi?closed=${id}&run=1`)}>Buka simulasi lengkap</button></div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
              <p>Dampak penutupan <span className="mono">{a?.code}</span> belum dihitung di sesi ini.</p>
              <button className="btn primary" onClick={() => navigate(`/app/simulasi?closed=${id}&run=1`)}>Jalankan simulasi</button>
            </div>
          )}
        </Block>
      )}
    </>
  )
}
