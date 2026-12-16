<script setup>
import { useData, withBase } from 'vitepress'
import { computed } from 'vue'
import CopyAction from './CopyAction.vue'
import { examples } from '../../../src/script/examples.js'

const { lang } = useData()
const zh = computed(() => lang.value === 'zh-CN')
const { yes, no, target } = examples.find(example => example.name === 'migration')
</script>

<template>
  <div class="migration-test">
    <p>
      {{
        zh
          ? '检查「测试草稿 → 批量」中的两个网址，缺少时粘贴下方网址，再点「批量测试」。'
          : 'Check both URLs in Test draft → Batch. Paste them from below if needed, then select Run batch.'
      }}
    </p>
    <CopyAction kind="inputs" :get-text="() => yes + '\n' + no" />
    <table>
      <thead>
        <tr>
          <th scope="col">{{ zh ? '测试输入网址' : 'Test URL' }}</th>
          <th scope="col">{{ zh ? '预期结果' : 'Expected result' }}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <code>{{ yes }}</code>
          </td>
          <td>
            <strong>{{ zh ? '跳转到' : 'Redirect to' }}</strong> <code>{{ target }}</code>
          </td>
        </tr>
        <tr>
          <td>
            <code>{{ no }}</code>
          </td>
          <td>
            {{ zh ? '未命中，保持原址。' : 'No match. The URL stays the same.' }}
            <a :href="withBase((zh ? '/zh/' : '/') + 'troubleshooting.html#multiple')">{{
              zh ? '也跳转了？' : 'Did it redirect?'
            }}</a>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
