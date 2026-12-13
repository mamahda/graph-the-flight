import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Bar, Block, BlockError, PageHead, Skel, TableSkeleton } from '../components/Block'
import { Segmented } from '../components/Controls'
import { IconReload } from '../components/Icons'
import { Term, TIPS } from '../components/Term'
import { MapView } from '../components/MapView'
import { api, qs } from '../lib/api'
import { num, time } from '../lib/format'
import { cacheDrop, useNetwork, useQuery } from '../lib/state'
import type { CriticalResult } from '../lib/types'

export const COUNTRIES = ['Brunei', 'Cambodia', 'Indonesia', 'Laos', 'Malaysia', 'Myanmar', 'Philippines', 'Singapore', 'Thailand', 'Timor-Leste', 'Vietnam']
type View = 'semua' | 'kritis'

export default function Airports() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'kritis' ? 'kritis' : 'semua'
  const country = params.get('country') || ''
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p) }

  return (
    <>
      <PageHead
        title="Bandara"
        finding={view === 'kritis'
          ? 'Bandara yang paling sering menjadi titik transit pada rute terpendek antar bandara lain.'
          : 'Semua bandara di jaringan, diurutkan menurut jumlah tujuan langsung. Klik bandara untuk melihat profilnya.'}
      />
      <div className="input-row">
        <div className="field">
          <span className="field-label">Tampilan</span>
          <Segmented<View> label="Tampilan daftar bandara" value={view} onChange={(v) => set('view', v === 'kritis' ? 'kritis' : '')} options={[{ value: 'semua', label: 'Semua bandara' }, { value: 'kritis', label: 'Bandara kritis' }]} />
        </div>
        <div className="field">
          <label htmlFor="country">Negara</label>
          <select id="country" className="select" value={country} onChange={(e) => set('country', e.target.value)}>
            <option value="">Semua negara</option>
            {COUNTRIES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        {view === 'kritis' && <CriticalControls params={params} set={set} />}
      </div>
      {view === 'kritis' ? <CriticalList country={country} params={params} /> : <AllAirports country={country} />}
    </>
  )
}

