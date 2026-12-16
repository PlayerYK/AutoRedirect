import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vitepress'
import { renderSnippets, tokenize } from './handbook.mjs'

const base = '/AutoRedirect/'
const formerExamples = [
  '01-exact-match',
  '02-prefix-match',
  '03-simple-string-match',
  '04-template-replace',
  '05-smart-url-extraction',
  '06-local-file',
  '07-multiple-results',
  '08-suffix-match'
]

function navigation(zh) {
  const page = (en, cn, path) => ({ text: zh ? cn : en, link: (zh ? '/zh/' : '/') + path })
  return {
    nav: [
      { ...page('Get started', '快速上手', 'guide'), activeMatch: '^/(zh/)?(guide|install)' },
      page('Examples', '规则示例', 'test-cases/'),
      page('Rule syntax', '语法参考', 'configuration'),
      page('Troubleshooting', '排查问题', 'troubleshooting')
    ],
    sidebar: [
      {
        text: zh ? '入门' : 'Getting started',
        items: [
          page('Install and open', '安装与打开', 'install'),
          page('Your first rule', '第一条规则', 'guide'),
          page('Save and enable', '保存与启用', 'guide#save')
        ]
      },
      {
        text: zh ? '常见场景' : 'Common tasks',
        items: [
          page('Redirect a single URL', '只改一个网址', 'test-cases/#single-url'),
          page('Move a domain', '迁移域名', 'test-cases/#migration'),
          page('Switch environments', '切换测试环境', 'test-cases/#environment'),
          page('Skip an intermediate page', '跳过中转页', 'test-cases/#smart-url-extraction'),
          page('Saved but not redirecting', '已保存却不跳转', 'troubleshooting#not-working')
        ]
      }
    ],
    docFooter: false,
    footer: { message: zh ? '基于 MIT 许可证发布' : 'Released under the MIT License.' }
  }
}

export default defineConfig({
  base,
  title: 'AutoRedirect',
  head: [['link', { rel: 'icon', href: base + 'favicon.ico' }]],
  markdown: { config: renderSnippets },
  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
      description: 'Configure and test URL redirects in Chrome.',
      themeConfig: navigation(false)
    },
    zh: {
      label: '简体中文',
      lang: 'zh-CN',
      description: '在 Chrome 中配置和测试网址重定向规则。',
      themeConfig: {
        ...navigation(true),
        outline: { label: '本页内容' },
        sidebarMenuLabel: '目录',
        returnToTopLabel: '返回顶部',
        langMenuLabel: '切换语言',
        darkModeSwitchLabel: '外观',
        lightModeSwitchTitle: '切换到浅色模式',
        darkModeSwitchTitle: '切换到深色模式',
        skipToContentLabel: '跳到正文'
      }
    }
  },

  themeConfig: {
    logo: '/images/logo.png',
    socialLinks: [{ icon: 'github', link: 'https://github.com/PlayerYK/AutoRedirect' }],
    search: {
      provider: 'local',
      options: {
        miniSearch: { options: { tokenize } },
        disableQueryPersistence: true,
        locales: {
          zh: {
            translations: {
              button: { buttonText: '搜索文档', buttonAriaLabel: '搜索文档' },
              modal: {
                noResultsText: '无法找到相关结果',
                resetButtonTitle: '清除查询条件',
                displayDetails: '显示详细结果',
                footer: { selectText: '选择', navigateText: '切换', closeText: '关闭' }
              }
            }
          }
        }
      }
    }
  },

  buildEnd({ outDir }) {
    // Older extensions can activate these downloads. Pin the published bytes from 49b1239.
    const legacyDownloads = {
      'example_config.en.txt': 'bacac3662b052be65f935ab78d40e2ce4b92d76473ae0487229c68401924b1ff',
      'example_config.zh-CN.txt': '3935b03df5c8474dec991d05844cc0b7fcdf600962da81f35d7bfbc6cf27eb63'
    }
    for (const [name, expected] of Object.entries(legacyDownloads)) {
      const actual = createHash('sha256').update(readFileSync(join(outDir, name))).digest('hex')
      if (actual !== expected) {
        throw new Error(`Legacy download changed: ${name}. Keep test fixtures out of docs/public/.`)
      }
    }

    // Preserve bookmarks to the eight examples now collected on one page per language.
    for (const dir of ['test-cases/', 'zh/test-cases/']) {
      for (const slug of formerExamples) {
        const target = base + dir + '#' + slug.slice(3)
        writeFileSync(
          join(outDir, dir, slug + '.html'),
          `<!doctype html>
<meta charset="utf-8">
<link rel="icon" href="${base}favicon.ico">
<meta http-equiv="refresh" content="0;url=${target}">
<title>AutoRedirect</title>
<a href="${target}">AutoRedirect</a>
`
        )
      }
    }
  },

  vite: {
    build: { target: 'es2020' },
    optimizeDeps: { esbuildOptions: { target: 'es2020' } },
    server: { host: '0.0.0.0', port: 5173 }
  }
})
