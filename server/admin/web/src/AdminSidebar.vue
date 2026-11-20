<script setup lang="ts">
import { post } from './api';
import { pages, sections, useNavigate, type Page } from './navigation';
import { useAction } from './requests';

defineProps<{ page?: Page }>();
const navigate = useNavigate();
const { pending, actionError, run } = useAction();
</script>

<template>
  <aside class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 bg-sidebar p-4 text-[#f1f7f2]
    min-[46rem]:sticky min-[46rem]:top-0 min-[46rem]:flex min-[46rem]:h-dvh min-[46rem]:flex-col
    min-[46rem]:items-stretch min-[46rem]:gap-5 min-[46rem]:overflow-y-auto min-[46rem]:pt-7">
    <strong class="col-span-full min-[46rem]:border-b min-[46rem]:border-sidebar-border min-[46rem]:px-3 min-[46rem]:pb-5">
      17 区 · 游戏管理
    </strong>
    <nav aria-label="主导航">
      <ul class="grid grid-cols-3 gap-1 min-[46rem]:grid-cols-1 min-[46rem]:gap-1.5">
        <li v-for="section in sections" :key="section.page">
          <a :href="pages[section.page]"
            :aria-current="page === section.page ? 'page' : page === 'entry' && section.page === 'catalog' ? 'location' : undefined"
            class="block rounded-md border-b-[3px] border-transparent px-1 py-2.5 text-center text-sm wrap-anywhere
              text-[#cbdad1] no-underline hover:bg-sidebar-hover hover:text-white focus-visible:outline-sidebar-accent
              aria-[current]:border-sidebar-accent aria-[current]:bg-sidebar-active aria-[current]:font-bold aria-[current]:text-white
              min-[46rem]:border-b-0 min-[46rem]:border-s-[3px] min-[46rem]:px-3 min-[46rem]:text-left min-[46rem]:text-base">
            {{ section.label }}
          </a>
        </li>
      </ul>
    </nav>
    <form class="min-[46rem]:mt-auto min-[46rem]:border-t min-[46rem]:border-sidebar-border min-[46rem]:pt-4"
      method="post" action="/admin/logout" @submit.prevent="run(() => post('logout'), () => navigate(pages.login, true))">
      <button type="submit" :disabled="pending" class="cursor-pointer rounded-md border border-[#748d80] px-2 py-1.5
        text-sm hover:bg-sidebar-hover focus-visible:outline-sidebar-accent disabled:opacity-60 min-[46rem]:px-3 min-[46rem]:text-base">退出</button>
    </form>
    <p v-if="actionError" class="admin-alert col-span-full" role="alert">{{ actionError }}</p>
  </aside>
</template>