/* ------------------------------------------------------------------ semua bandara (dari data jaringan yang sudah dimuat) */
function AllAirports({ country }: { country: string }) {
  const navigate = useNavigate()
  const { net, error, reload } = useNetwork()
  const [q, setQ] = useState('')
  const [hover, setHover] = useState<number | null>(null)
  const items = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (net?.airports ?? [])
      .filter((a) => !country || a.country === country)
      .filter((a) => !t || [a.code, a.name, a.city ?? ''].some((s) => s.toLowerCase().includes(t)))
      .sort((a, b) => b.outDegree - a.outDegree || a.code.localeCompare(b.code))
  }, [net, country, q])
  const ids = useMemo(() => items.map((a) => a.airportId), [items])
  const max = Math.max(1, ...items.map((a) => a.outDegree))

  return (
    <div className="grid-2-1">
      <Block
        title={`${num(items.length)} bandara${country ? ` · ${country}` : ''}`}
        actions={<input className="input list-filter" type="search" placeholder="Saring kode, nama, atau kota" aria-label="Saring daftar bandara" value={q} onChange={(e) => setQ(e.target.value)} />}
        flush
      >
        {error ? <BlockError error={error} what="Daftar bandara" onRetry={reload} />
          : !net ? <TableSkeleton rows={8} cols={4} />
          : items.length === 0 ? <p className="block-note">Tidak ada bandara yang cocok dengan saringan ini.</p>
          : (
            <table className="data">
              <thead><tr><th>Kode</th><th>Bandara</th><th className="num">Tujuan langsung</th><th className="num">Rute masuk</th></tr></thead>
              <tbody>
                {items.map((a) => (
                  <tr
                    key={a.airportId}
                    className={'clickable' + (hover === a.airportId ? ' hover' : '')}
                    tabIndex={0}
                    onMouseEnter={() => setHover(a.airportId)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => navigate(`/app/bandara/${a.airportId}`)}
                    onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/bandara/${a.airportId}`)}
                  >
                    <td className="mono">{a.code}</td>
                    <td>{a.name}<span className="sub">{[a.city, a.country].filter(Boolean).join(' · ')}</span></td>
                    <td className="num" style={{ width: 150 }}>{num(a.outDegree)}<Bar value={a.outDegree / max} /></td>
                    <td className="num">{num(a.inDegree)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </Block>
      <div className="sticky map-col">
        <Block title="Peta bandara" flush>
          <MapView height={460} edges="none" airportIds={net ? ids : undefined} hoverId={hover} onHover={setHover} fit={country || q ? ids : undefined} label="Peta bandara dalam daftar" />
        </Block>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ bandara kritis (peringkat skor transit) */
const topOf = (p: URLSearchParams) => ([10, 20, 50].includes(Number(p.get('top'))) ? Number(p.get('top')) : 20)

function CriticalControls({ params, set }: { params: URLSearchParams; set: (k: string, v: string) => void }) {
  const navigate = useNavigate()
  return (
    <>
      <div className="field">
        <label htmlFor="top">Tampilkan</label>
        <select id="top" className="select" value={topOf(params)} onChange={(e) => set('top', e.target.value)}>
          {[10, 20, 50].map((v) => <option key={v} value={v}>{v} teratas</option>)}
        </select>
      </div>
      <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => navigate('/app/simulasi/ranking')}>Ranking dampak penutupan</button>
    </>
  )
}

function CriticalList({ country, params }: { country: string; params: URLSearchParams }) {
  const navigate = useNavigate()
  const top = topOf(params)
  const [refresh, setRefresh] = useState(0)
  const key = `critical:${top}:${country}:${refresh}`
  const q = useQuery<CriticalResult>(key, () => api<CriticalResult>('/critical' + qs({ top, country, refresh: refresh ? 'true' : null })))
  const [hover, setHover] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)

  const d = q.data
  const items = d?.items ?? []
  const sizeBy = useMemo(() => new Map(items.map((i) => [i.airportId, i.normalized])), [items])
  const [a, b, c] = items

  return (
    <>
      {a && b ? (
        <p className="finding-line">
          <span className="mono">{a.code}</span>, <span className="mono">{b.code}</span>{c && <>, dan <span className="mono">{c.code}</span></>} adalah titik transit terpenting{country ? ` di ${country}` : ''}; peran <span className="mono">{a.code}</span> <b>{num(a.score / b.score, 1)}×</b> bandara kedua.
        </p>
      ) : q.loading ? <Skel w={380} /> : null}
      <div className="grid-2-1">
        <Block
          title={`${top} bandara transit terpenting${country ? ` · ${country}` : ''}`}
          actions={
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="small muted">Dihitung {d ? time(d.computedAt) : '–'}</span>
              <button className="btn icon" aria-label="Muat ulang ranking" onClick={() => { cacheDrop('critical:'); setRefresh((r) => r + 1) }}><IconReload /></button>
            </span>
          }
          flush
        >
          {q.error ? <BlockError error={q.error} what="Ranking" onRetry={q.reload} lastOk={q.at} />
            : q.loading && !d ? <TableSkeleton rows={8} cols={5} />
            : items.length === 0 ? <p className="block-note">Tidak ada bandara untuk filter ini.</p>
            : (
              <table className="data">
                <thead><tr><th>#</th><th>Kode</th><th>Bandara</th><th className="num">Tujuan langsung</th><th className="num"><Term tip={TIPS.transit}>Skor transit</Term></th><th><span className="sr-only">Aksi</span></th></tr></thead>
                <tbody>
                  {items.map((i, idx) => (
                    <tr
                      key={i.airportId}
                      className={'clickable' + (hover === i.airportId ? ' hover' : '') + (focus === i.airportId ? ' selected' : '')}
                      onMouseEnter={() => setHover(i.airportId)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => setFocus(i.airportId)}
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && setFocus(i.airportId)}
                    >
                      <td className="muted">{i.rank}</td>
                      <td className="mono">{i.code}</td>
                      <td>{i.name}<span className="sub">{[i.city, i.country].filter(Boolean).join(' · ')}</span></td>
                      <td className="num">{num(i.outDegree)}</td>
                      <td className="num" style={{ width: 150 }} title={`${num(i.normalized * 100, 0)}% dari skor tertinggi`}>{num(i.score)}<Bar value={i.normalized} top={idx === 0} /></td>
                      <td className="num"><button className="link-btn" aria-label={`Simulasikan penutupan ${i.code}`} onClick={(e) => { e.stopPropagation(); navigate(`/app/simulasi?closed=${i.airportId}&run=1`) }}>Simulasikan</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </Block>
        <div className="sticky map-col">
          <Block title="Peta bandara transit" flush>
            <MapView height={460} edges="all" airportIds={items.length ? items.map((i) => i.airportId) : undefined} sizeBy={sizeBy} hoverId={hover} onHover={setHover} focusId={focus} fit={items.map((i) => i.airportId)} marked={items.slice(0, 5).map((i) => i.airportId)} />
          </Block>
        </div>
      </div>
    </>
  )
}
