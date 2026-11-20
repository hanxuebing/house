<script setup lang="ts">
defineProps<{ loading: boolean; error: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <p v-if="loading" class="text-muted" role="status">加载中…</p>
  <div v-else-if="error" class="admin-alert flex flex-wrap items-center gap-3">
    <p role="alert">{{ error }}</p>
    <button class="admin-button admin-button-secondary" type="button" @click="$emit('retry')">重试</button>
  </div>
</template>
