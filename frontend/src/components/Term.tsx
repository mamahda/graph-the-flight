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
}
