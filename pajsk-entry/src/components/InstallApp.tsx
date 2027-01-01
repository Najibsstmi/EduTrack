import { Download, X } from 'lucide-react'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallContextValue {
  available: boolean
  ios: boolean
  install: () => Promise<boolean>
}

const InstallContext = createContext<InstallContextValue>({ available: false, ios: false, install: async () => false })

export function InstallProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null)
  const [installed, setInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || ios

  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setPrompt(event as InstallEvent) }
    const onInstalled = () => { setInstalled(true); setPrompt(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  const install = async () => {
    if (!prompt) return false
    await prompt.prompt()
    await prompt.userChoice
    setPrompt(null)
    return true
  }

  return <InstallContext.Provider value={{ available: !installed && (mobile || Boolean(prompt)), ios, install }}>{children}</InstallContext.Provider>
}

export function InstallApp() {
  const { available, ios, install } = useContext(InstallContext)
  const [help, setHelp] = useState(false)
  if (!available) return null

  return (
    <div>
      <button type="button" className="btn-secondary w-full" onClick={() => { void install().then((prompted) => { if (!prompted) setHelp(true) }) }}>
        <Download className="h-5 w-5" aria-hidden="true" /> Pasang aplikasi
      </button>
      {help && <div className="mt-3 rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm leading-6 text-brand-950" role="status">
        <div className="flex items-start justify-between gap-3"><p>{ios ? 'Pada iPhone atau iPad, buka laman ini dalam Safari. Ketik butang Kongsi, kemudian pilih “Tambah ke Skrin Utama”.' : 'Buka menu pelayar (⋮), kemudian pilih “Pasang aplikasi” atau “Tambah ke skrin utama”.'}</p><button type="button" aria-label="Tutup panduan pemasangan" className="shrink-0 rounded-lg p-1" onClick={() => setHelp(false)}><X className="h-5 w-5" /></button></div>
      </div>}
    </div>
  )
}
