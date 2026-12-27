import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bar, Block, BlockError, TableSkeleton } from '../components/Block'
import { Dialog } from '../components/Controls'
import { KpiStrip } from '../components/Kpi'
import { MapView, type MapRoute } from '../components/MapView'
import { Term, TIPS } from '../components/Term'
import { api, ApiError, del, post } from '../lib/api'
import { km, num, place } from '../lib/format'
import { cacheDrop, useQuery, useToast } from '../lib/state'
import type { HubsResult } from '../lib/types'

/** Tab Node Hub di halaman Bandara (Q10, lanjutan Q3): 10 bandara dengan tujuan langsung terbanyak yang disimpan di Neo4j. */
export default function Hubs() {
  const q = useQuery<HubsResult>('hubs', () => api<HubsResult>('/hubs'))
  const { show } = useToast()
  const navigate = useNavigate()
  const items = q.data?.items ?? []
  const [open, setOpen] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearErr, setClearErr] = useState('')

  const top = items[0]
  const central = [...items].sort((a, b) => (b.betweenness ?? 0) - (a.betweenness ?? 0))[0]
  const detail = items.find((i) => i.airportId === open) ?? top
  const maxDest = Math.max(1, ...items.map((i) => i.destinationCount))
  const maxScore = Math.max(1, ...items.map((i) => i.betweenness ?? 0))

  const save = async () => {
    setSaving(true)
    try {
      const res = await post<HubsResult>('/hubs', {})
      cacheDrop('stats')
      q.reload()
      show({ text: `${num(res.total)} node Hub dan ${num(res.serves)} relasi SERVES tersimpan di Neo4j` })
    } catch (e) {
      show({ text: e instanceof ApiError ? e.message : 'Gagal menyimpan node Hub ke Neo4j' })
    } finally {
      setSaving(false)
    }
  }

  const closeDialog = () => { setConfirmClear(false); setClearErr('') }
  const clear = async () => {
    try {
      const res = await del<{ deleted: number }>('/hubs')
      cacheDrop('stats')
      closeDialog()
      q.reload()
      show({ text: `${num(res.deleted)} node Hub dihapus dari Neo4j` })
    } catch (e) {
      setClearErr(e instanceof ApiError ? e.message : 'Gagal menghapus')
    }
  }

  return (
    <>
      {(q.loading && !q.data || items.length > 0) && (
        <KpiStrip
          loading={q.loading && !q.data}
          items={[
            { label: 'Node Hub', value: num(items.length), sub: 'terhubung lewat ACTS_AS' },
            { label: 'Relasi SERVES', value: num(q.data?.serves), sub: 'Hub ke bandara tujuan' },
            { label: 'Tujuan langsung terbanyak', value: top?.code, sub: top && `${num(top.destinationCount)} bandara` },
            { label: <Term tip={TIPS.transit}>Betweenness tertinggi</Term>, value: central?.code, sub: central && num(central.betweenness, 1) },
          ]}
        />
      )}
      <div className="grid-2-1">
        <Block
          title={<>Node Hub di Neo4j <span className="mono small muted" style={{ fontWeight: 400 }}>Hub</span></>}
          flush
          actions={
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {items.length > 0 && <button className="btn" type="button" onClick={() => setConfirmClear(true)}>Hapus semua</button>}
              <button className="btn primary" type="button" disabled={saving || (q.loading && !q.data)} onClick={save}>
                {saving ? 'Menyimpan…' : items.length > 0 ? 'Perbarui' : 'Simpan ke Neo4j'}
              </button>
            </span>
          }
        >
          {q.error ? <BlockError error={q.error} what="Node Hub" onRetry={q.reload} lastOk={q.at} />
            : q.loading && !q.data ? <TableSkeleton rows={10} cols={4} />
            : items.length === 0 ? (
              <p className="block-note">
                Belum ada node Hub di Neo4j. Klik <b>Simpan ke Neo4j</b> untuk menghitung tujuan langsung tiap bandara dan menyimpan 10 teratas sebagai node <span className="mono">Hub</span>.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Node Hub di Neo4j">
                <table className="data">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Bandara</th>
                      <th className="num">Tujuan langsung</th>
                      <th className="num"><Term tip={TIPS.transit}>Betweenness</Term></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i, idx) => (
                      <tr key={i.airportId} className={'clickable two' + (detail === i ? ' hover' : '')} tabIndex={0} onClick={() => setOpen(i.airportId)} onKeyDown={(e) => e.key === 'Enter' && setOpen(i.airportId)}>
                        <td className="muted">{i.rank}</td>
                        <td><span className="mono">{i.code}</span> {i.name}<span className="sub">{place(i.city, i.country)}</span></td>
                        <td className="num" style={{ width: 150 }}>{num(i.destinationCount)}<Bar value={i.destinationCount / maxDest} top={idx === 0} /></td>
                        <td className="num" style={{ width: 150 }}>{num(i.betweenness, 1)}{i.betweenness != null && <Bar value={i.betweenness / maxScore} top={i === central} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Block>
        <div className="sticky map-col">
          <Block title={detail ? `${num(detail.destinations.length)} tujuan dari Hub ${detail.code}` : 'Tujuan Hub'} flush>
            {detail ? (
              <>
                <MapView
                  height={300}
                  edges="none"
                  airportIds={[detail.airportId, ...detail.destinations.map((d) => d.airportId)]}
                  routes={detail.destinations.map((d): MapRoute => ({ ids: [detail.airportId, d.airportId], kind: 'alt' }))}
                  marked={[detail.airportId]}
                  fit={[detail.airportId, ...detail.destinations.map((d) => d.airportId)]}
                  label={`Bandara tujuan yang dilayani Hub ${detail.code}`}
                />
                <div className="table-scroll" style={{ maxHeight: 280 }} tabIndex={0} role="region" aria-label={`Tujuan Hub ${detail.code}`}>
                  <table className="data">
                    <thead><tr><th>Tujuan</th><th className="num">Jarak</th></tr></thead>
                    <tbody>
                      {detail.destinations.map((d) => (
                        <tr key={d.airportId} className="clickable" tabIndex={0} onClick={() => navigate(`/app/bandara/${d.airportId}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/bandara/${d.airportId}`)}>
                          <td><span className="mono">{d.code}</span> <span className="muted small">{place(d.city, d.country)}</span></td>
                          <td className="num">{km(d.distanceKm)} km</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : <p className="block-note">Bandara tujuan setiap Hub muncul di sini setelah node Hub disimpan.</p>}
          </Block>
        </div>
      </div>

      {confirmClear && (
        <Dialog
          title="Hapus semua node Hub"
          onClose={closeDialog}
          actions={<>
            <button className="btn" onClick={closeDialog}>Batal</button>
            <button className="btn primary" style={{ background: 'var(--negative)', borderColor: 'var(--negative)' }} onClick={clear}>Hapus semua</button>
          </>}
        >
          <p>Hapus <b>{num(items.length)}</b> node <span className="mono">Hub</span> beserta relasi <span className="mono">ACTS_AS</span> dan <span className="mono">SERVES</span> dari Neo4j? Data bandara dan rute asli (<span className="mono">FLIES_TO</span>) tidak berubah.</p>
          {clearErr && <p className="small neg" role="alert">{clearErr}</p>}
        </Dialog>
      )}

      <p className="small muted">Tujuan langsung dihitung dari relasi <span className="mono">FLIES_TO</span>, dan betweenness dihitung dengan Graph Data Science. Keduanya disimpan sebagai properti node <span className="mono">Hub</span>, jadi klik Perbarui bila data rute berubah.</p>
    </>
  )
}
