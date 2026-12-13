import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AirportCombobox } from '../components/AirportCombobox'
import { Bar, Block, BlockError, PageHead, Skel, TableSkeleton } from '../components/Block'
import { ChipInput, Dialog } from '../components/Controls'
import { KpiStrip } from '../components/Kpi'
import { MapView, type MapRoute } from '../components/MapView'
import { RouteStrip } from '../components/RouteStrip'
import { Term, TIPS } from '../components/Term'
import { api, ApiError, post, qs } from '../lib/api'
import { num, pct, signed, time } from '../lib/format'
import { cacheDrop, cacheGet, cacheSet, useNetwork, useQuery, useToast } from '../lib/state'
import type { CriticalResult, ImpactResult, Scenario, SimulationResult } from '../lib/types'

const ids = (v: string | null) => (v || '').split(',').filter((x) => /^\d+$/.test(x)).map(Number).slice(0, 5)
const intOr = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null)
let lastSearch = ''

export default function Simulation({ tab }: { tab: 'single' | 'ranking' }) {
  return (
    <>
      {tab === 'single' ? <Single /> : <Ranking />}
    </>
  )
}

function SimTabs({ tab }: { tab: 'single' | 'ranking' }) {
  return (
    <nav className="tabs" aria-label="Mode simulasi">
      <Link to={lastSearch ? `/app/simulasi?${lastSearch}` : '/app/simulasi'} className={tab === 'single' ? 'active' : ''} aria-current={tab === 'single' ? 'page' : undefined}>Satu skenario</Link>
      <Link to="/app/simulasi/ranking" className={tab === 'ranking' ? 'active' : ''} aria-current={tab === 'ranking' ? 'page' : undefined}>Ranking dampak</Link>
    </nav>
  )
}

