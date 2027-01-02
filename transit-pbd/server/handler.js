import { createTransitAuth } from './auth.js'
import { createTransitData } from './data.js'
import { Buffer } from 'node:buffer'

const json = (data, status = 200, cookie) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(cookie ? { 'Set-Cookie': cookie } : {}) } })
const cookieName = '__Host-transit'
const getCookie = (request) => {
  const cookies = (request.headers.get('cookie') || '').split(';').map((p) => p.trim()).filter((p) => p.startsWith(`${cookieName}=`))
  return cookies.length === 1 ? cookies[0].slice(cookieName.length + 1) : ''
}
const setCookie = (token, age) => `${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict${age == null ? '' : `; Max-Age=${age}`}`

export function createHandler({ db, schoolId, pepper, origin, adminProfileIds = [] }) {
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://')) throw new Error('Transit origin must be an HTTPS origin')
  const auth = createTransitAuth({ db, schoolId, pepper, adminProfileIds })
  const data = createTransitData({ db, schoolId })
  return async (request) => {
    try {
      const url = new URL(request.url)
      const route = url.searchParams.get('route') || ''
      const method = request.method
      if (method === 'POST' && request.headers.get('origin') !== origin) return json({ error: 'Permintaan tidak dibenarkan.' }, 403)
      let body = {}
      if (method === 'POST') {
        const type = request.headers.get('content-type') || ''
        if (!type.toLowerCase().startsWith('application/json')) return json({ error: 'Permintaan tidak sah.' }, 415)
        const text = await request.text()
        if (Buffer.byteLength(text, 'utf8') > 256000) return json({ error: 'Permintaan terlalu besar.' }, 413)
        try { body = JSON.parse(text) } catch { return json({ error: 'Permintaan tidak sah.' }, 400) }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Permintaan tidak sah.' }, 400)
      }
      if (route === 'teachers' && method === 'GET') return json({ teachers: await auth.listTeachers() })
      if (route === 'session' && method === 'GET') {
        const current = await auth.session(getCookie(request))
        return json({ user: current ? { id: current.id, display_name: current.display_name, role: current.role } : null })
      }
      if (route === 'login' && method === 'POST') {
        const result = await auth.login(body.teacher_id, body.pin, body.remember)
        const age = body.remember ? 30 * 24 * 60 * 60 : null
        return json({ user: result.user }, 200, setCookie(result.token, age))
      }
      if (route === 'logout' && method === 'POST') {
        await auth.logout(getCookie(request))
        return json({ ok: true }, 200, setCookie('', 0))
      }
      if (route === 'activate' && method === 'POST') {
        await auth.activate(body.teacher_id, body.code, body.pin)
        return json({ ok: true })
      }
      if (route === 'issue-activation' && method === 'POST') {
        const authorization = request.headers.get('authorization') || ''
        if (!authorization.startsWith('Bearer ')) return json({ error: 'Sila sahkan identiti EduTrack dahulu.' }, 401)
        const code = await auth.issueActivation(authorization.slice(7), body.teacher_id)
        return json({ code, expires_in_seconds: 1800 })
      }
      if ((['admin-subjects', 'curriculum-drafts'].includes(route) && method === 'GET') || (['import-science', 'verify-curriculum'].includes(route) && method === 'POST')) {
        const authorization = request.headers.get('authorization') || ''
        if (!authorization.startsWith('Bearer ')) return json({ error: 'Sila sahkan identiti pentadbir dahulu.' }, 401)
        const admin = await auth.requireAdmin(authorization.slice(7))
        if (route === 'admin-subjects') return json({ subjects: await data.listScienceSubjects() })
        if (route === 'curriculum-drafts') return json({ drafts: await data.listDrafts() })
        if (route === 'import-science') return json({ result: await data.importScience(admin, body.subject_id, body.form_level) })
        return json(await data.verifyDraft(admin, body.version_id, body.reference, body.attested, body.revision))
      }
      const user = await auth.session(getCookie(request))
      if (!user) return json({ error: 'Sesi tamat. Sila masuk semula.' }, 401)
      if (route === 'options' && method === 'GET') return json(await data.getOptions(user, Number(url.searchParams.get('year'))))
      if (route === 'analysis' && method === 'GET') return json(await data.analysis(user, Number(url.searchParams.get('year'))))
      if (route === 'history' && method === 'GET') return json(await data.history(user, Number(url.searchParams.get('year'))))
      if (route === 'area-report' && method === 'GET') return json(await data.areaReport(user, Number(url.searchParams.get('year')), url.searchParams.get('assignment_id'), url.searchParams.get('area_id')))
      if (route === 'assessment' && method === 'GET') return json(await data.getAssessment(user, url.searchParams.get('assignment_id'), url.searchParams.get('standard_id'), url.searchParams.get('date')))
      if (route === 'assessment' && method === 'POST') return json(await data.save(user, body))
      return json({ error: 'Permintaan tidak ditemui.' }, 404)
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 500
      return json({ error: status < 500 ? error.message : 'Perkhidmatan tidak tersedia. Sila cuba lagi.' }, status)
    }
  }
}
