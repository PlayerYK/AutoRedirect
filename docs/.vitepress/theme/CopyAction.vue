<script setup>
import { computed, nextTick, onUnmounted, ref } from 'vue'
import { useData } from 'vitepress'

const props = defineProps({ kind: String, getText: { type: Function, required: true } })
const { lang } = useData()
const zh = computed(() => lang.value === 'zh-CN')
const label = computed(() => {
  if (props.kind === 'inputs') return zh.value ? '复制测试网址' : 'Copy test URLs'
  if (props.kind === 'rule') return zh.value ? '复制规则' : 'Copy rule'
  return zh.value ? '复制' : 'Copy'
})
const copied = ref(false)
const fallback = ref('')
const manual = ref(null)
const trigger = ref(null)
function dismiss() {
  fallback.value = ''
  trigger.value?.focus()
}
let timer
onUnmounted(() => clearTimeout(timer))

async function copy() {
  clearTimeout(timer)
  const text = props.getText()
  try {
    await navigator.clipboard.writeText(text)
    fallback.value = ''
    copied.value = true
    timer = setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    copied.value = false
    fallback.value = text
    await nextTick()
    manual.value?.focus()
    manual.value?.select()
  }
}
</script>

<template>
  <button ref="trigger" type="button" class="doc-copy" @click="copy" :class="{ copied }">
    <span aria-live="polite">{{ copied ? (zh ? '已复制' : 'Copied') : label }}</span>
  </button>
  <label v-if="fallback" class="copy-manual">
    {{ zh ? '请手动复制以下内容' : 'Copy the selected text manually' }}
    <textarea ref="manual" readonly :value="fallback" @keydown.esc="dismiss"></textarea>
  </label>
</template>
