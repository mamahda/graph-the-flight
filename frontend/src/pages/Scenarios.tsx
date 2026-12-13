import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Block, BlockError, PageHead, TableSkeleton } from '../components/Block'
import { Dialog } from '../components/Controls'
import { IconDots } from '../components/Icons'
import { api, del, ApiError } from '../lib/api'
import { date, pct } from '../lib/format'
import { cacheDrop, useQuery } from '../lib/state'
import type { Scenario } from '../lib/types'
import { scenarioUrl } from './Summary'

const SEV: Record<string, string> = { rendah: '', sedang: 'warn', tinggi: 'neg' }

export default function Scenarios() {
  const q = useQuery<Scenario[]>('scenarios', () => api<Scenario[]>('/scenarios'))
  const navigate = useNavigate()
  const [menu, setMenu] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<Scenario | null>(null)
  const [err, setErr] = useState('')
  const list = q.data ?? []
  const worst = list[0]

  return (
    <>
      <PageHead
        title="Skenario"
        finding={worst ? <>{list.length} skenario sudah diuji; paling parah <b>{worst.name}</b> dengan <b className="neg">{pct(worst.lossPct)}</b> konektivitas hilang.</> : 'Skenario apa saja yang sudah diuji, dan mana yang paling parah?'}
      />
      <Block title="Skenario tersimpan" flush>
        {q.error ? <BlockError error={q.error} what="Skenario" onRetry={q.reload} lastOk={q.at} />
          : q.loading && !q.data ? <TableSkeleton rows={4} cols={5} />
          : list.length === 0 ? <p className="block-note">Belum ada skenario. Simpan hasil dari halaman <Link to="/app/simulasi">Simulasi</Link>.</p>
          : (
            <table className="data">
              <thead><tr><th>Nama</th><th>Bandara ditutup</th><th>Tingkat</th><th className="num">Konektivitas hilang</th><th>Dibuat</th><th><span className="sr-only">Aksi</span></th></tr></thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.scenarioId} className="two clickable" tabIndex={0} onClick={() => navigate(scenarioUrl(s))} onKeyDown={(e) => e.key === 'Enter' && navigate(scenarioUrl(s))}>
                    <td>{s.name}<span className="sub">{s.description || <span className="mono">{s.scenarioId}</span>}</span></td>
                    <td>{s.closed.map((c) => <span key={c.airportId} className="chip static mono" style={{ marginRight: 4 }}>{c.code}</span>)}</td>
                    <td><span className={'pill ' + (SEV[s.severity] ?? '')}>{s.severity}</span></td>
                    <td className="num">{pct(s.lossPct, 2)}</td>
                    <td className="mono small">{date(s.createdAt)}</td>
                    <td className="num" onClick={(e) => e.stopPropagation()}>
                      <RowMenu open={menu === s.scenarioId} onToggle={(o) => setMenu(o ? s.scenarioId : null)} onDelete={() => { setMenu(null); setConfirm(s) }} label={s.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </Block>
      {confirm && (
        <Dialog
          title="Hapus skenario"
          onClose={() => { setConfirm(null); setErr('') }}
          actions={<>
            <button className="btn" onClick={() => { setConfirm(null); setErr('') }}>Batal</button>
            <button className="btn primary" style={{ background: 'var(--negative)', borderColor: 'var(--negative)' }} onClick={async () => {
              try {
                await del(`/scenarios/${confirm.scenarioId}`)
                cacheDrop('summary')
                setConfirm(null)
                q.reload()
              } catch (e) { setErr(e instanceof ApiError ? e.message : 'Gagal menghapus') }
            }}>Hapus skenario</button>
          </>}
        >
          <p>Hapus skenario <b>{confirm.name}</b>? Relasi AFFECTS ke bandara ikut terhapus; data bandara dan rute tidak berubah.</p>
          {err && <p className="small neg" role="alert">{err}</p>}
        </Dialog>
      )}
    </>
  )
}

function RowMenu({ open, onToggle, onDelete, label }: { open: boolean; onToggle: (o: boolean) => void; onDelete: () => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onToggle(false) }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onToggle(false)
    document.addEventListener('mousedown', off)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc) }
  }, [open, onToggle])
  return (
    <div className="rowmenu" ref={ref}>
      <button className="btn icon" aria-label={`Menu untuk ${label}`} aria-expanded={open} onClick={() => onToggle(!open)}><IconDots /></button>
      {open && <div className="rowmenu-list"><button onClick={onDelete} autoFocus>Hapus</button></div>}
    </div>
  )
}
