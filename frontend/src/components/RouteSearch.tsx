import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useNetwork } from '../lib/state'
import { AirportCombobox, type SearchHit } from './AirportCombobox'
import { IconSwap } from './Icons'

const EXAMPLES: [number, number][] = [
  [3928, 3885], // Surabaya -> Bangkok
  [2397, 3316], // Manila -> Singapura
  [3940, 3304], // Denpasar -> Kuala Lumpur
]

/** Form Dari → Ke yang membuka halaman Rute; dipakai di landing dan Dashboard. */
export function RouteSearch({ examples = true, exampleCount = EXAMPLES.length }: { examples?: boolean; exampleCount?: number }) {
  const navigate = useNavigate()
  const { byId } = useNetwork()
  const [from, setFrom] = useState<SearchHit | null>(null)
  const [to, setTo] = useState<SearchHit | null>(null)
  const go = (f: number, t: number) => navigate(`/app/rute?${new URLSearchParams({ from: String(f), to: String(t), by: 'hops', transit: '2', run: '1' })}`)
  const code = (id: number) => byId.get(id)?.code
  const city = (id: number) => byId.get(id)?.city

  return (
    <div className="route-search">
      <form className="rs-form" onSubmit={(e) => { e.preventDefault(); if (from && to) go(from.airportId, to.airportId) }}>
        <div className="rs-field">
          <label>Dari</label>
          <AirportCombobox ariaLabel="Bandara asal" placeholder="Kota atau kode" value={from?.airportId} onSelect={setFrom} onClear={() => setFrom(null)} exclude={to ? [to.airportId] : []} />
        </div>
        <button type="button" className="btn icon rs-swap" aria-label="Tukar asal dan tujuan" onClick={() => { setFrom(to); setTo(from) }}><IconSwap /></button>
        <div className="rs-field">
          <label>Ke</label>
          <AirportCombobox ariaLabel="Bandara tujuan" placeholder="Kota atau kode" value={to?.airportId} onSelect={setTo} onClear={() => setTo(null)} exclude={from ? [from.airportId] : []} />
        </div>
        <button type="submit" className="btn primary rs-go" disabled={!from || !to}>Cari rute</button>
      </form>
      {examples && EXAMPLES.some(([a, b]) => code(a) && code(b)) && (
        <p className="rs-examples">
          <span>Coba:</span>
          {EXAMPLES.filter(([a, b]) => code(a) && code(b)).slice(0, exampleCount).map(([a, b]) => (
            <button key={a} type="button" className="chip-btn" onClick={() => go(a, b)}>
              {city(a)} <span className="mono">{code(a)}</span> → {city(b)} <span className="mono">{code(b)}</span>
            </button>
          ))}
        </p>
      )}
    </div>
  )
}
