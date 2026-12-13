import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import { api, qs } from '../lib/api'
import { place } from '../lib/format'
import { useNetwork } from '../lib/state'

export interface SearchHit {
  airportId: number
  code: string
  name: string
  city: string | null
  country: string | null
}

interface Props {
  value?: number | null
  onSelect: (hit: SearchHit) => void
  placeholder?: string
  ariaLabel: string
  width?: number | string
  clearOnSelect?: boolean
  exclude?: number[]
  renderActions?: (hit: SearchHit, close: () => void) => ReactNode
  inputClassName?: string
  onBackspaceEmpty?: () => void
  onClear?: () => void
}

export interface ComboHandle { focus: () => void }

/** Cari IATA/ICAO, nama, atau kota setelah 2 huruf (debounce 200 ms); mengirim airportId. */
export const AirportCombobox = forwardRef<ComboHandle, Props>(function AirportCombobox(
  { value, onSelect, placeholder, ariaLabel, width, clearOnSelect, exclude = [], renderActions, inputClassName, onBackspaceEmpty, onClear },
  ref,
) {
  const { byId } = useNetwork()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const selected = value != null ? byId.get(value) : undefined
  const display = selected ? `${selected.code} · ${selected.name}` : ''
  const [text, setText] = useState(display)
  const [editing, setEditing] = useState(false)
  const [hits, setHits] = useState<SearchHit[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }))
  useEffect(() => { if (!editing) setText(display) }, [display, editing])

  useEffect(() => {
    if (!editing) return
    const q = text.trim()
    if (q.length < 2) { setHits([]); setOpen(false); return }
    setBusy(true)
    const t = window.setTimeout(() => {
      api<SearchHit[]>('/airports' + qs({ q }))
        .then((r) => { const f = r.filter((h) => !exclude.includes(h.airportId)); setHits(f); setActive(0); setOpen(true) })
        .catch(() => { setHits([]); setOpen(true) })
        .finally(() => setBusy(false))
    }, 200)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, editing])

  const close = () => { setOpen(false); setEditing(false) }
  const choose = (h: SearchHit) => {
    onSelect(h)
    setOpen(false)
    setEditing(false)
    setText(clearOnSelect ? '' : `${h.code} · ${h.name}`)
  }

  return (
    <div className="combo" style={{ width }}>
      <input
        ref={inputRef}
        className={'input ' + (inputClassName ?? '')}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        value={text}
        onFocus={(e) => { if (selected && !clearOnSelect) e.currentTarget.select() }}
        onChange={(e) => { setEditing(true); setText(e.target.value); if (!e.target.value && onClear) onClear() }}
        onBlur={() => window.setTimeout(close, 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, hits.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          else if (e.key === 'Enter' && open && hits[active]) { e.preventDefault(); e.stopPropagation(); choose(hits[active]) }
          else if (e.key === 'Escape') { close(); setText(clearOnSelect ? '' : display) }
          else if (e.key === 'Backspace' && !text && onBackspaceEmpty) onBackspaceEmpty()
        }}
      />
      {open && (
        <ul className="combo-list" id={listId} role="listbox">
          {hits.length === 0 && <li className="combo-empty" aria-disabled>{busy ? 'Mencari…' : 'Tidak ada bandara yang cocok'}</li>}
          {hits.map((h, i) => (
            <li
              key={h.airportId}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); choose(h) }}
            >
              <span className="mono code">{h.code}</span>
              <span className="meta">
                <span>{h.name}</span>
                <span className="small muted">{place(h.city, h.country)}</span>
              </span>
              {renderActions && <span className="acts" onMouseDown={(e) => e.stopPropagation()}>{renderActions(h, close)}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
})
