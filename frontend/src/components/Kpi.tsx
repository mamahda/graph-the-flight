import type { ReactNode } from 'react'
import { Dash, Skel } from './Block'

export interface Kpi {
  label: ReactNode
  value?: ReactNode
  sub?: ReactNode
  hero?: boolean
  pair?: boolean
}

/** Deret kartu angka; nilai kosong berupa strip abu-abu. */
export function KpiStrip({ items, loading }: { items: Kpi[]; loading?: boolean }) {
  return (
    <div className="kpis">
      {items.map((k, i) => (
        <div className="kpi" key={i}>
          <span className="kpi-label">{k.label}</span>
          <span className={'kpi-value' + (k.hero ? ' hero' : '') + (k.pair ? ' pair' : '')}>
            {loading ? <Skel w={72} h={24} /> : k.value === undefined || k.value === null ? <Dash /> : k.value}
          </span>
          {k.sub && !loading && <span className="kpi-sub">{k.sub}</span>}
        </div>
      ))}
    </div>
  )
}
