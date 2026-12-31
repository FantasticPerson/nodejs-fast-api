import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from '../errors.js';
import { getDatabaseVersion, listTables, getTableInfo } from '../metadata.js';
import { parseBoolean, parsePositiveInteger } from '../utils.js';

const TYPES = new Set(['mysql', 'oracle']);

export class DatasourceService {
  constructor({ store, secretBox, driverManager }) {
    this.store = store;
    this.secretBox = secretBox;
    this.driverManager = driverManager;
    this.versionCache = new Map();
  }

  list() {
    return this.store.listDatasources().map((datasource) => ({
      ...sanitizeDatasource(datasource),
      endpointCount: this.store.countEndpointsByDatasource(datasource.id)
    }));
  }

  get(id) {
    const datasource = this.store.findDatasource(id);
    if (!datasource) throw new NotFoundError('数据源不存在');
    return sanitizeDatasource(datasource);
  }

  async create(input) {
    const normalized = this.normalizeInput(input);
    assertUniqueName(this.store.listDatasources(), normalized.name, null);
    const now = new Date().toISOString();
    const record = {
      id: `ds_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      ...normalized,
      passwordEnc: normalized.password ? this.secretBox.encrypt(normalized.password) : null,
      createdAt: now,
      updatedAt: now
    };
    delete record.password;
    const created = await this.store.insertDatasource(record);
    return sanitizeDatasource(created);
  }

  async update(id, input) {
    const existing = this.store.findDatasource(id);
    if (!existing) throw new NotFoundError('数据源不存在');
    const normalized = this.normalizeInput(input);
    assertUniqueName(this.store.listDatasources(), normalized.name, id);
    const update = {
      ...existing,
      ...normalized,
      updatedAt: new Date().toISOString()
    };
    if (normalized.password) {
      update.passwordEnc = this.secretBox.encrypt(normalized.password);
    }
    delete update.password;
    const saved = await this.store.updateDatasource(id, update);
    this.versionCache.delete(id);
    await this.driverManager.closePool(id);
    return sanitizeDatasource(saved);
  }

  async remove(id) {
    if (!this.store.findDatasource(id)) throw new NotFoundError('数据源不存在');
    const usedBy = this.store.findEndpointsByDatasource(id);
    if (usedBy.length) {
      throw new ConflictError(
        `该数据源仍被 ${usedBy.length} 个接口使用，请先删除或迁移这些接口`,
        { endpointIds: usedBy.map((endpoint) => endpoint.id) }
      );
    }
    await this.store.deleteDatasource(id);
    this.versionCache.delete(id);
    await this.driverManager.closePool(id);
  }

  async resolveById(id) {
    const datasource = this.store.findDatasource(id);
    if (!datasource) throw new NotFoundError('数据源不存在');
    return this.resolveRecord(datasource);
  }

  async testById(id) {
    const datasource = await this.resolveById(id);
    return this.driverManager.test(datasource);
  }

  async testDraft(input) {
    const existing = input.id ? this.store.findDatasource(input.id) : null;
    const normalized = this.normalizeInput(input);
    const password = normalized.password
      ? normalized.password
      : existing?.passwordEnc
        ? this.secretBox.decrypt(existing.passwordEnc)
        : '';
    return this.driverManager.test({ ...normalized, password }, { ephemeral: true });
  }

  async listTables(id) {
    const datasource = await this.resolveById(id);
    return listTables(this.driverManager, datasource);
  }

  async getTableInfo(id, tableName) {
    const datasource = await this.resolveById(id);
    return getTableInfo(this.driverManager, datasource, tableName);
  }

  async getVersion(id) {
    const datasource = await this.resolveById(id);
    const cached = this.versionCache.get(id);
    if (cached?.signature === datasource.updatedAt) return cached.version;
    const version = await getDatabaseVersion(this.driverManager, datasource);
    this.versionCache.set(id, { signature: datasource.updatedAt, version });
    return version;
  }

  async resolveRecord(datasource) {
    return {
      ...datasource,
      password: datasource.passwordEnc ? this.secretBox.decrypt(datasource.passwordEnc) : ''
    };
  }

  normalizeInput(input = {}) {
    const type = String(input.type || '').toLowerCase();
    if (!TYPES.has(type)) throw new ValidationError('数据源类型必须是 mysql 或 oracle');
    const name = String(input.name || '').trim();
    if (!name) throw new ValidationError('数据源名称不能为空');
    if (name.length > 80) throw new ValidationError('数据源名称不能超过 80 个字符');
    const host = String(input.host || '127.0.0.1').trim();
    if (!host) throw new ValidationError('主机地址不能为空');
    const port = parsePositiveInteger(input.port, type === 'oracle' ? 1521 : 3306, { min: 1, max: 65535 });
    const username = String(input.username || '').trim();
    if (!username) throw new ValidationError('用户名不能为空');
    const password = typeof input.password === 'string' ? input.password : '';
    const database = String(input.database || '').trim();
    const serviceName = String(input.serviceName || '').trim();
    const connectString = String(input.connectString || '').trim();
    const connectionType = type === 'oracle' ? normalizeOracleConnectionType(input.connectionType) : '';
    const schema = String(input.schema || '').trim().toUpperCase();
    const readOnly = parseBoolean(input.readOnly, false);
    if (type === 'mysql' && !database) throw new ValidationError('MySQL 数据库名不能为空');
    if (type === 'oracle' && !connectString && !serviceName) {
      throw new ValidationError('Oracle 需要填写服务名 / SID，或直接填写连接字符串');
    }
    return {
      type,
      name,
      host,
      port,
      username,
      password,
      database,
      serviceName,
      connectString,
      connectionType,
      schema,
      readOnly
    };
  }

  driverStatus() {
    return this.driverManager.driverStatus();
  }
}

function sanitizeDatasource(datasource) {
  return {
    id: datasource.id,
    name: datasource.name,
    type: datasource.type,
    host: datasource.host,
    port: datasource.port,
    database: datasource.database || '',
    serviceName: datasource.serviceName || '',
    connectString: datasource.connectString || '',
    connectionType: datasource.connectionType || 'serviceName',
    schema: datasource.schema || '',
    readOnly: Boolean(datasource.readOnly),
    username: datasource.username,
    hasPassword: Boolean(datasource.passwordEnc),
    createdAt: datasource.createdAt,
    updatedAt: datasource.updatedAt
  };
}

function normalizeOracleConnectionType(value) {
  const connectionType = String(value || 'serviceName').trim().toLowerCase();
  const normalized = connectionType.replace(/[_-]+/g, '');
  if (normalized === 'servicename') return 'serviceName';
  if (normalized === 'sid') return 'sid';
  throw new ValidationError('Oracle 连接方式必须是服务名或 SID');
}

function assertUniqueName(datasources, name, currentId) {
  const exists = datasources.some(
    (item) => item.id !== currentId && item.name.toLowerCase() === name.toLowerCase()
  );
  if (exists) throw new ConflictError(`数据源名称已存在：${name}`);
}
