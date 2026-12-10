import { api } from './api.js';
import {
  cloneEditor,
  collectEndpointGroups,
  createBlankEditor,
  endpointGroupName,
  state
} from './store.js';
import { buildCurl, copyText, slugify } from './lib/ui.js';
import { boot, closeModal, handleApiError, notify, openModal, refreshData } from './workspace.js';

function run(promise) {
  return promise.catch((error) => {
    handleApiError(error);
    throw error;
  });
}

export async function copyWithToast(text, label) {
  await copyText(text);
  notify(`${label}已复制`, 'success');
}

export function newEndpoint() {
  state.editor = createBlankEditor();
  state.view = 'editor';
  state.modal = null;
}

export function editEndpoint(endpoint) {
  if (!endpoint) return;
  state.editor = cloneEditor(endpoint);
  state.view = 'editor';
}

export function backToApis() {
  state.editor = null;
  state.view = 'apis';
}

function editorPayload(editor) {
  return {
    name: editor.name,
    method: editor.method,
    path: editor.path,
    datasourceId: editor.datasourceId,
    sql: editor.sql,
    engine: editor.engine || 'sql',
    scriptCode: editor.scriptCode || '',
    allowHttp: Boolean(editor.allowHttp),
    description: editor.description,
    group: editor.group,
    enabled: editor.enabled,
    allowRawSql: editor.allowRawSql,
    timeoutMs: Number(editor.timeoutMs) || 0,
    params: editor.params.map((param) => ({
      name: param.name,
      in: param.in,
      type: param.type,
      required: Boolean(param.required),
      defaultValue: param.defaultValue === '' ? null : param.defaultValue,
      description: param.description || ''
    })),
    pagination: {
      enabled: Boolean(editor.pagination?.enabled),
      maxPageSize: Number(editor.pagination?.maxPageSize) || 100
    },
    responseMode: editor.responseMode
  };
}

export async function saveEditor() {
  const editor = state.editor;
  if (!editor) return;
  try {
    if (!editor.datasourceId) throw new Error('请先选择数据源');
    if (!String(editor.path || '').trim()) throw new Error('接口路径不能为空');
    if (editor.engine === 'script') {
      if (!String(editor.scriptCode || '').trim()) throw new Error('脚本代码不能为空');
    } else if (!String(editor.sql || '').trim()) {
      throw new Error('SQL 不能为空');
    }
    const payload = editorPayload(editor);
    if (editor.id) await api.updateEndpoint(editor.id, payload);
    else await api.createEndpoint(payload);
    state.apiGroup = String(editor.group || '').trim();
    state.editor = null;
    state.view = 'apis';
    await refreshData();
    notify(editor.id ? '接口已保存并生效' : '接口已创建并生效', 'success');
  } catch (error) {
    handleApiError(error);
  }
}

export function readTestValues(editor) {
  const text = editor?.testValues || '{}';
  if (!text.trim()) return {};
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('测试参数不是有效 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('测试参数必须是 JSON 对象');
  }
  return parsed;
}

function previewPayload(editor, values) {
  const merged = { ...values };
  if (!('page' in merged)) merged.page = Number(editor.testPage) || 1;
  if (!('pageSize' in merged)) merged.pageSize = Number(editor.testPageSize) || 20;
  return {
    datasourceId: editor.datasourceId,
    engine: editor.engine || 'sql',
    sql: editor.sql,
    scriptCode: editor.scriptCode || '',
    allowHttp: Boolean(editor.allowHttp),
    params: editor.params,
    allowRawSql: editor.allowRawSql,
    timeoutMs: Number(editor.timeoutMs) || 0,
    pagination: { enabled: Boolean(editor.pagination?.enabled) },
    values: merged
  };
}

export async function previewSql() {
  const editor = state.editor;
  if (!editor) return;
  try {
    if (editor.engine === 'script') throw new Error('脚本接口没有 SQL 预览');
    editor.renderResponse = await api.renderSql(previewPayload(editor, readTestValues(editor)));
  } catch (error) {
    handleApiError(error);
  }
}

