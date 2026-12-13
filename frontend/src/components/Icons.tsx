const P = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

export const IconSummary = () => (<svg {...P}><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></svg>)
export const IconRoute = () => (<svg {...P}><circle cx="3.5" cy="12" r="1.5" /><circle cx="12.5" cy="4" r="1.5" /><path d="M5 12h4a2.5 2.5 0 0 0 0-5H7a2.5 2.5 0 0 1 0-5h4" /></svg>)
export const IconHub = () => (<svg {...P}><circle cx="8" cy="8" r="2" /><circle cx="2.5" cy="3" r="1" /><circle cx="13.5" cy="3" r="1" /><circle cx="2.5" cy="13" r="1" /><circle cx="13.5" cy="13" r="1" /><path d="M6.5 6.6 3.2 3.7M9.5 6.6l3.3-2.9M6.5 9.4l-3.3 2.9M9.5 9.4l3.3 2.9" /></svg>)
export const IconSim = () => (<svg {...P}><circle cx="8" cy="8" r="5.5" /><path d="m5.5 5.5 5 5M10.5 5.5l-5 5" /></svg>)
export const IconDep = () => (<svg {...P}><path d="M2 12h12M4 12V7M8 12V4M12 12V9" /></svg>)
export const IconScenario = () => (<svg {...P}><path d="M3 2.5h7l3 3v8H3z" /><path d="M10 2.5v3h3M5.5 8.5h5M5.5 11h3" /></svg>)
export const IconData = () => (<svg {...P}><ellipse cx="8" cy="3.5" rx="5" ry="1.8" /><path d="M3 3.5v9c0 1 2.2 1.8 5 1.8s5-.8 5-1.8v-9M3 8c0 1 2.2 1.8 5 1.8S13 9 13 8" /></svg>)
export const IconSearch = () => (<svg {...P}><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>)
export const IconSwap = () => (<svg {...P}><path d="M3 5h10l-2.5-2.5M13 11H3l2.5 2.5" /></svg>)
export const IconMenu = () => (<svg {...P}><path d="M2.5 4h11M2.5 8h11M2.5 12h11" /></svg>)
export const IconReload = () => (<svg {...P}><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.8h-2.8" /></svg>)
export const IconHelp = () => (<svg {...P}><circle cx="8" cy="8" r="6" /><path d="M6.3 6.2a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1.1M8 11.2v.1" /></svg>)
export const IconDots = () => (<svg {...P}><circle cx="3.5" cy="8" r=".6" /><circle cx="8" cy="8" r=".6" /><circle cx="12.5" cy="8" r=".6" /></svg>)

export const Mark = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
    <rect width="24" height="24" rx="6" fill="#2b5a7c" />
    <path d="M5.5 16.5 Q12 4.5 18.5 16.5" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="5.5" cy="16.5" r="1.8" fill="#fff" />
    <circle cx="18.5" cy="16.5" r="1.8" fill="#fff" />
  </svg>
)
