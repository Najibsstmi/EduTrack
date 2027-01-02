import { useCallback, useEffect, useMemo, useState } from 'react'
import { transitRequest } from './api.js'
import { applyBulkTp, buildTransitDraft, summarizeTransit } from './transitDraft.js'
import { buildTransitCsv } from './export.js'

const today = () => new Date().toLocaleDateString('en-CA')

export function TeacherPortal() {
  const [user, setUser] = useState(null)
  const [teachers, setTeachers] = useState([])
  const [teacherId, setTeacherId] = useState('')
  const [pin, setPin] = useState('')
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [initializing, setInitializing] = useState(true)
  const [activating, setActivating] = useState(false)
  const [activationCode, setActivationCode] = useState('')
  const [pinRepeat, setPinRepeat] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    async function initialize() {
      try {
        const session = await transitRequest('/session', { signal: controller.signal })
        if (session.user) setUser(session.user)
        else {
          const result = await transitRequest('/teachers', { signal: controller.signal })
          setTeachers(result.teachers || [])
        }
      } catch (err) {
        if (err.name !== 'AbortError') setError(err.message)
      } finally { if (!controller.signal.aborted) setInitializing(false) }
    }
    initialize()
    return () => controller.abort()
  }, [])

  async function login(event) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const result = await transitRequest('/login', { method: 'POST', body: { teacher_id: teacherId, pin, remember } })
      setPin('')
      if (!result.user) throw new Error('Akaun belum diaktifkan.')
      setUser(result.user)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function activate(event) {
    event.preventDefault()
    if (pin !== pinRepeat) { setError('PIN tidak sepadan.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      await transitRequest('/activate', { method: 'POST', body: { teacher_id: teacherId, code: activationCode.trim(), pin } })
      setPin(''); setPinRepeat(''); setActivationCode(''); setActivating(false)
      const result = await transitRequest('/teachers')
      setTeachers(result.teachers || [])
      setNotice('PIN berjaya diaktifkan. Sila masuk menggunakan PIN baharu.')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function logout() {
    setBusy(true); setError('')
    try {
      await transitRequest('/logout', { method: 'POST', body: {} })
      setUser(null); setPin('')
      const result = await transitRequest('/teachers')
      setTeachers(result.teachers || [])
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  if (initializing) return <main><p role="status">Memuatkan sistem…</p></main>
  if (!user) return <main className="login-wrap"><section className="panel login-panel">
    <div className="eyebrow">SEKOLAH SENI MALAYSIA JOHOR</div><h1>{activating ? 'Aktifkan PIN' : 'Selamat datang'}</h1><p className="lead">{activating ? 'Masukkan kod pengaktifan daripada pentadbir dan pilih PIN baharu.' : 'Pilih nama dan masukkan PIN untuk meneruskan.'}</p>
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <form onSubmit={activating ? activate : login} className="login-form">
      <label>Nama guru<select required value={teacherId} onChange={(e) => setTeacherId(e.target.value)}><option value="">Pilih nama guru</option>{teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.display_name}</option>)}</select></label>
      {activating && <label>Kod pengaktifan<input required autoComplete="off" value={activationCode} onChange={(e) => setActivationCode(e.target.value)} /></label>}
      <label>{activating ? 'PIN baharu (sekurang-kurangnya 8 aksara)' : 'PIN'}<input required type="password" minLength={activating ? 8 : undefined} maxLength={128} autoComplete={activating ? 'new-password' : 'current-password'} placeholder="STEM**" value={pin} onChange={(e) => setPin(e.target.value)} /></label>
      {activating ? <label>Ulang PIN baharu<input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={pinRepeat} onChange={(e) => setPinRepeat(e.target.value)} /></label> : <label className="remember"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Ingat sesi saya</label>}
      <button className="button" disabled={busy || teachers.length === 0}>{busy ? 'Sedang memproses…' : activating ? 'Aktifkan PIN' : 'Masuk Sistem'}</button>
    </form>{teachers.some((teacher) => !teacher.activated) && <><button className="text-button" type="button" onClick={() => { setActivating(!activating); setPin(''); setError(''); setNotice('') }}>{activating ? 'Kembali ke login' : 'Aktifkan atau tetapkan semula PIN'}</button><p className="footnote">Dapatkan kod pengaktifan daripada pentadbir sekolah.</p></>}
  </section></main>
  return <Assessment user={user} onLogout={logout} logoutBusy={busy} parentError={error} />
}

function Assessment({ user, onLogout, logoutBusy, parentError }) {
  const [options, setOptions] = useState(null)
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [optionsAttempt, setOptionsAttempt] = useState(0)
  const [year, setYear] = useState('2027')
  const [assignmentId, setAssignmentId] = useState('')
  const [areaId, setAreaId] = useState('')
  const [standardId, setStandardId] = useState('')
  const [date, setDate] = useState(today)
  const [rows, setRows] = useState([])
  const [assessment, setAssessment] = useState(null)
  const [selected, setSelected] = useState([])
  const [bulk, setBulk] = useState('3')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [page, setPage] = useState('assessment')
  const assignment = options?.assignments?.find((a) => a.id === assignmentId)
  const areas = useMemo(() => options?.areas?.filter((area) => area.subject_id === assignment?.subject_id && String(area.form_level) === String(assignment?.form_level)) || [], [options, assignment])
  const standards = useMemo(() => options?.standards?.filter((item) => item.learning_area_id === areaId) || [], [options, areaId])
  const currentArea = areas.find((item) => item.id === areaId)
  const currentStandard = standards.find((item) => item.id === standardId)
  const summary = useMemo(() => summarizeTransit(rows), [rows])
  const editable = true
  const dirty = status === 'Perubahan belum disimpan' || status === 'Draf baharu belum disimpan'
  const mayDiscard = () => !dirty || window.confirm('Perubahan belum disimpan. Tinggalkan pentaksiran ini?')

  useEffect(() => {
    if (!dirty) return
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    const controller = new AbortController()
    setLoadingOptions(true); setError('')
    setOptions(null); setAssignmentId(''); setAreaId(''); setStandardId(''); setRows([]); setAssessment(null)
    transitRequest(`/options?year=${encodeURIComponent(year)}`, { signal: controller.signal })
      .then((result) => { setOptions(result); setError('') })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message) })
      .finally(() => { if (!controller.signal.aborted) setLoadingOptions(false) })
    return () => controller.abort()
  }, [year, optionsAttempt])

  const load = useCallback(async (signal) => {
    if (!assignmentId || !standardId || !date) return
    setBusy(true); setError(''); setRows([]); setSelected([]); setAssessment(null); setStatus('')
    try {
      const params = new URLSearchParams({ assignment_id: assignmentId, standard_id: standardId, date })
      const result = await transitRequest(`/assessment?${params}`, { signal })
      setRows(buildTransitDraft(result.students, result.results || [], result.assessment?.status))
      setAssessment(result.assessment || { status: 'draft', version: 0 })
      setStatus(result.assessment ? 'Rekod dimuatkan' : 'Draf baharu belum disimpan')
    } catch (err) { if (err.name !== 'AbortError') setError(err.message) } finally { if (!signal?.aborted) setBusy(false) }
  }, [assignmentId, standardId, date])

  useEffect(() => {
    const controller = new AbortController()
    if (assignmentId && standardId && date) load(controller.signal)
    else { setBusy(false); setRows([]); setSelected([]); setAssessment(null); setStatus('') }
    return () => controller.abort()
  }, [load, assignmentId, standardId, date])

  function updateRows(next) { setRows(next); setStatus('Perubahan belum disimpan') }
  function exportCsv() {
    const csv = buildTransitCsv({ school: 'Sekolah Seni Malaysia Johor', year, teacher: user.display_name, className: assignment?.class_name, subject: assignment?.subject_name, area: currentArea?.title, standard: currentStandard?.title, date, status: dirty ? 'Belum disimpan' : assessment?.status === 'confirmed' ? 'Disahkan' : 'Draf', rows })
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'transit-pbd.csv'; anchor.click(); URL.revokeObjectURL(url)
  }
  async function save(confirm) {
    setBusy(true); setError('')
    try {
      const data = await transitRequest('/assessment', { method: 'POST', body: { assignment_id: assignmentId, standard_id: standardId, date, expected_version: assessment.version, confirm, results: rows.map(({ student_enrollment_id, student_profile_id, tp, evidence_note }) => ({ student_enrollment_id, student_profile_id, tp, evidence_note: evidence_note || null })) } })
      setAssessment(data.assessment); setConfirming(false)
      setStatus(confirm ? 'Pentaksiran disahkan' : 'Draf telah disimpan')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const navigate = (next) => { if (next === page || mayDiscard()) setPage(next) }
  function openHistory(record) {
    setAssignmentId(record.assignment_id); setAreaId(record.area_id); setStandardId(record.standard_id); setDate(record.date)
    setPage('assessment')
  }
  const nav = <BottomNav page={page} onNavigate={navigate} />
  if (page !== 'assessment') return <>{page === 'analysis' ? <AnalysisPanel year={year} onBack={() => navigate('assessment')} /> : page === 'history' ? <HistoryPanel year={year} onOpen={openHistory} onBack={() => navigate('assessment')} /> : <AreaReportPanel year={year} options={options} loadingOptions={loadingOptions} onBack={() => navigate('assessment')} />}{nav}</>
  return <><main><div className="teacher-heading"><div><div className="eyebrow">TRANSIT PBD · SESI {year}</div><h1>Pentaksiran murid</h1><p className="lead">{user.display_name} {user.subject_name ? `· ${user.subject_name}` : ''}</p></div><button className="secondary" onClick={() => { if (mayDiscard()) onLogout() }} disabled={logoutBusy || busy}>Log keluar</button></div>
    {(error || parentError) && <p className="error" role="alert">{error || parentError}</p>}
    <section className="panel"><div className="filters">
      <label>Sesi persekolahan<select disabled={busy} value={year} onChange={(e) => { if (mayDiscard()) setYear(e.target.value) }}>{Array.from({ length: 15 }, (_, index) => 2024 + index).map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
      <label>Kelas dan subjek<select value={assignmentId} disabled={busy || loadingOptions} onChange={(e) => { if (mayDiscard()) { setAssignmentId(e.target.value); setAreaId(''); setStandardId('') } }}><option value="">{loadingOptions ? 'Memuatkan kelas…' : 'Pilih kelas'}</option>{options?.assignments?.map((a) => <option key={a.id} value={a.id}>Tingkatan {a.form_level} · {a.class_name} · {a.subject_name}</option>)}</select></label>
      <label>Bidang pembelajaran<select value={areaId} disabled={busy || !assignmentId} onChange={(e) => { if (mayDiscard()) { setAreaId(e.target.value); setStandardId('') } }}><option value="">Pilih bidang</option>{areas.map((area) => <option key={area.id} value={area.id}>{area.code} {area.title}</option>)}</select></label>
      <label>Standard Kandungan<select value={standardId} disabled={busy || !areaId} onChange={(e) => { if (mayDiscard()) setStandardId(e.target.value) }}><option value="">Pilih standard</option>{standards.map((s) => <option key={s.id} value={s.id}>{s.code} {s.title}</option>)}</select></label>
      <label>Tarikh pentaksiran<input type="date" disabled={busy} value={date} onChange={(e) => { if (mayDiscard()) setDate(e.target.value) }} /></label>
    </div>{loadingOptions && <p role="status">Sedang memuatkan kelas…</p>}{!loadingOptions && !options && <button className="secondary" type="button" onClick={() => setOptionsAttempt((n) => n + 1)}>Cuba muatkan semula kelas</button>}{options && !options.assignments?.length && <p className="empty">Tiada tugasan kelas untuk sesi ini.</p>}{assignmentId && !areas.length && <p className="empty">Kurikulum yang disahkan belum tersedia untuk kelas ini.</p>}</section>
    {busy && <p role="status">Sedang memproses…</p>}
    {assessment && <section className="panel"><div className="panel-heading"><div><h2>Senarai murid · {rows.length} orang</h2><p aria-live="polite">{status}</p><p className="print-details">Sekolah Seni Malaysia Johor · {year} · {assignment?.class_name} · {assignment?.subject_name} · {user.display_name}<br />{currentArea?.title} · {currentStandard?.code} {currentStandard?.title} · {date}</p></div></div>
      {rows.length > 0 && editable && <p><label><input type="checkbox" checked={selected.length === rows.length} disabled={busy} onChange={(e) => setSelected(e.target.checked ? rows.map((row) => row.student_enrollment_id) : [])} /> Pilih semua murid</label></p>}
      {!rows.length ? <p className="empty">Tiada murid aktif untuk tugasan ini.</p> : <><div className="table-wrap assessment-table"><table><thead><tr><th>Bil</th><th>Nama murid</th>{[1,2,3,4,5,6].map((tp) => <th key={tp}>TP{tp}</th>)}<th>Belum ditaksir</th><th>Catatan</th></tr></thead><tbody>{rows.map((row, index) => <tr key={row.student_enrollment_id}><td>{index + 1}</td><th scope="row"><label><input type="checkbox" disabled={!editable} checked={selected.includes(row.student_enrollment_id)} onChange={(e) => setSelected(e.target.checked ? [...selected, row.student_enrollment_id] : selected.filter((id) => id !== row.student_enrollment_id))} /> {row.full_name || row.student_name}</label></th>{[1,2,3,4,5,6,null].map((tp) => <td key={tp ?? 'unset'}><input type="radio" name={`tp-${row.student_enrollment_id}`} aria-label={`${row.full_name || row.student_name}: ${tp ? `TP${tp}` : 'Belum ditaksir'}`} checked={row.tp === tp} disabled={!editable || busy} onChange={() => updateRows(applyBulkTp(rows, [row.student_enrollment_id], tp))} /></td>)}<td><input className="evidence" type="text" maxLength={2000} aria-label={`Catatan ${row.full_name || row.student_name}`} disabled={!editable || busy} value={row.evidence_note || ''} onChange={(e) => updateRows(rows.map((r) => r.student_enrollment_id === row.student_enrollment_id ? { ...r, evidence_note: e.target.value } : r))} /></td></tr>)}</tbody></table></div>
      <div className="actions"><button className="secondary" onClick={exportCsv}>Eksport CSV</button><button className="secondary" onClick={() => window.print()}>Cetak / PDF</button></div>
      {editable && <div className="actions"><button className="secondary" disabled={busy} onClick={() => updateRows(applyBulkTp(rows, rows.map((r) => r.student_enrollment_id), 3))}>Tetapkan Semua TP3</button><select aria-label="TP pengisian pukal" value={bulk} onChange={(e) => setBulk(e.target.value)}>{[1,2,3,4,5,6].map((tp) => <option value={tp} key={tp}>TP{tp}</option>)}<option value="null">Belum ditaksir</option></select><button className="secondary" disabled={busy || !selected.length} onClick={() => updateRows(applyBulkTp(rows, selected, bulk === 'null' ? null : Number(bulk)))}>Pengisian Pukal ({selected.length})</button><button className="secondary" disabled={busy} onClick={() => save(false)}>Simpan Draf</button><button className="button" disabled={busy} onClick={() => setConfirming(true)}>Sahkan Pentaksiran</button></div>}
      {confirming && <div className="notice" role="dialog" aria-label="Ringkasan pengesahan"><strong>Semak sebelum pengesahan</strong><p>{[1,2,3,4,5,6].map((n) => `TP${n}: ${summary[n]}`).join(' · ')} · Belum ditaksir: {summary.belum}</p><div className="actions"><button className="secondary" onClick={() => setConfirming(false)}>Batal</button><button className="button" disabled={busy} onClick={() => save(true)}>Sahkan</button></div></div>}</>}
    </section>}
  </main>{nav}</>
}

function BottomNav({ page, onNavigate }) {
  const items = [['assessment','✎','Pentaksiran'],['area','▤','Rekod Bidang'],['analysis','▥','Analisis'],['history','◷','Sejarah']]
  return <nav className="bottom-nav" aria-label="Menu Transit PBD">{items.map(([id, icon, label]) => <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => onNavigate(id)}><span aria-hidden="true">{icon}</span><small>{label}</small></button>)}</nav>
}

function HistoryPanel({ year, onOpen, onBack }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    transitRequest(`/history?year=${encodeURIComponent(year)}`, { signal: controller.signal }).then(result => setRows(result.rows || []))
      .catch(err => { if (err.name !== 'AbortError') setError(err.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [year])
  return <main><div className="teacher-heading"><div><div className="eyebrow">SAINS · SESI {year}</div><h1>Sejarah pentaksiran</h1><p className="lead">Rekod disimpan untuk kelas yang ditugaskan kepada cikgu.</p></div><button className="secondary" onClick={onBack}>Kembali</button></div>
    {loading && <p role="status">Memuatkan rekod…</p>}{error && <p role="alert" className="error">{error}</p>}
    {!loading && !error && <section className="panel">{!rows.length ? <p className="empty">Belum ada rekod untuk sesi ini.</p> : <div className="history-list">{rows.map(row => <article key={row.id} className="history-card"><div><strong>Tingkatan {row.form_level} · {row.class_name}</strong><p>{row.area_title} · {row.standard_code} {row.standard_title}</p><small>{row.date} · {row.status === 'confirmed' ? 'Disahkan' : 'Draf'} · {row.total} murid</small><p>{[1,2,3,4,5,6].map(n => `TP${n}: ${row[`tp${n}`]}`).join(' · ')} · Belum: {row.belum}</p></div><button className="secondary" onClick={() => onOpen(row)}>Buka rekod</button></article>)}</div>}</section>}
  </main>
}

function AreaReportPanel({ year, options, loadingOptions, onBack }) {
  const [assignmentId, setAssignmentId] = useState('')
  const [areaId, setAreaId] = useState('')
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const assignment = options?.assignments?.find(a => a.id === assignmentId)
  const areas = (options?.areas || []).filter(a => a.subject_id === assignment?.subject_id && a.form_level === assignment?.form_level)
  useEffect(() => {
    setReport(null); setError('')
    if (!assignmentId || !areaId) { setLoading(false); return }
    const controller = new AbortController(); setLoading(true)
    const params = new URLSearchParams({ year, assignment_id: assignmentId, area_id: areaId })
    transitRequest(`/area-report?${params}`, { signal: controller.signal }).then(setReport)
      .catch(err => { if (err.name !== 'AbortError') setError(err.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [year, assignmentId, areaId])
  return <main><div className="teacher-heading"><div><div className="eyebrow">SAINS · SESI {year}</div><h1>Rekod Bidang</h1><p className="lead">TP tertinggi bagi setiap SK daripada pentaksiran yang disahkan.</p></div><button className="secondary" onClick={onBack}>Kembali</button></div>
    <section className="panel"><div className="filters"><label>Kelas<select value={assignmentId} disabled={loadingOptions} onChange={e => { setAssignmentId(e.target.value); setAreaId('') }}><option value="">{loadingOptions ? 'Memuatkan kelas…' : 'Pilih kelas'}</option>{(options?.assignments || []).map(a => <option key={a.id} value={a.id}>Tingkatan {a.form_level} · {a.class_name}</option>)}</select></label><label>Bidang<select value={areaId} disabled={!assignmentId} onChange={e => setAreaId(e.target.value)}><option value="">Pilih bidang</option>{areas.map(a => <option key={a.id} value={a.id}>{a.code} {a.title}</option>)}</select></label></div>
      {loading && <p role="status">Memuatkan rekod bidang…</p>}{error && <p className="error" role="alert">{error}</p>}
      {report && (!report.students.length ? <p className="empty">Tiada murid aktif dalam kelas ini.</p> : <><p className="lead report-hint">Geser jadual untuk melihat semua SK. — bermaksud belum ditaksir.</p><div className="table-wrap report-table"><table><thead><tr><th>Nama murid</th>{report.standards.map(s => <th key={s.id}>{s.code}<br />{s.title}</th>)}</tr></thead><tbody>{report.students.map(student => <tr key={student.id}><th scope="row">{student.name}</th>{report.standards.map(s => <td key={s.id}>{student.tp[s.id] ? `TP${student.tp[s.id]}` : '—'}</td>)}</tr>)}</tbody></table></div></>)}
    </section></main>
}

function AnalysisPanel({ year, onBack }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    transitRequest(`/analysis?year=${encodeURIComponent(year)}`, { signal: controller.signal })
      .then((result) => setRows(result.rows || []))
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [year])
  return <main><div className="teacher-heading"><div><div className="eyebrow">SAINS · SESI {year}</div><h1>Analisis pentaksiran</h1><p className="lead">Rekod yang telah disahkan dalam skop pemantauan cikgu.</p></div><button className="secondary" onClick={onBack}>Kembali</button></div>
    {loading && <p role="status">Memuatkan analisis…</p>}{error && <p className="error" role="alert">{error}</p>}
    {!loading && !error && <section className="panel">{!rows.length ? <p className="empty">Tiada pentaksiran disahkan untuk dipaparkan.</p> : <><p className="lead">Peratus dikira daripada jumlah rekod murid dalam setiap pentaksiran, termasuk yang belum ditaksir.</p><div className="table-wrap"><table><thead><tr><th>Tingkatan</th><th>Kelas</th><th>Bidang dan SK</th><th>Tarikh</th>{[1,2,3,4,5,6].map((n) => <th key={n}>TP{n}</th>)}<th>Belum ditaksir</th><th>Jumlah</th></tr></thead><tbody>{rows.map((row, i) => <tr key={`${row.form_level}-${row.class_name}-${row.standard_code}-${row.assessment_date}-${i}`}><td>{row.form_level}</td><td>{row.class_name}</td><td>{row.area_title}<br />{row.standard_code} {row.standard_title}</td><td>{row.assessment_date}</td>{[1,2,3,4,5,6].map((n) => <td key={n}>{row[`tp${n}`]} ({row.total ? Math.round(row[`tp${n}`] * 100 / row.total) : 0}%)</td>)}<td>{row.belum}</td><td>{row.total}</td></tr>)}</tbody></table></div></>}</section>}
  </main>
}
