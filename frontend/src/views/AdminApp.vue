<script setup>
import { computed, onMounted, watch } from 'vue';
import ApisView from './ApisView.vue';
import DatasourcesView from './DatasourcesView.vue';
import DocsView from './DocsView.vue';
import EditorView from './EditorView.vue';
import LogsView from './LogsView.vue';
import ScriptsView from './ScriptsView.vue';
import AppModal from '../components/AppModal.vue';
import { openTokenModal } from '../actions.js';
import { state } from '../store.js';
import { boot, closeModal, notify, refreshData, setView, toggleTheme } from '../workspace.js';

const activeView = computed(() => (state.view === 'editor' ? 'apis' : state.view));
const nav = [
  ['apis', '接口', ['M4 6h16', 'M4 12h16', 'M4 18h10']],
  ['scripts', '共享脚本', ['M4 5h16v14H4z', 'M8 9l3 3-3 3', 'M13 15h4']],
  [
    'datasources',
    '数据源',
    [
      'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z',
      'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
      'M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'
    ]
  ],
  ['logs', '调用日志', ['M4 5h16v14H4z', 'M8 9h8', 'M8 13h8', 'M8 17h5']],
  ['docs', '接口文档', ['M6 3h9l4 4v14H6z', 'M15 3v4h4', 'M9 12h6', 'M9 16h6']]
];
const manualIcon = ['M4 5.5A3 3 0 0 1 7 3h13v17H7a3 3 0 0 0-3 3V5.5z', 'M4 5.5v15', 'M20 20H7a3 3 0 0 1 0-6h13'];
const pageLabel = computed(() => {
  if (state.view === 'editor') return '接口编辑';
  return nav.find(([view]) => view === state.view)?.[1] || '接口';
});
const navCounts = computed(() => ({
  apis: state.endpoints.length,
  scripts: state.scripts.length,
  datasources: state.datasources.length
}));

async function refresh() {
  try {
    await refreshData();
    notify('已刷新', 'success');
  } catch (error) {
    notify(error.message || '刷新失败', 'error');
  }
}

onMounted(() => {
  boot();
});

watch(
  () => state.view,
  () => window.scrollTo(0, 0)
);
</script>

<template>
  <div class="shell">
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-mark"><i></i><i></i><i></i></span>
        <span class="brand-copy"><strong>Node Magic</strong><small>API Studio</small></span>
      </div>
      <span class="nav-caption">工作区</span>
      <nav class="side-nav">
        <button
          v-for="[view, label, icon] in nav"
          :key="view"
          type="button"
          class="nav-item"
          :class="{ active: activeView === view }"
          @click="setView(view)"
        >
          <span class="nav-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-for="path in icon" :key="path" :d="path" />
            </svg>
          </span>
          <span class="nav-label">{{ label }}</span>
          <span v-if="navCounts[view] > 0" class="nav-badge">{{ navCounts[view] }}</span>
        </button>
        <a class="nav-item nav-link" href="/manual" target="_blank" rel="noopener">
          <span class="nav-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-for="path in manualIcon" :key="path" :d="path" />
            </svg>
          </span>
          <span class="nav-label">操作手册</span>
        </a>
      </nav>
      <div class="sidebar-foot">
        <div class="driver-tile">
          <span class="driver-tile-title">数据库驱动</span>
          <div class="driver-row">
            <span class="driver-name"><i class="dot" :class="state.config.drivers?.mysql ? 'ok' : 'off'"></i>MySQL</span>
            <span class="driver-state" :class="state.config.drivers?.mysql ? 'on' : ''">{{ state.config.drivers?.mysql ? '已就绪' : '未安装' }}</span>
          </div>
          <div class="driver-row">
            <span class="driver-name"><i class="dot" :class="state.config.drivers?.oracle ? 'ok' : 'off'"></i>Oracle</span>
            <span class="driver-state" :class="state.config.drivers?.oracle ? 'on' : ''">{{ state.config.drivers?.oracle ? '已就绪' : '未安装' }}</span>
          </div>
        </div>
        <span class="version">v{{ state.config.version || '1.0.0' }}</span>
      </div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div class="topbar-left">
          <span class="topbar-status"><span class="live-dot"></span>服务在线</span>
          <span class="topbar-divider"></span>
          <span class="topbar-page">{{ pageLabel }}</span>
        </div>
        <div class="topbar-actions">
          <el-button text @click="refresh">
            <svg class="topbar-btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <path d="M21 3v6h-6" />
            </svg>
            <span>刷新</span>
          </el-button>
          <el-button text @click="openTokenModal">
            <svg class="topbar-btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="8" cy="15" r="4" />
              <path d="m11.2 12.2 7.8-7.8M16 7l2 2M18.5 4.5l2 2" />
            </svg>
            <span>访问令牌</span>
          </el-button>
          <el-button text :title="state.theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'" @click="toggleTheme">
            <svg v-if="state.theme === 'dark'" class="topbar-btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
            </svg>
            <svg v-else class="topbar-btn-icon moon-glyph" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
            </svg>
            <span>{{ state.theme === 'dark' ? '浅色' : '深色' }}</span>
          </el-button>
        </div>
      </header>

      <section class="content">
        <div v-if="state.loading" class="loading-view">
          <div class="skeleton skeleton-title"></div>
          <div class="skeleton-grid">
            <div class="skeleton skeleton-card"></div>
            <div class="skeleton skeleton-card"></div>
            <div class="skeleton skeleton-card"></div>
          </div>
        </div>

        <div v-else-if="state.authError" class="state-panel">
          <h1>管理界面需要访问令牌</h1>
          <p>{{ state.authError }}</p>
          <div class="state-actions">
            <el-button type="primary" @click="openTokenModal">设置访问令牌</el-button>
            <el-button @click="boot">重新连接</el-button>
          </div>
        </div>

        <div v-else-if="state.error" class="state-panel">
          <h1>服务暂时不可用</h1>
          <p>{{ state.error }}</p>
          <el-button type="primary" @click="boot">重试</el-button>
        </div>

        <EditorView v-else-if="state.view === 'editor'" />
        <DatasourcesView v-else-if="state.view === 'datasources'" />
        <ScriptsView v-else-if="state.view === 'scripts'" />
        <LogsView v-else-if="state.view === 'logs'" />
        <DocsView v-else-if="state.view === 'docs'" />
        <ApisView v-else />
      </section>
    </main>

    <AppModal v-if="state.modal" :modal="state.modal" @close="closeModal" />
  </div>
</template>
