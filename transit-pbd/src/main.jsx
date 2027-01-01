import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TeacherPortal } from './TeacherPortal.jsx'
import './style.css'

export function App() {
  const [installPrompt, setInstallPrompt] = useState(null)
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  const [installed, setInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true)
  useEffect(() => {
    const onPrompt = (event) => { event.preventDefault(); setInstallPrompt(event) }
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); setShowInstallHelp(false) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {})
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])
  async function install() {
    if (!installPrompt) { setShowInstallHelp((current) => !current); return }
    await installPrompt.prompt()
    setInstallPrompt(null)
  }
  return <div className="shell"><header><div className="brand"><span className="mark">T</span><div><strong>TRANSIT PBD</strong><small>Powered by EduTrack</small></div></div>{!installed && <button className="install-button" type="button" onClick={install}>Pasang aplikasi</button>}</header>{showInstallHelp && <div className="install-help" role="status"><strong>Pasang pada telefon</strong><p>iPhone: buka dalam Safari, tekan Kongsi dan pilih “Add to Home Screen”. Android: buka menu Chrome (⋮), pilih “Install app” atau “Add to Home screen”.</p><button className="text-button" type="button" onClick={() => setShowInstallHelp(false)}>Tutup</button></div>}<TeacherPortal /></div>
}

createRoot(document.getElementById('root')).render(<App />)
