<script setup lang="ts">
import { formValues, post, type Users } from './api';
import LoadStatus from './LoadStatus.vue';
import { useAction, usePage } from './requests';

const props = defineProps<{ query: URLSearchParams }>();
const { data, loading, loadError, load } = usePage<Users>('users', props.query);
const { pending, actionError, run } = useAction();

function addUser(event: SubmitEvent) {
  const form = event.currentTarget as HTMLFormElement;
  const values = formValues(event);
  void run(() => post('users', values), async () => {
    form.reset();
    await load();
  });
}

function setStatus(event: SubmitEvent) {
  const values = formValues(event);
  void run(() => post('users/status', values), load);
}
</script>

<template>
  <div class="space-y-5">
    <h1>用户管理</h1>
    <LoadStatus :loading="loading" :error="loadError" @retry="load" />
    <p v-if="actionError" class="admin-alert" role="alert">{{ actionError }}</p>
    <template v-if="data">
      <table class="admin-table">
        <thead>
          <tr>
            <th scope="col">用户名</th><th scope="col">权限</th><th scope="col">状态</th>
            <th v-if="data.edit" scope="col">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in data.users" :key="user.id">
            <td>{{ user.name }}</td><td>{{ user.role === 'admin' ? '高级管理员' : '只读用户' }}</td>
            <td>{{ user.enabled ? '启用' : '停用' }}</td>
            <td v-if="data.edit">
              <form v-if="user.role === 'viewer'" method="post" action="/admin/users/status" @submit.prevent="setStatus">
                <input type="hidden" name="id" :value="user.id">
                <input type="hidden" name="enabled" :value="user.enabled ? '0' : '1'">
                <button class="admin-button admin-button-secondary whitespace-nowrap" type="submit" :disabled="pending || loading">
                  {{ user.enabled ? '停用' : '启用' }}
                </button>
              </form>
              <template v-else>受保护</template>
            </td>
          </tr>
        </tbody>
      </table>
      <section v-if="data.edit" class="admin-panel space-y-4">
        <h2>添加只读用户</h2>
        <form class="admin-filters" method="post" action="/admin/users" @submit.prevent="addUser">
          <label>用户名<input name="name" required maxlength="48" autocomplete="off"></label>
          <label>密码（12–72 字节）<input type="password" name="password" autocomplete="new-password" required></label>
          <button class="admin-button" type="submit" :disabled="pending || loading">创建用户</button>
        </form>
      </section>
    </template>
  </div>
</template>
