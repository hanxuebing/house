<script setup lang="ts">
import { formValues, post } from './api';
import { pages, useNavigate } from './navigation';
import { useAction } from './requests';

const navigate = useNavigate();
const { pending, actionError, run } = useAction(false);

function login(event: SubmitEvent) {
  const data = formValues(event);
  void run(() => post('login', data), () => navigate(pages.catalog, true));
}
</script>

<template>
  <main class="admin-panel mx-auto mt-[12vh] w-[calc(100%_-_2rem)] max-w-[26rem] space-y-5 p-6">
    <h1>17 区管理登录</h1>
    <form class="grid gap-4" method="post" action="/admin/login" @submit.prevent="login">
      <label>用户名<input name="name" autocomplete="username" required autofocus></label>
      <label>密码<input name="password" type="password" autocomplete="current-password" required></label>
      <p v-if="actionError" class="admin-alert" role="alert">{{ actionError }}</p>
      <button class="admin-button" type="submit" :disabled="pending">登录</button>
    </form>
  </main>
</template>