export async function runCurrentEditor() {
  const editor = state.editor;
  if (!editor) return;
  try {
    const result = await api.runSql(previewPayload(editor, readTestValues(editor)));
    if (editor.engine === 'script') {
      editor.testResponse = result?.result ?? null;
      editor.scriptLogs = result?.logs || [];
    } else {
      editor.testResponse = result;
      editor.scriptLogs = [];
    }
  } catch (error) {
    handleApiError(error);
  }
}

export function openDeleteEndpoint() {
  if (!state.editor?.id) return;
  openConfirm({
    title: '删除接口',
    message: `确定删除「${state.editor.name || '未命名接口'}」吗？删除后运行时立即失效。`,
    confirmAction: 'delete-endpoint',
    id: state.editor.id,
    confirmLabel: '删除接口',
    danger: true
  });
}

export async function toggleEndpoint(endpoint) {
  try {
    await api.updateEndpoint(endpoint.id, { ...endpoint, enabled: !endpoint.enabled });
    await refreshData();
    notify(endpoint.enabled ? '接口已停用' : '接口已启用', 'success');
  } catch (error) {
    handleApiError(error);
  }
}

export async function copyEndpointCurl(endpoint) {
  if (!endpoint) return;
  await copyWithToast(buildCurl(endpoint, state.config.openapiPath), 'cURL ');
}

