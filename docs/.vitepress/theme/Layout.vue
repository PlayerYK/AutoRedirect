<script setup>
import DefaultTheme from 'vitepress/theme'
import { useData, withBase } from 'vitepress'
import { computed } from 'vue'

const { page, lang } = useData()
const zh = computed(() => lang.value === 'zh-CN')
const links = computed(() => {
  const topics = [
    ['troubleshooting', '#not-working', '测试成功却不跳转？', 'Tests pass but pages don’t redirect?'],
    ['test-cases/', '#single-url', '只改一个网址', 'Redirect a single URL'],
    ['configuration', '#syntax', '规则怎么写？', 'How do I write a rule?'],
    ['guide', '#first-rule', '写好第一条规则', 'Write your first rule']
  ]
  const current = page.value.relativePath.replace(/^zh\//, '').replace(/(?:index)?\.md$/, '')
  return topics
    .filter(([path]) => path !== current)
    .slice(0, 2)
    .map(([path, hash, cn, en]) => ({
      text: zh.value ? cn : en,
      href: withBase((zh.value ? '/zh/' : '/') + path + (path.endsWith('/') ? '' : '.html') + hash)
    }))
})
</script>

<template>
  <DefaultTheme.Layout>
    <template #aside-outline-after>
      <div class="related">
        <strong>{{ zh ? '相关链接' : 'Related topics' }}</strong>
        <a v-for="link in links" :key="link.href" :href="link.href">{{ link.text }}</a>
      </div>
    </template>
  </DefaultTheme.Layout>
</template>
