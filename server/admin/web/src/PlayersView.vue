<script setup lang="ts">
import type { Players } from './api';
import LoadStatus from './LoadStatus.vue';
import Pagination from './Pagination.vue';
import { usePage } from './requests';

const props = defineProps<{ query: URLSearchParams }>();
const { data, loading, loadError, load } = usePage<Players>('players', props.query);
</script>

<template>
  <div class="space-y-5">
    <h1 id="players-heading">玩家记录</h1>
    <p class="text-muted">按浏览器汇总成功进入游戏的次数。清除站点数据或更换浏览器会生成新记录。时间为 UTC。</p>
    <LoadStatus :loading="loading" :error="loadError" @retry="load" />
    <template v-if="data">
      <div class="max-w-full overflow-x-auto" role="region" aria-labelledby="players-heading" tabindex="0">
        <table class="admin-table whitespace-nowrap">
          <thead>
            <tr>
              <th scope="col">匿名标识</th>
              <th scope="col">首次进入</th>
              <th scope="col">最近进入</th>
              <th scope="col">最近语言</th>
              <th scope="col">新游戏</th>
              <th scope="col">继续游戏</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="player in data.players" :key="player.id" class="tabular-nums">
              <td>{{ player.id }}</td><td>{{ player.first }}</td><td>{{ player.last }}</td>
              <td>{{ player.locale }}</td><td>{{ player.new }}</td><td>{{ player.continues }}</td>
            </tr>
            <tr v-if="data.players.length === 0"><td colspan="6">尚无进入记录</td></tr>
          </tbody>
        </table>
      </div>
      <Pagination :prev="data.prev" :next="data.next" />
    </template>
  </div>
</template>
