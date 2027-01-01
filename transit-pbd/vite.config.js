import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export default defineConfig({ build: { rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), admin: fileURLToPath(new URL('./admin.html', import.meta.url)) } } }, plugins: [react(), {
  name: 'local-curriculum-preview',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/api/dev/curriculum', async (req, res) => {
      if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
      try {
        const data = await readFile(new URL('../outputs/transit-science-unverified.json', import.meta.url))
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(data)
      } catch {
        res.statusCode = 503
        res.end('Data kurikulum setempat tidak tersedia.')
      }
    })
  },
}] })
