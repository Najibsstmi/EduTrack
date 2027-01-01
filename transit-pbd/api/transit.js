import { createClient } from '@supabase/supabase-js'
import process from 'node:process'
import { createHandler } from '../server/handler.js'

let handler
export default { async fetch(request) {
  try {
    if (process.env.TRANSIT_ENABLED !== 'true') throw new Error('Service disabled')
    if (!handler) {
      const url = process.env.SUPABASE_URL
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY
      const schoolId = process.env.TRANSIT_SCHOOL_ID
      const pepper = process.env.TRANSIT_PIN_PEPPER
      const origin = process.env.TRANSIT_PUBLIC_ORIGIN
      const adminProfileIds = (process.env.TRANSIT_ADMIN_PROFILE_IDS || '').split(',').map((id) => id.trim()).filter(Boolean)
      if (!url || !key || !schoolId || !pepper || !origin || !adminProfileIds.length) throw new Error('Configuration missing')
      const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
      handler = createHandler({ db, schoolId, pepper, origin, adminProfileIds })
    }
    return await handler(request)
  } catch {
    return Response.json({ error: 'Perkhidmatan belum tersedia.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
} }