/* ------------------------------------------------------------------ satu skenario */
function Single() {
  const [params, setParams] = useSearchParams()
  const { byId } = useNetwork()
  const { show } = useToast()

  // kembali ke Simulasi tanpa isian → tampilkan hasil terakhir sesi ini
  useEffect(() => {
    if (!params.get('closed') && lastSearch) setParams(new URLSearchParams(lastSearch), { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [closed, setClosed] = useState<number[]>(ids(params.get('closed')))
  const [from, setFrom] = useState<number | null>(intOr(params.get('from')))
  const [to, setTo] = useState<number | null>(intOr(params.get('to')))
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setClosed(ids(params.get('closed')))
    setFrom(intOr(params.get('from')))
    setTo(intOr(params.get('to')))
  }, [params])

  const pc = ids(params.get('closed'))
  const pf = intOr(params.get('from')), pt = intOr(params.get('to'))
  const pBy = params.get('by') === 'distance' ? 'distance' : 'hops'
  const run = params.get('run') === '1' && pc.length > 0
  const key = run ? `sim:${pc.join(',')}:${pf ?? ''}:${pt ?? ''}:${pBy}` : null
  const q = useQuery<SimulationResult>(key, () => post<SimulationResult>('/simulate', { closed: pc, from: pf, to: pt, by: pBy }))
  useEffect(() => { if (run) lastSearch = params.toString() }, [run, params])

  const pairHalf = (from == null) !== (to == null)
  const samePair = from != null && from === to
  const canRun = closed.length > 0 && !pairHalf && !samePair
  const submit = () => {
    if (!canRun) return
    const p: Record<string, string> = { closed: closed.join(','), run: '1' }
    if (from != null && to != null) { p.from = String(from); p.to = String(to) }
    if (pBy === 'distance') p.by = 'distance'
    setParams(p)
  }
  const clear = () => {
    setClosed([])
    setFrom(null)
    setTo(null)
    lastSearch = ''  // jangan pulihkan hasil lama saat kembali ke halaman ini
    setParams({})
  }
  const dirty = closed.length > 0 || from != null || to != null || run

  const d = q.data
  const r = d?.reachability
  const iso = d?.isolated ?? []
  const [allIso, setAllIso] = useState(false)
  const closedCodes = (d?.closed ?? pc.map((c) => byId.get(c)).filter(Boolean)).map((a) => a!.code)

  const finding = d && r
    ? <>Menutup <span className="mono">{closedCodes.join(', ')}</span> memutus <b className="neg">{pct(r.lossPct)}</b> pasangan bandara yang tadinya terhubung dan mengisolasi <b>{num(iso.length)}</b> bandara.</>
    : q.loading ? <Skel w={420} /> : 'Pilih bandara yang ditutup lalu jalankan simulasi.'

  const route = d?.route
  const mapRoutes: MapRoute[] = []
  if (route?.before) mapRoutes.push({ ids: route.before.airports.map((a) => a.airportId), kind: route.status === 'UNAFFECTED' ? 'main' : 'before' })
  if (route?.after && route.status !== 'UNAFFECTED') mapRoutes.push({ ids: route.after.airports.map((a) => a.airportId), kind: 'after' })

  const pill = (() => {
    if (!route) return null
    switch (route.status) {
      case 'UNAFFECTED': return <span className="pill pos">Tidak terdampak</span>
      case 'NO_PATH': return <span className="pill neg">Terputus</span>
      case 'REROUTED': return <span className="pill accent">{route.delta && (route.delta.transit === 0 && route.delta.km === 0 ? 'Jalur lain, jarak sama' : `${signed(route.delta.transit, 'transit')}, ${signed(route.delta.km, 'km')} dibanding rute normal`)}</span>
      case 'ORIGIN_CLOSED': return <span className="pill neg">Asal ditutup</span>
      case 'DESTINATION_CLOSED': return <span className="pill neg">Tujuan ditutup</span>
      case 'NO_PATH_BEFORE': return <span className="pill">Tidak ada rute dalam data historis</span>
    }
  })()

  const comp = d?.components
  return (
    <>
      <PageHead
        title="Simulasi penutupan"
        finding={finding}
        actions={
          <>
            {q.at && d && <span className="small muted">Dihitung {time(q.at)}</span>}
            <button className="btn" disabled={!d} onClick={() => setSaving(true)}>Simpan skenario</button>
          </>
        }
      />
      <SimTabs tab="single" />
      <form className="input-row" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div className="field">
          <label>Bandara ditutup (maks. 5)</label>
          <ChipInput ids={closed} onChange={setClosed} ariaLabel="Tambah bandara yang ditutup" />
          <span className="field-error" />
        </div>
        <div className="field">
          <label>Asal (opsional)</label>
          <AirportCombobox ariaLabel="Asal (opsional)" value={from} width={200} onSelect={(h) => setFrom(h.airportId)} onClear={() => setFrom(null)} />
          <span className="field-error">{pairHalf && from == null ? 'Isi asal juga' : ''}</span>
        </div>
        <div className="field">
          <label>Tujuan (opsional)</label>
          <AirportCombobox ariaLabel="Tujuan (opsional)" value={to} width={200} onSelect={(h) => setTo(h.airportId)} onClear={() => setTo(null)} />
          <span className="field-error">{samePair ? 'Tujuan tidak boleh sama dengan asal' : pairHalf && to == null ? 'Isi tujuan juga' : ''}</span>
        </div>
        <div className="field">
          <label>&nbsp;</label>
          <span className="btn-pair">
            <button className="btn primary" type="submit" disabled={!canRun || q.loading}>Jalankan simulasi</button>
            <button className="btn" type="button" onClick={clear} disabled={!dirty}>Bersihkan</button>
          </span>
          <span className="field-error" />
        </div>
      </form>

      {q.error ? (
        <Block><BlockError error={q.error} what="Simulasi" onRetry={q.reload} lastOk={q.at} /></Block>
      ) : (
        <KpiStrip
          loading={q.loading && !d}
          items={[
            { label: <Term tip={TIPS.pairs}>Pasangan bandara terhubung</Term>, pair: true, value: r && <>{num(r.R0)}<span className="kpi-arrow">→</span>{num(r.R1)}</> },
            { label: <Term tip={TIPS.loss}>Konektivitas hilang</Term>, hero: true, value: r && <span className={r.lossPct ? 'neg' : ''}>{pct(r.lossPct)}</span>, sub: r && `${num(r.lostPairs)} dari ${num(r.R0)} pasangan` },
            { label: <Term tip={TIPS.groups}>Kelompok jaringan</Term>, pair: true, value: comp && <>{num(comp.before.components)}<span className="kpi-arrow">→</span>{num(comp.after.components)}</> },
            { label: <Term tip={TIPS.main}>Bandara di jaringan utama</Term>, pair: true, value: comp && <>{pct(comp.before.largestPct, 0)}<span className="kpi-arrow">→</span>{pct(comp.after.largestPct)}</>, sub: comp && `${num(comp.after.largest)} dari ${num(comp.after.airports)} bandara terbuka` },
            { label: <Term tip={TIPS.isolated}>Bandara terisolasi</Term>, value: d && num(iso.length) },
          ]}
        />
      )}

      <div className="grid-1-2">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
          <Block title="Rute asal → tujuan" flush>
            {!d ? (
              q.loading ? <TableSkeleton rows={2} cols={2} /> : <p className="block-note">Isi asal dan tujuan untuk membandingkan rute sebelum dan sesudah penutupan.</p>
            ) : !route ? (
              <p className="block-note">Simulasi ini tanpa asal dan tujuan. Isi keduanya untuk melihat rute pengganti.</p>
            ) : (
              <div className="strips">
                {route.before ? (
                  <RouteStrip route={route.before} label="Sebelum" closedIds={pc} />
                ) : (
                  <div className="strip static"><span className="strip-label">Sebelum</span><span>Tidak ada rute dari <span className="mono">{route.origin.code}</span> ke <span className="mono">{route.destination.code}</span> dalam data historis.</span></div>
                )}
                {route.status === 'REROUTED' && route.after && <RouteStrip route={route.after} label="Sesudah" />}
                {route.status === 'NO_PATH' && <div className="strip static"><span className="strip-label">Sesudah</span><span className="neg">Terputus: tidak ada jalur tanpa melewati bandara yang ditutup.</span></div>}
                <div className="strip static" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>{pill}{route.status === 'UNAFFECTED' && <span className="small muted">Rute sebelum tidak melewati bandara yang ditutup.</span>}</div>
              </div>
            )}
          </Block>
          <Block title="Bandara terisolasi" flush actions={iso.length > 6 && <button className="link-btn small" onClick={() => setAllIso((v) => !v)}>{allIso ? 'Ringkas' : 'Lihat semua'}</button>}>
            {!d ? (q.loading ? <TableSkeleton rows={3} cols={3} /> : <p className="block-note">Bandara yang masih buka tetapi kehilangan semua penerbangannya akan tampil di sini.</p>)
              : iso.length === 0 ? <p className="block-note">Tidak ada bandara yang terisolasi. Semua bandara yang masih buka tetap punya penerbangan.</p>
              : (
                <table className="data">
                  <thead><tr><th>Kode</th><th>Bandara</th><th>Kota</th></tr></thead>
                  <tbody>
                    {(allIso ? iso : iso.slice(0, 6)).map((a) => (
                      <tr key={a.airportId}><td className="mono">{a.code}</td><td>{a.name}</td><td>{a.city}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
          </Block>
        </div>
        <Block title="Peta dampak" flush className="map-col">
          <MapView
            height="tall"
            edges={d ? 'all' : 'all'}
            routes={mapRoutes}
            closed={d ? pc : closed}
            isolated={iso.map((a) => a.airportId)}
            fit={mapRoutes.length ? undefined : d ? [...pc, ...iso.map((a) => a.airportId)] : closed.length ? closed : undefined}
            legend={mapRoutes.length ? ['before', 'after'] : undefined}
          />
        </Block>
      </div>

      {saving && d && (
        <SaveDialog
          result={d}
          from={pf}
          to={pt}
          onClose={() => setSaving(false)}
          onSaved={(s) => {
            setSaving(false)
            cacheDrop('scenarios')
            cacheDrop('summary')
            show({ text: `Skenario tersimpan: ${s.name}`, link: { to: '/app/skenario', label: 'Buka Skenario' } })
          }}
        />
      )}
    </>
  )
}

function SaveDialog({ result, from, to, onClose, onSaved }: { result: SimulationResult; from: number | null; to: number | null; onClose: () => void; onSaved: (s: Scenario) => void }) {
  const codes = result.closed.map((c) => c.code).join(', ')
  const loss = result.reachability.lossPct ?? 0
  const [name, setName] = useState(`Tutup ${codes}`)
  const [severity, setSeverity] = useState(loss >= 10 ? 'tinggi' : loss >= 3 ? 'sedang' : 'rendah')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      const s = await post<Scenario>('/scenarios', { name: name.trim(), severity, description: notes.trim() || null, closed: result.closed.map((c) => c.airportId), from, to })
      onSaved(s)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Gagal menyimpan skenario')
      setBusy(false)
    }
  }
  return (
    <Dialog
      title="Simpan skenario"
      onClose={onClose}
      actions={<><button className="btn" onClick={onClose}>Batal</button><button className="btn primary" disabled={!name.trim() || busy} onClick={save}>Simpan</button></>}
    >
      <div className="field"><label htmlFor="sc-name">Nama</label><input id="sc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></div>
      <div className="field">
        <label htmlFor="sc-sev">Tingkat</label>
        <select id="sc-sev" className="select" value={severity} onChange={(e) => setSeverity(e.target.value)}>
          <option value="rendah">Rendah</option><option value="sedang">Sedang</option><option value="tinggi">Tinggi</option>
        </select>
      </div>
      <div className="field"><label htmlFor="sc-notes">Catatan (opsional)</label><textarea id="sc-notes" className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></div>
      <p className="small muted">Bandara ditutup: <span className="mono">{codes}</span> · konektivitas hilang {pct(result.reachability.lossPct)}</p>
      {err && <p className="small neg" role="alert">{err}</p>}
    </Dialog>
  )
}

/* ------------------------------------------------------------------ ranking dampak */
function Ranking() {
  const navigate = useNavigate()
  const cached = cacheGet<ImpactResult>('impact')
  const [data, setData] = useState<ImpactResult | null>(cached?.data ?? null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<ApiError | null>(null)

  const runAll = async () => {
    setError(null)
    try {
      const crit = await api<CriticalResult>('/critical' + qs({ top: 10 }))
      const cands = crit.items.map((i) => i.airportId)
      setProgress({ done: 0, total: cands.length })
      for (let i = 0; i < cands.length; i++) {
        await api<ImpactResult>('/impact-ranking' + qs({ candidates: [cands[i]] }))
        setProgress({ done: i + 1, total: cands.length })
      }
      const res = await api<ImpactResult>('/impact-ranking' + qs({ candidates: cands }))
      cacheSet('impact', res)
      setData(res)
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN', String(e)))
    } finally {
      setProgress(null)
    }
  }

  const items = data?.items ?? []
  const maxLoss = Math.max(0.0001, ...items.map((i) => i.lossPct ?? 0))
  const top = items[0]
  return (
    <>
      <PageHead
        title="Simulasi penutupan"
        finding={top ? <>Menutup <span className="mono">{top.code}</span> paling merusak jaringan: <b className="neg">{pct(top.lossPct)}</b> pasangan bandara terputus.</> : 'Bandara mana yang paling merusak jaringan bila ditutup? Hitung untuk 10 bandara transit terpenting.'}
        actions={<>{data?.computedAt && <span className="small muted">Dihitung {time(data.computedAt)}</span>}<button className="btn primary" onClick={runAll} disabled={!!progress}>Hitung ranking 10 kandidat</button></>}
      />
      <SimTabs tab="ranking" />
      {progress && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }} role="status">
          <div className="progress"><i style={{ width: `${(100 * progress.done) / Math.max(progress.total, 1)}%` }} /></div>
          <span className="small muted">Menghitung {progress.done} dari {progress.total}</span>
        </div>
      )}
      <Block title="Ranking dampak penutupan" flush>
        {error ? <BlockError error={error} what="Ranking" onRetry={runAll} />
          : progress && !data ? <TableSkeleton rows={10} cols={6} />
          : !data ? <p className="block-note">Belum dihitung. Klik "Hitung ranking 10 kandidat" untuk mensimulasikan penutupan tiap bandara satu per satu.</p>
          : (
            <table className="data">
              <thead><tr><th>#</th><th>Kode</th><th>Bandara</th><th className="num"><Term tip={TIPS.transit}>Skor transit</Term></th><th className="num"><Term tip={TIPS.loss}>Konektivitas hilang</Term></th><th className="num">Bandara terisolasi</th><th><span className="sr-only">Aksi</span></th></tr></thead>
              <tbody>
                {items.map((i, idx) => (
                  <tr key={i.airportId} className="two">
                    <td className="muted">{i.rank}</td>
                    <td className="mono">{i.code}</td>
                    <td>{i.name}<span className="sub">{[i.city, i.country].filter(Boolean).join(' · ')}</span></td>
                    <td className="num">{num(i.betweenness)}<span className="sub">peringkat {i.betweennessRank ?? '–'}</span></td>
                    <td className="num" style={{ width: 170 }}><span className={idx === 0 ? 'neg' : ''}>{pct(i.lossPct, 2)}</span><span className="sub">{num(i.R0 - i.R1)} dari {num(i.R0)} pasangan</span><Bar value={(i.lossPct ?? 0) / maxLoss} neg={idx === 0} /></td>
                    <td className="num">{num(i.isolated)}</td>
                    <td className="num"><button className="link-btn" aria-label={`Buka simulasi penutupan ${i.code}`} onClick={() => navigate(`/app/simulasi?closed=${i.airportId}&run=1`)}>Buka simulasi</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </Block>
      {data && <p className="small muted">Kandidat: 10 bandara transit terpenting, masing-masing ditutup sendiri-sendiri. Konektivitas hilang adalah persentase pasangan bandara yang tadinya terhubung tetapi kini tidak.</p>}
    </>
  )
}
