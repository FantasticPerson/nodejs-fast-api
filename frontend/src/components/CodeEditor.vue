<script setup>
import { computed, nextTick, ref } from 'vue';
import { getScriptCompletions } from '../lib/script-completion.js';

const props = defineProps({
  modelValue: { type: String, default: '' },
  mode: { type: String, default: 'sql' },
  params: { type: Array, default: () => [] },
  libraries: { type: Array, default: () => [] },
  plugins: { type: Array, default: () => [] }
});
const emit = defineEmits(['update:modelValue']);

const shellRef = ref(null);
const areaRef = ref(null);
const gutterRef = ref(null);
const completion = ref(null);
const lastCaret = ref(0);

const lineCount = computed(() => Math.max(1, String(props.modelValue || '').split('\n').length));
const gutterText = computed(() =>
  Array.from({ length: lineCount.value }, (_, index) => index + 1).join('\n')
);
const completionStyle = computed(() => ({
  left: `${completion.value?.left ?? 0}px`,
  top: `${completion.value?.top ?? 0}px`
}));
const completionHeading = computed(() => {
  if (!completion.value) return '';
  return completion.value.chain.length
    ? `${completion.value.chain.join('.')}.${completion.value.token}`
    : '脚本 API';
});

const KIND_LABELS = {
  object: 'obj',
  property: 'prop',
  method: 'fn',
  parameter: 'param',
  keyword: 'kw',
  library: 'lib',
  plugin: 'plug'
};

function kindLabel(kind) {
  return KIND_LABELS[kind] || 'api';
}

function syncGutter() {
  const area = areaRef.value;
  if (!area || !gutterRef.value) return;
  gutterRef.value.scrollTop = area.scrollTop;
}

function onInput(event) {
  emit('update:modelValue', event.target.value);
  syncGutter();
  if (props.mode === 'script') updateCompletion(false);
}

function onScroll() {
  syncGutter();
  if (props.mode === 'script') closeCompletion();
}

function rememberCaret() {
  const area = areaRef.value;
  if (area) lastCaret.value = area.selectionStart || 0;
}

function closeCompletion() {
  completion.value = null;
}

function onKeydown(event) {
  if (completion.value) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeCompletion();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      pick(completion.value.index);
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
      closeCompletion();
    }
  }
  const manualTrigger =
    (event.ctrlKey && (event.code === 'Space' || event.key === ' ')) ||
    (event.altKey && event.key === '/');
  if (manualTrigger && props.mode === 'script') {
    event.preventDefault();
    updateCompletion(true);
  }
}

function updateCompletion(manual) {
  const area = areaRef.value;
  if (!area) return;
  rememberCaret();
  if (area.selectionStart !== area.selectionEnd) {
    closeCompletion();
    return;
  }
  const result = getScriptCompletions({
    source: area.value,
    caret: area.selectionStart,
    params: props.params,
    libraries: props.libraries,
    plugins: props.plugins,
    manual: Boolean(manual)
  });
  if (!result) {
    closeCompletion();
    return;
  }
  completion.value = { ...result, index: 0, left: 0, top: 0 };
  nextTick(positionCompletion);
}

function caretCoordinates(area, position) {
  const computedStyle = getComputedStyle(area);
  const mirror = document.createElement('div');
  const properties = [
    'boxSizing', 'overflowX', 'overflowY', 'borderStyle', 'borderTopWidth',
    'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'paddingTop',
    'paddingRight', 'paddingBottom', 'paddingLeft', 'fontStyle', 'fontVariant',
    'fontWeight', 'fontStretch', 'fontSize', 'fontSizeAdjust', 'lineHeight',
    'fontFamily', 'textAlign', 'textTransform', 'textIndent', 'textDecoration',
    'letterSpacing', 'wordSpacing', 'tabSize', 'whiteSpace', 'wordWrap',
    'wordBreak', 'overflowWrap'
  ];
  for (const property of properties) mirror.style[property] = computedStyle[property];
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.top = '-9999px';
  mirror.style.left = '0';
  mirror.style.width = `${area.clientWidth}px`;
  mirror.style.height = 'auto';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.overflowWrap = 'break-word';
  mirror.textContent = area.value.slice(0, position);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const mirrorRect = mirror.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();
  const areaRect = area.getBoundingClientRect();
  const point = {
    left: areaRect.left + markerRect.left - mirrorRect.left - area.scrollLeft,
    top: areaRect.top + markerRect.top - mirrorRect.top - area.scrollTop
  };
  mirror.remove();
  return point;
}

