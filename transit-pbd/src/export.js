function safeCell(value) {
  let text = String(value ?? '')
  if (/^\s*[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function buildTransitCsv({ school, year, teacher, className, subject, area, standard, date, status, rows }) {
  const metadata = [
    ['Sekolah', school], ['Sesi', year], ['Guru', teacher], ['Kelas', className],
    ['Subjek', subject], ['Bidang', area], ['Standard Kandungan', standard],
    ['Tarikh pentaksiran', date], ['Status', status], [],
    ['Bil', 'Nama murid', 'Tahap penguasaan', 'Catatan'],
  ]
  rows.forEach((row, index) => metadata.push([index + 1, row.full_name || row.student_name || '', row.tp === null ? 'Belum ditaksir' : `TP${row.tp}`, row.evidence_note || '']))
  return `\ufeff${metadata.map((row) => row.map(safeCell).join(',')).join('\r\n')}\r\n`
}
