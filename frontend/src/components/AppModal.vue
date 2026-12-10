<script setup>
import { computed, ref, reactive } from 'vue';
import {
  confirmAccept,
  connectionMessage,
  generateCrud,
  openGenerator,
  previewCrud,
  restoreVersion,
  saveDatasource,
  saveScript,
  saveToken,
  selectTable,
  testDatasourceDraft
} from '../actions.js';
import { state } from '../store.js';
import { formatDate, formatNumber, methodClass } from '../lib/ui.js';

const props = defineProps({ modal: { type: Object, required: true } });
const emit = defineEmits(['close']);
const visible = ref(true);

const width = computed(() => {
  if (props.modal.size === 'wide') return '960px';
  if (props.modal.size === 'narrow') return '520px';
  return '720px';
});

const dsForm = reactive({
  ...(props.modal.type === 'datasource' ? props.modal.data.datasource : {})
});
const dsTestState = ref('');
const dsTestResult = ref('');
const dsBusy = ref(false);

const scriptForm = reactive({
  name: '',
  enabled: true,
  description: '',
  code: "return {\n  normalize(value) {\n    return String(value || '').trim();\n  }\n};",
  ...(props.modal.type === 'script-library' ? props.modal.data.script : {})
});
const scriptBusy = ref(false);

const tokenValue = ref(props.modal.type === 'token' ? props.modal.data?.token || '' : '');
const tokenBusy = ref(false);
const tableSearch = ref('');
const busy = ref(false);

const generatorReady = computed(() => Boolean(props.modal.data?.tableInfo));
const hasSinglePk = computed(() => props.modal.data?.tableInfo?.primaryKeys?.length === 1);
const tables = computed(() => {
  const needle = tableSearch.value.trim().toLowerCase();
  const list = props.modal.data?.tables || [];
  return needle ? list.filter((table) => table.name.toLowerCase().includes(needle)) : list;
});
const versions = computed(() => props.modal.data?.versions || []);

function close() {
  emit('close');
}

function datasourcePayload() {
  return {
    name: dsForm.name || '',
    type: dsForm.type || 'mysql',
    host: dsForm.host || '',
    port: dsForm.port,
    database: dsForm.database || '',
    connectionType: dsForm.connectionType || 'serviceName',
    serviceName: dsForm.serviceName || '',
    schema: dsForm.schema || '',
    connectString: dsForm.connectString || '',
    username: dsForm.username || '',
    password: dsForm.password || '',
    readOnly: Boolean(dsForm.readOnly)
  };
}

async function testDraft() {
  dsBusy.value = true;
  dsTestState.value = '';
  dsTestResult.value = '';
  try {
    const result = await testDatasourceDraft(datasourcePayload(), props.modal.data?.datasource?.id);
    dsTestState.value = 'success';
    dsTestResult.value = connectionMessage(result);
  } catch (error) {
    dsTestState.value = 'failed';
    dsTestResult.value = error.message || '连接失败';
  } finally {
    dsBusy.value = false;
  }
}

async function submitDatasource() {
  dsBusy.value = true;
  try {
    await saveDatasource(datasourcePayload(), props.modal.data?.datasource?.id || null);
  } finally {
    dsBusy.value = false;
  }
}

async function submitScript() {
  scriptBusy.value = true;
  try {
    await saveScript(
      {
        name: scriptForm.name,
        enabled: Boolean(scriptForm.enabled),
        description: scriptForm.description,
        code: scriptForm.code
      },
      Boolean(props.modal.data?.existing)
    );
  } finally {
    scriptBusy.value = false;
  }
}

async function submitToken() {
  tokenBusy.value = true;
  try {
    await saveToken(tokenValue.value);
  } finally {
    tokenBusy.value = false;
  }
}

async function submitConfirm() {
  busy.value = true;
  try {
    await confirmAccept();
  } finally {
    busy.value = false;
  }
}

async function submitGenerate() {
  busy.value = true;
  try {
    await generateCrud();
  } finally {
    busy.value = false;
  }
}

function methodDisabled(method) {
  const needsPk = ['get', 'update', 'delete'].includes(method);
  if (needsPk && !hasSinglePk.value) return true;
  if (props.modal.data?.readOnly && ['create', 'update', 'delete'].includes(method)) return true;
  return false;
}

