<script setup>
import { ref } from 'vue'
import CopyAction from './CopyAction.vue'

defineProps({ kind: String })
const source = ref(null)
</script>

<template>
  <div ref="source" class="doc-snippet" :class="'snippet-' + kind">
    <slot />
    <CopyAction :kind="kind" :get-text="() => source.querySelector('pre').textContent" />
  </div>
</template>
