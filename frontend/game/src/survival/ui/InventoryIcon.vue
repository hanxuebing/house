<script setup lang="ts">
import { computed } from 'vue';
import { inventoryIconPath } from '../inventory-icons';
const props = defineProps<{ item: string; building?: boolean }>();
const drawing = computed(() => inventoryIconPath(props.item));
</script>

<template>
  <svg class="inventory-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="drawing" /></svg>
</template>

<style scoped>
.inventory-icon { width: 22px; height: 22px; flex: 0 0 22px; }
</style>
