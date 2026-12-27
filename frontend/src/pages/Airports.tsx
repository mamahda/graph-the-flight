import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Bar, Block, BlockError, PageHead, QTag, TableSkeleton } from '../components/Block'
import { Segmented } from '../components/Controls'
import { IconReload } from '../components/Icons'
import { Term, TIPS } from '../components/Term'
import { MapView } from '../components/MapView'
import { api, qs } from '../lib/api'
import { num, time } from '../lib/format'
import { cacheDrop, useQuery } from '../lib/state'
import type { CriticalResult } from '../lib/types'
import Hubs from './Hubs'

export const COUNTRIES = ['Brunei', 'Cambodia', 'Indonesia', 'Laos', 'Malaysia', 'Myanmar', 'Philippines', 'Singapore', 'Thailand', 'Timor-Leste', 'Vietnam']
type Sort = 'transit' | 'tujuan'
/** Jaringan berisi ~200 bandara; satu permintaan sudah memuat semuanya beserta skor transit. */
const ALL = 500

export default function Airports({ tab }: { tab: 'daftar' | 'hub' }) {
  return (
    <>
      <PageHead title={<>Bandara <QTag q="Q3" /></>} />
      <nav className="tabs" aria-label="Tampilan bandara">
        <Link to="/app/bandara" className={tab === 'daftar' ? 'active' : ''} aria-current={tab === 'daftar' ? 'page' : undefined}>Daftar bandara</Link>
        <Link to="/app/bandara/hub" className={tab === 'hub' ? 'active' : ''} aria-current={tab === 'hub' ? 'page' : undefined}>Node Hub</Link>
      </nav>
      {tab === 'daftar' ? <AirportList /> : <Hubs />}
    </>
  )
}

/** Satu daftar bandara: semua bandara, diurutkan menurut skor transit (bandara kritis di atas). */
function AirportList() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const country = params.get('country') || ''
  const sort: Sort = params.get('sort') === 'tujuan' ? 'tujuan' : 'transit'
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); p.delete('view'); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }) }

  const [refresh, setRefresh] = useState(0)
  const q = useQuery<CriticalResult>(`critical:${ALL}::${refresh}`, () => api<CriticalResult>('/critical' + qs({ top: ALL, refresh: refresh ? 'true' : null })))
  const [text, setText] = useState('')
  const [hover, setHover] = useState<number | null>(null)

  const d = q.data
  const inCountry = useMemo(() => (d?.items ?? []).filter((i) => !country || i.country === country), [d, country])
  const items = useMemo(() => {
    const t = text.trim().toLowerCase()
    const list = inCountry.filter((i) => !t || [i.code, i.name, i.city ?? ''].some((s) => s.toLowerCase().includes(t)))
    return sort === 'tujuan' ? [...list].sort((a, b) => b.outDegree - a.outDegree || a.rank - b.rank) : list
  }, [inCountry, text, sort])
  const ids = useMemo(() => items.map((i) => i.airportId), [items])
  const sizeBy = useMemo(() => new Map(items.map((i) => [i.airportId, i.normalized])), [items])
  const maxOut = Math.max(1, ...items.map((i) => i.outDegree))
  const open = (id: number) => navigate(`/app/bandara/${id}`)

  return (
    <>
      <div className="input-row">
        <div className="field">
          <label htmlFor="country">Negara</label>
          <select id="country" className="select" value={country} onChange={(e) => set('country', e.target.value)}>
            <option value="">Semua negara</option>
            {COUNTRIES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div className="field">
          <span className="field-label">Urutkan</span>
          <Segmented<Sort> label="Urutkan bandara" value={sort} onChange={(v) => set('sort', v === 'tujuan' ? 'tujuan' : '')} options={[{ value: 'transit', label: 'Skor transit' }, { value: 'tujuan', label: 'Tujuan langsung' }]} />
        </div>
        <div className="field">
          <label htmlFor="airport-filter">Saring</label>
          <input id="airport-filter" className="input list-filter" type="search" placeholder="Kode, nama, atau kota" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => navigate('/app/simulasi/ranking')}>Ranking dampak penutupan</button>
      </div>

      <div className="grid-2-1">
        <Block
          title={`${num(items.length)} bandara${country ? ` · ${country}` : ''}`}
          actions={
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="small muted">Skor dihitung {d ? time(d.computedAt) : '–'}</span>
              <button className="btn icon" aria-label="Hitung ulang skor transit" onClick={() => { cacheDrop('critical:'); setRefresh((r) => r + 1) }}><IconReload /></button>
            </span>
          }
          flush
        >
          {q.error ? <BlockError error={q.error} what="Daftar bandara" onRetry={q.reload} lastOk={q.at} />
            : q.loading && !d ? <TableSkeleton rows={8} cols={5} />
            : items.length === 0 ? <p className="block-note">Tidak ada bandara yang cocok dengan saringan ini.</p>
            : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Daftar bandara">
                <table className="data">
                  <thead>
                    <tr>
                      <th title="Peringkat skor transit di seluruh jaringan">#</th><th>Kode</th><th>Bandara</th>
                      <th className="num">Tujuan langsung</th>
                      <th className="num"><Term tip={TIPS.transit}>Skor transit</Term></th>
                      <th><span className="sr-only">Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr
                        key={i.airportId}
                        className={'clickable' + (hover === i.airportId ? ' hover' : '')}
                        tabIndex={0}
                        onMouseEnter={() => setHover(i.airportId)}
                        onMouseLeave={() => setHover(null)}
                        onClick={() => open(i.airportId)}
                        onKeyDown={(e) => e.key === 'Enter' && open(i.airportId)}
                      >
                        <td className="muted">{i.rank}</td>
                        <td className="mono">{i.code}</td>
                        <td>{i.name}<span className="sub">{[i.city, i.country].filter(Boolean).join(' · ')}</span></td>
                        <td className="num" style={{ width: 130 }}>{num(i.outDegree)}{sort === 'tujuan' && <Bar value={i.outDegree / maxOut} />}</td>
                        <td className="num" style={{ width: 130 }} title={`${num(i.normalized * 100, 0)}% dari skor tertinggi`}>{num(i.score)}{sort === 'transit' && <Bar value={i.normalized} top={i.rank === 1} />}</td>
                        <td className="num"><button className="link-btn" aria-label={`Simulasikan penutupan ${i.code}`} onClick={(e) => { e.stopPropagation(); navigate(`/app/simulasi?closed=${i.airportId}&run=1`) }}>Simulasikan</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Block>
        <div className="sticky map-col">
          <Block title="Peta bandara" flush>
            <MapView
              height={572}
              edges="none"
              airportIds={d ? ids : undefined}
              sizeBy={sizeBy}
              hoverId={hover}
              onHover={setHover}
              fit={country || text ? ids : undefined}
              marked={inCountry.slice(0, 5).map((i) => i.airportId)}
              label="Peta bandara dalam daftar; ukuran titik menurut skor transit"
            />
          </Block>
        </div>
      </div>
    </>
  )
}
