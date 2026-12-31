export function extractLibraryMethods(code) {
  const text = String(code ?? '');
  const found = findTopLevelReturnObject(text);
  if (!found) return [];
  const close = findMatchingBrace(text, found);
  if (close < 0) return [];
  const methods = splitObjectMembers(text, found + 1, close)
    .map(parseObjectMember)
    .filter(Boolean);
  const seen = new Set();
  return methods.filter((method) => {
    if (seen.has(method.name)) return false;
    seen.add(method.name);
    return true;
  });
}

function findTopLevelReturnObject(source) {
  let depth = 0;
  let candidate = -1;
  for (let index = 0; index < source.length; index += 1) {
    const skipped = skipLiteralOrComment(source, index);
    if (skipped > index) {
      index = skipped - 1;
      continue;
    }
    const char = source[index];
    if (char === '{') {
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth !== 0 || !isWordAt(source, index, 'return')) continue;
    let open = skipTrivia(source, index + 6);
    if (source[open] === '(') open = skipTrivia(source, open + 1);
    if (source[open] === '{') candidate = open;
  }
  return candidate;
}

function findMatchingBrace(source, open) {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    const skipped = skipLiteralOrComment(source, index);
    if (skipped > index) {
      index = skipped - 1;
      continue;
    }
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function splitObjectMembers(source, start, end) {
  const members = [];
  let segmentStart = start;
  let parens = 0;
  let brackets = 0;
  let braces = 0;
  for (let index = start; index < end; index += 1) {
    const skipped = skipLiteralOrComment(source, index);
    if (skipped > index) {
      index = skipped - 1;
      continue;
    }
    const char = source[index];
    if (char === '(') parens += 1;
    else if (char === ')') parens = Math.max(0, parens - 1);
    else if (char === '[') brackets += 1;
    else if (char === ']') brackets = Math.max(0, brackets - 1);
    else if (char === '{') braces += 1;
    else if (char === '}') braces = Math.max(0, braces - 1);
    else if (char === ',' && parens === 0 && brackets === 0 && braces === 0) {
      const member = source.slice(segmentStart, index).trim();
      if (member) members.push(member);
      segmentStart = index + 1;
    }
  }
  const tail = source.slice(segmentStart, end).trim();
  if (tail) members.push(tail);
  return members;
}

function parseObjectMember(raw) {
  const { description, rest } = consumeLeadingComments(raw);
  let body = rest.trim();
  if (!body || body.startsWith('...')) return null;
  let isAsync = false;
  const asyncMatch = body.match(/^async\s+/);
  if (asyncMatch) {
    isAsync = true;
    body = body.slice(asyncMatch[0].length).trimStart();
  }
  const accessorMatch = body.match(/^(get|set)\s+(?=[A-Za-z_$])/);
  const accessor = accessorMatch ? accessorMatch[1] : '';
  if (accessorMatch) body = body.slice(accessorMatch[0].length).trimStart();

  let name = '';
  let keyEnd = 0;
  const first = body[0];
  if (first === '"' || first === "'") {
    const end = findStringEnd(body, 0);
    if (end < 0) return null;
    name = body.slice(1, end);
    keyEnd = end + 1;
  } else {
    const match = body.match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
    if (!match) return null;
    name = match[0];
    keyEnd = name.length;
  }
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) return null;

  const tail = body.slice(keyEnd).trimStart();
  if (tail.startsWith('(')) {
    const open = body.indexOf('(', keyEnd);
    const close = findMatchingParen(body, open);
    if (close < 0) return null;
    const parameters = normalizeParameters(body.slice(open + 1, close));
    return {
      name,
      signature: `${isAsync ? 'async ' : ''}${name}(${parameters})`,
      description,
      call: !accessor,
      async: isAsync
    };
  }
  if (tail.startsWith(':')) {
    const valueStart = body.indexOf(':', keyEnd) + 1;
    let value = body.slice(valueStart).trim();
    let valueAsync = false;
    const valueAsyncMatch = value.match(/^async\s+/);
    if (valueAsyncMatch) {
      valueAsync = true;
      value = value.slice(valueAsyncMatch[0].length).trimStart();
    }
    const callable = parseFunctionValue(value);
    return {
      name,
      signature: callable
        ? `${valueAsync ? 'async ' : ''}${name}(${callable})`
        : name,
      description,
      call: Boolean(callable),
      async: valueAsync
    };
  }
  return {
    name,
    signature: name,
    description,
    call: false,
    async: false
  };
}

