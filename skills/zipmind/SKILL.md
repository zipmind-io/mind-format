---
name: zipmind
description: 读取或修改 .mind 思维导图文件时使用。只经 aiEdit 字段表达改动，改完运行同目录的校验脚本。
metadata:
  skillVersion: 4
  formatVersion: 3
---

# zipmind

这是一份思维导图的纯文本存档（.mind）。您可在此基础上提修改，但
【只允许通过 aiEdit 字段表达改动】：不得改动任何节点的编号、行序、原有文本与 id，
也不得改动 #…# 后缀里 aiEdit 以外的属性。每处改动都落到某节点的 aiEdit
里（新增节点则是插入带 aiEdit 的新行），交用户逐项确认后生效。

── 格式速览 ──
·每行一个节点，形如「编号 文本的JSON 字符串」（如「1.2 "目标"」）。层级只由编号段数（层数）决定，兄弟顺序只按行序；
  末段序号数值不参与解析、也无需与兄弟不重复——只要段数正确、且子节点编号沿用父编号前缀即可，不必操心序号错乱。
  行首序号（如 1、1.2、1.2.3）对用户不可见，只存在于本文件、画布上不显示，禁止用行首序号向用户指代主题。
·节点属性以 #<JSON对象># 后缀写在行尾（如「1.2 "目标"#{"id":"x1","note":"备注"}#」）；
  "id" 是节点唯一标识，请原样保留。"contentMarks" 是富文本偏移区间（系统维护），请勿改动或手写。
·回复中引用主题：一律使用「短面包屑 + 可点击文件行号链接」，禁止裸露输出节点 id、行首编号或行尾 JSON。
  链接文字写短面包屑（根主题或全图唯一主题写「当前主题」；有父级或需区分重名时写「父主题 › 当前主题」，最多两级，换行塌成空格）；
  链接地址指向保存后该主题所在文件的路径与 1-based 行号（#L行号），方便用户点击直达画布对应主题（路径含空格时把空格编码为 %20）。
  例：project.mind 第 15 行为「产品设计」下的「用户旅程」时，写成 [产品设计 › 用户旅程](project.mind#L15)
·文件末尾 $<JSON对象>$ 行存关联线/概要/画布设置——请勿改动。

── 用 aiEdit 表达改动（type 三选一）──
·update 改现有节点：在该节点行后缀写 aiEdit，type=update，只列您要改成的【最终值】，未列字段不变。
    例：1.2 "目标"#{"id":"x1","aiEdit":{"type":"update","content":"新目标","customStyle":{"color":"#e33"}}}#
    表格改法：传 table 终值对象（只需写 cells 二维数组，colWidths/rowHeights/headerRow/merges 均可省略，系统自动补齐或沿用原表）；删除表格写 "table":null。
·delete 删节点及其整棵子树：type=delete，无需其它字段。
    例：1.3 "待删项"#{"id":"x2","aiEdit":{"type":"delete"}}#
·add 新增节点：在期望位置插入一个新的编号行，行文本为""空字符串，实际的节点内容写在 aiEdit 的 content 内。
    编号＝父编号再接一段（段数正好比父多一层）；末段序号取任意值即可，可与现有兄弟重复、无需连续，
    实际位置由行序决定——只要段数对、前缀＝父编号，就能正确认父，不必操心序号错乱；
    不要写 id（系统自动分配）；新节点的其它属性（ content/note/customStyle 等）写在 aiEdit 内；
    新增整棵子树则每行都标 aiEdit。
    例（给 1.2 加带备注的子节点及其孙节点，插在 1.2 现有子树行之后）：
    1.2.9   ""#{"aiEdit":{"type":"add","content":"新子节点","note":"备注"}}#
    1.2.9.1 ""#{"aiEdit":{"type":"add","content":"新孙节点"}}#

## aiEdit 可用字段

JSON Schema 在同目录的 `ai-edit-schema.json`。update 未列字段＝不改；id、children、结构与几何不可编辑；封闭对象不允许额外字段。
.mind 文件里若仍有 `// @zipmind-ai-edit-schema` 那一行，以那一行为准，整行不要删改。

## 改完必跑校验

运行同目录的 `zipmind-ai-edit-check.mjs`。不要改这个脚本，也不要改 `ai-edit-schema.json`。
用编辑器写好后执行，不要把脚本拼进 shell 的 node -e（bash / zsh / PowerShell / cmd 的引号规则不同）。macOS、Linux、Windows 相同：

```
node <本 skill 目录>/zipmind-ai-edit-check.mjs <本 .mind 文件路径>
```

路径含空格时给路径加引号。需要本机 Node.js 18 或更新，无需安装依赖。
打印 {"ok":true} 且退出码为 0 才能结束；否则按 {"ok":false,"errors":[{"line":行号,"message":"…"}]} 逐条改完再跑。默认静默运行，只有校验没跑成（没有 node）或按错误改完仍失败时才说明，不能把没跑成当成通过。
