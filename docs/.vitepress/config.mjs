import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vitepress'

const base = '/AutoRedirect/'
const formerExamples = [
  '01-exact-match', '02-prefix-match', '03-simple-string-match', '04-template-replace',
  '05-smart-url-extraction', '06-local-file', '07-multiple-results', '08-suffix-match'
]

export default defineConfig({
  base,
  title: 'AutoRedirect',
  head: [['link', { rel: 'icon', href: base + 'favicon.ico' }]],

  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
      description: 'Configure and test URL redirects in Chrome.',
      themeConfig: {
        nav: [
          { text: 'Home', link: '/' },
          { text: 'Getting started', link: '/guide' },
          { text: 'Rule reference', link: '/configuration' },
          { text: 'Examples', link: '/test-cases/' }
        ],
        footer: { message: 'Released under the MIT License.' }
      }
    },
    zh: {
      label: '简体中文',
      lang: 'zh-CN',
      description: '在 Chrome 中配置和测试网址重定向规则。',
      themeConfig: {
        nav: [
          { text: '首页', link: '/zh/' },
          { text: '使用指南', link: '/zh/guide' },
          { text: '配置参考', link: '/zh/configuration' },
          { text: '规则示例', link: '/zh/test-cases/' }
        ],
        footer: { message: '基于 MIT 许可证发布' },
        outline: { label: '本页内容' },
        returnToTopLabel: '返回顶部',
        langMenuLabel: '切换语言',
        darkModeSwitchLabel: '外观'
      }
    }
  },

  themeConfig: {
    logo: '/images/logo.png',
    socialLinks: [{ icon: 'github', link: 'https://github.com/PlayerYK/AutoRedirect' }],
    search: {
      provider: 'local',
      options: {
        locales: {
          zh: {
            translations: {
              button: { buttonText: '搜索文档', buttonAriaLabel: '搜索文档' },
              modal: {
                noResultsText: '无法找到相关结果',
                resetButtonTitle: '清除查询条件',
                footer: { selectText: '选择', navigateText: '切换', closeText: '关闭' }
              }
            }
          }
        }
      }
    }
  },

  buildEnd({ srcDir, outDir }) {
    // ConfigManager fetches these exact URLs when no local rules are available.
    for (const name of ['example_config.en.txt', 'example_config.zh-CN.txt']) {
      copyFileSync(join(srcDir, '..', 'test', name), join(outDir, name))
    }

    // Preserve bookmarks to the eight examples now collected on one page per language.
    for (const dir of ['test-cases/', 'zh/test-cases/']) {
      for (const slug of formerExamples) {
        const target = base + dir + '#' + slug.slice(3)
        writeFileSync(join(outDir, dir, slug + '.html'), `<!doctype html>
<meta charset="utf-8">
<link rel="icon" href="${base}favicon.ico">
<meta http-equiv="refresh" content="0;url=${target}">
<title>AutoRedirect</title>
<a href="${target}">AutoRedirect</a>
`)
      }
    }
  },

  vite: {
    build: { target: 'es2020' },
    server: { host: '0.0.0.0', port: 5173 }
  }
})
