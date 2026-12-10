<script setup>
import { openDeleteScript, openScriptModal, openVersions } from '../actions.js';
import { state } from '../store.js';
import { timeAgo } from '../lib/ui.js';
</script>

<template>
  <div class="view-head">
    <div>
      <h1>共享脚本</h1>
      <p>启用后注入所有脚本接口，通过 <code>ctx.libs.名称.函数()</code> 复用。</p>
    </div>
    <el-button type="primary" @click="openScriptModal(null)">新建共享脚本</el-button>
  </div>

  <div v-if="state.config.pluginErrors?.length" class="notice notice-warn">
    <div>
      <strong>插件加载异常</strong>
      <p>{{ state.config.pluginErrors.map((item) => `${item.file}: ${item.message}`).join('；') }}</p>
    </div>
  </div>

  <div v-if="state.scripts.length" class="endpoint-list script-list">
    <div class="endpoint-list-head script-list-head" aria-hidden="true">
      <span>脚本</span><span>最近更新</span><span>操作</span>
    </div>
    <div v-for="library in state.scripts" :key="library.name" class="endpoint-row script-row">
      <button type="button" class="endpoint-main" @click="openScriptModal(library)">
        <span class="method-badge" :class="library.enabled ? 'method-get' : 'method-off'">{{ library.enabled ? 'ON' : 'OFF' }}</span>
        <span class="endpoint-copy">
          <span class="endpoint-name">{{ library.name }}</span>
          <code class="endpoint-path">{{ library.description || '共享脚本' }}</code>
        </span>
      </button>
      <div class="endpoint-meta"><span>{{ timeAgo(library.updatedAt) }}</span></div>
      <div class="endpoint-actions">
        <el-button size="small" text @click="openVersions('script', library.name)">版本</el-button>
        <el-button size="small" text @click="openScriptModal(library)">编辑</el-button>
        <el-button size="small" text type="danger" @click="openDeleteScript(library)">删除</el-button>
      </div>
    </div>
  </div>

  <div v-else class="empty-state">
    <h2>把重复逻辑抽成共享脚本</h2>
    <p>共享脚本必须返回一个对象；对象里的函数可以在任意脚本接口中复用。</p>
    <el-button type="primary" @click="openScriptModal(null)">创建第一个共享脚本</el-button>
  </div>
</template>
