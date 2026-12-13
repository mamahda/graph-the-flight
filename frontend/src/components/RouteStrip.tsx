import { useEffect, useRef, useState } from 'react'
import { km, num } from '../lib/format'
import type { Route } from '../lib/types'

interface Props {
  route: Route
  selected?: boolean
  onSelect?: () => void
  label?: string
  closedIds?: number[]
  /** Kode transit bisa diklik → menu "Tutup bandara ini dan simulasikan". */
  onCloseTransit?: (airportId: number) => void
  showAirlines?: boolean
  rightNote?: string
}

/** Satu baris itinerary: kode mono, km per segmen di garis antarkode, transit dan total km di kanan. */
export function RouteStrip({ route, selected, onSelect, label, closedIds = [], onCloseTransit, showAirlines = true, rightNote }: Props) {
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const off = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(null) }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null)
    document.addEventListener('mousedown', off)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc) }
  }, [menu])

  const last = route.airports.length - 1
  const airlines = route.segments.map((s) => {
    const names = s.airlines.map((a) => a.name || a.code).filter(Boolean)
    if (!names.length) return `${s.from}–${s.to}: maskapai tidak tercatat`
    return `${s.from}–${s.to}: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2} lainnya` : ''}`
  })
  const summary = `${route.airports.map((a) => a.code).join(' – ')}, ${route.transit === 0 ? 'langsung' : `${route.transit} transit`}, ${km(route.totalKm)} km`

  return (
    <div
      ref={wrap}
      className={'strip' + (selected ? ' selected' : '') + (onSelect ? '' : ' static')}
      style={{ position: 'relative' }}
    >
      {onSelect && (
        <button type="button" className="strip-hit" aria-pressed={!!selected} aria-label={`${label ? label + ': ' : ''}${summary}${selected ? ' (dipilih)' : ''}`} onClick={onSelect} />
      )}
      {label && <span className="strip-label">{label}</span>}
      <div className="strip-line">
        <div className="strip-path">
          {route.airports.map((a, i) => {
            const closed = closedIds.includes(a.airportId)
            const transit = i > 0 && i < last
            const seg = route.segments[i]
            const lostSeg = seg && (closedIds.includes(seg.fromId) || closedIds.includes(seg.toId))
            return (
              <span key={a.airportId + '-' + i} style={{ display: 'inline-flex', alignItems: 'center' }}>
                {transit && onCloseTransit ? (
                  <button
                    type="button"
                    className={'strip-code' + (closed ? ' closed' : '')}
                    title={`${a.name} — klik untuk opsi`}
                    onClick={(e) => {
                      e.stopPropagation()
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                      const w = wrap.current!.getBoundingClientRect()
                      setMenu({ id: a.airportId, x: r.left - w.left, y: r.bottom - w.top + 4 })
                    }}
                  >{a.code}</button>
                ) : (
                  <span className={'strip-code' + (closed ? ' closed' : '')} title={a.name}>{a.code}</span>
                )}
                {seg && (
                  <span className={'strip-seg' + (lostSeg ? ' lost' : '')}>
                    <span>{km(seg.distanceKm)}</span>
                    <i />
                  </span>
                )}
              </span>
            )
          })}
        </div>
        <div className="strip-total">
          <div>{route.transit === 0 ? 'Langsung' : `${num(route.transit)} transit`}</div>
          <div className="small muted"><b className="mono" style={{ fontFamily: 'var(--sans)' }}>{km(route.totalKm)}</b> km{rightNote ? ` · ${rightNote}` : ''}</div>
        </div>
      </div>
      {showAirlines && <div className="strip-airlines">{airlines.map((a) => <span key={a}>{a}</span>)}</div>}
      {menu && (
        <div className="strip-menu" style={{ left: menu.x, top: menu.y }} onClick={(e) => e.stopPropagation()}>
          <button type="button" autoFocus onClick={() => { onCloseTransit?.(menu.id); setMenu(null) }}>Tutup bandara ini dan simulasikan</button>
        </div>
      )}
    </div>
  )
}
