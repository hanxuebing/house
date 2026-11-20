<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, provide, shallowRef } from 'vue';
import AdminSidebar from './AdminSidebar.vue';
import CatalogView from './CatalogView.vue';
import EntryView from './EntryView.vue';
import LoginView from './LoginView.vue';
import PlayersView from './PlayersView.vue';
import UsersView from './UsersView.vue';
import { navigationKey, pages, type Page } from './navigation';

const location = shallowRef(new URL(window.location.href));
const page = computed(() => (Object.keys(pages) as Page[]).find(key => pages[key] === location.value.pathname));
const views = { catalog: CatalogView, entry: EntryView, players: PlayersView, users: UsersView };
const activeView = computed(() => page.value && page.value !== 'login' ? views[page.value] : undefined);
const content = shallowRef<HTMLElement>();

function updateLocation() {
  location.value = new URL(window.location.href);
  window.scrollTo(0, 0);
  void nextTick(() => content.value?.focus({ preventScroll: true }));
}

function navigate(href: string, replace = false) {
  const current = location.value.pathname + location.value.search;
  if (href === current) return;
  if (replace) window.history.replaceState(null, '', href);
  else window.history.pushState(null, '', href);
  updateLocation();
}

function followLink(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || link.target || link.hasAttribute('download') || link.origin !== location.value.origin ||
      !(Object.values(pages) as string[]).includes(link.pathname)) return;
  event.preventDefault();
  navigate(link.pathname + link.search);
}

provide(navigationKey, navigate);
onMounted(() => window.addEventListener('popstate', updateLocation));
onUnmounted(() => window.removeEventListener('popstate', updateLocation));
</script>

<template>
  <LoginView v-if="page === 'login'" />

  <div v-else class="grid min-h-screen grid-rows-[auto_1fr] min-[46rem]:grid-cols-[15rem_minmax(0,1fr)] min-[46rem]:grid-rows-1" @click="followLink">
    <AdminSidebar :page="page" />
    <main id="admin-content" ref="content" tabindex="-1"
      class="mx-auto w-full min-w-0 max-w-[81rem] px-4 py-6 focus:outline-none sm:px-8 min-[60rem]:px-12 min-[60rem]:py-10">
      <component :is="activeView" v-if="activeView" :key="location.pathname + location.search" :query="location.searchParams" />
      <h1 v-else>找不到请求的内容。</h1>
    </main>
  </div>
</template>
