<script setup>
import { computed } from 'vue';
import { copyEndpointCurl, editEndpoint, newEndpoint, toggleEndpoint } from '../actions.js';
import { collectEndpointGroups, endpointGroupName, endpointSearchText, state } from '../store.js';
import { datasourceName, formatNumber, methodClass, timeAgo } from '../lib/ui.js';
import { setView } from '../workspace.js';

const DEFAULT_GROUP_FILTER = '__default_group__';
const groups = computed(() => collectEndpointGroups(state.endpoints));
const selectedGroup = computed(
  () => groups.value.find((group) => group.name === (state.apiGroup || '')) || groups.value[0]
);
const selectedGroupFilter = computed(() => selectedGroup.value?.name || DEFAULT_GROUP_FILTER);
const groupLabel = computed(() => selectedGroup.value?.name || '默认分组');
const groupEndpoints = computed(() =>
  state.endpoints.filter((endpoint) => endpointGroupName(endpoint) === selectedGroup.value?.name)
);
const search = computed(() => String(state.apiSearch || '').trim().toLowerCase());
const visibleEndpoints = computed(() =>
  groupEndpoints.value.filter((endpoint) => !search.value || endpointSearchText(endpoint).includes(search.value))
);
const activeCount = computed(() => state.endpoints.filter((item) => item.enabled).length);
const callCount = computed(() =>
  state.endpoints.reduce((sum, item) => sum + Number(item.callCount || 0), 0)
);

function selectGroup(name) {
  state.apiGroup = name === DEFAULT_GROUP_FILTER ? '' : name;
}
</script>

<template>
  <div class="view-head">
    <div>
      <h1>接口管理</h1>
      <p>按分组维护 SQL / JavaScript 接口，保存后立即发布为 HTTP API。</p>
    </div>
    <div class="head-actions">
      <el-button type="primary" @click="newEndpoint">新建接口</el-button>
    </div>
  </div>

  <div v-if="!state.datasources.length" class="notice notice-accent">
    <div>
      <strong>先从数据源开始</strong>
      <p>添加 MySQL 或 Oracle 连接后，可以浏览表结构并一键生成完整 CRUD 接口。</p>
    </div>
    <el-button @click="setView('datasources')">添加数据源</el-button>
  </div>

  <div class="metric-grid">
    <div class="metric-card accent">
      <span class="metric-icon">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
      </span>
      <div class="metric-copy">
        <span class="metric-label">接口总数</span>
        <strong>{{ formatNumber(state.endpoints.length) }}</strong>
        <small>{{ activeCount }} 个正在启用</small>
      </div>
    </div>
    <div class="metric-card">
      <span class="metric-icon teal">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <ellipse cx="12" cy="6" rx="7" ry="3" />
          <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
        </svg>
      </span>
      <div class="metric-copy">
        <span class="metric-label">数据源</span>
        <strong>{{ formatNumber(state.datasources.length) }}</strong>
        <small>MySQL / Oracle</small>
      </div>
    </div>
    <div class="metric-card">
      <span class="metric-icon gold">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4l3-7 4 14 3-7h4" /></svg>
      </span>
      <div class="metric-copy">
        <span class="metric-label">累计调用</span>
        <strong>{{ formatNumber(callCount) }}</strong>
        <small>所有接口的历史请求</small>
      </div>
    </div>
  </div>

  <section class="api-list" :aria-label="`${groupLabel}接口列表`">
    <div class="list-toolbar">
      <div>
        <h2>接口列表</h2>
        <span class="muted">
          {{ groupLabel }} · {{ formatNumber(groupEndpoints.length) }} 个接口
          <template v-if="search"> · {{ formatNumber(visibleEndpoints.length) }} 个匹配</template>
        </span>
      </div>
      <div class="list-filters">
        <span class="filter-label">分组</span>
        <el-select
          :model-value="selectedGroupFilter"
          class="group-select"
          aria-label="选择接口分组"
          @change="selectGroup"
        >
          <el-option
            v-for="group in groups"
            :key="group.name || 'default'"
            :value="group.name || DEFAULT_GROUP_FILTER"
            :label="`${group.name || '默认分组'} · ${formatNumber(group.count)}`"
          />
        </el-select>
        <el-input
          v-model="state.apiSearch"
          class="search-box"
          placeholder="搜索当前分组"
          clearable
        >
          <template #prefix>
            <svg class="search-glyph" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6" />
              <path d="m16 16 4 4" />
            </svg>
          </template>
        </el-input>
      </div>
    </div>

    <div v-if="!state.endpoints.length" class="empty-state">
      <h2>第一个接口只差一段 SQL</h2>
      <p>新建接口后，可以立即在页面里测试、预览渲染后的 SQL，并复制调用示例。</p>
      <el-button type="primary" @click="newEndpoint">创建第一个接口</el-button>
    </div>

    <div v-else-if="!groupEndpoints.length" class="group-empty">
      <h2>{{ groupLabel }}还没有接口</h2>
      <p v-if="selectedGroup?.name">新建接口时把分组填成「{{ groupLabel }}」，接口就会归入这里。</p>
      <p v-else>新建接口时分组留空，就会归入默认分组。</p>
      <el-button type="primary" @click="newEndpoint">新建接口</el-button>
    </div>

    <div v-else class="endpoint-list">
      <div class="endpoint-list-head" aria-hidden="true">
        <span>接口</span><span>数据源</span><span>调用</span><span>操作</span>
      </div>
      <div v-for="endpoint in visibleEndpoints" :key="endpoint.id" class="endpoint-row">
        <button type="button" class="endpoint-main" @click="editEndpoint(endpoint)">
          <span class="method-badge" :class="methodClass(endpoint.method)">{{ endpoint.method }}</span>
          <span class="endpoint-copy">
            <span class="endpoint-name">{{ endpoint.name }}</span>
            <code class="endpoint-path">{{ state.config.openapiPath }}{{ endpoint.path === '/' ? '/' : endpoint.path }}</code>
          </span>
        </button>
        <div class="endpoint-meta">
          <span>{{ datasourceName(endpoint.datasourceId, state.datasources) }}</span>
        </div>
        <div class="endpoint-meta endpoint-calls">
          <span>{{ formatNumber(endpoint.callCount) }} <small>{{ timeAgo(endpoint.lastCalledAt) }}</small></span>
        </div>
        <div class="endpoint-actions">
          <el-switch
            :model-value="endpoint.enabled"
            size="small"
            :aria-label="endpoint.enabled ? '停用' : '启用'"
            @change="toggleEndpoint(endpoint)"
          />
          <el-button text size="small" @click="copyEndpointCurl(endpoint)">cURL</el-button>
          <el-button text size="small" @click="editEndpoint(endpoint)">编辑</el-button>
        </div>
      </div>
    </div>

    <div v-if="state.endpoints.length && groupEndpoints.length && !visibleEndpoints.length" class="api-search-empty">
      <strong>当前分组没有匹配的接口</strong>
      <p>换个关键词，或切换到其他分组继续查找。</p>
    </div>
  </section>
</template>
