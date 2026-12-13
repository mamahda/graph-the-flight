const nf = (d = 0) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })

export const num = (v: number | null | undefined, d = 0) => (v === null || v === undefined ? '–' : nf(d).format(v))
export const km = (v: number | null | undefined) => (v === null || v === undefined ? '–' : nf(0).format(Math.round(v)))
export const pct = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '–' : nf(d).format(v) + '%')

export function time(iso: string | null | undefined): string {
  if (!iso) return '–'
  const d = new Date(iso)
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')
}

export function date(iso: string | null | undefined): string {
  if (!iso) return '–'
  return iso.slice(0, 10)
}

export function signed(v: number, unit: string, d = 0): string {
  const s = v > 0 ? '+' : v < 0 ? '−' : '±'
  return `${s}${nf(d).format(Math.abs(v))} ${unit}`
}

export const place = (city?: string | null, country?: string | null) => [city, country].filter(Boolean).join(' · ')
