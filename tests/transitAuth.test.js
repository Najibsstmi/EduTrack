import test from 'node:test'
import assert from 'node:assert/strict'
import { createTransitAuth } from '../transit-pbd/server/auth.js'
import { createHandler } from '../transit-pbd/server/handler.js'

function makeDb() {
  const school = '00000000-0000-4000-8000-000000000001'
  const profile = '10000000-0000-4000-8000-000000000001'
  const access = '20000000-0000-4000-8000-000000000001'
  const tables = {
    profiles: [{ id: profile, school_id: school, is_active: true, approval_status: 'approved', is_school_admin: true, role: 'admin' }],
    transit_teacher_access: [{ id: access, profile_id: profile, school_id: school, display_name: 'Guru Ujian', role: 'coordinator', active: true, pin_hash: null, pin_salt: null, activated_at: null, credential_version: 1 }],
    transit_teacher_sessions: [],
  }
  function from(name) {
    const filters = []
    let action = 'select'; let update = null; let inserted = null
    const query = {
      select() { return this },
      eq(key, value) { filters.push((r) => r[key] === value); return this },
      is(key, value) { filters.push((r) => r[key] === value); return this },
      not(key, operation, value) { if (operation !== 'is') throw new Error('unsupported'); filters.push((r) => r[key] !== value); return this },
      order() { return this },
      update(value) { action = 'update'; update = value; return this },
      insert(value) { action = 'insert'; inserted = value; return this },
      execute(single) {
        let result = tables[name].filter((r) => filters.every((f) => f(r)))
        if (action === 'update') result.forEach((r) => Object.assign(r, update))
        if (action === 'insert') { inserted = { id: `session-${tables[name].length}`, revoked_at: null, ...inserted }; tables[name].push(inserted); result = [inserted] }
        return { data: single ? result[0] || null : result.map((r) => ({ ...r })), error: null }
      },
      maybeSingle() { return Promise.resolve(this.execute(true)) },
      then(resolve, reject) { return Promise.resolve(this.execute(false)).then(resolve, reject) },
    }
    return query
  }
  let activationHash = null
  return { tables, school, profile, access, from, rpc: async (name, params) => {
    if (name === 'transit_issue_activation') { activationHash = params.p_hash; tables.transit_teacher_access[0].activated_at = null; tables.transit_teacher_access[0].credential_version++; return { data: null, error: null } }
    if (name === 'transit_redeem_activation') {
      if (!activationHash || activationHash !== params.p_hash) return { data: false, error: null }
      activationHash = null
      Object.assign(tables.transit_teacher_access[0], { pin_salt: params.p_salt, pin_hash: params.p_pin_hash, activated_at: new Date().toISOString() })
    }
    return { data: true, error: null }
  }, auth: { getUser: async (token) => token === 'valid-edutrack-token' ? { data: { user: { id: profile } }, error: null } : { data: {}, error: new Error('invalid') } } }
}

test('pengaktifan memerlukan pentadbir EduTrack, PIN membentuk sesi dan logout membatalkannya', async () => {
  const db = makeDb(); const auth = createTransitAuth({ db, schoolId: db.school, pepper: 'p'.repeat(40), adminProfileIds: [db.profile] })
  assert.equal((await auth.listTeachers())[0].activated, false)
  await assert.rejects(auth.issueActivation('wrong-token', db.access))
  db.tables.profiles[0].is_school_admin = false; db.tables.profiles[0].role = 'teacher'
  await assert.rejects(auth.issueActivation('valid-edutrack-token', db.access))
  db.tables.profiles[0].is_school_admin = true
  const code = await auth.issueActivation('valid-edutrack-token', db.access)
  await auth.activate(db.access, code, 'PIN-UJIAN-2027')
  assert.equal((await auth.listTeachers())[0].display_name, 'Guru Ujian')
  assert.equal((await auth.listTeachers())[0].activated, true)
  await assert.rejects(auth.activate(db.access, code, 'PIN-LAIN-2027'))
  await assert.rejects(auth.login(db.access, 'PIN-SALAH-2027', false))
  const login = await auth.login(db.access, 'PIN-UJIAN-2027', false)
  assert.notEqual(db.tables.transit_teacher_sessions[0].token_hash, login.token)
  assert.equal((await auth.session(login.token)).id, db.profile)
  const replacement = await auth.issueActivation('valid-edutrack-token', db.access)
  await auth.activate(db.access, replacement, 'PIN-BAHARU-2027')
  assert.equal(await auth.session(login.token), null)
  const newLogin = await auth.login(db.access, 'PIN-BAHARU-2027', false)
  assert.equal((await auth.session(newLogin.token)).id, db.profile)
  await auth.logout(newLogin.token)
  assert.equal(await auth.session(newLogin.token), null)
})

test('aliran HTTP menetapkan cookie selamat dan logout membatalkan sesi', async () => {
  const db = makeDb()
  const origin = 'https://transit.example.com'
  const handler = createHandler({ db, schoolId: db.school, pepper: 'p'.repeat(40), origin, adminProfileIds: [db.profile] })
  const post = (route, body, extra = {}) => handler(new Request(`${origin}/api/transit?route=${route}`, { method: 'POST', headers: { origin, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) }))
  const issue = await post('issue-activation', { teacher_id: db.access }, { authorization: 'Bearer valid-edutrack-token' })
  const { code } = await issue.json()
  assert.equal(issue.status, 200)
  assert.equal((await post('activate', { teacher_id: db.access, code, pin: 'PIN-UJIAN-2027' })).status, 200)
  const login = await post('login', { teacher_id: db.access, pin: 'PIN-UJIAN-2027', remember: false })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/)
  assert.doesNotMatch(cookie, /Max-Age=/)
  const session = await handler(new Request(`${origin}/api/transit?route=session`, { headers: { cookie: cookie.split(';')[0] } }))
  assert.equal((await session.json()).user.id, db.profile)
  const logout = await post('logout', {}, { cookie: cookie.split(';')[0] })
  assert.equal(logout.status, 200)
  const ended = await handler(new Request(`${origin}/api/transit?route=session`, { headers: { cookie: cookie.split(';')[0] } }))
  assert.equal((await ended.json()).user, null)
})

test('penanda admin EduTrack sahaja tidak memberi hak pentadbir Transit', async () => {
  const db = makeDb()
  const auth = createTransitAuth({ db, schoolId: db.school, pepper: 'p'.repeat(40) })
  await assert.rejects(auth.issueActivation('valid-edutrack-token', db.access))
})

test('permintaan rentas origin dan data tanpa sesi ditolak', async () => {
  const db = makeDb()
  const handler = createHandler({ db, schoolId: db.school, pepper: 'p'.repeat(40), origin: 'https://transit.example.com' })
  const blocked = await handler(new Request('https://transit.example.com/api/transit?route=login', { method: 'POST', headers: { origin: 'https://other.example.com', 'content-type': 'application/json' }, body: '{}' }))
  assert.equal(blocked.status, 403)
  const protectedData = await handler(new Request('https://transit.example.com/api/transit?route=options&year=2027'))
  assert.equal(protectedData.status, 401)
  const session = await handler(new Request('https://transit.example.com/api/transit?route=session'))
  assert.deepEqual(await session.json(), { user: null })
})
