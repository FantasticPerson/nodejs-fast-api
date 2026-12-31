<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';

const props = defineProps({
  mode: { type: String, required: true },
  endpoint: { type: Object, required: true },
  datasourceId: { type: String, default: '' },
  configured: { type: Boolean, default: false },
  model: { type: String, default: '' }
});
const emit = defineEmits(['apply', 'close']);

const prompt = ref('');
const tableNames = ref([]);
const tables = ref([]);
const tablesLoading = ref(false);
const tableError = ref('');
const loading = ref(false);
const error = ref('');
const result = ref('');

const isSql = computed(() => props.mode === 'sql');
const title = computed(() => (isSql.value ? 'AI 写 SQL' : 'AI 写脚本'));
const placeholder = computed(() => (
  isSql.value
    ? '例如：查询近 30 天订单，按状态汇总，支持可选状态筛选与分页'
    : '例如：查询订单后调用第三方接口补齐物流状态，再返回汇总结果'
));

onMounted(loadTables);
watch(
  () => props.datasourceId,
  () => loadTables()
);

async function loadTables() {
  tables.value = [];
  tableNames.value = [];
  tableError.value = '';
  if (!props.datasourceId) return;
  tablesLoading.value = true;
  try {
    const list = await api.listTables(props.datasourceId);
    tables.value = Array.isArray(list) ? list : [];
  } catch (loadError) {
    tableError.value = loadError?.message || '读取数据表失败';
  } finally {
    tablesLoading.value = false;
  }
}

async function generate() {
  if (loading.value) return;
  const instruction = prompt.value.trim();
  if (!instruction) {
    error.value = '请先输入想生成的 SQL 或脚本需求';
    return;
  }
  loading.value = true;
  error.value = '';
  result.value = '';
  try {
    const currentCode = props.mode === 'script'
      ? props.endpoint.scriptCode || ''
      : props.endpoint.sql || '';
    const response = await api.generateAi({
      mode: props.mode,
      instruction,
      currentCode,
      datasourceId: props.datasourceId,
      tableNames: tableNames.value,
      endpoint: {
        name: props.endpoint.name || '',
        method: props.endpoint.method || 'GET',
        path: props.endpoint.path || '',
        description: props.endpoint.description || '',
        params: props.endpoint.params || [],
        pagination: props.endpoint.pagination || {},
        allowRawSql: Boolean(props.endpoint.allowRawSql),
        allowHttp: Boolean(props.endpoint.allowHttp)
      }
    });
    result.value = response?.code || '';
  } catch (generateError) {
    error.value = generateError?.message || 'AI 生成失败';
  } finally {
    loading.value = false;
  }
}

function applyResult() {
  const code = result.value.trim();
  if (!code) return;
  emit('apply', code);
}

function onPromptKeydown(event) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    generate();
  }
}
</script>

<template>
  <div class="ai-panel">
    <div class="ai-panel-head">
      <div class="ai-panel-title">
        <strong>{{ title }}</strong>
        <span class="ai-model">{{ configured ? model : '未配置' }}</span>
      </div>
      <el-button size="small" text @click="$emit('close')">收起</el-button>
    </div>

    <el-alert
      v-if="!configured"
      type="warning"
      :closable="false"
      show-icon
      title="服务端未配置 AI，请在 .env 设置 AI_API_KEY 和 AI_MODEL 后重启服务"
    />

    <template v-else>
      <div class="ai-panel-grid">
        <label class="ai-field">
          <span>参考数据表（可多选）</span>
          <el-select
            v-model="tableNames"
            multiple
            collapse-tags
            collapse-tags-tooltip
            :max-collapse-tags="1"
            filterable
            clearable
            :loading="tablesLoading"
            placeholder="可多选，用于关联查询"
          >
            <el-option
              v-for="table in tables"
              :key="table.name"
              :value="table.name"
              :label="table.comment ? `${table.name} · ${table.comment}` : table.name"
            />
          </el-select>
          <small v-if="tableError" class="ai-table-error">表列表读取失败，可不选表直接生成</small>
        </label>
        <label class="ai-field">
          <span>告诉 AI 你想生成什么</span>
          <el-input
            v-model="prompt"
            type="textarea"
            :rows="3"
            maxlength="4000"
            show-word-limit
            :placeholder="placeholder"
            @keydown="onPromptKeydown"
          />
        </label>
      </div>

      <div class="ai-panel-actions">
        <span class="ai-hint">会发送当前接口配置、当前代码{{ tableNames.length ? `和所选 ${tableNames.length} 张表结构` : '' }}给 AI 服务，不发送数据库密码。</span>
        <el-button type="primary" :loading="loading" @click="generate">生成{{ isSql ? ' SQL' : '脚本' }}</el-button>
      </div>

      <el-alert
        v-if="error"
        class="ai-feedback"
        type="error"
        :closable="false"
        :title="error"
        show-icon
      />

      <div v-if="result" class="ai-result">
        <div class="ai-result-head">
          <strong>生成结果</strong>
          <span>{{ model }}</span>
        </div>
        <el-input
          v-model="result"
          class="ai-code"
          type="textarea"
          :rows="8"
          spellcheck="false"
        />
        <div class="ai-result-actions">
          <span>结果可先手动修改，再替换当前编辑器代码</span>
          <el-button type="primary" @click="applyResult">替换编辑器代码</el-button>
        </div>
      </div>
    </template>
  </div>
</template>
