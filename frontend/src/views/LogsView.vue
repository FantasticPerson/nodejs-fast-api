<script setup>
import { computed, ref } from 'vue';
import { openClearLogs } from '../actions.js';
import { state } from '../store.js';
import { formatDate, formatNumber, methodClass } from '../lib/ui.js';
import { notify, refreshData } from '../workspace.js';

const statusFilter = ref('all');
const keyword = ref('');

const errorCount = computed(() => state.logs.filter((log) => Number(log.status) >= 400).length);
const okCount = computed(() => state.logs.length - errorCount.value);
const filteredLogs = computed(() => {
  const needle = keyword.value.trim().toLowerCase();
  return state.logs.filter((log) => {
    const isError = Number(log.status) >= 400;
    if (statusFilter.value === 'ok' && isError) return false;
    if (statusFilter.value === 'error' && !isError) return false;
    if (!needle) return true;
    const hay = `${log.method || ''} ${log.path || ''} ${log.status || ''} ${log.sourceIp || ''} ${log.error || ''}`.toLowerCase();
    return hay.includes(needle);
  });
});

async function refresh() {
  try {
    await refreshData();
    notify('已刷新', 'success');
  } catch (error) {
    notify(error.message || '刷新失败', 'error');
  }
}
</script>

<template>
  <div class="view-head">
    <div>
      <h1>调用日志</h1>
      <p>日志保存在内存中，最多 200 条；不会记录请求体和任何密钥。</p>
    </div>
    <div class="head-actions">
      <el-button @click="openClearLogs">清空日志</el-button>
      <el-button type="primary" @click="refresh">刷新</el-button>
    </div>
  </div>

  <template v-if="state.logs.length">
    <div class="list-toolbar log-toolbar">
      <div class="log-filter-group" role="group" aria-label="按状态筛选">
        <button type="button" class="filter-pill" :class="{ active: statusFilter === 'all' }" @click="statusFilter = 'all'">
          全部 <span>{{ formatNumber(state.logs.length) }}</span>
        </button>
        <button type="button" class="filter-pill" :class="{ active: statusFilter === 'ok' }" @click="statusFilter = 'ok'">
          成功 <span>{{ formatNumber(okCount) }}</span>
        </button>
        <button type="button" class="filter-pill" :class="{ active: statusFilter === 'error' }" @click="statusFilter = 'error'">
          失败 <span>{{ formatNumber(errorCount) }}</span>
        </button>
      </div>
      <el-input v-model="keyword" class="search-box" placeholder="搜索路径、状态码或错误" clearable>
        <template #prefix>
          <svg class="search-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6" />
            <path d="m16 16 4 4" />
          </svg>
        </template>
      </el-input>
    </div>

    <div v-if="filteredLogs.length" class="log-table">
      <div class="log-head">
        <span>时间</span><span>接口</span><span>状态</span><span>耗时</span><span>来源</span><span>错误</span>
      </div>
      <div v-for="(log, index) in filteredLogs" :key="index" class="log-row">
        <span class="log-time">{{ formatDate(log.timestamp) }}</span>
        <span class="log-endpoint">
          <span class="method-badge mini" :class="methodClass(log.method)">{{ log.method }}</span>
          <code :title="log.path">{{ log.path }}</code>
        </span>
        <span><span class="status-code" :class="Number(log.status) >= 400 ? 'bad' : 'good'">{{ log.status }}</span></span>
        <span>{{ log.durationMs }} ms</span>
        <span class="muted">{{ log.sourceIp || '—' }}</span>
        <span class="log-error" :title="log.error || ''">{{ log.error || '—' }}</span>
      </div>
    </div>

    <div v-else class="api-search-empty">
      <strong>没有匹配的调用日志</strong>
      <p>换个关键词，或切换状态筛选条件。</p>
    </div>
  </template>

  <div v-else class="empty-state small">
    <h2>还没有调用记录</h2>
    <p>运行任意接口后，这里会出现方法、状态、耗时和错误信息。</p>
  </div>
</template>
