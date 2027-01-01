import { parseCurriculum } from '../src/curriculum.js'

// Converts the user's supplied source extract to a draft-only import payload.
// Verification against an official curriculum remains a separate action.
export function prepareScienceImport(text, form) {
  if (!Number.isInteger(form) || form < 2 || form > 5) throw new Error('Tingkatan Sains tidak sah.')
  const records = parseCurriculum(text).filter((record) => record.form === form)
  if (!records.length) throw new Error('Bidang Sains tidak ditemui.')
  return records.map((record, index) => {
    const number = record.tab.match(/^Bidang\s+(\d+)$/i)?.[1]
    if (!number || record.area.length !== 1 || record.theme.length !== 1) throw new Error(`Struktur bidang ${record.tab} tidak sah.`)
    const standards = record.standards.map((text, order) => {
      const code = text.match(/^\s*(\d+\.\d+)/)?.[1]
      if (!code) throw new Error(`Kod SK tidak sah dalam ${record.tab}.`)
      return { code, title: text.slice(text.indexOf(code) + code.length).replace(/^[\s.]+/, '').trim(), sort_order: order, sp_codes: (record.sp_codes || []).filter((sp) => sp.startsWith(`${code}.`)) }
    })
    if (new Set(standards.map((s) => s.code)).size !== standards.length || standards.some((s) => !s.title)) throw new Error(`SK berganda atau kosong dalam ${record.tab}.`)
    const spCount = standards.reduce((sum, s) => sum + s.sp_codes.length, 0)
    if (spCount !== (record.sp_codes || []).length) throw new Error(`Kod SP tidak sepadan dalam ${record.tab}.`)
    return { code: number, title: record.area[0], theme: record.theme[0], source_url: record.source, source_tab: record.tab, source_range: record.range, sort_order: index, standards }
  })
}