function positionCompletion() {
  if (!completion.value || !areaRef.value || !shellRef.value) return;
  const area = areaRef.value;
  const shell = shellRef.value;
  const point = caretCoordinates(area, completion.value.from);
  const shellRect = shell.getBoundingClientRect();
  const lineHeight = Number.parseFloat(getComputedStyle(area).lineHeight) || 20;
  const menu = shell.querySelector('.completion-menu');
  const menuHeight = menu?.offsetHeight || 240;
  let left = point.left - shellRect.left;
  let top = point.top - shellRect.top + lineHeight + 4;
  if (top + menuHeight > shell.clientHeight) {
    top = point.top - shellRect.top - menuHeight - 4;
  }
  left = Math.max(4, Math.min(left, shell.clientWidth - 320));
  completion.value.left = left;
  completion.value.top = Math.max(4, top);
}

function move(direction) {
  if (!completion.value?.options.length) return;
  const count = completion.value.options.length;
  completion.value.index = (completion.value.index + direction + count) % count;
}

function replaceText(from, to, text, caret) {
  const area = areaRef.value;
  if (!area) return;
  const value = area.value;
  const next = `${value.slice(0, from)}${text}${value.slice(to)}`;
  closeCompletion();
  emit('update:modelValue', next);
  nextTick(() => {
    area.focus({ preventScroll: true });
    area.setSelectionRange(caret, caret);
    lastCaret.value = caret;
    syncGutter();
  });
}

function pick(index) {
  const area = areaRef.value;
  const state = completion.value;
  if (!area || !state) return;
  const option = state.options[index];
  if (!option) {
    closeCompletion();
    return;
  }
  let text = option.insertText || option.label;
  let caret = text.length;
  if (option.cursorOffset !== undefined) {
    caret = Number(option.cursorOffset);
  } else if (option.call) {
    if (area.value[state.to] === '(') {
      caret = text.length + 1;
    } else {
      text = `${text}()`;
      caret = text.length - 1;
    }
  }
  replaceText(state.from, state.to, text, state.from + caret);
}

function insertSnippet(snippet, caretOffset) {
  const area = areaRef.value;
  if (!area) return;
  let from = area.value.length;
  let to = from;
  if (document.activeElement === area) {
    from = area.selectionStart || 0;
    to = area.selectionEnd || from;
  } else {
    from = Math.max(0, Math.min(lastCaret.value, area.value.length));
    to = from;
  }
  const offset =
    caretOffset === undefined || caretOffset === ''
      ? snippet.length
      : Math.max(0, Math.min(Number(caretOffset), snippet.length));
  replaceText(from, to, snippet, from + offset);
}

function openCompletion() {
  const area = areaRef.value;
  if (!area) return;
  area.focus({ preventScroll: true });
  const caret = Math.max(0, Math.min(lastCaret.value, area.value.length));
  area.setSelectionRange(caret, caret);
  updateCompletion(true);
}

defineExpose({ insertSnippet, openCompletion, focus: () => areaRef.value?.focus() });
</script>

<template>
  <div ref="shellRef" class="code-shell">
    <pre ref="gutterRef" class="code-gutter">{{ gutterText }}</pre>
    <textarea
      ref="areaRef"
      class="code-input"
      :value="modelValue"
      spellcheck="false"
      autocomplete="off"
      @input="onInput"
      @scroll="onScroll"
      @keydown="onKeydown"
      @click="rememberCaret"
      @keyup="rememberCaret"
      @select="rememberCaret"
      @blur="closeCompletion"
    ></textarea>
    <div v-if="completion" class="completion-menu" :style="completionStyle" role="listbox" aria-label="脚本补全">
      <div class="completion-heading">{{ completionHeading }}</div>
      <button
        v-for="(option, index) in completion.options"
        :key="`${option.label}-${index}`"
        type="button"
        class="completion-item"
        :class="{ active: index === completion.index }"
        @mousedown.prevent="pick(index)"
      >
        <span class="completion-kind" :class="`completion-kind-${option.kind}`">{{ kindLabel(option.kind) }}</span>
        <span class="completion-main">
          <span class="completion-label">{{ option.label }}</span>
          <span v-if="option.detail" class="completion-detail">{{ option.detail }}</span>
        </span>
        <span v-if="option.description" class="completion-description">{{ option.description }}</span>
      </button>
      <div class="completion-foot">↑↓ 选择 · Enter/Tab 插入 · Esc 关闭</div>
    </div>
  </div>
</template>
