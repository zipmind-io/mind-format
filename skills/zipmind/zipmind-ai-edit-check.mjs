// Zero-dependency .mind aiEdit validator (Node.js >= 18)
import { readFileSync } from "node:fs";
var LINE_BREAK = String.fromCharCode(10);
var KNOWN = new Set(["type", "properties", "required", "enum", "additionalProperties", "propertyNames", "items", "anyOf", "description", "default", "$schema", "title"]);
var TYPES = new Set(["object", "array", "string", "number", "boolean", "integer", "null"]);
var fail = (errors) => {
  console.log(JSON.stringify({ ok: false, errors }));
  process.exit(1);
};
var isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var assertKnownSchema = (schemaNode) => {
  const walk = (node) => {
    if (!isObject(node))
      return;
    for (const key of Object.keys(node))
      if (!KNOWN.has(key))
        throw new Error(key);
    if (node.type !== undefined) {
      const types = Array.isArray(node.type) ? node.type : [node.type];
      for (const item of types)
        if (typeof item !== "string" || !TYPES.has(item))
          throw new Error("type:" + item);
    }
    if (Array.isArray(node.items))
      throw new Error("items[]");
    if (isObject(node.properties))
      for (const sub of Object.values(node.properties))
        walk(sub);
    if (node.items)
      walk(node.items);
    if (Array.isArray(node.anyOf))
      for (const sub of node.anyOf)
        walk(sub);
    if (isObject(node.additionalProperties))
      walk(node.additionalProperties);
    if (node.propertyNames)
      walk(node.propertyNames);
  };
  walk(schemaNode);
};
var typeOk = (data, type) => {
  const types = Array.isArray(type) ? type : [type];
  return types.some((item) => {
    if (item === "object")
      return isObject(data);
    if (item === "array")
      return Array.isArray(data);
    if (item === "string")
      return typeof data === "string";
    if (item === "number")
      return typeof data === "number" && Number.isFinite(data);
    if (item === "integer")
      return Number.isInteger(data);
    if (item === "boolean")
      return typeof data === "boolean";
    if (item === "null")
      return data === null;
    return false;
  });
};
var validate = (data, schemaNode, path, out) => {
  if (schemaNode.anyOf) {
    for (const sub of schemaNode.anyOf) {
      const before = out.length;
      validate(data, sub, path, out);
      if (out.length === before)
        return;
      out.length = before;
    }
    out.push(path + ": 不符合任一允许的类型");
    return;
  }
  if (schemaNode.enum && !schemaNode.enum.some((item) => item === data)) {
    out.push(path + ": 必须是 " + schemaNode.enum.join(" | "));
    return;
  }
  if (schemaNode.type !== undefined && !typeOk(data, schemaNode.type)) {
    const shown = Array.isArray(schemaNode.type) ? schemaNode.type.join("|") : schemaNode.type;
    out.push(path + ": 期望 " + shown);
    return;
  }
  if (isObject(data) && (schemaNode.properties || schemaNode.required || schemaNode.additionalProperties !== undefined || schemaNode.propertyNames)) {
    const props = schemaNode.properties || {};
    for (const key of schemaNode.required || [])
      if (data[key] === undefined)
        out.push(path + "." + key + ": 缺少必填字段");
    for (const key of Object.keys(data)) {
      if (Object.prototype.hasOwnProperty.call(props, key))
        validate(data[key], props[key], path + "." + key, out);
      else if (schemaNode.additionalProperties === false)
        out.push(path + "." + key + ": 不允许的字段");
      else if (isObject(schemaNode.additionalProperties))
        validate(data[key], schemaNode.additionalProperties, path + "." + key, out);
    }
    if (schemaNode.propertyNames)
      for (const key of Object.keys(data))
        validate(key, schemaNode.propertyNames, path + " 的键 " + JSON.stringify(key), out);
  }
  if (Array.isArray(data) && schemaNode.items && !Array.isArray(schemaNode.items))
    data.forEach((item, index) => validate(item, schemaNode.items, path + "[" + index + "]", out));
};
var extractProps = (rest) => {
  if (rest.endsWith("}#")) {
    for (let i = rest.lastIndexOf("#{");i >= 0; i = i === 0 ? -1 : rest.lastIndexOf("#{", i - 1)) {
      for (const body of [rest.slice(i + 1, -1), rest.slice(i + 2, -2)]) {
        try {
          const props = JSON.parse(body);
          if (isObject(props))
            return { text: rest.slice(0, i), props, bad: false };
        } catch {}
      }
    }
    return { text: rest, props: null, bad: true };
  }
  if (rest.includes("#")) {
    try {
      const parsed = JSON.parse(rest.trim());
      if (typeof parsed === "string")
        return { text: rest, props: null, bad: false };
    } catch {}
    return { text: rest, props: null, bad: true };
  }
  return { text: rest, props: null, bad: false };
};
var file = process.argv[2];
if (!file)
  fail([{ line: 0, message: "用法: node zipmind-ai-edit-check.mjs <file.mind>" }]);
