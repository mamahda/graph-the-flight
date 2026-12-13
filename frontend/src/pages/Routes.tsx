import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AirportCombobox } from '../components/AirportCombobox'
import { Block, BlockError, PageHead, Skel, TableSkeleton } from '../components/Block'
import { Segmented } from '../components/Controls'
import { IconSwap } from '../components/Icons'
import { MapView, type MapRoute } from '../components/MapView'
import { RouteStrip } from '../components/RouteStrip'
import { api, qs } from '../lib/api'
import { km, num, place } from '../lib/format'
import { useNetwork, useQuery } from '../lib/state'
import type { RoutesResult, TransitHub } from '../lib/types'

type By = 'hops' | 'distance'
const intOr = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null)

export default function RoutesPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { byId } = useNetwork()

  // isian di baris input; hasil hanya dihitung untuk parameter di URL yang sudah "dijalankan"
  const [from, setFrom] = useState<number | null>(intOr(params.get('from')))
  const [to, setTo] = useState<number | null>(intOr(params.get('to')))
  const [by, setBy] = useState<By>((params.get('by') as By) === 'distance' ? 'distance' : 'hops')
  const [k, setK] = useState<number>([3, 5, 10].includes(Number(params.get('k'))) ? Number(params.get('k')) : 5)
  const [sel, setSel] = useState(0)

  useEffect(() => {
    setFrom(intOr(params.get('from')))
    setTo(intOr(params.get('to')))
    if (params.get('by')) setBy(params.get('by') === 'distance' ? 'distance' : 'hops')
  }, [params])

  const run = params.get('run') === '1'
  const pf = intOr(params.get('from')), pt = intOr(params.get('to'))
  const pBy = params.get('by') === 'distance' ? 'distance' : 'hops'
  const pK = Number(params.get('k')) || 5
  const key = run && pf && pt && pf !== pt ? `routes:${pf}:${pt}:${pBy}:${pK}` : null
  const q = useQuery<RoutesResult>(key, () => api<RoutesResult>('/routes' + qs({ from: pf, to: pt, by: pBy, k: pK })))
  const hubsKey = key ? `hubs:${pf}:${pt}` : null
  const hubs = useQuery<{ items: TransitHub[] }>(hubsKey, () => api('/transit-hubs' + qs({ from: pf, to: pt })))
  useEffect(() => setSel(0), [key])

  const same = from != null && from === to
  const canRun = from != null && to != null && !same
  const submit = () => {
    if (!canRun) return
    setParams({ from: String(from), to: String(to), by, k: String(k), run: '1' })
  }

  const d = q.data
  const routes = d?.routes ?? []
  const chosen = routes[sel]
  const mapRoutes: MapRoute[] = useMemo(() => {
    const ids = (r: typeof routes[number]) => r.airports.map((a) => a.airportId)
    return routes.map((r, i) => ({ ids: ids(r), kind: (i === sel ? 'main' : 'alt') as MapRoute['kind'], key: String(i) })).sort((a) => (a.kind === 'main' ? 1 : -1))
  }, [routes, sel])

  const best = routes[0]
  const finding = d
    ? d.status === 'NO_PATH'
      ? <>Tidak ada rute dari <span className="mono">{d.origin.code}</span> ke <span className="mono">{d.destination.code}</span> dalam data historis.</>
      : <>Rute terbaik: <b>{best.transit === 0 ? 'langsung' : `${best.transit} transit`}</b>, <b>{km(best.totalKm)} km</b>{best.transit > 0 && <> lewat <span className="mono">{best.airports.slice(1, -1).map((a) => a.code).join(', ')}</span></>}. {routes.length > 1 ? `${routes.length - 1} alternatif lain ditemukan.` : 'Tidak ada alternatif lain dalam batas 4 segmen.'}{d.found < pK && routes.length > 1 ? ` Hanya ${d.found - 1} alternatif ditemukan.` : ''}</>
    : q.loading ? <Skel w={380} /> : 'Pilih asal dan tujuan, lalu cari rute terbaik dan alternatifnya.'

  return (
    <>
      <PageHead title="Rute" finding={finding} />
      <form className="input-row" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div className="field">
          <label>Asal</label>
          <AirportCombobox ariaLabel="Bandara asal" placeholder="Kode, nama, atau kota" value={from} width={240} onSelect={(h) => setFrom(h.airportId)} onClear={() => setFrom(null)} />
          <span className="field-error" />
        </div>
        <div className="field">
          <label>&nbsp;</label>
          <button type="button" className="btn icon" aria-label="Tukar asal dan tujuan" onClick={() => { setFrom(to); setTo(from) }}><IconSwap /></button>
          <span className="field-error" />
        </div>
        <div className="field">
          <label>Tujuan</label>
          <AirportCombobox ariaLabel="Bandara tujuan" placeholder="Kode, nama, atau kota" value={to} width={240} onSelect={(h) => setTo(h.airportId)} onClear={() => setTo(null)} />
          <span className="field-error" role="alert">{same ? 'Tujuan tidak boleh sama dengan asal' : ''}</span>
        </div>
        <div className="field">
          <label>Kriteria</label>
          <Segmented label="Kriteria rute" value={by} onChange={setBy} options={[{ value: 'hops', label: 'Transit paling sedikit' }, { value: 'distance', label: 'Jarak terpendek' }]} />
          <span className="field-error" />
        </div>
        <div className="field">
          <label htmlFor="k">Alternatif</label>
          <select id="k" className="select" value={k} onChange={(e) => setK(Number(e.target.value))}>
            {[3, 5, 10].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <span className="field-error" />
        </div>
        <div className="field">
          <label>&nbsp;</label>
          <button className="btn primary" type="submit" disabled={!canRun || q.loading}>Cari rute</button>
          <span className="field-error" />
        </div>
      </form>

      <div className="grid-1-2">
        <Block title="Rute ditemukan" flush>
          {!key ? (
            <p className="block-note">Pilih asal dan tujuan. Rute yang ditemukan tampil di sini lengkap dengan bandara transit, jarak tiap penerbangan, dan total jarak.</p>
          ) : q.error ? (
            <BlockError error={q.error} what="Rute" onRetry={q.reload} lastOk={q.at} />
          ) : q.loading && !d ? (
            <TableSkeleton rows={4} cols={2} />
          ) : d && d.status === 'NO_PATH' ? (
            <p className="block-note">Tidak ada rute dari <span className="mono">{d.origin.code}</span> ke <span className="mono">{d.destination.code}</span> dalam data historis, bahkan dengan 6 segmen.</p>
          ) : (
            <div className="strips" role="group" aria-label="Rute ditemukan">
              {routes.map((r, i) => (
                <RouteStrip
                  key={i}
                  route={r}
                  selected={i === sel}
                  onSelect={() => setSel(i)}
                  onCloseTransit={(id) => navigate(`/app/simulasi?${new URLSearchParams({ closed: String(id), from: String(pf), to: String(pt), by: pBy, run: '1' })}`)}
                />
              ))}
            </div>
          )}
        </Block>
        <Block title="Peta rute" flush className="map-col">
          <MapView
            height="tall"
            edges={key ? 'none' : 'all'}
            routes={mapRoutes}
            marked={d ? [d.origin.airportId, d.destination.airportId] : []}
            fit={d && d.status === 'NO_PATH' ? [d.origin.airportId, d.destination.airportId] : undefined}
            legend={routes.length > 1 ? ['main', 'alt'] : routes.length ? ['main'] : undefined}
          />
        </Block>
      </div>

      <div className="grid-half">
        <Block title={chosen ? <>Detail segmen rute {sel + 1}</> : 'Detail segmen'} flush>
          {!chosen ? <p className="block-note">Pilih rute untuk melihat jarak dan maskapai tiap segmen.</p> : (
            <table className="data">
              <thead><tr><th>Segmen</th><th className="num">Jarak (km)</th><th className="num">Maskapai</th><th>Nama maskapai</th></tr></thead>
              <tbody>
                {chosen.segments.map((s, i) => (
                  <tr key={i}>
                    <td><span className="mono">{s.from}</span> → <span className="mono">{s.to}</span></td>
                    <td className="num">{km(s.distanceKm)}</td>
                    <td className="num">{num(s.airlineCount)}</td>
                    <td className="small">{s.airlines.map((a) => a.name).join(', ') || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Block>
        <Block title="Transit dengan tujuan lanjutan terbanyak" flush>
          {!hubsKey ? <p className="block-note">Bandara transit untuk jalur dua segmen asal → transit → tujuan, diurutkan menurut jumlah tujuan lanjutan unik.</p>
            : hubs.error ? <BlockError error={hubs.error} what="Transit" onRetry={hubs.reload} />
            : hubs.loading && !hubs.data ? <TableSkeleton rows={4} cols={3} />
            : hubs.data && hubs.data.items.length === 0 ? <p className="block-note">Tidak ada jalur dua segmen antara kedua bandara ini.</p>
            : (
              <table className="data">
                <thead><tr><th>Transit</th><th>Kota</th><th className="num">Tujuan lanjutan</th></tr></thead>
                <tbody>
                  {hubs.data?.items.slice(0, 6).map((h) => (
                    <tr key={h.airportId} className="clickable" onClick={() => navigate(`/app/bandara/${h.airportId}`)}>
                      <td><span className="mono">{h.code}</span> <span className="small muted">{h.name}</span></td>
                      <td>{place(h.city, byId.get(h.airportId)?.country)}</td>
                      <td className="num">{num(h.onward)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </Block>
      </div>
    </>
  )
}
