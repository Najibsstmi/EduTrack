// Test adapter for a narrow subset of the Supabase client; not a production API.
const identifier = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error('Invalid identifier')
  return `"${s}"`
}
export function createTestAdapter(db, adminId) {
  return {
    auth: { getUser: async (token) => token === 'test-admin-token' ? { data: { user: { id: adminId } }, error: null } : { data: {}, error: new Error('bad token') } },
    from(table) {
      const filters = []; const values = []; let cols = '*'; let mode = 'select'; let body; let sort = ''; let paging = ''
      const q = {
        select(v = '*') { cols = v === '*' ? '*' : v.split(',').map(identifier).join(','); return this },
        eq(key, value) { values.push(value); filters.push(`${identifier(key)} = $${values.length}`); return this },
        is(key, value) { if (value !== null) throw new Error('unsupported'); filters.push(`${identifier(key)} is null`); return this },
        not(key, op, value) { if (op !== 'is' || value !== null) throw new Error('unsupported'); filters.push(`${identifier(key)} is not null`); return this },
        in(key, list) { values.push(list); filters.push(`${identifier(key)} = any($${values.length})`); return this },
        order(key) { sort = ` order by ${identifier(key)}`; return this },
        range(from, to) { paging = ` limit ${to - from + 1} offset ${from}`; return this },
        insert(value) { mode = 'insert'; body = value; return this },
        update(value) { mode = 'update'; body = value; return this },
        async execute(single = false) {
          try {
            let sql
            const params = [...values]
            if (mode === 'select') sql = `select ${cols} from ${identifier(table)}`
            else if (mode === 'insert') {
              const keys = Object.keys(body); params.push(...keys.map((k) => body[k]))
              sql = `insert into ${identifier(table)} (${keys.map(identifier).join(',')}) values (${keys.map((_, i) => `$${values.length + i + 1}`).join(',')}) returning ${cols}`
            } else {
              const keys = Object.keys(body); params.push(...keys.map((k) => body[k]))
              sql = `update ${identifier(table)} set ${keys.map((k, i) => `${identifier(k)}=$${values.length + i + 1}`).join(',')}`
            }
            if (filters.length && mode !== 'insert') sql += ` where ${filters.join(' and ')}`
            if (mode === 'update') sql += ` returning ${cols}`
            if (mode === 'select') sql += sort + paging
            const result = await db.query(sql, params)
            if (single && result.rows.length > 1) return { data: null, error: new Error('Multiple rows') }
            return { data: single ? result.rows[0] || null : result.rows, error: null }
          } catch (error) { return { data: null, error } }
        },
        maybeSingle() { return this.execute(true) },
        then(resolve, reject) { return this.execute().then(resolve, reject) },
      }
      return q
    },
    async rpc(name, args) {
      try {
        const keys = Object.keys(args)
        const query = `select ${identifier(name)}(${keys.map((k, i) => `${identifier(k)} => $${i + 1}`).join(',')}) as value`
        const result = await db.query(query, keys.map((key) => args[key] && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]))
        return { data: result.rows[0].value, error: null }
      } catch (error) { return { data: null, error } }
    },
  }
}
