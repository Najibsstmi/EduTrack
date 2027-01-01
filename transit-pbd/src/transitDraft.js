// Pure UI state helpers. No operation here saves or confirms data on the server.
export function buildTransitDraft(students, savedRecords, assessmentStatus = 'draft') {
  const saved = new Map()
  for (const record of savedRecords) {
    if (saved.has(record.student_enrollment_id)) throw new Error('Rekod enrolmen berganda.')
    saved.set(record.student_enrollment_id, record)
  }
  const seen = new Set()
  return students.map((student) => {
    if (!student.student_enrollment_id || !student.student_profile_id || seen.has(student.student_enrollment_id)) throw new Error('Enrolmen murid tidak sah atau berganda.')
    seen.add(student.student_enrollment_id)
    const record = saved.get(student.student_enrollment_id)
    if (record && record.student_profile_id && record.student_profile_id !== student.student_profile_id) throw new Error('Identiti murid tidak sepadan.')
    return record ? { ...student, ...record } : {
      ...student,
      student_profile_id: student.student_profile_id,
      student_enrollment_id: student.student_enrollment_id,
      tp: assessmentStatus === 'confirmed' ? null : 3,
      status: assessmentStatus === 'confirmed' ? 'unassessed' : 'draft',
    }
  })
}

export function summarizeTransit(records) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, belum: 0 }
  for (const { tp } of records) {
    if (tp === null) counts.belum += 1
    else if (Number.isInteger(tp) && tp >= 1 && tp <= 6) counts[tp] += 1
    else throw new Error('TP mesti antara 1 hingga 6 atau null.')
  }
  return counts
}

export function applyBulkTp(records, enrollmentIds, tp) {
  if (tp !== null && (!Number.isInteger(tp) || tp < 1 || tp > 6)) throw new Error('TP mesti antara 1 hingga 6 atau null.')
  const selected = new Set(enrollmentIds)
  const available = new Set(records.map((record) => record.student_enrollment_id))
  if ([...selected].some((id) => !available.has(id))) throw new Error('Murid tidak ditemui dalam pentaksiran.')
  return records.map((record) => selected.has(record.student_enrollment_id) ? { ...record, tp } : { ...record })
}
