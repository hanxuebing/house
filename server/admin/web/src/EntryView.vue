<script setup lang="ts">
import { ref } from 'vue';
import { formValues, post, type Entry } from './api';
import LoadStatus from './LoadStatus.vue';
import { pages } from './navigation';
import { useAction, usePage } from './requests';

const props = defineProps<{ query: URLSearchParams }>();
const { data, loading, loadError, load } = usePage<Entry>('entry', props.query);
const { pending, actionError, run } = useAction();
const activeLocale = ref('');

function save(event: SubmitEvent) {
  if (pending.value) return;
  const values = formValues(event);
  activeLocale.value = values.locale;
  void run(() => post('entry', values), load);
}
</script>

<template>
  <div class="space-y-4">
    <a :href="pages.catalog">返回内容目录</a>
    <LoadStatus :loading="loading" :error="loadError" @retry="load" />
    <template v-if="data">
      <h1>{{ data.id }}</h1>
      <p class="text-muted">{{ data.group }}</p>
      <section v-for="cell in data.cells" :key="`${cell.code}:${cell.revision}`" class="admin-panel space-y-3 wrap-anywhere">
        <h2>{{ cell.label }} <small class="text-sm font-normal">{{ cell.code }}</small></h2>
        <p class="text-muted">内置参考文本</p>
        <blockquote class="border-s-2 border-line ps-3 whitespace-pre-wrap text-muted">{{ cell.source }}</blockquote>
        <form v-if="data.edit" class="space-y-3" method="post" action="/admin/entry" @submit.prevent="save">
          <input type="hidden" name="id" :value="data.id">
          <input type="hidden" name="locale" :value="cell.code">
          <input type="hidden" name="revision" :value="cell.revision">
          <label>游戏显示文本<textarea name="value" rows="3" :value="cell.value"></textarea></label>
          <div class="flex flex-wrap gap-2">
            <button class="admin-button" type="submit" :disabled="pending || loading">保存译文</button>
            <button class="admin-button admin-button-secondary" type="submit" name="reset" value="1"
              :disabled="pending || loading">恢复默认</button>
          </div>
          <p v-if="actionError && activeLocale === cell.code" class="admin-alert" role="alert">{{ actionError }}</p>
        </form>
        <p v-else class="whitespace-pre-wrap">{{ cell.value }}</p>
      </section>
    </template>
  </div>
</template>
