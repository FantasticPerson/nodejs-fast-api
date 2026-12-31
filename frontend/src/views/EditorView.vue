<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AiAssistPanel from '../components/AiAssistPanel.vue';
import CodeEditor from '../components/CodeEditor.vue';
import {
  addParam,
  copyEndpointCurl,
  copyWithToast,
  extractParams,
  groupsForEditor,
  openDeleteEndpoint,
  openVersions,
  previewSql,
  removeParam,
  runCurrentEditor,
  saveEditor
} from '../actions.js';
import { buildCurl, methodClass, runtimeUrl } from '../lib/ui.js';
import { SCRIPT_API_QUICK_REFERENCE, extractLibraryMethods } from '../lib/script-completion.js';
import { state } from '../store.js';
import { notify } from '../workspace.js';

const sqlEditor = ref(null);
const scriptEditor = ref(null);
const aiOpen = ref(false);

const editor = computed(() => state.editor);
const isScript = computed(() => editor.value?.engine === 'script');
const fullUrl = computed(() => runtimeUrl(editor.value?.path || '/', state.config.openapiPath));
const curl = computed(() => (editor.value ? buildCurl(editor.value, state.config.openapiPath) : ''));
const libraries = computed(() => state.scripts.filter((library) => library.enabled !== false));
const groupOptions = computed(() => groupsForEditor());
const httpAllowlistHint = computed(() => {
  const allowlist = state.config.scriptHttpAllowlist || [];
  return allowlist.length
    ? `当前白名单：${allowlist.join('、')}`
    : '服务端未配置 SCRIPT_HTTP_ALLOWLIST，外部请求会被拒绝';
});

watch(
  () => editor.value?.engine,
  () => {
    aiOpen.value = false;
  }
);

function clearPreviewResult() {
  editor.value.renderResponse = null;
}

function clearRunResult() {
  editor.value.testResponse = null;
  editor.value.scriptLogs = [];
}

function clearScriptLogs() {
  editor.value.scriptLogs = [];
}

function insertScript(snippet, caretOffset) {
  scriptEditor.value?.insertSnippet(snippet, caretOffset);
}

function applyAiCode(code) {
  if (!editor.value || !String(code || '').trim()) return;
  const next = String(code).trim();
  if (editor.value.engine === 'script') editor.value.scriptCode = next;
  else editor.value.sql = next;
  editor.value.renderResponse = null;
  editor.value.testResponse = null;
  editor.value.scriptLogs = [];
  aiOpen.value = false;
  notify('已用 AI 生成结果替换当前代码', 'success');
}

function libraryMethods(library) {
  return extractLibraryMethods(library.code);
}

