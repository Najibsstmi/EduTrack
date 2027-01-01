import React from 'react'
import { createRoot } from 'react-dom/client'
import { TeacherPortal } from './TeacherPortal.jsx'
import './style.css'

export function App() {
  return <div className="shell"><header><div className="brand"><span className="mark">T</span><div><strong>TRANSIT PBD</strong><small>Powered by EduTrack</small></div></div></header><TeacherPortal /></div>
}

createRoot(document.getElementById('root')).render(<App />)