function versionSummary(definition = {}) {
  if (definition.engine === 'script' || definition.code) {
    return String(definition.name || definition.code || '脚本').slice(0, 80);
  }
  return String(definition.name || 'SQL 接口').slice(0, 80);
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :width="width"
    :close-on-click-modal="false"
    append-to-body
    destroy-on-close
    class="app-dialog"
    @closed="close"
  >
    <template #header>
      <div class="modal-head">
        <div>
          <h2>{{ modal.title }}</h2>
        </div>
      </div>
    </template>

    <div v-if="modal.type === 'datasource'" class="modal-body">
      <p class="modal-intro">支持 MySQL 与 Oracle。Oracle 需要服务名 / SID，或填写完整连接字符串；Oracle 11g 还需配置 Thick 模式与 Oracle Client 库。</p>
      <div class="form-grid">
        <label class="field field-span-2"><span>名称</span><el-input v-model="dsForm.name" placeholder="例如：生产用户库" /></label>
        <label class="field"><span>类型</span>
          <el-select v-model="dsForm.type">
            <el-option value="mysql" label="MySQL" />
            <el-option value="oracle" label="Oracle" />
          </el-select>
        </label>
        <label class="field"><span>主机</span><el-input v-model="dsForm.host" placeholder="127.0.0.1" /></label>
        <label class="field"><span>端口</span><el-input v-model="dsForm.port" :placeholder="dsForm.type === 'oracle' ? '1521' : '3306'" /></label>
        <label v-if="dsForm.type !== 'oracle'" class="field"><span>数据库</span><el-input v-model="dsForm.database" placeholder="database_name" /></label>
        <template v-else>
          <label class="field"><span>连接方式</span>
            <el-select v-model="dsForm.connectionType">
              <el-option value="serviceName" label="服务名" />
              <el-option value="sid" label="SID" />
            </el-select>
          </label>
          <label class="field"><span>{{ dsForm.connectionType === 'sid' ? 'SID' : '服务名' }}</span><el-input v-model="dsForm.serviceName" placeholder="ORCL" /></label>
          <label class="field"><span>Schema（可选）</span><el-input v-model="dsForm.schema" placeholder="默认使用用户名" /></label>
          <label class="field field-span-2"><span>连接字符串（可选，覆盖主机配置）</span><el-input v-model="dsForm.connectString" placeholder="host:port/service_name" /></label>
        </template>
        <label class="field"><span>用户名</span><el-input v-model="dsForm.username" placeholder="db_user" /></label>
        <label class="field"><span>密码</span>
          <el-input
            v-model="dsForm.password"
            type="password"
            show-password
            :placeholder="modal.data?.datasource?.hasPassword ? '留空则保持原密码' : '数据库密码'"
          />
        </label>
        <div class="field field-span-2 ds-readonly-row">
          <div><strong>只读数据源</strong><small>开启后只允许执行查询语句，写操作会在执行前被拒绝。数据库账号权限仍是最终边界。</small></div>
          <el-switch v-model="dsForm.readOnly" />
        </div>
      </div>
    </div>

    <div v-else-if="modal.type === 'script-library'" class="modal-body">
      <p class="modal-intro">
        共享脚本代码必须 <code>return</code> 一个对象。例如返回 <code>{ normalize(row) { ... } }</code> 后，接口脚本可通过
        <code>ctx.libs.{{ scriptForm.name || '名称' }}.normalize(row)</code> 调用。
      </p>
      <div class="form-grid">
        <label class="field"><span>名称</span><el-input v-model="scriptForm.name" :disabled="modal.data?.existing" placeholder="例如：customer_helpers" /></label>
        <label class="field"><span>启用</span><el-switch v-model="scriptForm.enabled" /></label>
        <label class="field field-span-2"><span>描述</span><el-input v-model="scriptForm.description" placeholder="说明共享脚本的用途" /></label>
        <label class="field field-span-2"><span>脚本代码</span><el-input v-model="scriptForm.code" type="textarea" :rows="16" spellcheck="false" class="code-textarea" /></label>
      </div>
    </div>

    <div v-else-if="modal.type === 'tables'" class="modal-body">
      <div v-if="modal.data?.loading" class="modal-loading">正在读取表结构…</div>
      <div v-else-if="modal.data?.error" class="notice notice-warn"><div><strong>读取失败</strong><p>{{ modal.data.error }}</p></div></div>
      <div v-else class="table-browser">
        <div class="table-browser-left">
          <div class="browser-search">
            <el-input v-model="tableSearch" placeholder="搜索表名" clearable />
          </div>
          <div class="table-list">
            <div v-if="!tables.length" class="table-list-empty">
              <strong>{{ modal.data.tables.length ? '没有匹配的表' : '没有找到表或视图' }}</strong>
              <p v-if="!modal.data.tables.length && modal.data?.dsType === 'oracle'">未填写 Oracle Schema 时，只读取当前会话的 schema；如需浏览其他 schema，请编辑数据源并填写准确的 Schema。</p>
              <p v-else-if="!modal.data.tables.length">请确认数据库连接和元数据读取权限。</p>
            </div>
            <button
              v-for="table in tables"
              :key="table.name"
              type="button"
              class="table-item"
              :class="{ active: modal.data.selectedTable === table.name }"
              @click="selectTable(table.name)"
            >
              <div>
                <strong>{{ table.name }}</strong>
                <small>{{ table.type }}<template v-if="table.comment"> · {{ table.comment }}</template></small>
              </div>
            </button>
          </div>
          <span class="table-count">{{ formatNumber(modal.data.tables.length) }} 张表 / 视图</span>
        </div>
        <div class="table-browser-right">
          <div v-if="modal.data.columnsLoading" class="modal-loading">正在读取字段…</div>
          <div v-else-if="modal.data.tableInfo" class="table-info">
            <div class="table-info-head">
              <div>
                <span class="section-label">表结构</span>
                <h3>{{ modal.data.tableInfo.name }}</h3>
                <p>{{ modal.data.tableInfo.schema || '' }}</p>
              </div>
              <el-button type="primary" @click="openGenerator">生成 CRUD</el-button>
            </div>
            <div class="pk-strip">
              <span>主键</span>
              <code v-for="pk in modal.data.tableInfo.primaryKeys" :key="pk">{{ pk }}</code>
              <em v-if="!modal.data.tableInfo.primaryKeys?.length">无主键</em>
            </div>
            <div class="column-table">
              <div class="column-head"><span>字段</span><span>类型</span><span>可空</span><span>默认</span><span>标记</span></div>
              <div v-for="column in modal.data.tableInfo.columns" :key="column.name" class="column-row">
                <code>{{ column.name }}</code>
                <span>{{ column.dataType }}</span>
                <span>{{ column.nullable ? '是' : '否' }}</span>
                <span class="column-default">{{ column.defaultValue ?? '—' }}</span>
                <span class="column-marks">
                  <b v-if="column.primaryKey" class="tag pk">PK</b>
                  <b v-if="column.autoIncrement" class="tag auto">AUTO</b>
                </span>
              </div>
            </div>
          </div>
          <div v-else class="browser-empty">从左侧选择一张表，查看字段和主键。</div>
        </div>
      </div>
    </div>

    <div v-else-if="modal.type === 'generator'" class="modal-body">
      <p v-if="generatorReady" class="modal-intro">
        为 <code>{{ modal.data.tableInfo.schema ? `${modal.data.tableInfo.schema}.${modal.data.tableInfo.name}` : modal.data.tableInfo.name }}</code> 生成标准 REST 接口。
        <b v-if="modal.data.readOnly" class="danger-text">该数据源已启用只读模式，只能生成列表和详情接口。</b>
        <b v-else-if="!hasSinglePk" class="danger-text">该表没有单列主键，只能生成列表和新增。</b>
      </p>
      <div class="form-grid">
        <label class="field field-span-2"><span>路径前缀</span><el-input v-model="modal.data.pathBase" placeholder="/users" /></label>
        <div class="field field-span-2"><span>生成方法</span>
          <div class="method-checks">
            <el-checkbox-group v-model="modal.data.methods">
              <label
                v-for="[key, label] in [['list', '列表 GET'], ['get', '详情 GET'], ['create', '新增 POST'], ['update', '更新 PUT'], ['delete', '删除 DELETE']]"
                :key="key"
                class="method-check"
                :class="{ disabled: methodDisabled(key) }"
              >
                <el-checkbox :value="key" :disabled="methodDisabled(key)">{{ label }}</el-checkbox>
              </label>
            </el-checkbox-group>
          </div>
        </div>
      </div>
      <div v-if="modal.data.error" class="notice notice-warn"><div><strong>无法生成</strong><p>{{ modal.data.error }}</p></div></div>
      <div class="preview-head">
        <span class="section-label">生成预览</span>
        <el-button size="small" @click="previewCrud">刷新预览</el-button>
      </div>
      <div class="crud-preview">
        <div v-if="modal.data.loading" class="modal-loading small">正在生成预览…</div>
        <div v-else-if="modal.data.preview?.endpoints?.length" class="crud-preview-list">
          <div v-for="endpoint in modal.data.preview.endpoints" :key="`${endpoint.method}-${endpoint.path}`" class="crud-preview-row">
            <span class="method-badge mini" :class="methodClass(endpoint.method)">{{ endpoint.method }}</span>
            <code>{{ endpoint.path }}</code>
            <span>{{ endpoint.name }}</span>
          </div>
        </div>
        <p v-else class="muted">点击“刷新预览”查看将要创建的接口。</p>
      </div>
    </div>

    <div v-else-if="modal.type === 'versions'" class="modal-body">
      <p class="modal-intro">每次保存都会生成一个新版本。恢复历史版本会以该版本内容重新保存，并生成新的当前版本。</p>
      <div v-if="versions.length" class="endpoint-list versions-list">
        <div v-for="item in versions" :key="item.version" class="endpoint-row">
          <div class="endpoint-main">
            <span class="method-badge method-get">v{{ item.version }}</span>
            <span class="endpoint-copy">
              <span class="endpoint-name">{{ formatDate(item.createdAt) }}</span>
              <code class="endpoint-path">{{ versionSummary(item.definition) }}</code>
            </span>
          </div>
          <div class="endpoint-actions">
            <el-button size="small" @click="restoreVersion(modal.data.kind, modal.data.target, item.version)">恢复此版本</el-button>
          </div>
        </div>
      </div>
      <div v-else class="output-empty">还没有历史版本。</div>
    </div>

    <div v-else-if="modal.type === 'token'" class="modal-body">
      <p class="modal-intro">仅当服务配置了 <code>ADMIN_TOKEN</code> 时需要。令牌只保存在当前浏览器 localStorage，不会写入项目文件。</p>
      <label class="field"><span>管理访问令牌</span><el-input v-model="tokenValue" type="password" show-password placeholder="粘贴 ADMIN_TOKEN" /></label>
      <div class="notice notice-info"><div><strong>本机免令牌</strong><p>未配置 ADMIN_TOKEN 时，服务默认只允许 127.0.0.1 访问管理接口。</p></div></div>
    </div>

    <div v-else-if="modal.type === 'confirm'" class="modal-body">
      <div class="confirm-body">
        <p>{{ modal.message || '确定执行此操作吗？' }}</p>
      </div>
    </div>

    <template #footer>
      <div class="modal-foot">
        <div v-if="modal.type === 'datasource'" class="test-result" :class="dsTestState">{{ dsTestResult }}</div>
        <div v-else-if="modal.type === 'generator'" class="muted">生成后接口立即可用，路径冲突会中止整批创建。</div>
        <div v-else-if="modal.type === 'script-library'" class="muted">启用后会自动注入脚本接口。</div>
        <div v-else></div>
        <div class="modal-foot-actions">
          <el-button @click="close">{{ modal.type === 'tables' || modal.type === 'versions' ? '关闭' : '取消' }}</el-button>
          <el-button v-if="modal.type === 'datasource'" :loading="dsBusy" @click="testDraft">测试连接</el-button>
          <el-button v-if="modal.type === 'datasource'" type="primary" :loading="dsBusy" @click="submitDatasource">保存数据源</el-button>
          <el-button v-if="modal.type === 'script-library'" type="primary" :loading="scriptBusy" @click="submitScript">保存共享脚本</el-button>
          <el-button v-if="modal.type === 'generator'" type="primary" :loading="busy" @click="submitGenerate">生成接口</el-button>
          <el-button v-if="modal.type === 'token'" type="primary" :loading="tokenBusy" @click="submitToken">保存令牌</el-button>
          <el-button v-if="modal.type === 'confirm'" :type="modal.danger ? 'danger' : 'primary'" :loading="busy" @click="submitConfirm">
            {{ modal.confirmLabel || '确认' }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>