export function extractParams() {
  const editor = state.editor;
  if (!editor) return;
  const sql = editor.sql || '';
  const loopVars = new Set(
    [...sql.matchAll(/<foreach[^>]*\bitem\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1])
  );
  const found = new Set();
  for (const match of sql.matchAll(/#\{([^}]*)\}|\$\{([^}]*)\}/g)) {
    const expression = String(match[1] ?? match[2] ?? '').trim();
    const root = expression.match(/^([A-Za-z_][A-Za-z0-9_]*)/)?.[1];
    if (root && !loopVars.has(root)) found.add(root);
  }
  let added = 0;
  for (const name of found) {
    if (editor.params.some((param) => param.name === name)) continue;
    const inPath = new RegExp(`/:${name}(?:/|$)`).test(editor.path || '');
    editor.params.push({
      name,
      in: inPath ? 'path' : 'query',
      type: 'string',
      required: inPath,
      defaultValue: '',
      description: ''
    });
    added += 1;
  }
  notify(added ? `已提取 ${added} 个参数` : '没有发现新的参数');
}

export function addParam() {
  if (!state.editor) return;
  let index = 1;
  while (state.editor.params.some((param) => param.name === `param${index}`)) index += 1;
  state.editor.params.push({
    name: `param${index}`,
    in: 'query',
    type: 'string',
    required: false,
    defaultValue: '',
    description: ''
  });
}

export function removeParam(index) {
  if (!state.editor) return;
  state.editor.params.splice(index, 1);
}

export function openTokenModal() {
  openModal({
    type: 'token',
    title: '设置访问令牌',
    size: 'narrow',
    data: { token: localStorage.getItem('node-magic-admin-token') || '' }
  });
}

export async function saveToken(token) {
  const value = String(token || '').trim();
  if (value) localStorage.setItem('node-magic-admin-token', value);
  else localStorage.removeItem('node-magic-admin-token');
  closeModal();
  await boot();
  if (state.authError) notify(state.authError, 'error');
  else notify('访问令牌已保存', 'success');
}

export function openDatasourceModal(datasource) {
  openModal({
    type: 'datasource',
    title: datasource?.id ? '编辑数据源' : '添加数据源',
    size: 'wide',
    data: {
      existing: Boolean(datasource?.id),
      datasource: datasource
        ? JSON.parse(JSON.stringify(datasource))
        : { type: 'mysql', host: '127.0.0.1', port: 3306, connectionType: 'serviceName', readOnly: false }
    }
  });
}

export async function saveDatasource(payload, existingId) {
  try {
    const datasource = existingId
      ? await api.updateDatasource(existingId, payload)
      : await api.createDatasource(payload);
    closeModal();
    await refreshData();
    notify(`数据源「${datasource.name}」已保存`, 'success');
  } catch (error) {
    handleApiError(error);
  }
}

export async function testDatasourceDraft(payload, existingId) {
  const input = { ...payload };
  if (existingId) input.id = existingId;
  return api.testDatasourceDraft(input);
}

export async function testDatasource(datasource) {
  try {
    const result = await api.testDatasource(datasource.id);
    notify(connectionMessage(result), 'success');
  } catch (error) {
    handleApiError(error);
  }
}

export function openDeleteDatasource(datasource) {
  openConfirm({
    title: '删除数据源',
    message: `确定删除数据源「${datasource.name}」吗？如果仍有接口引用它，服务会拒绝删除。`,
    confirmAction: 'delete-datasource',
    id: datasource.id,
    confirmLabel: '删除数据源',
    danger: true
  });
}

export async function openTableBrowser(datasource) {
  openModal({
    type: 'tables',
    title: `浏览表 · ${datasource.name}`,
    size: 'wide',
    data: {
      dsId: datasource.id,
      dsName: datasource.name,
      dsType: datasource.type,
      tables: [],
      loading: true,
      error: null,
      selectedTable: '',
      tableInfo: null,
      columnsLoading: false
    }
  });
  try {
    const tables = await api.listTables(datasource.id);
    if (!state.modal || state.modal.type !== 'tables') return;
    state.modal.data.tables = tables;
    state.modal.data.loading = false;
  } catch (error) {
    if (!state.modal || state.modal.type !== 'tables') return;
    state.modal.data.loading = false;
    state.modal.data.error = error.message;
  }
}

export async function selectTable(tableName) {
  if (!state.modal || state.modal.type !== 'tables') return;
  const data = state.modal.data;
  data.selectedTable = tableName;
  data.columnsLoading = true;
  data.tableInfo = null;
  try {
    data.tableInfo = await api.getTableInfo(data.dsId, tableName);
  } catch (error) {
    notify(error.message || '读取表结构失败', 'error');
  } finally {
    data.columnsLoading = false;
  }
}

export async function openGenerator() {
  if (!state.modal || state.modal.type !== 'tables' || !state.modal.data.tableInfo) return;
  const data = state.modal.data;
  const table = data.tableInfo;
  const datasource = state.datasources.find((item) => item.id === data.dsId);
  const hasPk = table.primaryKeys?.length === 1;
  const readOnly = Boolean(datasource?.readOnly);
  const methods = ['list', 'get', 'create', 'update', 'delete'].filter((method) => {
    const needsPk = ['get', 'update', 'delete'].includes(method);
    if (needsPk && !hasPk) return false;
    if (readOnly && ['create', 'update', 'delete'].includes(method)) return false;
    return true;
  });
  openModal({
    type: 'generator',
    title: `生成 CRUD · ${table.name}`,
    size: 'wide',
    data: {
      dsId: data.dsId,
      tableName: table.name,
      tableInfo: table,
      readOnly,
      methods,
      pathBase: `/${slugify(table.name)}`,
      preview: null,
      loading: false,
      error: null
    }
  });
  await previewCrud();
}

export async function previewCrud() {
  if (!state.modal || state.modal.type !== 'generator') return;
  const data = state.modal.data;
  data.loading = true;
  data.error = null;
  try {
    data.preview = await api.previewCrud(data.dsId, data.tableName, {
      pathBase: data.pathBase,
      methods: data.methods
    });
  } catch (error) {
    data.preview = null;
    data.error = error.message;
  } finally {
    data.loading = false;
  }
}

export async function generateCrud() {
  if (!state.modal || state.modal.type !== 'generator') return;
  const data = state.modal.data;
  data.error = null;
  try {
    const result = await api.generateCrud(data.dsId, data.tableName, {
      pathBase: data.pathBase,
      methods: data.methods
    });
    closeModal();
    await refreshData();
    if (result.endpoints.length) state.apiGroup = endpointGroupName(result.endpoints[0]);
    notify(`已生成 ${result.endpoints.length} 个接口`, 'success');
  } catch (error) {
    data.error = error.message;
    notify(error.message || '生成失败', 'error');
  }
}

export function openScriptModal(script) {
  openModal({
    type: 'script-library',
    title: script ? '编辑共享脚本' : '新建共享脚本',
    size: 'wide',
    data: { existing: Boolean(script), script: script || {} }
  });
}

export async function saveScript(payload, existing) {
  try {
    if (!String(payload.name || '').trim()) throw new Error('共享脚本名称不能为空');
    if (!String(payload.code || '').trim()) throw new Error('脚本代码不能为空');
    const script = existing ? await api.updateScript(payload.name, payload) : await api.createScript(payload);
    closeModal();
    await refreshData();
    notify(`共享脚本「${script.name}」已保存`, 'success');
  } catch (error) {
    handleApiError(error);
  }
}

export function openDeleteScript(script) {
  openConfirm({
    title: '删除共享脚本',
    message: `确定删除共享脚本「${script.name}」吗？引用它的脚本接口会在下次调用时失败。`,
    confirmAction: 'delete-script',
    id: script.name,
    confirmLabel: '删除共享脚本',
    danger: true
  });
}

export async function openVersions(kind, target) {
  if (!target) {
    notify('缺少版本对象', 'error');
    return;
  }
  try {
    const versions =
      kind === 'endpoint'
        ? await api.listEndpointVersions(target)
        : await api.listScriptVersions(target);
    openModal({
      type: 'versions',
      title: kind === 'endpoint' ? '接口历史版本' : '共享脚本历史版本',
      size: 'wide',
      data: { kind, target, versions }
    });
  } catch (error) {
    handleApiError(error);
  }
}

export async function restoreVersion(kind, target, version) {
  try {
    if (kind === 'endpoint') await api.restoreEndpointVersion(target, version);
    else await api.restoreScriptVersion(target, version);
    closeModal();
    await refreshData();
    notify(`已恢复到版本 v${version}`, 'success');
  } catch (error) {
    handleApiError(error);
  }
}

export function openClearLogs() {
  openConfirm({
    title: '清空调用日志',
    message: '确定清空当前内存中的所有调用日志吗？该操作不可恢复。',
    confirmAction: 'clear-logs',
    confirmLabel: '清空日志'
  });
}

export async function copyOpenApiUrl() {
  await copyWithToast(api.openApiSpecUrl(), 'OpenAPI 地址');
}

export function openConfirm({ title, message, confirmAction, id, confirmLabel, danger }) {
  openModal({
    type: 'confirm',
    title,
    size: 'narrow',
    message,
    danger: Boolean(danger),
    confirmLabel,
    data: { confirmAction, id }
  });
}

export async function confirmAccept() {
  if (!state.modal || state.modal.type !== 'confirm') return;
  const action = state.modal.data?.confirmAction;
  const id = state.modal.data?.id;
  try {
    if (action === 'delete-endpoint') {
      await api.deleteEndpoint(id);
      state.editor = null;
      state.view = 'apis';
      await refreshData();
      notify('接口已删除', 'success');
    } else if (action === 'delete-datasource') {
      await api.deleteDatasource(id);
      await refreshData();
      notify('数据源已删除', 'success');
    } else if (action === 'delete-script') {
      await api.deleteScript(id);
      await refreshData();
      notify('共享脚本已删除', 'success');
    } else if (action === 'clear-logs') {
      await api.clearLogs();
      await refreshData();
      notify('日志已清空', 'success');
    } else {
      throw new Error('未知的确认操作');
    }
    closeModal();
  } catch (error) {
    handleApiError(error);
  }
}

export function connectionMessage(result) {
  const latency = result?.latencyMs !== undefined ? ` · ${result.latencyMs} ms` : '';
  if (result?.type === 'mysql') return `MySQL 连接成功 · ${result.version || 'MySQL'}${latency}`;
  return `Oracle 连接成功${result?.currentUser ? ` · ${result.currentUser}` : ''}${latency}`;
}

export function groupsForEditor() {
  return collectEndpointGroups(state.endpoints)
    .filter((group) => group.name)
    .map((group) => group.name);
}

