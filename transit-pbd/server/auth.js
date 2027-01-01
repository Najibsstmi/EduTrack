import { hashPin, hashToken, newSalt, newToken, verifyPin } from './crypto.js'

const fail = () => { const error = new Error('Nama guru atau PIN tidak sah.'); error.status = 401; throw error }
const checked = (result) => { if (result.error) throw new Error('Perkhidmatan tidak tersedia.'); return result.data }

export function createTransitAuth({ db, schoolId, pepper, adminProfileIds = [], now = () => Date.now() }) {
  if (!db || !schoolId || typeof pepper !== 'string' || pepper.length < 32) throw new Error('Transit auth configuration missing')

  async function activeProfile(id) {
    const profile = checked(await db.from('profiles').select('id,school_id,is_active,approval_status')
      .eq('id', id).eq('school_id', schoolId).maybeSingle())
    return profile?.is_active === true && profile.approval_status === 'approved'
  }

  async function requireAdmin(accessToken) {
    if (typeof accessToken !== 'string' || !accessToken) fail()
    const auth = await db.auth.getUser(accessToken)
    if (auth.error || !auth.data?.user?.id) fail()
    if (!adminProfileIds.includes(auth.data.user.id)) fail()
    const profile = checked(await db.from('profiles').select('id,school_id,is_active,approval_status,is_school_admin,role')
      .eq('id', auth.data.user.id).eq('school_id', schoolId).maybeSingle())
    if (!profile?.is_active || profile.approval_status !== 'approved' || !(profile.is_school_admin || ['admin', 'school_admin'].includes(profile.role))) fail()
    return profile
  }

  async function listTeachers() {
    const rows = checked(await db.from('transit_teacher_access').select('id,display_name,profile_id,activated_at')
      .eq('school_id', schoolId).eq('active', true).order('display_name'))
    const valid = await Promise.all((rows || []).map(async (row) => await activeProfile(row.profile_id) ? { id: row.id, display_name: row.display_name, activated: Boolean(row.activated_at) } : null))
    return valid.filter(Boolean)
  }

  async function login(accessId, pin, remember) {
    if (typeof accessId !== 'string' || !/^[0-9a-f-]{36}$/i.test(accessId) || typeof pin !== 'string' || pin.length > 128 || typeof remember !== 'boolean') fail()
    const access = checked(await db.from('transit_teacher_access').select('id,profile_id,school_id,display_name,role,pin_salt,pin_hash,active,activated_at,credential_version')
      .eq('school_id', schoolId).eq('id', accessId).maybeSingle())
    if (!access?.active) fail()
    const allowed = checked(await db.rpc('transit_reserve_login', { p_access_id: accessId }))
    if (!allowed) { const error = new Error('Terlalu banyak cubaan. Sila cuba lagi selepas 15 minit.'); error.status = 429; throw error }
    if (!access?.active || !access.activated_at || !await verifyPin(pin, access.pin_salt, access.pin_hash, pepper) || !await activeProfile(access.profile_id)) fail()
    const token = newToken()
    const expires = new Date(now() + (remember ? 30 * 24 : 8) * 60 * 60 * 1000).toISOString()
    checked(await db.from('transit_teacher_sessions').insert({ access_id: access.id, token_hash: hashToken(token), expires_at: expires, credential_version: access.credential_version }))
    return { token, expires, user: { id: access.profile_id, display_name: access.display_name, role: access.role } }
  }

  async function session(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
    const row = checked(await db.from('transit_teacher_sessions').select('id,access_id,expires_at,revoked_at,credential_version')
      .eq('token_hash', hashToken(token)).maybeSingle())
    if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= now()) return null
    const access = checked(await db.from('transit_teacher_access').select('id,school_id,profile_id,display_name,role,active,activated_at,credential_version')
      .eq('id', row.access_id).eq('school_id', schoolId).maybeSingle())
    if (!access?.active || !access.activated_at || row.credential_version !== access.credential_version || !await activeProfile(access.profile_id)) return null
    return { session_id: row.id, access_id: access.id, id: access.profile_id, school_id: schoolId, display_name: access.display_name, role: access.role }
  }

  async function logout(token) {
    const current = await session(token)
    if (current) checked(await db.from('transit_teacher_sessions').update({ revoked_at: new Date(now()).toISOString() }).eq('id', current.session_id))
  }

  // An EduTrack school administrator issues a one-time code after verifying
  // the teacher's identity out of band; a shared temporary PIN is not proof.
  async function issueActivation(accessToken, accessId) {
    if (typeof accessToken !== 'string' || !accessToken || typeof accessId !== 'string' || !/^[0-9a-f-]{36}$/i.test(accessId)) fail()
    const admin = await requireAdmin(accessToken)
    const target = checked(await db.from('transit_teacher_access').select('id').eq('id', accessId).eq('school_id', schoolId).eq('active', true).maybeSingle())
    if (!target) fail()
    const code = newToken()
    checked(await db.rpc('transit_issue_activation', { p_access_id: accessId, p_admin_id: admin.id, p_hash: hashToken(code) }))
    return code
  }

  async function activate(accessId, code, newPin) {
    if (typeof accessId !== 'string' || !/^[0-9a-f-]{36}$/i.test(accessId) || typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code) || typeof newPin !== 'string' || newPin.length < 8 || newPin.length > 128) fail()
    const target = checked(await db.from('transit_teacher_access').select('id').eq('id', accessId).eq('school_id', schoolId).eq('active', true).maybeSingle())
    if (!target) fail()
    const allowed = checked(await db.rpc('transit_reserve_login', { p_access_id: accessId }))
    if (!allowed) { const error = new Error('Terlalu banyak cubaan. Sila cuba lagi selepas 15 minit.'); error.status = 429; throw error }
    const salt = newSalt()
    const ok = checked(await db.rpc('transit_redeem_activation', { p_access_id: accessId, p_hash: hashToken(code), p_salt: salt, p_pin_hash: await hashPin(newPin, salt, pepper) }))
    if (!ok) fail()
  }

  return { listTeachers, login, session, logout, requireAdmin, issueActivation, activate }
}
