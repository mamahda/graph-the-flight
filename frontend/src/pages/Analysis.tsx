import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AirportCombobox } from '../components/AirportCombobox'
import { Bar, Block, BlockError, PageHead, QTag, TableSkeleton } from '../components/Block'
import { Dialog, Segmented } from '../components/Controls'
import { KpiStrip } from '../components/Kpi'
import { MapView, type MapRoute } from '../components/MapView'
import { Term, TIPS } from '../components/Term'
import { api, ApiError, del, post, qs } from '../lib/api'
import { date, km, num, pct, place } from '../lib/format'
import { cacheDrop, useNetwork, useQuery, useToast } from '../lib/state'
import type { AircraftResult, DependencyResult, NewRoutesResult, PotentialRouteItem, PotentialRoutesResult, SavePotentialRoutesResult, Scenario, SubstituteResult } from '../lib/types'
import { COUNTRIES } from './Airports'

export type AnalysisTab = 'rute-baru' | 'ketergantungan' | 'pengganti' | 'pesawat'

const TABS: { tab: AnalysisTab; label: string; q: string }[] = [
  { tab: 'rute-baru', label: 'Rute baru', q: 'Q2' },
  { tab: 'ketergantungan', label: 'Ketergantungan hub', q: 'Q4' },
  { tab: 'pengganti', label: 'Bandara pengganti', q: 'Q5' },
  { tab: 'pesawat', label: 'Jenis pesawat', q: 'Q8' },
]

/** Halaman analisis untuk pertanyaan Q2, Q4, Q5, dan Q8 (daftar pertanyaan final). */
export default function Analysis({ tab }: { tab: AnalysisTab }) {
  return (
    <>
      <PageHead title="Analisis jaringan" />
      <nav className="tabs" aria-label="Jenis analisis">
        {TABS.map((t) => (
          <Link key={t.tab} to={`/app/analisis/${t.tab}`} className={tab === t.tab ? 'active' : ''} aria-current={tab === t.tab ? 'page' : undefined}>
            {t.label}<QTag q={t.q} />
          </Link>
        ))}
      </nav>
      {tab === 'rute-baru' && <NewRoutes />}
      {tab === 'ketergantungan' && <Dependency />}
      {tab === 'pengganti' && <Substitutes />}
      {tab === 'pesawat' && <Aircraft />}
    </>
  )
}

function useParam(params: URLSearchParams, setParams: (p: URLSearchParams, o?: { replace?: boolean }) => void) {
  return (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }
}

/* ======================================================================= Q2 */

type Scope = 'all' | 'domestic' | 'international'

