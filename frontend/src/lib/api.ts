export class ApiError extends Error {
  code: string
  status: number
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const BASE = '/api'

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
    })
  } catch {
    throw new ApiError(0, 'NETWORK', 'Backend tidak bisa dihubungi')
  }
  let body: any = null
  try {
    body = await res.json()
  } catch {
    /* body kosong */
  }
  if (!res.ok) {
    const e = body?.error
    if (e) throw new ApiError(res.status, e.code, e.message)
    if (res.status === 502 || res.status === 504) throw new ApiError(res.status, 'NETWORK', 'Backend tidak bisa dihubungi')
    throw new ApiError(res.status, 'HTTP_' + res.status, `Permintaan gagal (HTTP ${res.status})`)
  }
  return (body?.data ?? body) as T
}

export const post = <T,>(path: string, data: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(data) })
export const del = <T,>(path: string) => api<T>(path, { method: 'DELETE' })

export function qs(params: Record<string, string | number | null | undefined | (string | number)[]>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '') continue
    if (Array.isArray(v)) {
      if (v.length) p.set(k, v.join(','))
    } else p.set(k, String(v))
  }
  const s = p.toString()
  return s ? '?' + s : ''
}
