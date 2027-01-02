import scienceSource from './science-source.json' with { type: 'json' }
import { prepareScienceImport } from './science-import.js'

const checked = (r) => { if (r.error) throw new Error('Data tidak dapat dimuatkan.'); return r.data }
const validUuid = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
const formLevel = (value) => Number(String(value || '').match(/[1-5]/)?.[0] || 0)
const fail = () => { const e = new Error('Tugasan atau kurikulum tidak sah.'); e.status = 403; throw e }

export function createTransitData({ db, schoolId }) {
  async function listScienceSubjects() {
    const rows = checked(await db.from('subjects').select('id,subject_name,tingkatan').eq('school_id', schoolId).eq('is_active', true)) || []
    return rows.filter((row) => String(row.subject_name || '').trim().toUpperCase() === 'SAINS' && formLevel(row.tingkatan) >= 2)
      .map((row) => ({ id: row.id, form_level: formLevel(row.tingkatan), subject_name: row.subject_name }))
  }

  async function importScience(admin, subjectId, form) {
    if (!validUuid(subjectId) || !Number.isInteger(form) || form < 2 || form > 5) throw new Error('Subjek atau tingkatan tidak sah.')
    const subjects = await listScienceSubjects()
    if (!subjects.some((s) => s.id === subjectId && s.form_level === form)) fail()
    const response = await db.rpc('transit_import_science_draft', { p_school_id: schoolId, p_subject_id: subjectId, p_form: form, p_actor_id: admin.id, p_areas: prepareScienceImport(JSON.stringify(scienceSource), form) })
    if (response.error) throw new Error('Import draf tidak berjaya. Semak status kurikulum.')
    return response.data
  }

  async function listDrafts() {
    const versions = checked(await db.from('transit_curriculum_versions').select('id,subject_id,form_level,name,revision').eq('school_id', schoolId).eq('status', 'draft')) || []
    if (!versions.length) return []
    const subjects = await listScienceSubjects()
    const eligible = versions.filter((version) => subjects.some((s) => s.id === version.subject_id && s.form_level === version.form_level))
    if (!eligible.length) return []
    const areas = checked(await db.from('transit_learning_areas').select('id,curriculum_version_id,theme,code,title,source_url,source_tab,sort_order').in('curriculum_version_id', eligible.map((v) => v.id)).order('sort_order')) || []
    const standards = areas.length ? checked(await db.from('transit_content_standards').select('id,learning_area_id,code,title,sort_order').in('learning_area_id', areas.map((a) => a.id)).order('sort_order')) || [] : []
    return eligible.map((version) => ({ ...version, areas: areas.filter((a) => a.curriculum_version_id === version.id).map((area) => ({ ...area, standards: standards.filter((s) => s.learning_area_id === area.id) })) }))
  }

  async function verifyDraft(admin, versionId, reference, attested, revision) {
    if (!validUuid(versionId) || typeof reference !== 'string' || reference.trim().length < 8 || reference.length > 1000 || attested !== true || !Number.isInteger(revision)) throw new Error('Semakan dan rujukan dokumen diperlukan.')
    if (!(await listDrafts()).some((version) => version.id === versionId)) fail()
    const response = await db.rpc('transit_verify_science_draft', { p_version_id: versionId, p_actor_id: admin.id, p_reference: reference.trim(), p_revision: revision })
    if (response.error) throw new Error('Kurikulum tidak dapat disahkan.')
    return { ok: true }
  }

  async function analysis(user, year) {
    if (!Number.isInteger(year) || year < 2000 || year > 2200) throw new Error('Sesi persekolahan tidak sah.')
    const result = await db.rpc('transit_analysis', { p_school_id: schoolId, p_actor_id: user.id, p_year: year })
    if (result.error) throw new Error('Analisis tidak tersedia.')
    return { rows: result.data || [] }
  }
  async function getAssignments(user, year) {
    if (!Number.isInteger(year) || year < 2000 || year > 2200) throw new Error('Sesi persekolahan tidak sah.')
    const list = checked(await db.from('teacher_assignments').select('id,class_id,subject_id,academic_year')
      .eq('school_id', schoolId).eq('teacher_id', user.id).eq('academic_year', year).eq('is_active', true)) || []
    if (!list.length) return []
    const classIds = [...new Set(list.map((r) => r.class_id))]
    const subjectIds = [...new Set(list.map((r) => r.subject_id))]
    const [classesResult, subjectsResult] = await Promise.all([
      db.from('classes').select('id,tingkatan,class_name').eq('school_id', schoolId).eq('academic_year', year).eq('is_active', true).in('id', classIds),
      db.from('subjects').select('id,subject_name,subject_type').eq('school_id', schoolId).eq('is_active', true).in('id', subjectIds),
    ])
    const classes = new Map((checked(classesResult) || []).map((r) => [r.id, r]))
    const subjects = new Map((checked(subjectsResult) || []).map((r) => [r.id, r]))
    return list.flatMap((r) => {
      const c = classes.get(r.class_id); const s = subjects.get(r.subject_id)
      if (!c || !s || String(s.subject_name || '').trim().toUpperCase() !== 'SAINS' || !formLevel(c.tingkatan)) return []
      return [{ ...r, form_level: formLevel(c.tingkatan), class_name: c.class_name, subject_name: s.subject_name, subject_type: s.subject_type }]
    })
  }

  async function getOptions(user, year) {
    const [assignments, versionsResult] = await Promise.all([
      getAssignments(user, year),
      db.from('transit_curriculum_versions').select('id,subject_id,form_level').eq('school_id', schoolId).eq('status', 'verified'),
    ])
    if (!assignments.length) return { assignments, areas: [], standards: [] }
    const subjectIds = [...new Set(assignments.map((a) => a.subject_id))]
    const versions = (checked(versionsResult) || []).filter((v) => subjectIds.includes(v.subject_id))
    if (!versions.length) return { assignments, areas: [], standards: [] }
    const versionMap = new Map(versions.map((v) => [v.id, v]))
    const rawAreas = checked(await db.from('transit_learning_areas').select('id,curriculum_version_id,code,title,sort_order')
      .in('curriculum_version_id', [...versionMap.keys()]).order('sort_order')) || []
    const areas = rawAreas.map((a) => ({ ...a, subject_id: versionMap.get(a.curriculum_version_id).subject_id, form_level: versionMap.get(a.curriculum_version_id).form_level }))
    const standards = areas.length ? checked(await db.from('transit_content_standards').select('id,learning_area_id,code,title,sort_order').in('learning_area_id', areas.map((a) => a.id)).order('sort_order')) || [] : []
    return { assignments, areas, standards }
  }

  async function scope(user, assignmentId, standardId) {
    if (!validUuid(assignmentId) || !validUuid(standardId)) fail()
    const [assignmentResult, standardResult] = await Promise.all([
      db.from('teacher_assignments').select('id,class_id,subject_id,academic_year').eq('id', assignmentId).eq('school_id', schoolId).eq('teacher_id', user.id).eq('is_active', true).maybeSingle(),
      db.from('transit_content_standards').select('id,learning_area_id,code,title,sort_order').eq('id', standardId).maybeSingle(),
    ])
    const assignment = checked(assignmentResult); const standard = checked(standardResult)
    if (!assignment || !standard) fail()
    const [classResult, subjectResult, areaResult] = await Promise.all([
      db.from('classes').select('id,tingkatan,class_name').eq('id', assignment.class_id).eq('school_id', schoolId).eq('academic_year', assignment.academic_year).eq('is_active', true).maybeSingle(),
      db.from('subjects').select('id,subject_name,subject_type').eq('id', assignment.subject_id).eq('school_id', schoolId).eq('is_active', true).maybeSingle(),
      db.from('transit_learning_areas').select('id,curriculum_version_id,code,title,sort_order').eq('id', standard.learning_area_id).maybeSingle(),
    ])
    const c = checked(classResult); const s = checked(subjectResult); const area = checked(areaResult)
    if (!c || !s || !area || String(s.subject_name || '').trim().toUpperCase() !== 'SAINS' || !formLevel(c.tingkatan)) fail()
    const version = checked(await db.from('transit_curriculum_versions').select('id').eq('id', area.curriculum_version_id).eq('school_id', schoolId).eq('subject_id', assignment.subject_id).eq('form_level', formLevel(c.tingkatan)).eq('status', 'verified').maybeSingle())
    if (!version) fail()
    return { assignment: { ...assignment, form_level: formLevel(c.tingkatan), class_name: c.class_name, subject_name: s.subject_name, subject_type: s.subject_type }, area, standard }
  }

  async function getAssessment(user, assignmentId, standardId, date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Tarikh tidak sah.')
    const { assignment: a } = await scope(user, assignmentId, standardId)
    const [enrollmentsResult, assessmentResult] = await Promise.all([
      db.from('student_enrollments').select('id,student_profile_id').eq('school_id', schoolId).eq('academic_year', a.academic_year).eq('class_id', a.class_id).eq('is_active', true),
      db.from('transit_assessments').select('id,status,version,confirmed_at').eq('school_id', schoolId).eq('academic_year', a.academic_year).eq('class_id', a.class_id).eq('subject_id', a.subject_id).eq('content_standard_id', standardId).eq('assessment_date', date).maybeSingle(),
    ])
    let enrollments = checked(enrollmentsResult) || []
    const assessment = checked(assessmentResult)
    if (String(a.subject_name || '').trim().toLowerCase() !== 'sains' && String(a.subject_type || '').trim().toLowerCase() === 'selective' && enrollments.length) {
      const active = checked(await db.from('student_subject_enrollments').select('student_enrollment_id').eq('school_id', schoolId).eq('academic_year', a.academic_year).eq('subject_id', a.subject_id).eq('is_active', true).in('student_enrollment_id', enrollments.map((e) => e.id))) || []
      const ids = new Set(active.map((e) => e.student_enrollment_id)); enrollments = enrollments.filter((e) => ids.has(e.id))
    }
    const [profilesResult, resultsResult] = await Promise.all([
      enrollments.length ? db.from('student_profiles').select('id,full_name').eq('school_id', schoolId).in('id', enrollments.map((e) => e.student_profile_id)) : Promise.resolve({ data: [] }),
      assessment ? db.from('transit_assessment_results').select('student_enrollment_id,student_profile_id,tp,evidence_note').eq('school_id', schoolId).eq('assessment_id', assessment.id) : Promise.resolve({ data: [] }),
    ])
    const profiles = checked(profilesResult) || []
    const names = new Map(profiles.map((p) => [p.id, p.full_name]))
    if (enrollments.some((e) => !names.has(e.student_profile_id))) throw new Error('Data murid tidak lengkap. Hubungi pentadbir.')
    const students = enrollments.map((e) => ({ student_enrollment_id: e.id, student_profile_id: e.student_profile_id, full_name: names.get(e.student_profile_id) })).sort((x, y) => x.full_name.localeCompare(y.full_name, 'ms', { sensitivity: 'base' }))
    const activeIds = new Set(students.map((s) => s.student_enrollment_id))
    const resultRows = checked(resultsResult) || []
    return { students, assessment, results: resultRows.filter((r) => activeIds.has(r.student_enrollment_id)) }
  }

  // Supabase may cap each response; fetch every page so highest TP is complete.
  async function allPages(makeQuery) {
    const rows = []
    for (let from = 0; ; from += 500) {
      const page = checked(await makeQuery().range(from, from + 499)) || []
      rows.push(...page)
      if (page.length < 500) return rows
    }
  }

  async function history(user, year) {
    const options = await getOptions(user, year)
    if (!options.assignments.length) return { rows: [] }
    const ids = [...new Set(options.assignments.map(a => a.class_id))]
    const records = await allPages(() => db.from('transit_assessments').select('id,class_id,subject_id,content_standard_id,assessment_date,status,updated_at')
      .eq('school_id', schoolId).eq('academic_year', year).in('class_id', ids).order('id'))
    const rows = records.flatMap(record => {
      const assignment = options.assignments.find(a => a.class_id === record.class_id && a.subject_id === record.subject_id)
      const standard = options.standards.find(s => s.id === record.content_standard_id)
      const area = options.areas.find(a => a.id === standard?.learning_area_id && a.subject_id === assignment?.subject_id && a.form_level === assignment?.form_level)
      if (!assignment || !standard || !area) return []
      const date = record.assessment_date instanceof Date ? record.assessment_date.toISOString().slice(0, 10) : record.assessment_date
      return [{ id: record.id, assignment_id: assignment.id, class_name: assignment.class_name, form_level: assignment.form_level, area_id: area.id, area_title: area.title, standard_id: standard.id, standard_code: standard.code, standard_title: standard.title, date, status: record.status, updated_at: record.updated_at }]
    })
    const results = rows.length ? await allPages(() => db.from('transit_assessment_results').select('id,assessment_id,tp').eq('school_id', schoolId).in('assessment_id', rows.map(row => row.id)).order('id')) : []
    const counts = new Map(rows.map(row => [row.id, { tp1:0, tp2:0, tp3:0, tp4:0, tp5:0, tp6:0, belum:0, total:0 }]))
    for (const result of results) {
      const count = counts.get(result.assessment_id)
      if (!count) continue
      const key = Number.isInteger(result.tp) && result.tp >= 1 && result.tp <= 6 ? `tp${result.tp}` : 'belum'
      count[key]++; count.total++
    }
    for (const row of rows) Object.assign(row, counts.get(row.id))
    rows.sort((a,b) => b.date.localeCompare(a.date) || new Date(b.updated_at) - new Date(a.updated_at))
    return { rows }
  }

  async function areaReport(user, year, assignmentId, areaId) {
    if (!validUuid(assignmentId) || !validUuid(areaId)) fail()
    const options = await getOptions(user, year)
    const assignment = options.assignments.find(a => a.id === assignmentId)
    const area = options.areas.find(a => a.id === areaId && a.subject_id === assignment?.subject_id && a.form_level === assignment?.form_level)
    if (!assignment || !area) fail()
    const standards = options.standards.filter(s => s.learning_area_id === area.id)
    const [enrollmentRows, assessments] = await Promise.all([
      allPages(() => db.from('student_enrollments').select('id,student_profile_id').eq('school_id', schoolId).eq('academic_year', year).eq('class_id', assignment.class_id).eq('is_active', true).order('id')),
      allPages(() => db.from('transit_assessments').select('id,content_standard_id').eq('school_id', schoolId).eq('academic_year', year).eq('class_id', assignment.class_id).eq('subject_id', assignment.subject_id).eq('learning_area_id', area.id).eq('status', 'confirmed').order('id')),
    ])
    const [profilesResult, results] = await Promise.all([
      enrollmentRows.length ? db.from('student_profiles').select('id,full_name').eq('school_id', schoolId).in('id', enrollmentRows.map(e => e.student_profile_id)) : Promise.resolve({ data: [] }),
      assessments.length ? allPages(() => db.from('transit_assessment_results').select('id,assessment_id,student_enrollment_id,student_profile_id,tp').eq('school_id', schoolId).in('assessment_id', assessments.map(a => a.id)).order('id')) : Promise.resolve([]),
    ])
    const names = new Map((checked(profilesResult) || []).map(p => [p.id,p.full_name]))
    if (enrollmentRows.some(e => !names.has(e.student_profile_id))) throw new Error('Data murid tidak lengkap.')
    const assessmentStandards = new Map(assessments.map(a => [a.id,a.content_standard_id]))
    const enrolled = new Map(enrollmentRows.map(e => [e.id,e]))
    const values = new Map()
    for (const result of results) {
      const enrollment = enrolled.get(result.student_enrollment_id)
      const standardId = assessmentStandards.get(result.assessment_id)
      if (!enrollment || enrollment.student_profile_id !== result.student_profile_id || !standards.some(s => s.id === standardId) || !Number.isInteger(result.tp)) continue
      const key = `${enrollment.id}:${standardId}`
      values.set(key, Math.max(values.get(key) || 0, result.tp))
    }
    const students = enrollmentRows.map(e => ({ id:e.id, name:names.get(e.student_profile_id), tp:Object.fromEntries(standards.map(s => [s.id,values.get(`${e.id}:${s.id}`) || null])) })).sort((a,b) => a.name.localeCompare(b.name,'ms',{sensitivity:'base'}))
    return { standards, students }
  }

  async function save(user, body) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date || '') || !Number.isInteger(body.expected_version) || !Array.isArray(body.results) || typeof body.confirm !== 'boolean') throw new Error('Butiran pentaksiran tidak sah.')
    await scope(user, body.assignment_id, body.standard_id)
    const response = await db.rpc('transit_submit_assessment', { p_assignment_id: body.assignment_id, p_actor_id: user.id, p_standard_id: body.standard_id, p_date: body.date, p_expected_version: body.expected_version, p_results: body.results, p_confirm: body.confirm })
    if (response.error) {
      const error = new Error(response.error.message?.includes('Konflik') ? 'Rekod telah dikemas kini oleh guru lain. Muat semula sebelum menyimpan.' : 'Pentaksiran tidak dapat disimpan. Sila semak pilihan dan cuba lagi.')
      error.status = response.error.message?.includes('Konflik') ? 409 : 400
      throw error
    }
    return { assessment: response.data }
  }
  return { getOptions, getAssessment, save, listScienceSubjects, importScience, listDrafts, verifyDraft, analysis, history, areaReport }
}