function NewRoutes() {
  const [params, setParams] = useSearchParams()
  const set = useParam(params, setParams)
  const country = params.get('country') || ''
  const scope = (['domestic', 'international'].includes(params.get('scope') || '') ? params.get('scope') : 'all') as Scope
  const minKm = Number(params.get('minKm') ?? 300)
  const { net } = useNetwork()
  const { show } = useToast()
  const idByCode = useMemo(() => new Map((net?.airports ?? []).map((a) => [a.code, a.airportId])), [net])

  const key = `new-routes:${country}:${scope}:${minKm}`
  const q = useQuery<NewRoutesResult>(key, () => api<NewRoutesResult>('/new-routes' + qs({ country: country || null, scope, minKm, k: 20 })))
  const savedQ = useQuery<PotentialRoutesResult>('potential-routes', () => api<PotentialRoutesResult>('/potential-routes'))
  const items = q.data?.items ?? []
  const savedItems = savedQ.data?.items ?? []

  const savedKeys = useMemo(() => {
    const s = new Set<string>()
    for (const r of savedItems) {
      s.add(`${r.from.airportId}-${r.to.airportId}`)
      s.add(`${r.to.airportId}-${r.from.airportId}`)
    }
    return s
  }, [savedItems])

  const [sel, setSel] = useState<{ src: 'rec' | 'saved'; idx: number }>({ src: 'rec', idx: 0 })
  const [saving, setSaving] = useState(false)
  const [deletingKey, setDeletingKey] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearErr, setClearErr] = useState('')

  const row = sel.src === 'saved'
    ? (savedItems[sel.idx] ?? items[0])
    : (items[Math.min(sel.idx, Math.max(items.length - 1, 0))] ?? savedItems[0])
  const maxHubs = Math.max(1, ...items.map((i) => i.commonHubs))

  const saveToNeo4j = async () => {
    setSaving(true)
    try {
      const res = await post<SavePotentialRoutesResult>('/potential-routes', {
        country: country || null,
        scope,
        minKm,
        k: 20,
      })
      cacheDrop('stats')
      savedQ.reload()
      show({ text: `${num(res.saved)} rute potensial disimpan ke Neo4j (total ${num(res.total)} tersimpan)` })
    } catch (e) {
      show({ text: e instanceof ApiError ? e.message : 'Gagal menyimpan rute potensial ke Neo4j' })
    } finally {
      setSaving(false)
    }
  }

  const removeOne = async (item: PotentialRouteItem) => {
    const k = `${item.from.airportId}-${item.to.airportId}`
    setDeletingKey(k)
    try {
      await del(`/potential-routes/${item.from.airportId}/${item.to.airportId}`)
      cacheDrop('stats')
      savedQ.reload()
      show({ text: `Rute potensial ${item.from.code} ↔ ${item.to.code} dihapus dari Neo4j` })
    } catch (e) {
      show({ text: e instanceof ApiError ? e.message : 'Gagal menghapus rute potensial' })
    } finally {
      setDeletingKey(null)
    }
  }

  const routes: MapRoute[] = row
    ? [
        ...row.hubs
          .map((c) => idByCode.get(c))
          .filter((h): h is number => h !== undefined)
          .map((h) => ({ ids: [row.from.airportId, h, row.to.airportId], kind: 'alt' as const, key: `h${h}` })),
        { ids: [row.from.airportId, row.to.airportId], kind: 'focus', key: 'direct' },
      ]
    : []

  return (
    <>
      <p className="finding-line">
        Pasangan bandara yang <b>belum punya rute langsung</b> tetapi sudah terhubung lewat banyak bandara transit yang sama. Diurutkan menurut jumlah transit bersama, lalu penghematan jarak bila dibuka rute langsung.
      </p>
      <div className="input-row">
        <div className="field">
          <label htmlFor="nr-country">Negara (asal atau tujuan)</label>
          <select id="nr-country" className="select" value={country} onChange={(e) => { setSel({ src: 'rec', idx: 0 }); set('country', e.target.value) }}>
            <option value="">Semua negara</option>
            {COUNTRIES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div className="field">
          <span className="field-label">Jenis rute</span>
          <Segmented<Scope> label="Jenis rute" value={scope} onChange={(v) => { setSel({ src: 'rec', idx: 0 }); set('scope', v === 'all' ? '' : v) }} options={[{ value: 'all', label: 'Semua' }, { value: 'domestic', label: 'Domestik' }, { value: 'international', label: 'Internasional' }]} />
        </div>
        <div className="field">
          <label htmlFor="nr-min">Jarak langsung minimal</label>
          <select id="nr-min" className="select" value={minKm} onChange={(e) => { setSel({ src: 'rec', idx: 0 }); set('minKm', e.target.value === '300' ? '' : e.target.value) }}>
            {[0, 300, 500, 1000].map((v) => <option key={v} value={v}>{v === 0 ? 'Tanpa batas' : `${num(v)} km`}</option>)}
          </select>
        </div>
      </div>
      <div className="grid-2-1">
        <Block
          title="Rekomendasi pembukaan rute langsung"
          flush
          actions={
            <button
              className="btn primary"
              type="button"
              disabled={saving || q.loading || items.length === 0}
              onClick={saveToNeo4j}
            >
              {saving ? 'Menyimpan…' : 'Simpan ke Neo4j'}
            </button>
          }
        >
          {q.error ? <BlockError error={q.error} what="Rekomendasi rute" onRetry={q.reload} lastOk={q.at} />
            : q.loading && !q.data ? <TableSkeleton rows={8} cols={6} />
            : items.length === 0 ? <p className="block-note">Tidak ada pasangan bandara yang cocok dengan saringan ini.</p>
            : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Rekomendasi rute baru">
                <table className="data">
                  <thead>
                    <tr>
                      <th>#</th><th>Pasangan bandara</th>
                      <th className="num"><Term tip={TIPS.commonHubs}>Transit bersama</Term></th>
                      <th className="num">Jarak langsung</th>
                      <th className="num">Lewat transit</th>
                      <th className="num"><Term tip={TIPS.saving}>Hemat jarak</Term></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i, idx) => {
                      const isSaved = savedKeys.has(`${i.from.airportId}-${i.to.airportId}`)
                      return (
                        <tr key={`${i.from.airportId}-${i.to.airportId}`} className={'clickable two' + (row === i ? ' hover' : '')} tabIndex={0} onClick={() => setSel({ src: 'rec', idx })} onKeyDown={(e) => e.key === 'Enter' && setSel({ src: 'rec', idx })}>
                          <td className="muted">{i.rank}</td>
                          <td>
                            <span className="mono">{i.from.code}</span> ↔ <span className="mono">{i.to.code}</span>
                            {' '}<span className={'pill' + (i.domestic ? '' : ' accent')} style={{ height: 20, marginLeft: 4 }}>{i.domestic ? 'Domestik' : 'Internasional'}</span>
                            {isSaved && <span className="pill pos" style={{ height: 20, marginLeft: 4 }}>Tersimpan</span>}
                            <span className="sub">{i.from.city} – {i.to.city}</span>
                          </td>
                          <td className="num" style={{ width: 150 }}>{num(i.commonHubs)}<span className="sub mono">{i.hubs.join(' ')}{i.commonHubs > i.hubs.length ? ' …' : ''}</span><Bar value={i.commonHubs / maxHubs} top={idx === 0} /></td>
                          <td className="num">{km(i.directKm)} km</td>
                          <td className="num">{km(i.transitKm)} km</td>
                          <td className="num">{km(i.savingKm)} km<span className="sub">{pct(i.savingPct)}</span></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
        </Block>
        <div className="sticky map-col">
          <Block title={row ? <>Usulan <span className="mono">{row.from.code}</span> ↔ <span className="mono">{row.to.code}</span></> : 'Peta usulan'} flush>
            <MapView height={460} edges="none" routes={routes} label="Peta usulan rute langsung dan bandara transit bersama" />
            {row && (
              <p className="block-note small">
                Garis biru: usulan rute langsung {km(row.directKm)} km. Garis abu-abu: rute lewat bandara transit bersama yang sudah ada, terpendek {km(row.transitKm)} km.
              </p>
            )}
          </Block>
        </div>
      </div>

      <Block
        title={<>Rute potensial tersimpan di Neo4j <span className="mono small muted" style={{ fontWeight: 400 }}>POTENTIAL_ROUTE</span></>}
        flush
        actions={
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="small muted">{num(savedItems.length)} rute tersimpan</span>
            {savedItems.length > 0 && (
              <button className="btn" type="button" onClick={() => setConfirmClear(true)}>Hapus semua</button>
            )}
          </span>
        }
      >
        {savedQ.error ? <BlockError error={savedQ.error} what="Rute potensial tersimpan" onRetry={savedQ.reload} lastOk={savedQ.at} />
          : savedQ.loading && !savedQ.data ? <TableSkeleton rows={4} cols={7} />
          : savedItems.length === 0 ? (
            <p className="block-note">
              Belum ada rute potensial tersimpan di Neo4j. Klik <b>Simpan ke Neo4j</b> di atas untuk menyimpan hasil rekomendasi Q2 sebagai relasi <span className="mono">POTENTIAL_ROUTE</span> menggunakan <span className="mono">MERGE</span>.
            </p>
          ) : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Rute potensial tersimpan di Neo4j">
              <table className="data">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Pasangan bandara</th>
                    <th className="num">Transit bersama</th>
                    <th className="num">Jarak langsung</th>
                    <th className="num">Lewat transit</th>
                    <th className="num">Hemat jarak</th>
                    <th>Diperbarui</th>
                    <th><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody>
                  {savedItems.map((i, idx) => {
                    const rowKey = `${i.from.airportId}-${i.to.airportId}`
                    return (
                      <tr key={rowKey} className={'clickable two' + (row === i ? ' hover' : '')} tabIndex={0} onClick={() => setSel({ src: 'saved', idx })} onKeyDown={(e) => e.key === 'Enter' && setSel({ src: 'saved', idx })}>
                        <td className="muted">{i.rank}</td>
                        <td>
                          <span className="mono">{i.from.code}</span> ↔ <span className="mono">{i.to.code}</span>
                          {' '}<span className={'pill' + (i.domestic ? '' : ' accent')} style={{ height: 20, marginLeft: 4 }}>{i.domestic ? 'Domestik' : 'Internasional'}</span>
                          <span className="sub">{i.from.city} – {i.to.city}</span>
                        </td>
                        <td className="num">{num(i.commonHubs)}<span className="sub mono">{i.hubs.join(' ')}{i.commonHubs > i.hubs.length ? ' …' : ''}</span></td>
                        <td className="num">{km(i.directKm)} km</td>
                        <td className="num">{km(i.transitKm)} km</td>
                        <td className="num">{km(i.savingKm)} km<span className="sub">{pct(i.savingPct)}</span></td>
                        <td className="mono small">{i.updatedAt ? date(i.updatedAt) : '–'}</td>
                        <td className="num" onClick={(e) => e.stopPropagation()}>
                          <button
                            className="btn"
                            type="button"
                            disabled={deletingKey === rowKey}
                            onClick={() => removeOne(i)}
                          >
                            {deletingKey === rowKey ? '…' : 'Hapus'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
      </Block>

      {confirmClear && (
        <Dialog
          title="Hapus semua rute potensial"
          onClose={() => { setConfirmClear(false); setClearErr('') }}
          actions={<>
            <button className="btn" onClick={() => { setConfirmClear(false); setClearErr('') }}>Batal</button>
            <button
              className="btn primary"
              style={{ background: 'var(--negative)', borderColor: 'var(--negative)' }}
              onClick={async () => {
                try {
                  const res = await del<{ deleted: number }>('/potential-routes')
                  cacheDrop('stats')
                  setConfirmClear(false)
                  setClearErr('')
                  savedQ.reload()
                  show({ text: `${num(res.deleted)} rute potensial dihapus dari Neo4j` })
                } catch (e) {
                  setClearErr(e instanceof ApiError ? e.message : 'Gagal menghapus')
                }
              }}
            >
              Hapus semua
            </button>
          </>}
        >
          <p>Hapus seluruh <b>{num(savedItems.length)}</b> relasi <span className="mono">POTENTIAL_ROUTE</span> dari Neo4j? Data bandara dan rute asli (<span className="mono">FLIES_TO</span>) tidak berubah.</p>
          {clearErr && <p className="small neg" role="alert">{clearErr}</p>}
        </Dialog>
      )}

      <p className="small muted">Ranking ini menunjukkan potensi struktural jaringan, bukan permintaan penumpang. Jarak langsung dihitung Haversine (R = 6.371 km) dari koordinat bandara. Penyimpanan memakai relasi terpisah <span className="mono">POTENTIAL_ROUTE</span> dengan <span className="mono">MERGE</span> agar tidak mengubah rute asli <span className="mono">FLIES_TO</span> maupun membuat duplikat.</p>
    </>
  )
}

/* ======================================================================= Q4 */

function Dependency() {
  const q = useQuery<DependencyResult>('hub-dependency', () => api<DependencyResult>('/hub-dependency'))
  const navigate = useNavigate()
  const d = q.data
  const items = d?.items ?? []
  const multi = items.filter((i) => !i.singleAirport)
  const top = multi[0]
  const topCentral = [...multi].sort((a, b) => (b.centralityPct ?? 0) - (a.centralityPct ?? 0))[0]
  const least = multi[multi.length - 1]
  // Gabungan kedua indikator: rata-rata ketergantungan tujuan dan porsi transit.
  const both = [...multi].sort((a, b) => (b.dependencyPct + (b.centralityPct ?? 0)) - (a.dependencyPct + (a.centralityPct ?? 0)))[0]
  const [open, setOpen] = useState<string | null>(null)
  const detail = items.find((i) => i.country === (open ?? both?.country))

  return (
    <>
      <p className="finding-line">
        {both && top ? (
          <>
            Bila kedua indikator digabung, <b>{both.country}</b> paling bergantung pada satu hub: <b>{pct(both.dependencyPct)}</b> tujuan internasionalnya hanya dilayani <span className="mono">{both.hub?.code}</span> dan <b>{pct(both.centralityPct)}</b> peran transitnya ada di <span className="mono">{both.centralityHub?.code}</span>.
            {top !== both && <> Ketergantungan tujuan tertinggi ada di {top.country} ({pct(top.dependencyPct)} lewat <span className="mono">{top.hub?.code}</span>).</>}
            {least && <> Yang paling tersebar adalah <b>{least.country}</b> ({pct(least.dependencyPct)}).</>}
          </>
        ) : 'Ketergantungan tiap negara pada satu bandara hub untuk konektivitas internasionalnya.'}
      </p>
      {q.error && !d ? <Block><BlockError error={q.error} what="Ketergantungan hub" onRetry={q.reload} lastOk={q.at} /></Block> : (
        <>
          <KpiStrip
            loading={q.loading && !d}
            items={[
              { label: 'Paling bergantung (gabungan)', value: both?.country, sub: both && `${pct(both.dependencyPct)} tujuan · ${pct(both.centralityPct)} transit` },
              { label: 'Koneksi internasional', value: d && num(d.region.connections), sub: d?.region.name ? `antarnegara ${d.region.name}` : 'rute langsung antarnegara' },
              { label: 'Dari 5 bandara kritis (Q3)', value: d && pct(d.region.top5Pct), sub: d && d.region.top5.map((a) => a.code).join(', ') },
              { label: <Term tip={TIPS.dependency}>Ketergantungan tujuan tertinggi</Term>, value: top && `${top.country}`, sub: top && `${pct(top.dependencyPct)} lewat ${top.hub?.code}` },
              { label: <Term tip={TIPS.centralityShare}>Peran transit terpusat</Term>, value: topCentral && topCentral.country, sub: topCentral && `${pct(topCentral.centralityPct)} di ${topCentral.centralityHub?.code}` },
            ]}
          />
          <div className="grid-2-1">
            <Block title="Ketergantungan negara terhadap hub utama" flush>
              {q.loading && !d ? <TableSkeleton rows={11} cols={6} /> : (
                <div className="table-scroll" tabIndex={0} role="region" aria-label="Ketergantungan negara">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Negara</th>
                        <th className="num">Bandara</th>
                        <th className="num">Tujuan internasional</th>
                        <th>Hub utama</th>
                        <th className="num"><Term tip={TIPS.dependency}>Ketergantungan</Term></th>
                        <th className="num"><Term tip={TIPS.centralityShare}>Porsi transit</Term></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((i) => (
                        <tr key={i.country} className={'clickable two' + (detail === i ? ' hover' : '')} tabIndex={0} onClick={() => setOpen(i.country)} onKeyDown={(e) => e.key === 'Enter' && setOpen(i.country)}>
                          <td>{i.country}{i.singleAirport && <span className="sub">1 bandara, otomatis 100%</span>}</td>
                          <td className="num">{num(i.airports)}</td>
                          <td className="num">{num(i.intlDestinations)}</td>
                          <td><span className="mono">{i.hub?.code ?? '–'}</span><span className="sub">{num(i.exclusive)} tujuan eksklusif</span></td>
                          <td className="num" style={{ width: 140 }}><span className={!i.singleAirport && i === top ? 'neg' : ''}>{pct(i.dependencyPct)}</span>{!i.singleAirport && <Bar value={i.dependencyPct / 100} neg={i === top} />}</td>
                          <td className="num" style={{ width: 140 }}>{pct(i.centralityPct)}<span className="sub mono">{i.centralityHub?.code ?? 'tidak ada transit'}</span>{!i.singleAirport && i.centralityPct != null && <Bar value={i.centralityPct / 100} />}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Block>
            <div className="sticky map-col">
              <Block title={detail ? `Rincian ${detail.country}` : 'Rincian negara'} flush>
                {detail ? (
                  <>
                    <MapView
                      height={280}
                      edges="none"
                      airportIds={detail.byAirport.map((a) => a.airportId)}
                      marked={detail.hub ? [detail.hub.airportId] : []}
                      fit={detail.byAirport.map((a) => a.airportId)}
                      label={`Bandara ${detail.country} yang punya rute internasional`}
                    />
                    <table className="data">
                      <thead><tr><th>Bandara</th><th className="num">Tujuan internasional</th><th className="num">Eksklusif</th></tr></thead>
                      <tbody>
                        {detail.byAirport.map((a) => (
                          <tr key={a.airportId} className="clickable two" tabIndex={0} onClick={() => navigate(`/app/bandara/${a.airportId}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/bandara/${a.airportId}`)}>
                            <td><span className="mono">{a.code}</span> <span className="muted small">{a.city}</span></td>
                            <td className="num">{num(a.destinations)}</td>
                            <td className="num">{num(a.exclusive)}{a.exclusiveCodes.length > 0 && <span className="sub mono">{a.exclusiveCodes.slice(0, 6).join(' ')}{a.exclusiveCodes.length > 6 ? ' …' : ''}</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                ) : <p className="block-note">Pilih negara untuk melihat bandara yang melayani rute internasionalnya.</p>}
              </Block>
            </div>
          </div>
          <p className="small muted">"Internasional" berarti rute ke negara Asia Tenggara lain, sesuai cakupan data. Hub utama kolom Ketergantungan adalah bandara dengan tujuan eksklusif terbanyak; porsi transit memakai skor betweenness Q3.</p>
        </>
      )}
    </>
  )
}

/* ======================================================================= Q5 */

type Source = 'airport' | 'scenario'

function Substitutes() {
  const [params, setParams] = useSearchParams()
  const set = useParam(params, setParams)
  const navigate = useNavigate()
  const source: Source = params.get('scenario') || params.get('source') === 'scenario' ? 'scenario' : 'airport'
  const airport = params.get('airport') ? Number(params.get('airport')) : null
  const scenario = params.get('scenario') || ''
  const maxKm = params.get('maxKm') ?? '1000'

  const scen = useQuery<Scenario[]>(source === 'scenario' ? 'scenarios' : null, () => api<Scenario[]>('/scenarios'))
  const chosen = scen.data?.find((s) => s.scenarioId === scenario)

  const ready = source === 'airport' ? airport != null : !!scenario
  const key = ready ? `substitutes:${source === 'scenario' ? scenario : ''}:${airport ?? ''}:${maxKm}` : null
  const q = useQuery<SubstituteResult>(key, () =>
    api<SubstituteResult>('/substitutes' + qs({ airport, scenario: source === 'scenario' ? scenario : null, maxKm: maxKm === 'all' ? null : maxKm, k: 10 })))
  const d = q.data
  const items = d?.items ?? []
  const best = items[0]

  const setSource = (s: Source) => {
    const p = new URLSearchParams(params)
    p.delete('scenario')
    p.delete('airport')
    if (s === 'scenario') p.set('source', 'scenario')
    else p.delete('source')
    setParams(p, { replace: true })
  }

  return (
    <>
      <p className="finding-line">
        {best && d ? (
          <>
            Bila <span className="mono">{d.target.code}</span> ditutup, kandidat pengganti terkuat adalah <b>{best.code}</b> ({best.city}): melayani <b>{pct(best.coverage * 100)}</b> tujuan <span className="mono">{d.target.code}</span>, berjarak {km(best.km)} km.
          </>
        ) : 'Cari bandara yang paling mampu menggantikan bandara yang ditutup, berdasarkan cakupan dan kemiripan tujuan serta jarak.'}
      </p>
      <div className="input-row">
        <div className="field">
          <span className="field-label">Bandara ditutup dari</span>
          <Segmented<Source> label="Sumber bandara ditutup" value={source} onChange={setSource} options={[{ value: 'airport', label: 'Pilih bandara' }, { value: 'scenario', label: 'Skenario tersimpan' }]} />
        </div>
        {source === 'airport' ? (
          <div className="field">
            <label>Bandara ditutup</label>
            <AirportCombobox ariaLabel="Bandara ditutup" value={airport} width={260} onSelect={(h) => set('airport', String(h.airportId))} onClear={() => set('airport', '')} />
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="sub-scen">Skenario (DisruptionScenario)</label>
              <select id="sub-scen" className="select" value={scenario} onChange={(e) => { const p = new URLSearchParams(params); p.delete('airport'); if (e.target.value) p.set('scenario', e.target.value); else p.delete('scenario'); setParams(p, { replace: true }) }}>
                <option value="">{scen.data?.length === 0 ? 'Belum ada skenario' : 'Pilih skenario'}</option>
                {(scen.data ?? []).map((s) => <option key={s.scenarioId} value={s.scenarioId}>{s.scenarioId} · {s.name}</option>)}
              </select>
            </div>
            {chosen && chosen.closed.length > 1 && (
              <div className="field">
                <label htmlFor="sub-target">Bandara terdampak</label>
                <select id="sub-target" className="select" value={airport ?? d?.target.airportId ?? chosen.closed[0].airportId} onChange={(e) => set('airport', e.target.value)}>
                  {chosen.closed.map((c) => <option key={c.airportId} value={c.airportId}>{c.code}</option>)}
                </select>
              </div>
            )}
          </>
        )}
        <div className="field">
          <label htmlFor="sub-km">Jarak maksimal</label>
          <select id="sub-km" className="select" value={maxKm} onChange={(e) => set('maxKm', e.target.value === '1000' ? '' : e.target.value)}>
            {['500', '1000', '2000', 'all'].map((v) => <option key={v} value={v}>{v === 'all' ? 'Tanpa batas' : `${num(Number(v))} km`}</option>)}
          </select>
        </div>
      </div>
      {source === 'scenario' && scen.data?.length === 0 && (
        <p className="small muted">Belum ada skenario tersimpan. Buat dari halaman <Link to="/app/simulasi">Simulasi</Link>, lalu kembali ke sini.</p>
      )}
      <div className="grid-2-1">
        <Block title={d ? <>Kandidat pengganti <span className="mono">{d.target.code}</span>{d.scenario ? ` · ${d.scenario.scenarioId}` : ''}</> : 'Kandidat pengganti'} flush>
          {!ready ? <p className="block-note">{source === 'airport' ? 'Pilih bandara yang ditutup.' : 'Pilih skenario tersimpan.'}</p>
            : q.error ? <BlockError error={q.error} what="Bandara pengganti" onRetry={q.reload} lastOk={q.at} />
            : q.loading && !d ? <TableSkeleton rows={8} cols={5} />
            : items.length === 0 ? <p className="block-note">Tidak ada bandara dengan tujuan yang sama dalam jarak ini. Coba perbesar jarak maksimal.</p>
            : (
              <table className="data">
                <thead>
                  <tr>
                    <th>#</th><th>Bandara pengganti</th>
                    <th className="num">Jarak</th>
                    <th className="num">Tujuan sama</th>
                    <th className="num"><Term tip={TIPS.coverage}>Coverage</Term></th>
                    <th className="num"><Term tip={TIPS.jaccard}>Jaccard</Term></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i, idx) => (
                    <tr key={i.airportId} className="clickable two" tabIndex={0} onClick={() => navigate(`/app/bandara/${i.airportId}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/bandara/${i.airportId}`)}>
                      <td className="muted">{i.rank}</td>
                      <td><span className="mono">{i.code}</span> {i.name}<span className="sub">{place(i.city, i.country)}</span></td>
                      <td className="num">{km(i.km)} km</td>
                      <td className="num">{num(i.common)} dari {num(i.targetDestinations)}<span className="sub">{num(i.candidateDestinations)} tujuan sendiri</span></td>
                      <td className="num" style={{ width: 130 }}>{pct(i.coverage * 100)}<Bar value={i.coverage} top={idx === 0} /></td>
                      <td className="num">{num(i.jaccard, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </Block>
        <div className="sticky map-col">
          <Block title="Peta bandara pengganti" flush>
            <MapView
              height={460}
              edges="none"
              closed={d ? d.closed.map((c) => c.airportId) : []}
              marked={items.slice(0, 5).map((i) => i.airportId)}
              fit={d ? [...d.closed.map((c) => c.airportId), ...items.slice(0, 5).map((i) => i.airportId)] : undefined}
              label="Peta bandara yang ditutup dan lima kandidat pengganti"
            />
          </Block>
        </div>
      </div>
      <p className="small muted">Urutan: coverage tertinggi, lalu Jaccard, lalu jarak terdekat. Bandara yang ditutup dikeluarkan dari daftar tujuan dan kandidat.</p>
    </>
  )
}

/* ======================================================================= Q8 */

function Aircraft() {
  const [params, setParams] = useSearchParams()
  const set = useParam(params, setParams)
  const minKm = Number(params.get('minKm') ?? 1500)
  const international = params.get('intl') !== '0'
  const strategic = params.get('strategic') === '1'
  const key = `aircraft:${minKm}:${international}:${strategic}`
  const q = useQuery<AircraftResult>(key, () => api<AircraftResult>('/aircraft-types' + qs({ minKm, international: String(international), strategic: String(strategic), k: 15 })))
  const d = q.data
  const items = d?.items ?? []
  const top = items[0]
  const maxRec = Math.max(1, ...items.map((i) => i.routeRecords))

  return (
    <>
      <p className="finding-line">
        {top && d ? (
          <>
            Pada {d.totals.records > 0 ? <b>{num(d.totals.records)}</b> : 'nol'} catatan rute {international ? 'internasional ' : ''}berjarak ≥ {num(minKm)} km{strategic ? ' yang melewati 10 bandara kritis' : ''}, jenis pesawat paling dominan adalah <b>{top.name ?? top.code}</b> ({pct(top.sharePct)} catatan rute).
          </>
        ) : 'Jenis pesawat yang paling sering tercatat pada rute jarak jauh dan rute strategis.'}
      </p>
      <div className="input-row">
        <div className="field">
          <label htmlFor="ac-min">Jarak minimal</label>
          <select id="ac-min" className="select" value={minKm} onChange={(e) => set('minKm', e.target.value === '1500' ? '' : e.target.value)}>
            {[0, 1000, 1500, 2000, 2500].map((v) => <option key={v} value={v}>{v === 0 ? 'Semua jarak' : `${num(v)} km`}</option>)}
          </select>
        </div>
        <div className="field">
          <span className="field-label">Jenis rute</span>
          <Segmented<'intl' | 'all'> label="Jenis rute" value={international ? 'intl' : 'all'} onChange={(v) => set('intl', v === 'all' ? '0' : '')} options={[{ value: 'intl', label: 'Antarnegara' }, { value: 'all', label: 'Semua' }]} />
        </div>
        <div className="field">
          <span className="field-label">Rute strategis</span>
          <Segmented<'yes' | 'no'> label="Rute strategis" value={strategic ? 'yes' : 'no'} onChange={(v) => set('strategic', v === 'yes' ? '1' : '')} options={[{ value: 'no', label: 'Semua bandara' }, { value: 'yes', label: 'Lewat 10 bandara kritis' }]} />
        </div>
      </div>
      {q.error && !d ? <Block><BlockError error={q.error} what="Jenis pesawat" onRetry={q.reload} lastOk={q.at} /></Block> : (
        <>
          <KpiStrip
            loading={q.loading && !d}
            items={[
              { label: <Term tip={TIPS.records}>Catatan rute</Term>, value: d && num(d.totals.records) },
              { label: 'Koneksi langsung', value: d && num(d.totals.connections), sub: 'pasangan bandara terarah' },
              { label: 'Jenis pesawat dominan', value: top && (top.name ?? top.code), sub: top && `${pct(top.sharePct)} catatan rute` },
              { label: 'Jenis pesawat tercatat', value: d && num(items.length), sub: items.length >= 15 ? '15 teratas ditampilkan' : undefined },
            ]}
          />
          <Block title="Jenis pesawat pada rute terpilih" flush>
            {q.loading && !d ? <TableSkeleton rows={8} cols={6} />
              : items.length === 0 ? <p className="block-note">Tidak ada rute yang cocok dengan saringan ini.</p>
              : (
                <table className="data">
                  <thead>
                    <tr>
                      <th>#</th><th>Kode</th><th>Jenis pesawat</th>
                      <th className="num"><Term tip={TIPS.records}>Catatan rute</Term></th>
                      <th className="num">Koneksi</th>
                      <th className="num">Rata-rata jarak</th>
                      <th className="num">Terjauh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i, idx) => (
                      <tr key={i.code} className="two">
                        <td className="muted">{i.rank}</td>
                        <td className="mono">{i.code}</td>
                        <td>{i.name ?? <span className="muted">Nama tidak tercatat</span>}</td>
                        <td className="num" style={{ width: 170 }}>{num(i.routeRecords)}<span className="sub">{pct(i.sharePct)} catatan rute</span><Bar value={i.routeRecords / maxRec} top={idx === 0} /></td>
                        <td className="num">{num(i.connections)}</td>
                        <td className="num">{km(i.avgKm)} km</td>
                        <td className="num">{km(i.maxKm)} km</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
          </Block>
          {d && d.strategicAirports.length > 0 && (
            <p className="small muted">Bandara kritis (10 teratas Q3): <span className="mono">{d.strategicAirports.map((a) => a.code).join(', ')}</span>.</p>
          )}
          <p className="small muted">Satu catatan rute bisa memakai lebih dari satu jenis pesawat, jadi jumlah persentase bisa melebihi 100%.</p>
        </>
      )}
    </>
  )
}
