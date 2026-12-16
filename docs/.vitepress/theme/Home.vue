<script setup>
import { computed, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import { examples } from '../../../src/script/examples.js'

const { lang } = useData()
const zh = computed(() => lang.value === 'zh-CN')
const text = (cn, en) => (zh.value ? cn : en)
const url = path => withBase((zh.value ? '/zh/' : '/') + path)
const selected = ref(0)
const current = computed(() => examples[selected.value])
const tasks = [
  ['只改一个网址', 'Redirect a single URL', 'test-cases/#single-url'],
  ['保留路径并迁移域名', 'Move a site and keep its paths', 'test-cases/#migration'],
  ['切换开发环境', 'Switch development environments', 'test-cases/#environment'],
  ['跳过中转页', 'Skip intermediate pages', 'test-cases/#smart-url-extraction'],
  ['将本地文件映射到网页', 'Map a local file to a web page', 'test-cases/#local-file'],
  ['测试成功却不跳转？', 'Tests pass but pages don’t redirect?', 'troubleshooting.html#not-working']
]
const samples = {
  migration: ['迁移域名', 'Move a site', 'migration'],
  environment: ['切换环境', 'Switch environments', 'environment'],
  unwrap: ['跳过中转页', 'Extract a URL', 'smart-url-extraction']
}
</script>

<template>
  <div class="handbook-home">
    <section class="intro">
      <div>
        <div class="eyebrow">{{ text('Chrome 网址重定向扩展', 'URL redirects for Chrome') }}</div>
        <h1>{{ text('把旧网址指向新地址', 'Send old URLs to new destinations') }}</h1>
        <p>
          {{
            text(
              '在 AutoRedirect 中写一条规则，先模拟跳转。确认目标正确后，再让 Chrome 自动跳转。',
              'Write a rule in AutoRedirect, test it against a few URLs, then enable it when the results look right.'
            )
          }}
        </p>
        <div class="actions">
          <a :href="url('guide.html')"
            >{{ text('快速上手', 'Get started') }} <span class="vpi-arrow-right" aria-hidden="true"></span
          ></a>
          <a href="https://chromewebstore.google.com/detail/edgiaaakbcjloebnmehbnfiajbhcpbcf">{{
            text('在 Chrome 中安装', 'Add to Chrome')
          }}</a>
        </div>
      </div>
      <div class="preview">
        <div class="choices" role="group" :aria-label="text('查看示例', 'Preview examples')">
          <button
            v-for="(item, i) in examples"
            :key="item.name"
            :aria-pressed="selected === i"
            @click="selected = i"
          >
            {{ text(...samples[item.name]) }}
          </button>
        </div>
        <dl aria-live="polite" aria-atomic="true">
          <dt>{{ text('访问', 'Visit') }}</dt>
          <dd>{{ current.yes }}</dd>
          <dt>{{ text('跳转到', 'Redirect to') }}</dt>
          <dd>{{ current.target }}</dd>
        </dl>
        <a :href="url('test-cases/#' + samples[current.name][2])"
          >{{ text('查看这条规则', 'View this rule') }} <span class="vpi-arrow-right" aria-hidden="true"></span
        ></a>
      </div>
    </section>
    <section class="tasks">
      <h2>{{ text('按场景查找', 'Find a task') }}</h2>
      <div>
        <a v-for="[cn, en, link] in tasks" :key="link" :href="url(link)">
          {{ text(cn, en) }}<span class="vpi-chevron-right" aria-hidden="true"></span>
        </a>
      </div>
    </section>
  </div>
</template>

<style scoped>
.handbook-home {
  max-width: 1580px;
  padding: 0 5vw 80px;
  margin: auto;
}
.intro {
  display: grid;
  grid-template-columns: 1fr 1.05fr;
  align-items: center;
  gap: 6vw;
  padding: clamp(60px, 7vw, 130px) 0;
}
.eyebrow {
  font-weight: 600;
  color: var(--ar-source);
}
h1 {
  font-size: clamp(38px, 3.35vw, 58px);
  line-height: 1.18;
  font-weight: 700;
  letter-spacing: -0.04em;
  margin: 16px 0 22px;
}
p {
  font-size: 18px;
  line-height: 1.75;
  color: var(--vp-c-text-2);
  max-width: 31em;
}
.actions,
.choices,
a {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.actions {
  margin-top: 28px;
}
.actions a {
  justify-content: center;
  padding: 10px 20px;
  color: var(--vp-c-text-1);
  font-weight: 600;
  border-radius: 7px;
  border: 1px solid var(--vp-c-divider);
}
.actions a:first-child {
  color: white;
  background: #1859db;
  border-color: #1859db;
}
.actions a:first-child:hover {
  background: #1045b2;
}
.actions a + a:hover {
  border-color: var(--vp-c-brand-1);
}
.preview {
  min-width: 0;
  background: var(--vp-c-bg-soft);
  padding: 18px clamp(24px, 2.4vw, 40px) 26px;
  border-radius: 14px;
}
.choices {
  border-bottom: 1px solid var(--vp-c-divider);
  gap: 0 22px;
}
.choices button {
  border-bottom: 2px solid transparent;
  padding: 10px 0;
  font-size: 15px;
}
.choices [aria-pressed='true'] {
  border-color: currentColor;
  font-weight: 600;
}
.choices [aria-pressed='true'],
button:hover,
a:hover,
.preview a {
  color: var(--vp-c-brand-1);
}
dt {
  font-size: 14px;
  color: var(--vp-c-text-2);
  margin: 20px 0 4px;
}
dd {
  margin: 0;
  font: 16px/1.6 var(--vp-font-family-mono);
  overflow-wrap: anywhere;
}
dd:last-child {
  color: var(--ar-source);
  font-weight: 600;
}
.preview a {
  font-weight: 600;
  font-size: 15px;
  width: fit-content;
  margin-top: 24px;
}
.preview a:hover {
  text-decoration: underline;
}
h2 {
  font-size: 24px;
  margin-bottom: 22px;
  font-weight: 650;
}
.tasks div {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  column-gap: 4vw;
}
.tasks a {
  justify-content: space-between;
  flex-wrap: nowrap;
  padding: 18px 0;
  border-top: 1px solid var(--vp-c-divider);
}
.tasks a span {
  color: var(--vp-c-text-2);
}
@media (max-width: 900px) {
  .intro {
    grid-template-columns: minmax(0, 1fr);
    padding: 44px 0;
    gap: 32px;
  }
  .tasks div {
    grid-template-columns: 1fr;
  }
  .choices {
    gap: 0 14px;
  }
  .preview {
    padding: 12px 16px 20px;
  }
  .choices button {
    font-size: 14px;
  }
  .actions a {
    padding: 9px 14px;
    font-size: 15px;
  }
  p {
    font-size: 16px;
  }
}
</style>
