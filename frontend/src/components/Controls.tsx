import { useEffect, useRef, type ReactNode } from 'react'
import { AirportCombobox } from './AirportCombobox'
import { useNetwork } from '../lib/state'

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

/** Maksimal 5 bandara; chip berisi kode mono dan ×; Backspace menghapus chip terakhir. */
export function ChipInput({ ids, onChange, max = 5, ariaLabel }: { ids: number[]; onChange: (ids: number[]) => void; max?: number; ariaLabel: string }) {
  const { byId } = useNetwork()
  return (
    <div className="chips">
      {ids.map((id) => (
        <span className="chip" key={id}>
          <span className="mono">{byId.get(id)?.code ?? id}</span>
          <button type="button" aria-label={`Hapus ${byId.get(id)?.code ?? id}`} onClick={() => onChange(ids.filter((x) => x !== id))}>×</button>
        </span>
      ))}
      {ids.length < max && (
        <AirportCombobox
          ariaLabel={ariaLabel}
          placeholder={ids.length ? 'Tambah bandara' : 'Cari bandara yang ditutup'}
          clearOnSelect
          exclude={ids}
          onSelect={(h) => onChange([...ids, h.airportId])}
          onBackspaceEmpty={() => ids.length && onChange(ids.slice(0, -1))}
        />
      )}
    </div>
  )
}

export function Dialog({ title, children, actions, onClose, returnFocus }: { title: string; children: ReactNode; actions: ReactNode; onClose: () => void; returnFocus?: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = returnFocus ?? (document.activeElement as HTMLElement | null)
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); prev?.focus() }
  }, [onClose, returnFocus])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        {children}
        <div className="dialog-actions">{actions}</div>
      </div>
    </div>
  )
}
