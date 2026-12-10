<script setup>
import { computed, ref } from 'vue';
import { copyEndpointCurl, copyOpenApiUrl } from '../actions.js';
import { state } from '../store.js';
import { buildCurl, formatNumber, methodClass } from '../lib/ui.js';

const keyword = ref('');
const enabled = computed(() => state.endpoints.filter((item) => item.enabled));
const filtered = computed(() => {
  const needle = keyword.value.trim().toLowerCase();
  if (!needle) return enabled.value;
  return enabled.value.filter((endpoint) => {
    const hay = `${endpoint.name || ''} ${endpoint.method || ''} ${endpoint.path || ''} ${endpoint.description || ''} ${endpoint.group || ''}`.toLowerCase();
    return hay.includes(needle);
  });
});
const specUrl = computed(() => `${location.origin}/magic/api/openapi.json`);

function fullPath(endpoint) {
  return `${state.config.openapiPath}${endpoint.path === '/' ? '/' : endpoint.path}`;
}

function curl(endpoint) {
  return buildCurl(endpoint, state.config.openapiPath);
}
</script>

<template>
  <div class="view-head">
    <div>
      <h1>接口文档</h1>
      <p>由已启用接口自动生成，可直接接入 OpenAPI 文档工具。</p>
    </div>
    <div class="head-actions">
      <el-button @click="copyOpenApiUrl">复制 OpenAPI 地址</el-button>
    </div>
  </div>

  <div class="doc-hero">
    <div>
      <span class="spec-badge">OpenAPI 3.0</span>
      <h2>{{ specUrl }}</h2>
      <p>{{ state.config.openapiTokenRequired ? '访问文档需管理令牌，运行接口需 x-api-token。' : '运行接口未配置额外 token。' }}</p>
    </div>
    <span class="doc-count">{{ formatNumber(enabled.length) }} <small>个已启用接口</small></span>
  </div>

  <template v-if="enabled.length">
    <div class="list-toolbar doc-toolbar">
      <span class="muted">
        共 {{ formatNumber(enabled.length) }} 个已启用接口
        <template v-if="keyword.trim()"> · {{ formatNumber(filtered.length) }} 个匹配</template>
      </span>
      <el-input v-model="keyword" class="search-box" placeholder="搜索接口名称、路径或描述" clearable>
        <template #prefix>
          <svg class="search-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6" />
            <path d="m16 16 4 4" />
          </svg>
        </template>
      </el-input>
    </div>

    <div v-if="filtered.length" class="doc-list">
      <article v-for="endpoint in filtered" :key="endpoint.id" class="doc-card">
      <div class="doc-card-head">
        <span class="method-badge" :class="methodClass(endpoint.method)">{{ endpoint.method }}</span>
        <div>
          <h2>{{ endpoint.name }}</h2>
          <code>{{ fullPath(endpoint) }}</code>
        </div>
        <el-button size="small" @click="copyEndpointCurl(endpoint)">复制 cURL</el-button>
      </div>
      <p v-if="endpoint.description" class="doc-description">{{ endpoint.description }}</p>
      <div class="doc-detail-grid">
        <div>
          <span class="section-label">参数</span>
          <div v-if="(endpoint.params || []).length" class="doc-params">
            <div v-for="param in endpoint.params" :key="`${param.in}-${param.name}`">
              <span class="param-location">{{ param.in }}</span>
              <code>{{ param.name }}</code>
              <span>{{ param.type }}{{ param.required ? ' · 必填' : '' }}</span>
            </div>
          </div>
          <p v-else class="muted">无显式参数</p>
          <p v-if="endpoint.pagination?.enabled" class="doc-paging">
            分页参数：<code>page</code>、<code>pageSize</code>（最大 {{ endpoint.pagination.maxPageSize }}）
          </p>
        </div>
        <div><span class="section-label">调用示例</span><pre class="doc-curl">{{ curl(endpoint) }}</pre></div>
      </div>
      </article>
    </div>

    <div v-else class="api-search-empty">
      <strong>没有匹配的接口文档</strong>
      <p>换个关键词重新搜索。</p>
    </div>
  </template>

  <div v-else class="empty-state small">
    <h2>还没有启用中的接口</h2>
    <p>创建并启用接口后，文档会自动出现在这里。</p>
  </div>
</template>
