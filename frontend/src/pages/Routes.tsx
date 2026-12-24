import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AirportCombobox } from '../components/AirportCombobox'
import { Block, BlockError, PageHead, QTag, Skel, TableSkeleton } from '../components/Block'
import { COUNTRIES } from './Airports'
import { Segmented } from '../components/Controls'
import { IconSwap } from '../components/Icons'
import { MapView, type MapRoute } from '../components/MapView'
import { RouteStrip } from '../components/RouteStrip'
import { api, qs } from '../lib/api'
import { km, num, pct, place } from '../lib/format'
import { useNetwork, useQuery } from '../lib/state'
import type { RoutesResult, SingleAirlineResult, TransitHub } from '../lib/types'

type By = 'hops' | 'distance'
const intOr = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null)
/** Batas transit yang bisa dipilih; server menolak di atas 3. */
const TRANSITS = [0, 1, 2, 3]
const DEFAULT_TRANSIT = 2
type Transit = number | 'unlimited'
const transitOf = (v: string | null): Transit => v === 'unlimited' ? v : (v != null && TRANSITS.includes(Number(v)) && v !== '' ? Number(v) : DEFAULT_TRANSIT)
const transitLabel = (t: number) => (t === 0 ? 'Langsung saja' : `Maks. ${t} transit`)
/** Strip dirender bertahap supaya ribuan rute tidak membekukan halaman. */
const CHUNK = 60
/** Peta hanya menggambar rute terpilih + sejumlah alternatif teratas agar tetap terbaca. */
const MAP_ALTS = 30

