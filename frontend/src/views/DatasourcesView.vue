<script setup>
import { computed } from 'vue';
import {
  openDatasourceModal,
  openDeleteDatasource,
  openTableBrowser,
  testDatasource
} from '../actions.js';
import { state } from '../store.js';
import { formatDate, formatNumber } from '../lib/ui.js';

const missingDrivers = computed(() => {
  const missing = [];
  if (!state.config.drivers?.mysql) missing.push('mysql2');
  if (!state.config.drivers?.oracle) missing.push('oracledb');
  return missing;
});

function target(datasource) {
  if (datasource.type === 'oracle') {
    const separator = datasource.connectionType === 'sid' ? ':' : '/';
    return datasource.connectString || `${datasource.host}:${datasource.port}${separator}${datasource.serviceName}`;
  }
  return `${datasource.host}:${datasource.port}/${datasource.database}`;
}
</script>

<template>
  <div class="view-head">
    <div>
      <h1>数据源管理</h1>
      <p>连接 MySQL 或 Oracle，浏览表结构并复用给多个接口。</p>
    </div>
    <div class="head-actions">
      <el-button type="primary" @click="openDatasourceModal(null)">添加数据源</el-button>
    </div>
  </div>

  <div v-if="missingDrivers.length" class="notice notice-warn">
    <div>
      <strong>数据库驱动未安装</strong>
      <p>管理页可以正常使用，但连接数据库前需安装：<code v-for="driver in missingDrivers" :key="driver">npm install {{ driver }}</code></p>
    </div>
  </div>

  <div v-if="state.datasources.length" class="datasource-grid">
    <article v-for="datasource in state.datasources" :key="datasource.id" class="datasource-card">
      <div class="ds-card-head">
        <div class="ds-identity">
          <span class="ds-glyph" :class="datasource.type">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <ellipse cx="12" cy="6" rx="7" ry="3" />
              <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
            </svg>
          </span>
          <div class="ds-title">
            <h2>{{ datasource.name }}</h2>
            <code class="ds-target">{{ target(datasource) }}</code>
          </div>
        </div>
        <span class="endpoint-count">{{ formatNumber(datasource.endpointCount) }} 个接口</span>
      </div>
      <div class="ds-type-row">
        <span class="db-type" :class="datasource.type"><i></i>{{ datasource.type.toUpperCase() }}</span>
        <span v-if="datasource.readOnly" class="readonly-badge">只读</span>
      </div>
      <div class="ds-meta-grid">
        <div><span>用户</span><strong>{{ datasource.username }}</strong></div>
        <div><span>{{ datasource.type === 'oracle' ? 'Schema' : '数据库' }}</span><strong>{{ datasource.type === 'oracle' ? datasource.schema || '默认' : datasource.database }}</strong></div>
        <div><span>密码</span><strong>{{ datasource.hasPassword ? '已加密保存' : '未设置' }}</strong></div>
        <div><span>访问模式</span><strong>{{ datasource.readOnly ? '只读' : '读写' }}</strong></div>
        <div><span>更新</span><strong>{{ formatDate(datasource.updatedAt) }}</strong></div>
      </div>
      <div class="ds-actions">
        <el-button size="small" type="primary" plain @click="openTableBrowser(datasource)">浏览表</el-button>
        <el-button size="small" text @click="testDatasource(datasource)">测试连接</el-button>
        <el-button size="small" text @click="openDatasourceModal(datasource)">编辑</el-button>
        <el-button size="small" text type="danger" @click="openDeleteDatasource(datasource)">删除</el-button>
      </div>
    </article>
  </div>

  <div v-else class="empty-state">
    <h2>连接你的 MySQL 或 Oracle</h2>
    <p>一个数据源可以被多个接口复用。添加后就能浏览表并生成 CRUD。</p>
    <el-button type="primary" @click="openDatasourceModal(null)">添加第一个数据源</el-button>
  </div>
</template>
