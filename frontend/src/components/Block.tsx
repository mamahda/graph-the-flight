import type { ReactNode } from 'react'
import type { ApiError } from '../lib/api'
import { time } from '../lib/format'

export function PageHead({ title, finding, actions, crumb, stamp = false }: { title: ReactNode; finding?: ReactNode; actions?: ReactNode; crumb?: ReactNode; stamp?: boolean }) {
  return (
    <header className="page-head">
      <div>
        {crumb && <div className="breadcrumb">{crumb}</div>}
        <h1>{title}</h1>
        {finding && <p className="finding">{finding}</p>}
        {stamp && <div className="stamp">Data historis OpenFlights, Juni 2014</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  )
}

export function Block({ title, actions, children, flush, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={'block ' + (className ?? '')}>
      {(title || actions) && (
        <div className="block-head">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      <div className={'block-body' + (flush ? ' flush' : '')}>{children}</div>
    </section>
  )
}

export const Skel = ({ w = 48, h }: { w?: number | string; h?: number }) => <span className="skel" style={{ width: w, height: h }} aria-hidden />
export const Dash = () => <span className="dash" aria-label="tidak ada nilai" />

const CAUSE: Record<string, string> = {
  DB_UNAVAILABLE: 'Server data sedang tidak tersedia',
  NETWORK: 'Server tidak bisa dihubungi',
  GDS_UNAVAILABLE: 'Layanan analisis jaringan sedang tidak tersedia',
  QUERY_TIMEOUT: 'Perhitungan terlalu lama. Coba lagi sebentar lagi',
}

/** Error di dalam blok yang gagal, bukan banner layar penuh. */
export function BlockError({ error, what, onRetry, lastOk }: { error: ApiError; what: string; onRetry?: () => void; lastOk?: string | null }) {
  if (error.code === 'GDS_UNAVAILABLE') {
    return (
      <div className="error-box">
        <p>{what} sedang tidak tersedia karena layanan analisis jaringan belum aktif. Fitur lain tetap bisa dipakai.</p>
        {onRetry && <button className="link-btn" onClick={onRetry}>Coba lagi</button>}
      </div>
    )
  }
  return (
    <div className="error-box" role="alert">
      <p>
        Gagal memuat {what.toLowerCase()}. {CAUSE[error.code] ?? error.message}.{lastOk ? ` Terakhir berhasil ${time(lastOk)}.` : ''}
      </p>
      {onRetry && <button className="link-btn" onClick={onRetry}>Coba lagi</button>}
    </div>
  )
}

export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <table className="data" aria-busy="true">
      <tbody>
        {Array.from({ length: rows }).map((_, i) => (
          <tr key={i}>
            {Array.from({ length: cols }).map((_, j) => (
              <td key={j} className={j === cols - 1 ? 'num' : ''}><Skel w={j === 1 ? 140 : 48} /></td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function Bar({ value, top, neg }: { value: number; top?: boolean; neg?: boolean }) {
  return (
    <div className={'bar' + (top ? ' top' : '') + (neg ? ' neg' : '')} aria-hidden>
      <i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  )
}

/** Penanda kecil nomor pertanyaan bisnis (Q1–Q8) yang dijawab halaman atau blok ini. */
export const QTag = ({ q }: { q: string }) => <span className="q-tag" title={`Pertanyaan bisnis ${q}`}>{q}</span>