function parseFunctionValue(value) {
  if (value.startsWith('function')) {
    const open = value.indexOf('(');
    if (open < 0) return '';
    const close = findMatchingParen(value, open);
    return close < 0 ? '' : normalizeParameters(value.slice(open + 1, close));
  }
  if (value.startsWith('(')) {
    const close = findMatchingParen(value, 0);
    return close < 0 ? '' : normalizeParameters(value.slice(1, close));
  }
  const single = value.match(/^[A-Za-z_$][A-Za-z0-9_$]*\s*=>/);
  if (single) return single[0].replace(/=>$/, '').trim();
  return '';
}

function findMatchingParen(source, open) {
  if (open < 0) return -1;
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    const skipped = skipLiteralOrComment(source, index);
    if (skipped > index) {
      index = skipped - 1;
      continue;
    }
    if (source[index] === '(') depth += 1;
    if (source[index] === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function normalizeParameters(parameters) {
  return String(parameters || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .trim();
}

function consumeLeadingComments(raw) {
  let index = 0;
  let description = '';
  while (index < raw.length) {
    while (index < raw.length && /\s/.test(raw[index])) index += 1;
    if (raw.startsWith('//', index)) {
      const end = raw.indexOf('\n', index);
      const line = raw.slice(index + 2, end < 0 ? raw.length : end).trim();
      if (!description && line) description = line;
      index = end < 0 ? raw.length : end + 1;
      continue;
    }
    if (raw.startsWith('/*', index)) {
      const end = raw.indexOf('*/', index + 2);
      if (end < 0) break;
      const text = firstCommentLine(raw.slice(index + 2, end));
      if (!description && text) description = text;
      index = end + 2;
      continue;
    }
    break;
  }
  return { description, rest: raw.slice(index) };
}

function firstCommentLine(body) {
  const lines = body
    .split('\n')
    .map((line) => line.replace(/^\s*\*?\s?/, '').trim())
    .filter(Boolean);
  return lines.find((line) => !line.startsWith('@')) || '';
}

function findStringEnd(source, open) {
  const quote = source[open];
  for (let index = open + 1; index < source.length; index += 1) {
    if (source[index] === '\\') {
      index += 1;
      continue;
    }
    if (source[index] === quote) return index;
  }
  return -1;
}

function skipLiteralOrComment(source, index) {
  const char = source[index];
  const next = source[index + 1];
  if (char === '/' && next === '/') {
    const end = source.indexOf('\n', index + 2);
    return end < 0 ? source.length : end;
  }
  if (char === '/' && next === '*') {
    const end = source.indexOf('*/', index + 2);
    return end < 0 ? source.length : end + 2;
  }
  if (char === '"' || char === "'" || char === '`') {
    const end = findStringEnd(source, index);
    return end < 0 ? source.length : end + 1;
  }
  return -1;
}

function skipTrivia(source, index) {
  let cursor = index;
  while (cursor < source.length) {
    while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1;
    if (source.startsWith('//', cursor)) {
      const end = source.indexOf('\n', cursor + 2);
      cursor = end < 0 ? source.length : end + 1;
      continue;
    }
    if (source.startsWith('/*', cursor)) {
      const end = source.indexOf('*/', cursor + 2);
      cursor = end < 0 ? source.length : end + 2;
      continue;
    }
    break;
  }
  return cursor;
}

function isWordAt(source, index, word) {
  if (source.slice(index, index + word.length) !== word) return false;
  const before = source[index - 1];
  const after = source[index + word.length];
  return !(before && /[A-Za-z0-9_$]/.test(before)) && !(after && /[A-Za-z0-9_$]/.test(after));
}