var text;
try {
  text = readFileSync(file, "utf8");
} catch {
  text = fail([{ line: 0, message: "无法读取文件" }]);
}
var lines = text.split(LINE_BREAK);
var schema = null;
var schemaLine = 0;
for (let i = 0;i < lines.length; i++) {
  const line = lines[i].replace(/\r$/, "");
  const matched = /^(?:\/{2}|#) @zipmind-ai-edit-schema (.+)$/.exec(line);
  if (!matched)
    continue;
  schemaLine = i + 1;
  try {
    const parsed = JSON.parse(matched[1]);
    if (!isObject(parsed))
      fail([{ line: schemaLine, message: "@zipmind-ai-edit-schema 那一行不是 JSON 对象" }]);
    schema = parsed;
  } catch {
    fail([{ line: schemaLine, message: "@zipmind-ai-edit-schema 那一行 JSON 无法解析" }]);
  }
  break;
}
var siblingSchema = () => {
  const scriptPath = process.argv[1] || "";
  const slash = Math.max(scriptPath.lastIndexOf("/"), scriptPath.lastIndexOf("\\"));
  if (!scriptPath || slash < 0)
    fail([{ line: 0, message: "找不到 @zipmind-ai-edit-schema，也没有同目录的 ai-edit-schema.json" }]);
  const sep = scriptPath.lastIndexOf("\\") > scriptPath.lastIndexOf("/") ? "\\" : "/";
  const schemaPath = scriptPath.slice(0, slash) + sep + "ai-edit-schema.json";
  let raw;
  try {
    raw = readFileSync(schemaPath, "utf8");
  } catch {
    raw = fail([{ line: 0, message: "找不到 @zipmind-ai-edit-schema，也读不到同目录的 ai-edit-schema.json" }]);
  }
  try {
    const parsed = JSON.parse(raw);
    if (!isObject(parsed))
      fail([{ line: 0, message: "ai-edit-schema.json 不是 JSON 对象" }]);
    return parsed;
  } catch {
    return fail([{ line: 0, message: "ai-edit-schema.json 无法解析" }]);
  }
};
var aiEditSchema = schema ?? siblingSchema();
try {
  assertKnownSchema(aiEditSchema);
} catch (e) {
  const name = e instanceof Error ? e.message : String(e);
  fail([{ line: schemaLine, message: "schema 含未实现的关键字 " + name + "，拒绝静默放过" }]);
}
var errors = [];
var seen = new Set;
for (let i = 0;i < lines.length; i++) {
  const line = lines[i].replace(/\r$/, "");
  const lineNo = i + 1;
  if (!line.trim())
    continue;
  const matched = /^(\d+(?:\.\d+)*)\.?\s*(.*)$/.exec(line);
  if (!matched)
    continue;
  const segments = matched[1].split(".");
  const extracted = extractProps(matched[2]);
  if (extracted.bad) {
    errors.push({ line: lineNo, message: "行尾属性 JSON 无法解析" });
    seen.add(segments.join("."));
    continue;
  }
  const props = extracted.props;
  const edit = props ? props.aiEdit : undefined;
  const editObj = isObject(edit) ? edit : null;
  if (edit !== undefined) {
    const local = [];
    validate(edit, aiEditSchema, "aiEdit", local);
    for (const message of local)
      errors.push({ line: lineNo, message });
  }
  if (editObj && editObj.table !== undefined) {
    if (editObj.table === null) {
      if (editObj.type === "add")
        errors.push({ line: lineNo, message: "aiEdit.table: add 行不能写 null" });
    } else if (isObject(editObj.table) && Array.isArray(editObj.table.cells)) {
      const cells = editObj.table.cells;
      const rows = cells.length;
      const cols = Math.max(0, ...cells.map((row) => Array.isArray(row) ? row.length : 0));
      if (rows === 0 || cols === 0)
        errors.push({ line: lineNo, message: "aiEdit.table.cells: 至少需要 1 行 1 列" });
      else if (Array.isArray(editObj.table.merges)) {
        editObj.table.merges.forEach((m, idx) => {
          if (!isObject(m))
            return;
          const { row, col, rowSpan, colSpan } = m;
          const ints = [row, col, rowSpan, colSpan].every((v) => typeof v === "number" && Number.isInteger(v));
          if (!ints || row < 0 || col < 0 || rowSpan < 1 || colSpan < 1) {
            errors.push({ line: lineNo, message: "aiEdit.table.merges[" + idx + "]: 行列与跨度必须为合法整数" });
          } else if (rowSpan === 1 && colSpan === 1) {
            errors.push({ line: lineNo, message: "aiEdit.table.merges[" + idx + "]: 至少跨越 2 格" });
          } else if (row + rowSpan > rows || col + colSpan > cols) {
            errors.push({ line: lineNo, message: "aiEdit.table.merges[" + idx + "]: 合并范围超出表格边界" });
          }
        });
      }
    }
  }
  if (editObj && editObj.type === "add") {
    let empty = false;
    try {
      empty = JSON.parse(extracted.text.trim()) === "";
    } catch {
      empty = false;
    }
    if (!empty)
      errors.push({ line: lineNo, message: 'add 行文本必须是空字符串 ""' });
    const propKeys = props ? Object.keys(props) : [];
    if (propKeys.length !== 1 || propKeys[0] !== "aiEdit")
      errors.push({ line: lineNo, message: "add 行后缀只能有 aiEdit" });
    const parent = segments.slice(0, -1).join(".");
    if (segments.length < 2 || !seen.has(parent))
      errors.push({ line: lineNo, message: "add 的编号前缀对不上已有父行，或不是正好深一层" });
  } else if (editObj && editObj.type === "delete") {
    const editKeys = Object.keys(editObj);
    if (editKeys.length !== 1 || editKeys[0] !== "type")
      errors.push({ line: lineNo, message: "delete 的 aiEdit 只能有 type" });
  }
  if (edit !== undefined && (!editObj || editObj.type !== "add") && (!props || typeof props.id !== "string" || !props.id))
    errors.push({ line: lineNo, message: "带 aiEdit 的已有节点必须保留字符串 id" });
  seen.add(segments.join("."));
}
if (errors.length)
  fail(errors);
console.log(JSON.stringify({ ok: true }));