export default function RoutesPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { byId } = useNetwork()

  // isian di baris input; hasil hanya dihitung untuk parameter di URL yang sudah "dijalankan"
  const [from, setFrom] = useState<number | null>(intOr(params.get('from')))
  const [to, setTo] = useState<number | null>(intOr(params.get('to')))
  const [by, setBy] = useState<By>((params.get('by') as By) === 'distance' ? 'distance' : 'hops')
  const [transit, setTransit] = useState<Transit>(transitOf(params.get('transit')))
  const [sel, setSel] = useState(0)
  const [shown, setShown] = useState(CHUNK)
  const listRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setFrom(intOr(params.get('from')))
    setTo(intOr(params.get('to')))
    if (params.get('by')) setBy(params.get('by') === 'distance' ? 'distance' : 'hops')
    if (params.get('transit')) setTransit(transitOf(params.get('transit')))
  }, [params])

  const run = params.get('run') === '1'
  const pf = intOr(params.get('from')), pt = intOr(params.get('to'))
  const pBy = params.get('by') === 'distance' ? 'distance' : 'hops'
  const pT = transitOf(params.get('transit'))
  const key = run && pf && pt && pf !== pt ? `routes:${pf}:${pt}:${pBy}:t${pT}` : null
  const q = useQuery<RoutesResult>(key, () => api<RoutesResult>('/routes' + qs({ from: pf, to: pt, by: pBy, maxTransit: pT === 'unlimited' ? null : pT, k: pT === 'unlimited' ? 5 : null })))
  const hubsKey = key ? `hubs:${pf}:${pt}` : null
  const hubs = useQuery<{ items: TransitHub[] }>(hubsKey, () => api('/transit-hubs' + qs({ from: pf, to: pt })))
  useEffect(() => {
    setSel(0)
    setShown(CHUNK)
    listRef.current?.scrollTo({ top: 0 })
  }, [key])

  const same = from != null && from === to
  const canRun = from != null && to != null && !same
  const submit = () => {
    if (!canRun) return
    setParams({ from: String(from), to: String(to), by, transit: String(transit), run: '1' })
  }
  const clear = () => {
    setFrom(null)
    setTo(null)
    setBy('hops')
    setTransit(DEFAULT_TRANSIT)
    setParams({})
  }
  const dirty = from != null || to != null || run

  const d = q.data
  const routes = d?.routes ?? []
  const chosen = routes[sel]
  const mapRoutes: MapRoute[] = useMemo(() => {
    const ids = (r: typeof routes[number]) => r.airports.map((a) => a.airportId)
    const alts = routes.slice(0, MAP_ALTS).map((r, i) => ({ r, i })).filter(({ i }) => i !== sel)
    return [
      ...alts.map(({ r, i }) => ({ ids: ids(r), kind: 'alt' as MapRoute['kind'], key: String(i) })),
      ...(routes[sel] ? [{ ids: ids(routes[sel]), kind: 'main' as MapRoute['kind'], key: String(sel) }] : []),
    ]
  }, [routes, sel])

  // muat strip berikutnya saat pengguna menggulir mendekati akhir daftar
  useEffect(() => {
    const el = moreRef.current, root = listRef.current
    if (!el || !root || shown >= routes.length) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setShown((n) => n + CHUNK) }, { root, rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [shown, routes.length])

  const best = routes[0]
  const counts = (d?.byTransit ?? []).map((b) => `${b.transit === 0 ? 'langsung' : `${b.transit} transit`}: ${num(b.count)}`).join(', ')
  const finding = d
    ? d.status === 'NO_PATH'
      ? <>Tidak ada rute dari <span className="mono">{d.origin.code}</span> ke <span className="mono">{d.destination.code}</span>{d.fewestTransit != null
        ? <> dengan {pT === 0 ? 'penerbangan langsung' : `maksimal ${pT} transit`}. Rute tersingkat butuh <b>{d.fewestTransit} transit</b>{d.fewestTransit > TRANSITS[TRANSITS.length - 1] ? ', di atas batas yang bisa dipilih' : ''}.</>
        : <> dalam data historis.</>}</>
      : <><b>{num(d.found)}{d.truncated ? '+' : ''} rute</b> {pT === 'unlimited' ? <>terbaik (maks. 5 hasil)</> : pT === 0 ? 'langsung' : <>dengan maksimal {pT} transit</>}{counts && d.byTransit!.length > 1 ? <> ({counts})</> : ''}. Terbaik: <b>{best.transit === 0 ? 'langsung' : `${best.transit} transit`}</b>, <b>{km(best.totalKm)} km</b>{best.transit > 0 && <> lewat <span className="mono">{best.airports.slice(1, -1).map((a) => a.code).join(', ')}</span></>}.</>
    : q.loading ? <Skel w={380} /> : null

  return (
    <>
      <PageHead title={<>Rute <QTag q="Q1" /></>} finding={finding} />
      <form className="input-row" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div className="field">
          <label>Asal</label>
          <AirportCombobox ariaLabel="Bandara asal" placeholder="Kode, nama, atau kota" value={from} width={190} onSelect={(h) => setFrom(h.airportId)} onClear={() => setFrom(null)} />
          <span className="field-error" />
        </div>
        <div className="field">
          <label>&nbsp;</label>
          <button type="button" className="btn icon" aria-label="Tukar asal dan tujuan" onClick={() => { setFrom(to); setTo(from) }}><IconSwap /></button>
          <span className="field-error" />
        </div>
        <div className="field">
          <label>Tujuan</label>
          <AirportCombobox ariaLabel="Bandara tujuan" placeholder="Kode, nama, atau kota" value={to} width={190} onSelect={(h) => setTo(h.airportId)} onClear={() => setTo(null)} />
          <span className="field-error" role="alert">{same ? 'Tujuan tidak boleh sama dengan asal' : ''}</span>
        </div>
        <div className="field">
          <label>Urutkan</label>
          <Segmented label="Urutkan rute" value={by} onChange={setBy} options={[{ value: 'hops', label: 'Transit paling sedikit' }, { value: 'distance', label: 'Jarak terpendek' }]} />
          <span className="field-error" />
        </div>
        <div className="field">
          <label htmlFor="transit">Transit</label>
          <select id="transit" className="select" value={transit} onChange={(e) => setTransit(transitOf(e.target.value))}>
            {TRANSITS.map((v) => <option key={v} value={v}>{transitLabel(v)}</option>)}
            <option value="unlimited">Tanpa batas transit (Top 5)</option>
          </select>
          <span className="field-error" />
        </div>
        <div className="field">
          <label>&nbsp;</label>
          <span className="btn-pair">
            <button className="btn primary" type="submit" disabled={!canRun || q.loading}>Cari rute</button>
            <button className="btn" type="button" onClick={clear} disabled={!dirty}>Bersihkan</button>
          </span>
          <span className="field-error" />
        </div>
      </form>

      <div className="grid-1-2">
        <Block title="Rute ditemukan" flush actions={d && d.found > 0 && <span className="small muted">{num(d.found)}{d.truncated ? '+' : ''} rute</span>}>
          {!key ? (
            <p className="block-note">Pilih asal dan tujuan. Rute yang ditemukan tampil di sini lengkap dengan bandara transit, jarak tiap penerbangan, dan total jarak.</p>
          ) : q.error ? (
            <BlockError error={q.error} what="Rute" onRetry={q.reload} lastOk={q.at} />
          ) : q.loading && !d ? (
            <TableSkeleton rows={4} cols={2} />
          ) : d && d.status === 'NO_PATH' ? (
            <div className="block-note">
              {d.fewestTransit != null ? (
                <>
                  <p>Tidak ada rute dari <span className="mono">{d.origin.code}</span> ke <span className="mono">{d.destination.code}</span> dengan {pT === 0 ? 'penerbangan langsung' : `maksimal ${pT} transit`}. Rute tersingkat butuh {d.fewestTransit} transit.</p>
                  {TRANSITS.includes(d.fewestTransit) && (
                    <button className="btn" type="button" onClick={() => setParams({ from: String(pf), to: String(pt), by: pBy, transit: String(d.fewestTransit), run: '1' })}>
                      Tampilkan rute dengan {d.fewestTransit} transit
                    </button>
                  )}
                </>
              ) : (
                <p>Tidak ada rute dari <span className="mono">{d.origin.code}</span> ke <span className="mono">{d.destination.code}</span> dalam data historis.</p>
              )}
            </div>
          ) : (
            <div className="strips scroll" role="group" aria-label={`Rute ditemukan, ${routes.length} rute`} ref={listRef} tabIndex={0}>
              {routes.slice(0, shown).map((r, i) => (
                <RouteStrip
                  key={i}
                  route={r}
                  selected={i === sel}
                  onSelect={() => setSel(i)}
                  onCloseTransit={(id) => navigate(`/app/simulasi?${new URLSearchParams({ closed: String(id), from: String(pf), to: String(pt), by: pBy, run: '1' })}`)}
                />
              ))}
              {shown < routes.length && <div ref={moreRef} className="strips-more">Memuat rute berikutnya… ({num(shown)} dari {num(routes.length)})</div>}
              {d?.truncated && shown >= routes.length && <div className="strips-more">Daftar dipotong di {num(routes.length)} rute. Kurangi batas transit untuk daftar lengkap.</div>}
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

      <RouteList onPick={(f, t) => { setParams({ from: String(f), to: String(t), by: 'hops', transit: '2', run: '1' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
    </>
  )
}

/* ------------------------------------------------------------------ daftar rute langsung + filter satu maskapai */
const SIZE = 50
type ListMode = 'semua' | 'satu'

function RouteList({ onPick }: { onPick: (from: number, to: number) => void }) {
  const [params] = useSearchParams()
  const { net, byId, error: netError, reload: netReload } = useNetwork()
  const [mode, setMode] = useState<ListMode>(params.get('list') === 'satu' ? 'satu' : 'semua')
  const [country, setCountry] = useState('')
  const [airline, setAirline] = useState('')
  const [sort, setSort] = useState<'jarak' | 'asal'>('jarak')
  const [page, setPage] = useState(1)
  // ganti filter = kembali ke halaman 1; ganti jenis/negara = maskapai dikosongkan
  const pick = (m: ListMode, c: string, al: string, so: 'jarak' | 'asal') => { setMode(m); setCountry(c); setAirline(al); setSort(so); setPage(1) }

  // Semua rute: dari data jaringan yang sudah dimuat untuk peta.
  const all = useMemo(() => {
    const list = (net?.edges ?? []).filter((e) => !country || byId.get(e.source)?.country === country)
    return list.sort(sort === 'jarak' ? (a, b) => b.distanceKm - a.distanceKm : (a, b) => (byId.get(a.source)?.code ?? '').localeCompare(byId.get(b.source)?.code ?? ''))
  }, [net, byId, country, sort])

  // Satu maskapai: dari server, karena butuh nama maskapainya.
  const single = useQuery<SingleAirlineResult>(mode === 'satu' ? `dep:${country}:${airline}:${sort}:${page}` : null,
    () => api('/single-airline-routes' + qs({ country, airline, sort, page, size: SIZE })))
  const airlinesQ = useQuery<SingleAirlineResult>(mode === 'satu' ? `dep:${country}::jarak:1` : null,
    () => api('/single-airline-routes' + qs({ country, sort: 'jarak', page: 1, size: SIZE })))
  const s = single.data

  const total = mode === 'satu' ? s?.total ?? 0 : all.length
  const pages = Math.max(1, Math.ceil(total / SIZE))
  const shown = all.slice((page - 1) * SIZE, page * SIZE)
  const loading = mode === 'satu' ? single.loading && !s : !net && !netError
  const error = mode === 'satu' ? single.error : netError

  return (
    <Block
      title={<>Daftar rute langsung{mode === 'satu' && <QTag q="Q7" />}</>}
      actions={<span className="small muted">{mode === 'satu' && s ? <>{num(s.total)} dari {num(s.directTotal)} rute ({pct(s.pct)}) hanya dilayani satu maskapai</> : `${num(total)} rute`}</span>}
      flush
    >
      <div className="input-row list-controls">
        <div className="field">
          <span className="field-label">Tampilkan</span>
          <Segmented<ListMode> label="Jenis rute" value={mode} onChange={(m) => pick(m, country, '', sort)} options={[{ value: 'semua', label: 'Semua rute' }, { value: 'satu', label: 'Hanya 1 maskapai' }]} />
        </div>
        <div className="field">
          <label htmlFor="rl-country">Negara asal</label>
          <select id="rl-country" className="select" value={country} onChange={(e) => pick(mode, e.target.value, '', sort)}>
            <option value="">Semua negara</option>
            {COUNTRIES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        {mode === 'satu' && (
          <div className="field">
            <label htmlFor="rl-airline">Maskapai</label>
            <select id="rl-airline" className="select" value={airline} onChange={(e) => pick(mode, country, e.target.value, sort)} style={{ maxWidth: 260 }}>
              <option value="">Semua maskapai</option>
              {(airlinesQ.data?.airlines ?? []).map((a) => <option key={a.airlineId} value={a.airlineId}>{a.code ? `${a.code} · ` : ''}{a.name} ({num(a.routes)})</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="rl-sort">Urutkan</label>
          <select id="rl-sort" className="select" value={sort} onChange={(e) => pick(mode, country, airline, e.target.value as 'jarak' | 'asal')}>
            <option value="jarak">Jarak terjauh</option>
            <option value="asal">Kode asal</option>
          </select>
        </div>
      </div>
      {error ? <BlockError error={error} what="Daftar rute" onRetry={mode === 'satu' ? single.reload : netReload} lastOk={mode === 'satu' ? single.at : null} />
        : loading ? <TableSkeleton rows={8} cols={3} />
        : total === 0 ? <p className="block-note">Tidak ada rute untuk filter ini.</p>
        : (
          <>
            <table className="data">
              <thead><tr><th>Asal → Tujuan</th><th>{mode === 'satu' ? 'Satu-satunya maskapai' : 'Maskapai'}</th><th className="num">Jarak (km)</th></tr></thead>
              <tbody>
                {mode === 'satu'
                  ? s!.items.map((r) => (
                    <tr key={`${r.fromId}-${r.toId}-${r.airlineId}`} className="two clickable" tabIndex={0} onClick={() => onPick(r.fromId, r.toId)} onKeyDown={(e) => e.key === 'Enter' && onPick(r.fromId, r.toId)}>
                      <td><span className="mono">{r.fromCode}</span> → <span className="mono">{r.toCode}</span><span className="sub">{r.fromCity} → {r.toCity}</span></td>
                      <td><span className="mono">{r.airlineCode || '–'}</span> <span className="small">{r.airline}</span></td>
                      <td className="num">{km(r.distanceKm)}</td>
                    </tr>
                  ))
                  : shown.map((e) => {
                    const a = byId.get(e.source), b = byId.get(e.target)
                    return (
                      <tr key={`${e.source}-${e.target}`} className="two clickable" tabIndex={0} onClick={() => onPick(e.source, e.target)} onKeyDown={(ev) => ev.key === 'Enter' && onPick(e.source, e.target)}>
                        <td><span className="mono">{a?.code}</span> → <span className="mono">{b?.code}</span><span className="sub">{a?.city} → {b?.city}</span></td>
                        <td>{e.airlineCount === 1 ? <span className="pill warn">1 maskapai</span> : <span className="small">{num(e.airlineCount)} maskapai</span>}</td>
                        <td className="num">{km(e.distanceKm)}</td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
            <div className="pager">
              <span>{num((page - 1) * SIZE + 1)}–{num(Math.min(page * SIZE, total))} dari {num(total)} · klik rute untuk mencarinya</span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</button>
                <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Berikutnya</button>
              </span>
            </div>
          </>
        )}
    </Block>
  )
}
