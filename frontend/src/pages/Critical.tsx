import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Bar, Block, BlockError, PageHead, Skel, TableSkeleton } from '../components/Block'
import { IconReload } from '../components/Icons'
import { Term, TIPS } from '../components/Term'
import { MapView } from '../components/MapView'
import { api, qs } from '../lib/api'
import { num, time } from '../lib/format'
import { cacheDrop, useQuery } from '../lib/state'
import type { CriticalResult } from '../lib/types'

const COUNTRIES = ['Brunei', 'Cambodia', 'Indonesia', 'Laos', 'Malaysia', 'Myanmar', 'Philippines', 'Singapore', 'Thailand', 'Timor-Leste', 'Vietnam']

export default function Critical() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const top = [10, 20, 50].includes(Number(params.get('top'))) ? Number(params.get('top')) : 20
  const country = params.get('country') || ''
  const [refresh, setRefresh] = useState(0)
  const key = `critical:${top}:${country}:${refresh}`
  const q = useQuery<CriticalResult>(key, () => api<CriticalResult>('/critical' + qs({ top, country, refresh: refresh ? 'true' : null })))
  const [hover, setHover] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)

  const d = q.data
  const items = d?.items ?? []
  const sizeBy = useMemo(() => new Map(items.map((i) => [i.airportId, i.normalized])), [items])
  const [a, b, c] = items
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p) }

  return (
    <>
      <PageHead
        title="Bandara kritis"
        finding={a && b ? (
          <><span className="mono">{a.code}</span>, <span className="mono">{b.code}</span>{c && <>, dan <span className="mono">{c.code}</span></>} adalah titik transit terpenting{country ? ` di ${country}` : ''}; peran <span className="mono">{a.code}</span> <b>{num(a.score / b.score, 1)}×</b> bandara kedua.</>
        ) : q.loading ? <Skel w={380} /> : 'Bandara yang paling sering menjadi titik transit pada rute terpendek antar bandara lain.'}
        actions={<button className="btn primary" onClick={() => navigate('/app/simulasi/ranking')}>Ranking dampak penutupan</button>}
      />
      <div className="input-row">
        <div className="field">
          <label htmlFor="top">Tampilkan</label>
          <select id="top" className="select" value={top} onChange={(e) => set('top', e.target.value)}>
            {[10, 20, 50].map((v) => <option key={v} value={v}>{v} teratas</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="country">Negara</label>
          <select id="country" className="select" value={country} onChange={(e) => set('country', e.target.value)}>
            <option value="">Semua negara</option>
            {COUNTRIES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="small muted">Dihitung {d ? time(d.computedAt) : '–'}</span>
          <button className="btn icon" aria-label="Muat ulang ranking" onClick={() => { cacheDrop('critical:'); setRefresh((r) => r + 1) }}><IconReload /></button>
        </div>
      </div>
      <div className="grid-2-1">
        <Block title={`${top} bandara transit terpenting${country ? ` · ${country}` : ''}`} flush>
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
