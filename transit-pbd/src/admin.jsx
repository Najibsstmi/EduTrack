import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import { transitRequest } from './api.js'
import './style.css'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
const supabase = url && anonKey ? createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null
const sourceLink = (value) => {
  try { const parsed = new URL(value); return parsed.protocol === 'https:' && parsed.hostname === 'docs.google.com' ? parsed.href : null } catch { return null }
}

export function Admin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState('')
  const [teachers, setTeachers] = useState([])
  const [teacherId, setTeacherId] = useState('')
  const [code, setCode] = useState('')
  const [subjects, setSubjects] = useState([])
  const [subjectId, setSubjectId] = useState('')
  const [importResult, setImportResult] = useState('')
  const [draftRevision, setDraftRevision] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    transitRequest('/teachers', { signal: controller.signal }).then((r) => setTeachers(r.teachers || [])).catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    transitRequest('/admin-subjects', { signal: controller.signal, accessToken: token }).then((r) => setSubjects(r.subjects || [])).catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [token])
  async function login(event) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      if (!supabase || window.location.protocol !== 'https:') throw new Error('Konfigurasi pentadbir atau sambungan selamat belum tersedia.')
      const result = await supabase.auth.signInWithPassword({ email, password })
      if (result.error || !result.data.session?.access_token) throw new Error('Login pentadbir tidak berjaya.')
      setPassword(''); setToken(result.data.session.access_token)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  async function issue(event) {
    event.preventDefault(); setBusy(true); setError(''); setCode('')
    try {
      const result = await transitRequest('/issue-activation', { method: 'POST', accessToken: token, body: { teacher_id: teacherId } })
      setCode(result.code)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  async function importScience(event) {
    event.preventDefault(); setBusy(true); setError(''); setImportResult('')
    try {
      const subject = subjects.find((s) => s.id === subjectId)
      if (!subject) throw new Error('Pilih subjek Sains.')
      const result = await transitRequest('/import-science', { method: 'POST', accessToken: token, body: { subject_id: subject.id, form_level: subject.form_level } })
      setImportResult(`Tingkatan ${subject.form_level}: ${result.result.standards_imported} SK dimuatkan sebagai draf. Belum disahkan atau diaktifkan.`)
      setDraftRevision((n) => n + 1)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  async function logout() { await supabase?.auth.signOut(); setToken(''); setCode(''); setPassword(''); setTeacherId('') }
  return <div className="shell"><header><div className="brand"><span className="mark">T</span><div><strong>TRANSIT PBD</strong><small>Pengurusan pentadbir</small></div></div></header><main className="login-wrap"><section className="panel login-panel"><div className="eyebrow">PENTADBIR SEKOLAH</div><h1>{token ? 'Pengaktifan guru' : 'Log masuk pentadbir'}</h1>
    {error && <p className="error" role="alert">{error}</p>}
    {!token ? <form className="login-form" onSubmit={login}><label>E-mel EduTrack pentadbir<input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label><label>Kata laluan EduTrack<input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label><button className="button" disabled={busy}>Masuk</button></form> : <><p className="lead">Sahkan identiti guru secara bersemuka sebelum menjana kod. Kod baharu membatalkan PIN dan sesi sedia ada.</p><form className="login-form" onSubmit={issue}><label>Nama guru<select required value={teacherId} onChange={(e) => { setTeacherId(e.target.value); setCode('') }}><option value="">Pilih guru</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.display_name}</option>)}</select></label><button className="button" disabled={busy || !teacherId}>Jana kod pengaktifan</button></form>{code && <div className="notice" role="status"><strong>Kod pengaktifan — sah selama 30 minit</strong><p>Berikan kod ini kepada guru yang telah disahkan identitinya melalui saluran peribadi. Kod hanya boleh digunakan sekali.</p><p className="activation-code">{code}</p></div>}<div className="admin-divider"><h2>Import kurikulum Sains</h2><p className="lead">Contoh yang dibekalkan akan dimuatkan sebagai draf untuk disemak, tanpa mengaktifkannya.</p><form className="login-form" onSubmit={importScience}><label>Tingkatan<select required value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setImportResult('') }}><option value="">Pilih Sains</option>{subjects.map((s) => <option key={s.id} value={s.id}>Sains Tingkatan {s.form_level}</option>)}</select></label><button className="secondary" disabled={busy || !subjectId}>Import sebagai draf</button></form>{importResult && <p className="notice" role="status">{importResult}</p>}</div><button className="text-button" type="button" onClick={logout}>Log keluar pentadbir</button></>}
    {token && <CurriculumReview token={token} revision={draftRevision} />}
  </section></main></div>
}

function CurriculumReview({ token, revision }) {
  const [drafts, setDrafts] = useState([])
  const [versionId, setVersionId] = useState('')
  const [reference, setReference] = useState('')
  const [attested, setAttested] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    transitRequest('/curriculum-drafts', { signal: controller.signal, accessToken: token })
      .then((result) => setDrafts(result.drafts || []))
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => controller.abort()
  }, [token, revision, reload])
  const draft = drafts.find((item) => item.id === versionId)
  async function verify(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      await transitRequest('/verify-curriculum', { method: 'POST', accessToken: token, body: { version_id: versionId, reference, attested, revision: draft.revision } })
      setMessage('Kurikulum telah disahkan untuk digunakan.'); setVersionId(''); setReference(''); setAttested(false); setReload((n) => n + 1)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <div className="admin-divider"><h2>Semak kurikulum</h2><p className="lead">Bandingkan setiap bidang dan SK dengan DSKP yang sah sebelum mengesahkan.</p>{error && <p className="error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}
    <form className="login-form" onSubmit={verify}><label>Draf kurikulum<select value={versionId} onChange={(e) => { setVersionId(e.target.value); setAttested(false) }}><option value="">Pilih draf</option>{drafts.map((d) => <option key={d.id} value={d.id}>Sains Tingkatan {d.form_level}</option>)}</select></label>
      {draft && <><div className="review-areas">{draft.areas.map((area) => <article key={area.id}><strong>{area.title}</strong><p>{area.theme}</p><ul>{area.standards.map((s) => <li key={s.id}>{s.code} {s.title}</li>)}</ul>{sourceLink(area.source_url) && <a href={sourceLink(area.source_url)} target="_blank" rel="noreferrer">Contoh sumber: {area.source_tab}</a>}</article>)}</div><label>Rujukan DSKP yang telah disemak<input required minLength={8} maxLength={1000} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Tajuk, edisi atau pautan dokumen rasmi" /></label><label className="remember"><input required type="checkbox" checked={attested} onChange={(e) => setAttested(e.target.checked)} /> Saya telah membandingkan kandungan dengan dokumen kurikulum yang sah.</label><button className="button" disabled={busy || !attested}>Sahkan dan aktifkan kurikulum</button></>}
    </form></div>
}
createRoot(document.getElementById('root')).render(<Admin />)
