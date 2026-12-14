import { useId, type ReactNode } from 'react'

/** Istilah teknis dengan penjelasan singkat untuk orang awam: muncul saat disorot atau difokus dengan keyboard. */
export function Term({ children, tip }: { children: ReactNode; tip: string }) {
  const id = useId()
  return (
    <span className="term">
      <span tabIndex={0} aria-describedby={id} className="term-label">{children}</span>
      <span role="tooltip" id={id} className="term-tip">{tip}</span>
    </span>
  )
}

export const TIPS = {
  transit: 'Seberapa sering bandara ini menjadi titik transit pada rute terpendek antar bandara lain. Makin tinggi, makin penting.',
  loss: 'Persentase pasangan bandara yang tadinya masih bisa dicapai (langsung atau transit) tetapi kini tidak lagi.',
  pairs: 'Jumlah pasangan bandara asal–tujuan yang masih bisa dicapai, langsung atau lewat transit.',
  groups: 'Jumlah kelompok bandara yang terpisah satu sama lain. Angka 1 berarti semua bandara masih saling terhubung.',
  main: 'Persentase bandara yang masih berada di jaringan utama (kelompok terbesar).',
  isolated: 'Bandara yang kehilangan semua rute masuk atau semua rute keluar.',
  single: 'Rute langsung yang hanya dilayani satu maskapai: paling mudah hilang bila maskapai itu berhenti terbang.',
  commonHubs: 'Jumlah bandara transit yang sama-sama punya rute langsung ke kedua bandara. Makin banyak, makin kuat sinyal bahwa pasangan ini layak dihubungkan langsung.',
  saving: 'Selisih antara jarak lewat transit terpendek dan jarak garis lurus (Haversine) kedua bandara.',
  dependency: 'Persentase tujuan internasional negara ini yang hanya dilayani satu bandara, yaitu hub utamanya.',
  centralityShare: 'Porsi skor transit (betweenness) negara ini yang dipegang satu bandara tertingginya.',
  coverage: 'Persentase tujuan bandara yang ditutup yang juga dilayani bandara pengganti.',
  jaccard: 'Kemiripan daftar tujuan kedua bandara: tujuan yang sama dibagi gabungan semua tujuan keduanya (0–1).',
  records: 'Jumlah catatan rute maskapai (RouteRecord) yang memakai jenis pesawat ini, bukan jumlah penerbangan.',
}
