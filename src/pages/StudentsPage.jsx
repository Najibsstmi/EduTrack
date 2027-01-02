import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  fetchSchoolLevelLabels,
  getDisplayLevel,
  sortLevelsByDisplayOrder,
} from '../lib/levelLabels'

const ChevronLeftIcon = () => (
  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
  </svg>
)

const TINGKATAN_ORDER = [
  'Tingkatan 1',
  'Tingkatan 2',
  'Tingkatan 3',
  'Tingkatan 4',
  'Tingkatan 5',
]

const ART_FIELDS = ['Seni Tari', 'Seni Muzik', 'Seni Teater', 'Seni Visual']

const getTingkatanRank = (tingkatan = '') => {
  const index = TINGKATAN_ORDER.indexOf(String(tingkatan).trim())
  return index === -1 ? 999 : index
}

const getGenderRank = (gender = '') => {
  const value = String(gender).trim().toUpperCase()
  if (value === 'LELAKI') return 1
  if (value === 'PEREMPUAN') return 2
  return 3
}

const normalizeCompareText = (value = '') => String(value || '').trim().toUpperCase()

export default function StudentsPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [profile, setProfile] = useState(null)
  const [school, setSchool] = useState(null)
  const [setupConfig, setSetupConfig] = useState(null)
  const [levelMappings, setLevelMappings] = useState([])

  const [classes, setClasses] = useState([])
  const [students, setStudents] = useState([])
  const [academicYears, setAcademicYears] = useState([])
  const [selectedYear, setSelectedYear] = useState(null)
  const [historicalStudents, setHistoricalStudents] = useState([])
  const [historicalClasses, setHistoricalClasses] = useState([])
  const [historicalMappings, setHistoricalMappings] = useState([])
  const [changingYear, setChangingYear] = useState(false)
  const [editingStudent, setEditingStudent] = useState(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const [searchTerm, setSearchTerm] = useState('')
  const [selectedTingkatan, setSelectedTingkatan] = useState('Tingkatan 1')
  const [selectedClassFilter, setSelectedClassFilter] = useState('Semua Kelas')
  const [selectedArtField, setSelectedArtField] = useState('Semua Bidang')
  const [hasAppliedQueryParams, setHasAppliedQueryParams] = useState(false)

  const [form, setForm] = useState({
    full_name: '',
    ic_number: '',
    gender: '',
    art_field: '',
    tingkatan: '',
    class_id: '',
  })
  const [editForm, setEditForm] = useState({
    full_name: '',
    ic_number: '',
    gender: '',
    art_field: '',
    tingkatan: '',
    class_id: '',
  })

  const dashboardPath = profile?.role === 'master_admin' ? '/master-admin' : '/dashboard'
  const isSchoolAdmin =
    profile?.is_school_admin === true ||
    profile?.role === 'admin' ||
    profile?.role === 'school_admin'
  const isSsemj = school?.school_code === 'JEA1091'
  const isCurrentYear = Number(selectedYear) === Number(setupConfig?.current_academic_year)
  const displayedStudents = isCurrentYear ? students : historicalStudents
  const displayedClasses = isCurrentYear ? classes : historicalClasses
  const displayedMappings = isCurrentYear ? levelMappings : historicalMappings

  useEffect(() => {
    initPage()
  }, [])

  const initPage = async () => {
    setLoading(true)

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      navigate('/login', { replace: true })
      return
    }

    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()

    if (profileError || !profileData) {
      alert('Profil pengguna tidak ditemui.')
      navigate('/login', { replace: true })
      return
    }

    setProfile(profileData)

    const { data: schoolData, error: schoolError } = await supabase
      .from('schools')
      .select('id, school_name, school_code, level')
      .eq('id', profileData.school_id)
      .single()

    if (schoolError || !schoolData) {
      alert('Maklumat sekolah tidak ditemui.')
      navigate('/dashboard', { replace: true })
      return
    }

    setSchool(schoolData)

    const { data: configData, error: configError } = await supabase
      .from('school_setup_configs')
      .select('*')
      .eq('school_id', profileData.school_id)
      .single()

    if (configError || !configData) {
      alert('School setup config tidak ditemui.')
      navigate('/dashboard', { replace: true })
      return
    }

    setSetupConfig(configData)
    const years = new Set([Number(configData.current_academic_year)])
    let offset = 0
    while (true) {
      const { data: yearRows, error: yearError } = await supabase
        .from('classes').select('academic_year').eq('school_id', profileData.school_id)
        .order('academic_year', { ascending: false }).order('id', { ascending: true })
        .range(offset, offset + 999)
      if (yearError) {
        alert(`Gagal memuatkan senarai sesi: ${yearError.message}`)
        break
      }
      ;(yearRows || []).forEach((row) => years.add(Number(row.academic_year)))
      if ((yearRows || []).length < 1000) break
      offset += 1000
    }
    setAcademicYears([...years].filter(Number.isFinite).sort((a, b) => b - a))
    setSelectedYear(Number(configData.current_academic_year))

    const loadedLevelMappings = await fetchSchoolLevelLabels({
      schoolId: profileData.school_id,
      academicYear: configData.current_academic_year || new Date().getFullYear(),
    })
    setLevelMappings(loadedLevelMappings)

    const { data: classData, error: classError } = await supabase
      .from('classes')
      .select('id, tingkatan, class_name, is_active')
      .eq('school_id', profileData.school_id)
      .eq('academic_year', configData.current_academic_year)
      .eq('is_active', true)
      .order('tingkatan', { ascending: true })
      .order('class_name', { ascending: true })

    if (classError) {
      alert(`Gagal load kelas: ${classError.message}`)
      navigate('/dashboard', { replace: true })
      return
    }

    setClasses(classData || [])

    const activeGrades = [...(configData.active_grade_labels || [])].sort(
      (a, b) => getTingkatanRank(a) - getTingkatanRank(b)
    )

    if (activeGrades.length > 0) {
      const firstGrade = activeGrades[0]
      const firstClass = (classData || []).find((c) => c.tingkatan === firstGrade)

      setForm((prev) => ({
        ...prev,
        tingkatan: firstGrade,
        class_id: firstClass?.id || '',
      }))
    }

    await loadEnrollments(profileData.school_id, configData.current_academic_year)

    setLoading(false)
  }

  const fetchEnrollments = async (schoolId, academicYear) => {
    const allRows = []
    let offset = 0
    while (true) {
      const { data, error } = await supabase
      .from('student_enrollments')
      .select(`
        id,
        school_id,
        academic_year,
        class_id,
        student_profile_id,
        is_active,
        classes (
          id,
          tingkatan,
          class_name
        ),
        student_profiles (
          id,
          school_id,
          ic_number,
          full_name,
          gender,
          art_field
        )
      `)
      .eq('school_id', schoolId)
      .eq('academic_year', academicYear)
      .eq('is_active', true)
      .order('id', { ascending: true })
      .range(offset, offset + 999)

      if (error) throw error
      allRows.push(...(data || []))
      if ((data || []).length < 1000) break
      offset += 1000
    }

    const mappedStudents = allRows.map((row) => ({
      enrollment_id: row.id,
      school_id: row.school_id,
      academic_year: row.academic_year,
      class_id: row.class_id,
      id: row.student_profiles?.id,
      student_profile_id: row.student_profile_id,
      student_profile_school_id: row.student_profiles?.school_id,
      full_name: row.student_profiles?.full_name || '',
      ic_number: row.student_profiles?.ic_number || '',
      gender: row.student_profiles?.gender || '',
      art_field: row.student_profiles?.art_field || '',
      tingkatan: row.classes?.tingkatan || '',
      class_name: row.classes?.class_name || '',
      status: 'active',
    }))

    return mappedStudents
  }

  const loadEnrollments = async (schoolId, academicYear) => {
    try {
      setStudents(await fetchEnrollments(schoolId, academicYear))
    } catch (error) {
      alert(`Gagal load murid: ${error.message}`)
    }
  }

  const handleYearChange = async (year) => {
    const nextYear = Number(year)
    if (nextYear === Number(selectedYear)) return
    setChangingYear(true)
    try {
      if (nextYear !== Number(setupConfig.current_academic_year)) {
        const { data, error } = await supabase.from('classes')
          .select('id, tingkatan, class_name, is_active')
          .eq('school_id', profile.school_id).eq('academic_year', nextYear)
          .order('tingkatan').order('class_name')
        if (error) throw error
        const [rows, mappings] = await Promise.all([
          fetchEnrollments(profile.school_id, nextYear),
          fetchSchoolLevelLabels({ schoolId: profile.school_id, academicYear: nextYear }),
        ])
        setHistoricalClasses(data || [])
        setHistoricalStudents(rows)
        setHistoricalMappings(mappings)
      }
      setSelectedYear(nextYear)
      setSelectedClassFilter('Semua Kelas')
      setSelectedTingkatan('')
    } catch (error) {
      alert(`Gagal memuatkan sesi ${nextYear}: ${error.message}`)
    } finally {
      setChangingYear(false)
    }
  }

  const availableClassesForForm = useMemo(() => {
    return classes.filter((c) => c.tingkatan === form.tingkatan)
  }, [classes, form.tingkatan])

  const availableClassesForEdit = useMemo(() => {
    return classes.filter((c) => c.tingkatan === editForm.tingkatan)
  }, [classes, editForm.tingkatan])

  const availableTingkatan = useMemo(() => {
    const raw = [...new Set(classes.map((c) => c.tingkatan).filter(Boolean))]
    return sortLevelsByDisplayOrder(raw, levelMappings)
  }, [classes, levelMappings])

  const displayedTingkatan = useMemo(() => {
    const raw = [...new Set(displayedClasses.map((c) => c.tingkatan).filter(Boolean))]
    return sortLevelsByDisplayOrder(raw, displayedMappings)
  }, [displayedClasses, displayedMappings])

  const availableClassesForSelectedTingkatan = useMemo(() => {
    return displayedClasses
      .filter((c) => c.tingkatan === selectedTingkatan)
      .sort((a, b) =>
        String(a.class_name || '').localeCompare(String(b.class_name || ''), 'ms', {
          sensitivity: 'base',
        })
      )
  }, [displayedClasses, selectedTingkatan])

  useEffect(() => {
    if (displayedTingkatan.length > 0 && !displayedTingkatan.includes(selectedTingkatan)) {
      setSelectedTingkatan(displayedTingkatan[0])
    }
  }, [displayedTingkatan, selectedTingkatan])

  const handleGradeChange = (tingkatan) => {
    const matchedClass = classes.find((c) => c.tingkatan === tingkatan)

    setForm((prev) => ({
      ...prev,
      tingkatan,
      class_id: matchedClass?.id || '',
    }))
  }

  const handleEditGradeChange = (tingkatan) => {
    const matchedClass = classes.find((c) => c.tingkatan === tingkatan)

    setEditForm((prev) => ({
      ...prev,
      tingkatan,
      class_id: matchedClass?.id || '',
    }))
  }

  const openEditModal = useCallback((student) => {
    if (!isSchoolAdmin) {
      alert('Hanya admin sekolah boleh edit maklumat murid.')
      return
    }

    if (
      String(student.school_id) !== String(profile?.school_id) ||
      String(student.student_profile_school_id) !== String(profile?.school_id) ||
      Number(student.academic_year) !== Number(setupConfig?.current_academic_year) ||
      student.status !== 'active'
    ) {
      alert('Murid ini tidak boleh diedit kerana bukan enrollment aktif sekolah anda.')
      return
    }

    const matchedClass = classes.find(
      (classRow) => String(classRow.id) === String(student.class_id)
    )

    setEditingStudent(student)
    setEditForm({
      full_name: student.full_name || '',
      ic_number: student.ic_number || '',
      gender: student.gender || '',
      art_field: student.art_field || '',
      tingkatan: student.tingkatan || '',
      class_id: matchedClass?.id || '',
    })
  }, [classes, isSchoolAdmin, profile?.school_id, setupConfig?.current_academic_year])

  const closeEditModal = () => {
    if (savingEdit) return
    setEditingStudent(null)
  }

  useEffect(() => {
    if (loading || hasAppliedQueryParams || students.length === 0) return

    const params = new URLSearchParams(location.search)
    const targetTingkatan = params.get('tingkatan') || ''
    const targetClass = params.get('kelas') || ''
    const targetSearch = params.get('search') || ''
    const targetEnrollmentId = params.get('editEnrollmentId') || ''

    if (targetTingkatan) setSelectedTingkatan(targetTingkatan)
    if (targetClass) setSelectedClassFilter(targetClass)
    if (targetSearch) setSearchTerm(targetSearch)

    if (targetEnrollmentId) {
      const targetStudent = students.find(
        (student) => String(student.enrollment_id) === String(targetEnrollmentId)
      )
      if (targetStudent) openEditModal(targetStudent)
    }

    setHasAppliedQueryParams(true)
  }, [hasAppliedQueryParams, loading, location.search, openEditModal, students])

  const handleSaveEdit = async () => {
    if (!isSchoolAdmin || !editingStudent) {
      alert('Hanya admin sekolah boleh edit maklumat murid.')
      return
    }

    if (!profile?.school_id || !setupConfig?.current_academic_year) {
      alert('Maklumat sekolah belum lengkap.')
      return
    }

    const fullName = editForm.full_name.trim()
    const icNumber = editForm.ic_number.trim()
    const selectedClass = classes.find(
      (classRow) =>
        String(classRow.id) === String(editForm.class_id) &&
        classRow.tingkatan === editForm.tingkatan
    )

    if (!fullName) {
      alert('Nama murid diperlukan.')
      return
    }

    if (!icNumber) {
      alert('No IC / MyKid / Dokumen diperlukan.')
      return
    }

    if (isSsemj && !editForm.art_field) {
      alert('Sila pilih bidang seni murid.')
      return
    }

    if (!selectedClass) {
      alert('Kelas yang dipilih tidak sah atau tidak selaras dengan tingkatan.')
      return
    }

    if (
      String(editingStudent.school_id) !== String(profile.school_id) ||
      String(editingStudent.student_profile_school_id) !== String(profile.school_id) ||
      Number(editingStudent.academic_year) !== Number(setupConfig.current_academic_year) ||
      editingStudent.status !== 'active'
    ) {
      alert('Murid ini tidak boleh diedit kerana bukan enrollment aktif sekolah anda.')
      return
    }

    setSavingEdit(true)

    try {
      const { data: duplicateProfile, error: duplicateError } = await supabase
        .from('student_profiles')
        .select('id')
        .eq('school_id', profile.school_id)
        .eq('ic_number', icNumber)
        .neq('id', editingStudent.student_profile_id)
        .limit(1)
        .maybeSingle()

      if (duplicateError) throw duplicateError
      if (duplicateProfile?.id) {
        alert('No IC / MyKid / Dokumen telah digunakan oleh murid lain dalam sekolah ini.')
        return
      }

      const updateParams = {
        target_enrollment_id: editingStudent.enrollment_id,
        target_student_profile_id: editingStudent.student_profile_id,
        target_academic_year: Number(setupConfig.current_academic_year),
        new_full_name: fullName,
        new_ic_number: icNumber,
        new_gender: editForm.gender || null,
        new_class_id: selectedClass.id,
      }
      if (isSsemj) updateParams.new_art_field = editForm.art_field || null

      const { error: updateError } = await supabase.rpc(
        'update_school_student',
        updateParams
      )

      if (updateError) throw updateError

      await loadEnrollments(profile.school_id, setupConfig.current_academic_year)
      setEditingStudent(null)
      alert('Maklumat murid berjaya dikemaskini.')
    } catch (error) {
      console.error(error)
      alert(
        error.message?.includes('update_school_student')
          ? 'Fungsi edit murid belum tersedia. Jalankan migration edit murid terkini di Supabase.'
          : `Gagal kemaskini murid: ${error.message}`
      )
    } finally {
      setSavingEdit(false)
    }
  }

  const handleAdd = async () => {
    if (!profile?.school_id || !setupConfig?.current_academic_year) {
      alert('Maklumat sekolah belum lengkap.')
      return
    }

    if (!form.full_name.trim()) {
      alert('Nama murid diperlukan.')
      return
    }

    if (!form.ic_number.trim()) {
      alert('No IC / MyKid / Dokumen diperlukan.')
      return
    }

    if (isSsemj && !form.art_field) {
      alert('Sila pilih bidang seni murid.')
      return
    }

    if (!form.tingkatan) {
      alert('Sila pilih tingkatan.')
      return
    }

    if (!form.class_id) {
      alert('Sila pilih kelas.')
      return
    }

    setSaving(true)

    try {
      let studentProfileId = null

      const { data: existingProfile, error: existingProfileError } = await supabase
        .from('student_profiles')
        .select('id, ic_number')
        .eq('school_id', profile.school_id)
        .eq('ic_number', form.ic_number.trim())
        .maybeSingle()

      if (existingProfileError) {
        throw existingProfileError
      }

      if (existingProfile?.id) {
        studentProfileId = existingProfile.id

        const profileUpdates = {
          full_name: form.full_name.trim(),
          gender: form.gender || null,
        }
        if (isSsemj) profileUpdates.art_field = form.art_field || null

        const { error: updateProfileError } = await supabase
          .from('student_profiles')
          .update(profileUpdates)
          .eq('id', studentProfileId)

        if (updateProfileError) {
          throw updateProfileError
        }
      } else {
        const newProfile = {
          school_id: profile.school_id,
          ic_number: form.ic_number.trim(),
          full_name: form.full_name.trim(),
          gender: form.gender || null,
        }
        if (isSsemj) newProfile.art_field = form.art_field || null

        const { data: insertedProfile, error: insertProfileError } = await supabase
          .from('student_profiles')
          .insert(newProfile)
          .select('id')
          .single()

        if (insertProfileError) {
          throw insertProfileError
        }

        studentProfileId = insertedProfile.id
      }

      const { data: existingEnrollment, error: existingEnrollmentError } = await supabase
        .from('student_enrollments')
        .select('id')
        .eq('school_id', profile.school_id)
        .eq('student_profile_id', studentProfileId)
        .eq('academic_year', setupConfig.current_academic_year)
        .maybeSingle()

      if (existingEnrollmentError) {
        throw existingEnrollmentError
      }

      if (existingEnrollment?.id) {
        const { error: updateEnrollmentError } = await supabase
          .from('student_enrollments')
          .update({
            class_id: form.class_id,
            is_active: true,
          })
          .eq('id', existingEnrollment.id)

        if (updateEnrollmentError) {
          throw updateEnrollmentError
        }
      } else {
        const { error: insertEnrollmentError } = await supabase
          .from('student_enrollments')
          .insert({
            school_id: profile.school_id,
            student_profile_id: studentProfileId,
            class_id: form.class_id,
            academic_year: setupConfig.current_academic_year,
            is_active: true,
          })

        if (insertEnrollmentError) {
          throw insertEnrollmentError
        }
      }

      setForm((prev) => ({
        ...prev,
        full_name: '',
        ic_number: '',
        gender: '',
        art_field: '',
      }))

      await loadEnrollments(profile.school_id, setupConfig.current_academic_year)
    } catch (err) {
      console.error(err)
      alert(`Gagal tambah murid: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (student) => {
    const confirmed = window.confirm(
      'Adakah anda pasti mahu singkirkan murid ini daripada kelas semasa? Rekod snapshot penggal terdahulu akan kekal, tetapi murid ini tidak akan muncul dalam input dan snapshot PBD seterusnya.'
    )
    if (!confirmed) return

    const { error } = await supabase.rpc('withdraw_school_student', {
      target_enrollment_id: student.enrollment_id || student.id,
      target_academic_year: Number(setupConfig.current_academic_year),
    })

    if (error) {
      console.error(error)
      alert(
        error.message?.includes('withdraw_school_student')
          ? 'Fungsi singkir murid belum tersedia. Jalankan migration singkir murid terkini di Supabase.'
          : `Gagal singkir murid: ${error.message}`
      )
      return
    }

    await loadEnrollments(profile.school_id, setupConfig.current_academic_year)
    alert('Murid berjaya disingkirkan. Snapshot PBD penggal terdahulu kekal disimpan.')
  }

  const filteredStudents = useMemo(() => {
    let result = [...displayedStudents]

    const normalizedSelectedTingkatan = normalizeCompareText(selectedTingkatan)
    const normalizedSelectedClass = normalizeCompareText(selectedClassFilter)
    const normalizedSelectedArtField = normalizeCompareText(selectedArtField)

    if (normalizedSelectedTingkatan) {
      result = result.filter(
        (student) => normalizeCompareText(student.tingkatan) === normalizedSelectedTingkatan
      )
    }

    if (
      isSsemj &&
      normalizedSelectedArtField &&
      normalizedSelectedArtField !== normalizeCompareText('Semua Bidang')
    ) {
      result = result.filter(
        (student) => normalizeCompareText(student.art_field) === normalizedSelectedArtField
      )
    }

    if (
      normalizedSelectedClass &&
      normalizedSelectedClass !== normalizeCompareText('Semua Kelas')
    ) {
      result = result.filter(
        (student) => normalizeCompareText(student.class_name) === normalizedSelectedClass
      )
    }

    const keyword = String(searchTerm || '').trim().toLowerCase()
    if (keyword) {
      result = result.filter((student) => {
        const name = String(student.full_name || '').toLowerCase()
        const ic = String(student.ic_number || '').toLowerCase()
        const kelas = String(student.class_name || '').toLowerCase()
        const bidang = String(student.art_field || '').toLowerCase()

        return (
          name.includes(keyword) ||
          ic.includes(keyword) ||
          kelas.includes(keyword) ||
          bidang.includes(keyword)
        )
      })
    }

    result.sort((a, b) => {
      const classCompare = String(a.class_name || '').localeCompare(
        String(b.class_name || ''),
        'ms',
        { sensitivity: 'base' }
      )
      if (classCompare !== 0) return classCompare

      const genderCompare = getGenderRank(a.gender) - getGenderRank(b.gender)
      if (genderCompare !== 0) return genderCompare

      return String(a.full_name || '').localeCompare(
        String(b.full_name || ''),
        'ms',
        { sensitivity: 'base' }
      )
    })

    return result
  }, [isSsemj, displayedStudents, selectedTingkatan, selectedClassFilter, selectedArtField, searchTerm])

  const handleDeleteStudent = (student) => {
    handleDelete(student)
  }

  if (loading) {
    return <div className="p-6">Loading Student Module...</div>
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 p-3 sm:p-4 md:p-6">
      <div className="mx-auto min-w-0 max-w-7xl">
        <div className="mb-6 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="mb-2 text-sm font-semibold text-slate-500">
                Student Module
              </div>
              <h1 className="text-3xl font-bold text-slate-900">Urus Murid</h1>
              <p className="mt-2 text-slate-600">
                Tahun akademik semasa: {setupConfig?.current_academic_year}. Pilih sesi pada senarai untuk melihat rekod tahun lain.
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate(dashboardPath)}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100"
            >
              <ChevronLeftIcon />
              <span>Kembali Dashboard</span>
            </button>
          </div>

          {isCurrentYear ? <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/students/import')}
              className="rounded-xl bg-emerald-600 px-5 py-3 font-medium text-white hover:bg-emerald-700"
            >
              Import Murid CSV
            </button>
          </div> : null}
        </div>

        {isCurrentYear ? <div className="mb-6 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold text-slate-900">Tambah Murid — Sesi {setupConfig?.current_academic_year}</h2>

          <div className="grid gap-4 md:grid-cols-3">
            <input
              type="text"
              placeholder="Nama penuh murid"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />

            <input
              type="text"
              placeholder="No IC / MyKid / Dokumen"
              value={form.ic_number}
              onChange={(e) => setForm({ ...form, ic_number: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />

            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">Jantina (optional)</option>
              <option value="Lelaki">Lelaki</option>
              <option value="Perempuan">Perempuan</option>
            </select>

            {isSsemj ? (
              <select
                value={form.art_field}
                onChange={(e) => setForm({ ...form, art_field: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="">Bidang seni</option>
                {ART_FIELDS.map((artField) => (
                  <option key={artField} value={artField}>
                    {artField}
                  </option>
                ))}
              </select>
            ) : null}

            <select
              value={form.tingkatan}
              onChange={(e) => handleGradeChange(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              {availableTingkatan.map((label) => (
                <option key={label} value={label}>
                  {getDisplayLevel(label, levelMappings)}
                </option>
              ))}
            </select>

            <select
              value={form.class_id}
              onChange={(e) => setForm({ ...form, class_id: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">Pilih kelas</option>
              {availableClassesForForm.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.class_name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleAdd}
              disabled={saving}
              className="rounded-xl bg-green-600 px-5 py-3 font-medium text-white hover:bg-green-700 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Tambah Murid'}
            </button>
          </div>
        </div> : null}

        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold text-slate-900">Senarai Murid — Sesi {selectedYear}</h2>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <span>Tahun akademik</span>
              <select value={selectedYear || ''} onChange={(e) => handleYearChange(e.target.value)} disabled={changingYear} className="rounded-xl border border-slate-300 px-4 py-2 disabled:opacity-60">
                {academicYears.map((year) => <option key={year} value={year}>{year}{year === Number(setupConfig?.current_academic_year) ? ' (semasa)' : ''}</option>)}
              </select>
            </label>
            <div className="text-sm text-slate-500">
              Jumlah murid: <strong>{filteredStudents.length}</strong>
            </div>

            <div className="flex flex-col gap-3 md:flex-row">
              <select
                value={selectedTingkatan}
                onChange={(e) => {
                  setSelectedTingkatan(e.target.value)
                  setSelectedClassFilter('Semua Kelas')
                }}
                className="rounded-xl border border-slate-300 px-4 py-2"
              >
                {displayedTingkatan.map((tingkatan) => (
                  <option key={tingkatan} value={tingkatan}>
                    {getDisplayLevel(tingkatan, displayedMappings)}
                  </option>
                ))}
              </select>

              <select
                value={selectedClassFilter}
                onChange={(e) => setSelectedClassFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-4 py-2"
              >
                <option value="Semua Kelas">Semua Kelas</option>
                {availableClassesForSelectedTingkatan.map((item) => (
                  <option key={item.id} value={item.class_name}>
                    {item.class_name}
                  </option>
                ))}
              </select>

              {isSsemj ? (
                <select
                  value={selectedArtField}
                  onChange={(e) => setSelectedArtField(e.target.value)}
                  className="rounded-xl border border-slate-300 px-4 py-2"
                >
                  <option value="Semua Bidang">Semua Bidang</option>
                  {ART_FIELDS.map((artField) => (
                    <option key={artField} value={artField}>
                      {artField}
                    </option>
                  ))}
                </select>
              ) : null}

              <input
                type="text"
                placeholder={isSsemj ? 'Cari nama / IC / kelas / bidang' : 'Cari nama / IC / kelas'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <p className="mb-4 mt-2 text-[13px] text-slate-500">
            {isCurrentYear ? 'Murid yang disingkirkan tidak akan dipaparkan dalam input markah, analisis, dan sasaran akademik semasa.' : 'Sesi terdahulu dipaparkan untuk rujukan sahaja. Maklumat profil ialah maklumat terkini.'}
          </p>

          <div className="mt-6">
            <h3 className="mb-4 text-lg font-semibold text-slate-900">
              {getDisplayLevel(selectedTingkatan, displayedMappings)}
            </h3>

            {filteredStudents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-4 text-slate-500">
                Tiada murid untuk {getDisplayLevel(selectedTingkatan, displayedMappings)}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px] border-collapse">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                        Bil
                      </th>
                      <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                        Nama
                      </th>
                      <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                        IC / Dokumen
                      </th>
                      <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                        Jantina
                      </th>
                      <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                        Kelas
                      </th>
                      {isSsemj ? (
                        <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                          Bidang Seni
                        </th>
                      ) : null}
                      <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                        Status
                      </th>
                      <th className="border-b border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700">
                        Tindakan
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredStudents.map((student, index) => (
                      <tr key={student.enrollment_id} className="border-b border-slate-100">
                        <td className="px-4 py-3 text-sm">{index + 1}</td>
                        <td className="px-4 py-3 text-sm font-medium text-slate-800">
                          {student.full_name}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-700">
                          {student.ic_number}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-700">
                          {student.gender}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-700">
                          {student.class_name}
                        </td>
                        {isSsemj ? (
                          <td className="px-4 py-3 text-sm text-slate-700">
                            {student.art_field || (
                              <span className="text-slate-400">Belum ditetapkan</span>
                            )}
                          </td>
                        ) : null}
                        <td className="px-4 py-3 text-sm text-slate-700">
                          {student.status || 'active'}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <div className="flex flex-wrap gap-2">
                            {isCurrentYear && isSchoolAdmin ? (
                              <button
                                type="button"
                                onClick={() => openEditModal(student)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                Edit
                              </button>
                            ) : null}
                            {isCurrentYear ? <button
                              type="button"
                              onClick={() => handleDeleteStudent(student)}
                              className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700"
                            >
                              Singkir
                            </button> : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="rounded-xl border border-slate-300 px-5 py-3 font-medium text-slate-700 hover:bg-slate-100"
            >
              Kembali
            </button>
          </div>
        </div>
      </div>

      {editingStudent ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-student-title"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl md:p-6">
            <div>
              <h2 id="edit-student-title" className="text-xl font-bold text-slate-900">
                Edit Maklumat Murid
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Kemas kini profil dan enrollment aktif bagi tahun{' '}
                {setupConfig?.current_academic_year}.
              </p>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="grid gap-2 text-sm font-medium text-slate-700 md:col-span-2">
                <span>Nama penuh murid</span>
                <input
                  type="text"
                  value={editForm.full_name}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, full_name: event.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="grid gap-2 text-sm font-medium text-slate-700">
                <span>No IC / MyKid / Dokumen</span>
                <input
                  type="text"
                  value={editForm.ic_number}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, ic_number: event.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="grid gap-2 text-sm font-medium text-slate-700">
                <span>Jantina</span>
                <select
                  value={editForm.gender}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, gender: event.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="">Tidak dinyatakan</option>
                  <option value="Lelaki">Lelaki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </label>

              {isSsemj ? (
                <label className="grid gap-2 text-sm font-medium text-slate-700">
                  <span>Bidang seni</span>
                  <select
                    value={editForm.art_field}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, art_field: event.target.value }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="">Belum ditetapkan</option>
                    {ART_FIELDS.map((artField) => (
                      <option key={artField} value={artField}>
                        {artField}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label className="grid gap-2 text-sm font-medium text-slate-700">
                <span>Tingkatan</span>
                <select
                  value={editForm.tingkatan}
                  onChange={(event) => handleEditGradeChange(event.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                >
                  {availableTingkatan.map((tingkatan) => (
                    <option key={tingkatan} value={tingkatan}>
                      {getDisplayLevel(tingkatan, levelMappings)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-2 text-sm font-medium text-slate-700">
                <span>Kelas</span>
                <select
                  value={editForm.class_id}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, class_id: event.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="">Pilih kelas</option>
                  {availableClassesForEdit.map((classRow) => (
                    <option key={classRow.id} value={classRow.id}>
                      {classRow.class_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={closeEditModal}
                disabled={savingEdit}
                className="rounded-xl border border-slate-300 px-5 py-3 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={savingEdit}
                className="rounded-xl bg-slate-900 px-5 py-3 font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
