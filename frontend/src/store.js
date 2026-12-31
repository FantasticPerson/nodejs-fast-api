import { reactive } from 'vue';
import { sampleValue } from './lib/ui.js';

const savedTheme = localStorage.getItem('node-magic-theme') === 'dark' ? 'dark' : 'light';

export const DEFAULT_API_GROUP = '';

export const state = reactive({
  view: 'apis',
  datasources: [],
  endpoints: [],
  scripts: [],
  logs: [],
  config: {
    openapiPath: '/openapi',
    drivers: { mysql: false, oracle: false },
    adminTokenRequired: false,
    queryTimeoutMs: 30000,
    scriptTimeoutMs: 30000,
    scriptHttpAllowlist: [],
    ai: { configured: false, model: '' },
    plugins: [],
    pluginErrors: [],
    version: '1.0.0'
  },
  loading: true,
  authError: null,
  error: null,
  apiSearch: '',
  apiGroup: '',
  editor: null,
  modal: null,
  theme: savedTheme
});

export function createBlankEditor() {
  const firstDatasource = state.datasources[0];
  return {
    id: null,
    name: '',
    method: 'GET',
    path: '/example',
    datasourceId: firstDatasource?.id || '',
    engine: 'sql',
    sql: 'SELECT * FROM <table>\nWHERE id = #{id}',
    scriptCode: "const row = await db.queryOne('SELECT 1 AS ok');\nreturn { params, row };",
    allowHttp: false,
    description: '',
    group: '',
    enabled: true,
    allowRawSql: false,
    timeoutMs: 0,
    params: [{ name: 'id', in: 'query', type: 'string', required: false, defaultValue: '', description: '' }],
    pagination: { enabled: false, maxPageSize: 100 },
    responseMode: 'wrap',
    testValues: '{\n  "id": "1"\n}',
    testPage: 1,
    testPageSize: 20,
    testResponse: null,
    scriptLogs: [],
    renderResponse: null
  };
}

export function cloneEditor(endpoint) {
  return {
    ...JSON.parse(JSON.stringify(endpoint)),
    engine: endpoint.engine || 'sql',
    scriptCode: endpoint.scriptCode || '',
    allowHttp: Boolean(endpoint.allowHttp),
    params: (endpoint.params || []).map((param) => ({
      ...param,
      defaultValue: param.defaultValue ?? '',
      description: param.description || ''
    })),
    pagination: {
      enabled: Boolean(endpoint.pagination?.enabled),
      maxPageSize: endpoint.pagination?.maxPageSize || 100
    },
    timeoutMs: endpoint.timeoutMs ?? 0,
    testValues: JSON.stringify(buildInitialValues(endpoint.params || []), null, 2),
    testPage: 1,
    testPageSize: endpoint.pagination?.maxPageSize ? Math.min(20, endpoint.pagination.maxPageSize) : 20,
    testResponse: null,
    renderResponse: null,
    scriptLogs: []
  };
}

function buildInitialValues(params) {
  const values = {};
  for (const param of params) {
    if (param.defaultValue !== null && param.defaultValue !== undefined && param.defaultValue !== '') {
      const type = param.type;
      if (type === 'number') values[param.name] = Number(param.defaultValue);
      else if (type === 'boolean') values[param.name] = String(param.defaultValue).toLowerCase() === 'true';
      else if (type === 'json') {
        try {
          values[param.name] = JSON.parse(param.defaultValue);
        } catch {
          values[param.name] = param.defaultValue;
        }
      } else if (type === 'array') {
        values[param.name] = String(param.defaultValue).split(',').map((item) => item.trim());
      } else {
        values[param.name] = param.defaultValue;
      }
    } else {
      values[param.name] = sampleValue(param.type, param.name);
    }
  }
  return values;
}

export function endpointGroupName(endpoint) {
  return String(endpoint?.group || '').trim();
}

export function collectEndpointGroups(endpoints) {
  const counts = new Map([[DEFAULT_API_GROUP, 0]]);
  for (const endpoint of endpoints) {
    const name = endpointGroupName(endpoint);
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort((left, right) => {
    if (!left.name) return -1;
    if (!right.name) return 1;
    return left.name.localeCompare(right.name, 'zh-CN');
  });
}

export function endpointSearchText(endpoint, datasources = state.datasources) {
  const source = datasources.find((item) => item.id === endpoint.datasourceId)?.name || '';
  return `${endpoint.name} ${endpoint.method} ${endpoint.path} ${source} ${endpointGroupName(endpoint)}`.toLowerCase();
}