function onKeydown(event) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !state.modal) {
    event.preventDefault();
    runCurrentEditor();
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div v-if="editor" class="editor-page">
    <div class="editor-head">
      <el-button text class="back-button" @click="state.editor = null; state.view = 'apis'">← 返回接口列表</el-button>
      <div class="editor-title">
        <div class="editor-title-row">
          <h1>{{ editor.name || '未命名接口' }}</h1>
          <el-tag v-if="!editor.id" size="small" effect="plain">新建</el-tag>
          <el-tag v-else-if="editor.enabled" size="small" type="success" effect="plain">已启用</el-tag>
          <el-tag v-else size="small" type="info" effect="plain">已停用</el-tag>
        </div>
        <div class="editor-title-meta">
          <span class="method-badge mini" :class="methodClass(editor.method)">{{ editor.method }}</span>
          <code :title="fullUrl">{{ fullUrl }}</code>
        </div>
      </div>
      <div class="head-actions">
        <el-button v-if="editor.id" @click="openVersions('endpoint', editor.id)">历史版本</el-button>
        <el-button v-if="editor.id" type="danger" plain @click="openDeleteEndpoint">删除</el-button>
        <el-button type="primary" @click="saveEditor">{{ editor.id ? '保存并启用' : '创建接口' }}</el-button>
      </div>
    </div>

    <div v-if="!state.datasources.length" class="notice notice-warn">
      <div>
        <strong>还没有数据源</strong>
        <p>接口保存前需要先绑定一个 MySQL 或 Oracle 数据源。</p>
      </div>
      <el-button @click="state.view = 'datasources'">添加数据源</el-button>
    </div>

    <div class="editor-shell">
      <div class="editor-main">
        <section class="editor-card">
          <div class="card-head">
            <div><h2>接口信息</h2></div>
            <span class="card-note">保存后立即生效</span>
          </div>
          <div class="form-grid form-grid-3">
            <label class="field">
              <span>接口名称</span>
              <el-input v-model="editor.name" placeholder="例如：查询用户列表" />
            </label>
            <label class="field">
              <span>请求方法</span>
              <el-select v-model="editor.method">
                <el-option v-for="method in ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']" :key="method" :value="method" :label="method" />
              </el-select>
            </label>
            <label class="field">
              <span>接口路径</span>
              <el-input v-model="editor.path" placeholder="/users/:id" />
            </label>
            <label class="field">
              <span>实现方式</span>
              <el-select v-model="editor.engine">
                <el-option value="sql" label="SQL 接口" />
                <el-option value="script" label="JavaScript 业务脚本" />
              </el-select>
            </label>
            <label class="field">
              <span>数据源</span>
              <el-select v-model="editor.datasourceId" placeholder="选择数据源">
                <el-option
                  v-for="datasource in state.datasources"
                  :key="datasource.id"
                  :value="datasource.id"
                  :label="`${datasource.name} · ${datasource.type}${datasource.readOnly ? ' · 只读' : ''}`"
                />
              </el-select>
            </label>
            <label class="field">
              <span>分组</span>
              <el-select v-model="editor.group" filterable allow-create clearable placeholder="默认分组">
                <el-option v-for="group in groupOptions" :key="group" :value="group" :label="group" />
              </el-select>
              <small class="field-help">不填写即默认分组，可选择已有分组或直接输入新名称。</small>
            </label>
            <label class="field field-span-3">
              <span>描述（可选）</span>
              <el-input v-model="editor.description" type="textarea" :rows="2" placeholder="说明这个接口的用途、参数或返回结构" />
            </label>
          </div>
        </section>

        <section v-if="!isScript" class="editor-card sql-card">
          <div class="card-head">
            <div><h2>SQL 模板</h2></div>
            <div class="snippet-bar">
              <el-button size="small" text @click="sqlEditor?.insertSnippet('#{name}')"># 绑定</el-button>
              <el-button size="small" text @click="sqlEditor?.insertSnippet('<if test=&quot;name != null and name != \'\'&quot;>\n  AND column_name = #{name}\n</if>')">&lt;if&gt;</el-button>
              <el-button size="small" text @click="sqlEditor?.insertSnippet('<foreach collection=&quot;ids&quot; item=&quot;id&quot; separator=&quot;,&quot;>\n  #{id}\n</foreach>')">&lt;foreach&gt;</el-button>
              <el-button size="small" text class="ai-trigger" @click="aiOpen = !aiOpen">{{ aiOpen ? '收起 AI' : 'AI 写 SQL' }}</el-button>
            </div>
          </div>
          <AiAssistPanel
            v-if="aiOpen"
            mode="sql"
            :endpoint="editor"
            :datasource-id="editor.datasourceId"
            :configured="Boolean(state.config.ai?.configured)"
            :model="state.config.ai?.model || ''"
            @apply="applyAiCode"
            @close="aiOpen = false"
          />
          <CodeEditor ref="sqlEditor" v-model="editor.sql" mode="sql" />
          <div class="code-help">
            <span><b>#{name}</b> 安全绑定参数</span>
            <span><b>${name}</b> 原样拼接，需在右侧开启</span>
            <span><b>&lt;if&gt;</b> / <b>&lt;foreach&gt;</b> 动态 SQL</span>
          </div>
        </section>

        <section v-else class="editor-card sql-card">
          <div class="card-head">
            <div><h2>JavaScript 业务脚本</h2></div>
            <div class="snippet-bar">
              <el-button size="small" text @click="insertScript('const row = await db.queryOne(\'SELECT ...\', { id: ctx.params.id });\n')">db.queryOne</el-button>
              <el-button size="small" text @click="insertScript('await db.transaction(async (tx) => {\n  await tx.execute(\'UPDATE ...\', { id: ctx.params.id });\n});\n')">事务</el-button>
              <el-button size="small" text @click="insertScript('const data = await api.get(\'/users/1\');\n')">api.get</el-button>
              <el-button size="small" text @click="insertScript('const response = await http.post(\'https://api.example.com/path\', { body: {  } });\n')">http.post</el-button>
              <el-button size="small" text @click="insertScript('const response = await http.fetch(\'https://api.example.com/path\');\n')">http.fetch</el-button>
              <el-button size="small" text class="ai-trigger" @click="aiOpen = !aiOpen">{{ aiOpen ? '收起 AI' : 'AI 写脚本' }}</el-button>
            </div>
          </div>
          <AiAssistPanel
            v-if="aiOpen"
            mode="script"
            :endpoint="editor"
            :datasource-id="editor.datasourceId"
            :configured="Boolean(state.config.ai?.configured)"
            :model="state.config.ai?.model || ''"
            @apply="applyAiCode"
            @close="aiOpen = false"
          />
          <CodeEditor
            ref="scriptEditor"
            v-model="editor.scriptCode"
            mode="script"
            :params="editor.params"
            :libraries="state.scripts"
            :plugins="state.config.plugins || []"
          />
          <div class="code-help">
            <span><b>ctx.params</b> 请求参数</span>
            <span><b>db.query / queryOne / execute</b> 数据库调用</span>
            <span><b>db.transaction</b> 多语句事务</span>
            <span><b>api.get</b> 调用平台内接口</span>
            <span><b>http.post</b> 调用第三方接口</span>
            <span><b>ctx.libs</b> 共享脚本方法</span>
          </div>

          <div class="script-api-panel">
            <div class="script-api-head">
              <div>
                <strong>本接口可用 API</strong>
                <p>输入 <code>ctx.</code> 自动提示；按 <kbd>Ctrl</kbd> + <kbd>Space</kbd> 手动打开补全。</p>
              </div>
              <el-button size="small" @click="scriptEditor?.openCompletion()">打开补全</el-button>
            </div>
            <div class="script-api-quick">
              <button
                v-for="item in SCRIPT_API_QUICK_REFERENCE"
                :key="item.label"
                type="button"
                class="api-ref-chip"
                :title="item.description"
                @click="insertScript(item.snippet, item.caretOffset)"
              >
                <code>{{ item.label }}</code><small>{{ item.description }}</small>
              </button>
            </div>
            <div class="script-api-section">
              <div class="script-api-section-head">
                <strong>共享脚本</strong>
                <span>{{ libraries.length }} 个启用{{ (state.config.plugins || []).length ? ` · ${state.config.plugins.length} 个插件` : '' }}</span>
              </div>
              <div v-if="libraries.length" class="shared-script-reference">
                <article v-for="library in libraries" :key="library.name" class="shared-script-reference-item">
                  <div class="shared-script-reference-head">
                    <div>
                      <code>ctx.libs.{{ library.name }}</code>
                      <small>{{ library.description || '共享脚本' }}</small>
                    </div>
                    <el-button size="small" text :title="'插入引用并打开方法补全'" @click="insertScript(`ctx.libs.${library.name}.`, `ctx.libs.${library.name}.`.length)">插入</el-button>
                  </div>
                  <div class="shared-method-list">
                    <button
                      v-for="method in libraryMethods(library)"
                      :key="method.name"
                      type="button"
                      class="shared-method-chip"
                      :title="method.description || method.signature"
                      @click="insertScript(`ctx.libs.${library.name}.${method.name}${method.call ? '()' : ''}`, method.call ? `ctx.libs.${library.name}.${method.name}(`.length : undefined)"
                    >
                      <code>{{ method.signature }}</code>
                      <small v-if="method.description">{{ method.description }}</small>
                    </button>
                    <span v-if="!libraryMethods(library).length" class="shared-method-empty">未静态识别到方法，请查看下方代码。</span>
                  </div>
                  <details class="shared-code"><summary>查看共享脚本代码</summary><pre>{{ library.code }}</pre></details>
                </article>
              </div>
              <div v-else class="script-api-empty">暂无启用的共享脚本。启用后会出现在 <code>ctx.libs</code> 补全中。</div>
            </div>
          </div>
          <div class="notice notice-info">
            <div>
              <strong>执行环境</strong>
              <p>脚本在独立 Worker 中运行，只暴露受控的数据库、HTTP 和插件接口，不提供 require、process 和文件系统。</p>
            </div>
          </div>
        </section>

        <section class="editor-card">
          <div class="card-head">
            <div><h2>在线调试</h2></div>
            <div class="mini-actions">
              <el-button v-if="!isScript" size="small" @click="previewSql">预览 SQL</el-button>
              <el-button type="primary" size="small" @click="runCurrentEditor">{{ isScript ? '运行脚本' : '运行接口' }}</el-button>
            </div>
          </div>
          <div class="test-panel">
            <div class="test-toolbar">
              <div v-if="!isScript && editor.pagination?.enabled" class="test-paging">
                <label class="test-inline-field"><span>页码</span><el-input-number v-model="editor.testPage" :min="1" /></label>
                <label class="test-inline-field"><span>每页</span><el-input-number v-model="editor.testPageSize" :min="1" /></label>
              </div>
              <span class="test-shortcut"><kbd>⌘</kbd> / <kbd>Ctrl</kbd> + <kbd>Enter</kbd> 运行</span>
            </div>
            <label class="field test-json-field">
              <span>测试参数 JSON</span>
              <el-input v-model="editor.testValues" type="textarea" :rows="6" spellcheck="false" />
            </label>
          </div>
          <div v-if="editor.renderResponse" class="output-block">
            <div class="output-head">
              <span class="output-title"><i></i>渲染后的 SQL</span>
              <div class="output-actions">
                <el-button size="small" text @click="copyWithToast(JSON.stringify(editor.renderResponse, null, 2), '渲染结果')">复制</el-button>
                <el-button class="output-close" size="small" text circle aria-label="关闭 SQL 预览" title="关闭 SQL 预览" @click="clearPreviewResult">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </el-button>
              </div>
            </div>
            <pre>{{ JSON.stringify(editor.renderResponse, null, 2) }}</pre>
          </div>
          <div v-if="editor.testResponse" class="output-block">
            <div class="output-head">
              <span class="output-title run"><i></i>接口返回</span>
              <div class="output-actions">
                <el-button size="small" text @click="copyWithToast(JSON.stringify(editor.testResponse, null, 2), '返回结果')">复制</el-button>
                <el-button class="output-close" size="small" text circle aria-label="关闭运行结果" title="关闭运行结果" @click="clearRunResult">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </el-button>
              </div>
            </div>
            <pre>{{ JSON.stringify(editor.testResponse, null, 2) }}</pre>
          </div>
          <div v-if="editor.scriptLogs?.length" class="output-block">
            <div class="output-head">
              <span class="output-title logs"><i></i>脚本日志</span>
              <div class="output-actions">
                <el-button class="output-close" size="small" text circle aria-label="关闭脚本日志" title="关闭脚本日志" @click="clearScriptLogs">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </el-button>
              </div>
            </div>
            <pre>{{ JSON.stringify(editor.scriptLogs, null, 2) }}</pre>
          </div>
        </section>
      </div>

      <aside class="editor-side">
        <section class="editor-card">
          <div class="card-head compact">
            <div><h2>请求参数</h2></div>
            <div class="mini-actions">
              <el-button v-if="!isScript" size="small" text @click="extractParams">从 SQL 提取</el-button>
              <el-button size="small" text @click="addParam">新增</el-button>
            </div>
          </div>
          <div class="param-list">
            <div v-for="(param, index) in editor.params" :key="index" class="param-row">
              <div class="param-row-head">
                <el-input v-model="param.name" placeholder="参数名" />
                <el-button
                  class="param-remove"
                  text
                  circle
                  size="small"
                  :aria-label="`删除参数 ${param.name || index + 1}`"
                  :title="`删除参数 ${param.name || index + 1}`"
                  @click="removeParam(index)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
                  </svg>
                </el-button>
              </div>
              <div class="param-row-grid">
                <label><span>位置</span>
                  <el-select v-model="param.in">
                    <el-option v-for="item in ['query', 'body', 'path', 'header']" :key="item" :value="item" :label="item" />
                  </el-select>
                </label>
                <label><span>类型</span>
                  <el-select v-model="param.type">
                    <el-option v-for="item in ['string', 'number', 'boolean', 'date', 'json', 'array']" :key="item" :value="item" :label="item" />
                  </el-select>
                </label>
                <label><span>默认值</span><el-input v-model="param.defaultValue" placeholder="空" /></label>
                <label class="check-label"><el-checkbox v-model="param.required">必填</el-checkbox></label>
              </div>
            </div>
            <div v-if="!editor.params.length" class="param-empty">没有显式参数。未声明变量会从 body、query、path 中自动查找。</div>
          </div>
        </section>

        <section class="editor-card">
          <div class="card-head compact"><div><h2>接口选项</h2></div></div>
          <div class="toggle-list">
            <template v-if="isScript">
              <div class="toggle-row">
                <div><strong>允许外部 HTTP</strong><small>{{ httpAllowlistHint }}</small></div>
                <el-switch v-model="editor.allowHttp" />
              </div>
            </template>
            <template v-else>
              <div class="toggle-row">
                <div><strong>自动分页</strong><small>SELECT 语句会增加 count 查询与分页片段</small></div>
                <el-switch v-model="editor.pagination.enabled" />
              </div>
              <label v-if="editor.pagination.enabled" class="field compact-field">
                <span>最大每页条数</span>
                <el-input-number v-model="editor.pagination.maxPageSize" :min="1" :max="5000" />
              </label>
              <div class="toggle-row">
                <div><strong>允许原样 SQL</strong><small class="danger-text">开启后 ${name} 会直接拼接，存在注入风险</small></div>
                <el-switch v-model="editor.allowRawSql" />
              </div>
            </template>
            <label class="field compact-field">
              <span>响应模式</span>
              <el-select v-model="editor.responseMode">
                <el-option value="wrap" label="统一包装 { code, message, data }" />
                <el-option value="raw" label="直接返回 data" />
              </el-select>
            </label>
            <label class="field compact-field">
              <span>接口超时（毫秒）</span>
              <el-input-number
                v-model="editor.timeoutMs"
                :min="0"
                :max="600000"
                :placeholder="`0 = 使用全局 ${isScript ? state.config.scriptTimeoutMs : state.config.queryTimeoutMs}`"
              />
            </label>
            <div class="toggle-row">
              <div><strong>启用状态</strong><small>关闭后运行时会返回 404</small></div>
              <el-switch v-model="editor.enabled" />
            </div>
          </div>
        </section>

        <section class="editor-card">
          <div class="card-head compact"><div><h2>调用示例</h2></div></div>
          <div class="url-box">
            <code :title="fullUrl">{{ fullUrl }}</code>
            <el-button size="small" text @click="copyWithToast(fullUrl, '地址')">复制</el-button>
          </div>
          <div class="curl-block">
            <div class="curl-head">
              <span>cURL 示例</span>
              <el-button size="small" text @click="copyEndpointCurl(editor)">复制 cURL</el-button>
            </div>
            <pre>{{ curl }}</pre>
          </div>
        </section>
      </aside>
    </div>
  </div>
</template>
