const base = import.meta.env.VITE_TRANSIT_API_URL || '/api/transit'

export async function transitRequest(path, options = {}) {
  let response
  try {
    const endpoint = new URL(base, window.location.origin)
    if (endpoint.origin !== window.location.origin) throw new Error('Alamat perkhidmatan tidak sah.')
    const [route, query = ''] = path.replace(/^\//, '').split('?')
    const params = new URLSearchParams(query)
    params.set('route', route)
    endpoint.search = params.toString()
    response = await fetch(endpoint, {
      method: options.method || 'GET',
      credentials: 'include',
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Sambungan sistem tidak tersedia. Sila cuba lagi.')
  }
  const type = response.headers.get('content-type') || ''
  if (!type.includes('application/json')) throw new Error('Sambungan sistem belum tersedia.')
  const result = await response.json()
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Permintaan tidak berjaya.')
  return result
}
