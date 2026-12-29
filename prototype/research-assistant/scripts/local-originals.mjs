// Private, opt-in local fixtures live outside the client tree. Never serve a
// request-supplied path or copy a catalog into a build.
import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { createHash } from 'node:crypto'

const directory = new URL('../../../data/viewer/', import.meta.url)
const assets = new URL('../node_modules/pdfjs-dist/', import.meta.url)
const folders = ['standard_fonts', 'cmaps', 'wasm', 'iccs']
export function localOriginals() {
  return {
    name: 'research-originals',
    configureServer(server) {
      let catalog
      try {
        catalog = JSON.parse(readFileSync(new URL('manifest.json', directory), 'utf8'))
      } catch (e) {
        if (e.code !== 'ENOENT') throw e
      }
      const { port, host } = server.config.server
      const active = host === '127.0.0.1' && catalog?.port === port && port > 0
      server.middlewares.use('/__originals', (req, res) => {
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Content-Type', 'application/json')
        if (!active) return res.end('[]')
        if (
          req.method !== 'GET' ||
          req.socket.remoteAddress !== '127.0.0.1' ||
          req.headers.host !== '127.0.0.1:' + port ||
          req.headers['sec-fetch-site'] !== 'same-origin' ||
          req.headers['x-workbench-original'] !== '1'
        ) {
          res.statusCode = 403
          return res.end()
        }
        if (req.url === '/index.json') return res.end(JSON.stringify(catalog.files))
        const id = req.url?.slice(1)
        if (/^[a-f0-9]{64}$/.test(id) && catalog.files.some((file) => file.id === id)) {
          try {
            const file = new URL(id, directory)
            if (lstatSync(file).isFile()) {
              const bytes = readFileSync(file)
              if (createHash('sha256').update(bytes).digest('hex') === id) {
                res.setHeader('Content-Type', 'application/octet-stream')
                return res.end(bytes)
              }
            }
          } catch {
            /* The original may have been removed locally. */
          }
        }
        res.statusCode = 404
        res.end()
      })
    },
    // PDF.js CJK maps, standard fonts and image decoders stay on the same origin.
    generateBundle() {
      for (const folder of folders)
        for (const file of readdirSync(new URL(folder + '/', assets))) {
          const name = folder + '/' + file
          this.emitFile({
            type: 'asset',
            fileName: 'pdfjs/' + name,
            source: readFileSync(new URL(name, assets)),
          })
        }
    },
  }
}
