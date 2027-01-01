const allowedKeys = new Set(['form', 'source', 'tab', 'range', 'status', 'theme', 'area', 'standards', 'sp_codes'])

// Import ialah pratonton dalam memori sahaja; ia tidak mengesahkan atau mengaktifkan kurikulum.
export function parseCurriculum(text) {
  const parsed = JSON.parse(text)
  if (!parsed || !Array.isArray(parsed.records) || parsed.records.length > 1000) throw new Error('Fail mesti mengandungi senarai records yang sah.')
  const seen = new Set()
  return parsed.records.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).some((key) => !allowedKeys.has(key))) throw new Error(`Medan tidak dikenali pada rekod ${index + 1}.`)
    if (!Number.isInteger(item.form) || item.form < 1 || item.form > 5 || item.status !== 'unverified') throw new Error(`Tingkatan atau status tidak sah pada rekod ${index + 1}.`)
    for (const key of ['theme', 'area', 'standards']) {
      if (!Array.isArray(item[key]) || item[key].length === 0 || item[key].some((v) => typeof v !== 'string' || !v.trim() || v.length > 1000)) throw new Error(`${key} tidak sah pada rekod ${index + 1}.`)
    }
    if (item.sp_codes !== undefined && (!Array.isArray(item.sp_codes) || item.sp_codes.some((v) => typeof v !== 'string' || v.length > 100))) throw new Error(`Kod SP tidak sah pada rekod ${index + 1}.`)
    if (typeof item.tab !== 'string' || !item.tab.trim() || item.tab.length > 100 || typeof item.range !== 'string' || item.range.length > 100) throw new Error(`Rujukan tab tidak sah pada rekod ${index + 1}.`)
    let url
    try { url = new URL(item.source) } catch { throw new Error(`Pautan sumber tidak sah pada rekod ${index + 1}.`) }
    if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || !url.pathname.startsWith('/spreadsheets/d/')) throw new Error(`Pautan sumber tidak sah pada rekod ${index + 1}.`)
    const key = `${item.form}:${item.tab}`
    if (seen.has(key)) throw new Error(`Bidang berganda pada rekod ${index + 1}.`)
    seen.add(key)
    return item
  })
}
