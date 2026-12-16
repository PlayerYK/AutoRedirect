import site from './config.mjs'

// VitePress 1.x preview ignores the dev host. Keep both servers on loopback.
export default {
  base: site.base,
  appType: 'mpa',
  build: { outDir: '.vitepress/dist' },
  preview: { host: site.vite.server.host }
}
