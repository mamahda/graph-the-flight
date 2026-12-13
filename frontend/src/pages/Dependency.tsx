import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Bar, Block, BlockError, PageHead, Skel, TableSkeleton } from '../components/Block'
import { MapView } from '../components/MapView'
import { api, qs } from '../lib/api'
import { km, num, pct } from '../lib/format'
import { useQuery } from '../lib/state'
import type { SingleAirlineResult } from '../lib/types'

const COUNTRIES = ['Brunei', 'Cambodia', 'Indonesia', 'Laos', 'Malaysia', 'Myanmar', 'Philippines', 'Singapore', 'Thailand', 'Timor-Leste', 'Vietnam']
const SIZE = 50

export default function Dependency() {
  const [params, setParams] = useSearchParams()
  const country = params.get('country') || ''
  const airline = params.get('airline') || ''
  const sort = params.get('sort') === 'asal' ? 'asal' : 'jarak'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const key = `dep:${country}:${airline}:${sort}:${page}`
  const q = useQuery<SingleAirlineResult>(key, () => api('/single-airline-routes' + qs({ country, airline, sort, page, size: SIZE })))
  // daftar maskapai untuk filter: dari hasil tanpa filter maskapai
  const all = useQuery<SingleAirlineResult>(`dep:${country}::jarak:1`, () => api('/single-airline-routes' + qs({ country, sort: 'jarak', page: 1, size: SIZE })))
  const [sel, setSel] = useState<string | null>(null)
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); if (k !== 'page') p.delete('page'); setParams(p) }

  const d = q.data
  const items = d?.items ?? []
  const chosen = items.find((r) => `${r.fromId}-${r.toId}` === sel) ?? null
  const airlines = all.data?.airlines ?? []
  const maxA = Math.max(1, ...airlines.map((a) => a.routes))
  const edges = useMemo(() => items.map((r) => ({ source: r.fromId, target: r.toId, distanceKm: r.distanceKm, airlineCount: 1 })), [items])

  const pages = d ? Math.max(1, Math.ceil(d.total / SIZE)) : 1
  return (
    <>
      <PageHead
        title="Ketergantungan maskapai"
        finding={d ? <><b>{num(d.total)}</b> dari <b>{num(d.directTotal)}</b> koneksi langsung{country ? ` dari ${country}` : ''} (<b>{pct(d.pct)}</b>) hanya tercatat dilayani satu maskapai{airline && d.items[0] ? `; filter maskapai ${d.items[0].airline}` : ''}.</> : q.loading ? <Skel w={380} /> : null}
      />
      <div className="input-row">
        <div className="field">
          <label htmlFor="dcountry">Negara asal</label>
          <select id="dcountry" className="select" value={country} onChange={(e) => { const p = new URLSearchParams(params); if (e.target.value) p.set('country', e.target.value); else p.delete('country'); p.delete('airline'); p.delete('page'); setParams(p) }}>
            <option value="">Semua negara</option>
            {COUNTRIES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dairline">Maskapai</label>
          <select id="dairline" className="select" value={airline} onChange={(e) => set('airline', e.target.value)} style={{ maxWidth: 260 }}>
            <option value="">Semua maskapai</option>
            {airlines.map((a) => <option key={a.airlineId} value={a.airlineId}>{a.code ? `${a.code} · ` : ''}{a.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dsort">Urutkan</label>
          <select id="dsort" className="select" value={sort} onChange={(e) => set('sort', e.target.value)}>
            <option value="jarak">Jarak terjauh</option>
            <option value="asal">Kode asal</option>
          </select>
        </div>
      </div>
      <div className="grid-2-1">
        <Block title="Rute langsung satu maskapai" actions={d && <span className="small muted">{num(d.total)} rute</span>} flush>
          {q.error ? <BlockError error={q.error} what="Ketergantungan" onRetry={q.reload} lastOk={q.at} />
            : q.loading && !d ? <TableSkeleton rows={8} cols={3} />
            : items.length === 0 ? <p className="block-note">Tidak ada rute satu maskapai untuk filter ini.</p>
            : (
              <>
                <table className="data">
                  <thead><tr><th>Asal → Tujuan</th><th>Maskapai tunggal</th><th className="num">Jarak (km)</th></tr></thead>
                  <tbody>
                    {items.map((r) => {
                      const id = `${r.fromId}-${r.toId}`
                      return (
                        <tr key={id + r.airlineId} className={'two clickable' + (sel === id ? ' selected' : '')} tabIndex={0} onClick={() => setSel(id)} onKeyDown={(e) => e.key === 'Enter' && setSel(id)}>
                          <td><span className="mono">{r.fromCode}</span> → <span className="mono">{r.toCode}</span><span className="sub">{r.fromCity} → {r.toCity}</span></td>
                          <td><span className="mono">{r.airlineCode || '–'}</span> <span className="small">{r.airline}</span></td>
                          <td className="num">{km(r.distanceKm)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <div className="pager">
                  <span>{num((page - 1) * SIZE + 1)}–{num(Math.min(page * SIZE, d!.total))} dari {num(d!.total)}</span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button className="btn" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Sebelumnya</button>
                    <button className="btn" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Berikutnya</button>
                  </span>
                </div>
              </>
            )}
        </Block>
        <div className="sticky map-col" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <Block title="Maskapai dengan rute tunggal terbanyak" flush>
            {all.loading && !all.data ? <TableSkeleton rows={6} cols={2} /> : (
              <table className="data">
                <tbody>
                  {airlines.slice(0, 6).map((a, i) => (
                    <tr key={a.airlineId} className="clickable" onClick={() => set('airline', String(a.airlineId))}>
                      <td><span className="mono">{a.code || '–'}</span> <span className="small">{a.name}</span></td>
                      <td className="num" style={{ width: 110 }}>{num(a.routes)}<Bar value={a.routes / maxA} top={i === 0} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Block>
          <Block title={chosen ? <><span className="mono">{chosen.fromCode}</span> → <span className="mono">{chosen.toCode}</span></> : 'Rute terpilih'} flush>
            <MapView
              height={240}
              edges={chosen ? 'none' : edges}
              routes={chosen ? [{ ids: [chosen.fromId, chosen.toId], kind: 'main' }] : []}
              airportIds={chosen ? [chosen.fromId, chosen.toId] : [...new Set(items.flatMap((r) => [r.fromId, r.toId]))]}
              fit={chosen ? [chosen.fromId, chosen.toId] : [...new Set(items.flatMap((r) => [r.fromId, r.toId]))]}
              label="Peta rute satu maskapai"
            />
          </Block>
        </div>
      </div>
    </>
  )
}
