<script setup lang="ts">
import { formValues, post, type Catalog } from './api';
import LoadStatus from './LoadStatus.vue';
import Pagination from './Pagination.vue';
import { pages, useNavigate } from './navigation';
import { useAction, usePage } from './requests';

const props = defineProps<{ query: URLSearchParams }>();
const navigate = useNavigate();
const { data, loading, loadError, load } = usePage<Catalog>('catalog', props.query);
const { pending, actionError, run } = useAction();

function search(event: SubmitEvent) {
  const filters = new URLSearchParams(formValues(event));
  if (filters.toString() === props.query.toString()) void load();
  else navigate(`${pages.catalog}?${filters}`);
}

function entryHref(id: string) {
  return `${pages.entry}?${new URLSearchParams({ id })}`;
}

function addLanguage(event: SubmitEvent) {
  const form = event.currentTarget as HTMLFormElement;
  const values = formValues(event);
  void run(() => post('languages', values), () => {
    form.reset();
    form.closest('details')?.removeAttribute('open');
  });
}
</script>

<template>
  <div class="space-y-5">
    <h1>内容目录</h1>
    <LoadStatus :loading="loading" :error="loadError" @retry="load" />
    <template v-if="data">
      <form class="admin-filters admin-panel" method="get" :action="pages.catalog" @submit.prevent="search">
        <label class="sm:min-w-48 sm:grow">搜索条目或译文<input type="search" name="q" :value="data.query"></label>
        <label>分类
          <select name="group" :value="data.group">
            <option value="">全部分类</option>
            <option v-for="group in data.groups" :key="group" :value="group">{{ group }}</option>
          </select>
        </label>
        <button class="admin-button" type="submit">搜索</button>
      </form>
      <p>共 {{ data.total }} 个条目</p>
      <table class="admin-table table-fixed">
        <thead><tr><th class="w-[38%]" scope="col">条目</th><th scope="col">简体中文</th></tr></thead>
        <tbody>
          <tr v-for="item in data.items" :key="item.id">
            <td>
              <small class="block">{{ item.group }}</small>
              <a :href="entryHref(item.id)">{{ item.id }}</a>
            </td>
            <td>{{ item.text }}</td>
          </tr>
        </tbody>
      </table>
      <Pagination :prev="data.prev" :next="data.next" />
      <details v-if="data.edit" class="admin-panel">
        <summary class="cursor-pointer font-medium">添加语言</summary>
        <form class="admin-filters mt-4" method="post" action="/admin/languages" @submit.prevent="addLanguage">
          <label>语言代码<input name="code" placeholder="fr" maxlength="35" required></label>
          <label>游戏内语言名称<input name="label" placeholder="Français" maxlength="64" required></label>
          <button class="admin-button" type="submit" :disabled="pending">添加语言</button>
        </form>
        <p v-if="actionError" class="admin-alert mt-3" role="alert">{{ actionError }}</p>
        <p class="mt-3 text-muted">未填写译文的条目沿用简体中文。</p>
      </details>
    </template>
  </div>
</template>
