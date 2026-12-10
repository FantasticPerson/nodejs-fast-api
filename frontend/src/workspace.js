import { ElMessage } from 'element-plus';
import { ApiError, api } from './api.js';
import { state } from './store.js';

export function applyBootstrap(data) {
  state.datasources = data.datasources || [];
  state.endpoints = data.endpoints || [];
  state.scripts = data.scripts || [];
  state.logs = data.logs || [];
  state.config = { ...state.config, ...(data.config || {}) };
  state.authError = null;
  state.error = null;
}

export function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.classList.toggle('dark', state.theme === 'dark');
}

export function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
  localStorage.setItem('node-magic-theme', state.theme);
}

export function notify(message, type = 'info') {
  if (type === 'success') ElMessage.success(message);
  else if (type === 'error') ElMessage.error(message);
  else if (type === 'warning') ElMessage.warning(message);
  else ElMessage.info(message);
}

export async function refreshData() {
  const data = await api.bootstrap();
  applyBootstrap(data);
}

export async function boot() {
  state.loading = true;
  state.error = null;
  try {
    await refreshData();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      state.authError = error.message;
    } else {
      state.error = error.message || '无法加载工作台';
    }
  } finally {
    state.loading = false;
  }
}

export function setView(view) {
  state.view = view;
  if (view !== 'editor') state.editor = null;
}

export function openModal(modal) {
  state.modal = modal;
}

export function closeModal() {
  state.modal = null;
}

export function handleApiError(error) {
  if (error instanceof ApiError && error.status === 401) {
    state.authError = error.message;
  }
  notify(error?.message || '操作失败', 'error');
}
