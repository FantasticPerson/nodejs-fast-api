# ROADMAP

更新时间：2026-12-31

## 当前阶段

单机 MVP 已实现，前端已完成 Vue 3 + Element Plus 拆分与 Apifox 风格工作台视觉重构。当前处于「真实数据库联调与专项浏览器验收待完成」阶段。

当前版本可以在没有数据库驱动时启动管理台骨架，但 MySQL / Oracle 的实际连接、元数据读取、SQL 执行和 CRUD 运行仍需在具备数据库与驱动的环境验证。

## 已完成

- 目录拆分为 `backend/` 与 `frontend/`：后端继续使用现有 Node.js HTTP 层，前端迁移到 Vue 3、Vue Router、Element Plus 和 Vite。
- 保持 `/magic`、`/manual`、`/magic/api/*`、`/openapi/*` 路径不变；Vite 构建产物输出到 `public/`，服务端统一回退到 `public/index.html` 交给 Vue Router。
- 操作手册迁移到 `frontend/src/views/ManualView.vue`，`/manual` 由 Vue 路由渲染，不再依赖独立 `manual.html`/`manual.js`。
- 管理台页面、弹窗和业务动作迁移为 Vue 组件与集中 action/store 模块，代码编辑器补全能力保留。
- 管理台与操作手册视觉统一到 Element Plus 设计令牌：主色、中性色、语义色、边框、圆角、字体和深色主题均复用 EP 变量；移除暖色背景与旧原生输入框覆盖，表单恢复 EP 原生轮廓和焦点样式。
- 管理台视觉进一步收口为 Element Plus 控制台风格：收紧页头、指标卡、分组列表、数据源卡、接口文档和编辑页的信息密度，侧栏导航改为图标加中文标签，顶栏增加当前页面提示，并移除弹窗中的英文小标题。
- 管理台按 Apifox 工作台方向重构：`frontend/src/styles/workbench.css` 作为 Element Plus 之上的主题层，统一紫蓝强调色、浅灰工作区、224px 紧凑侧栏、52px 顶栏、单卡片指标区和表格化接口列表；数据源、接口文档、编辑页、弹窗、日志、共享脚本与深色主题同步收口。
- 工作台 UI 体验进一步打磨：拉开浅灰画布与纯白卡片微阴影层次、拉齐全局可读字号并统一接口文档 cURL 为深色代码块；数据源弹窗按 MySQL / Oracle 动态切换字段并移除重复连接结果展示；接口编辑页支持吸顶页头、路径前方法徽章与按需显示调试分页；侧栏补充数量角标、顶栏补充 SVG 图标，列表页移除重复列标签，调用日志新增状态筛选与搜索，接口文档新增关键词搜索，并同步更新 `/manual` 操作手册。
- 操作手册改为文档式视觉：扁平左侧目录、文字式标题区和细分割线，移除大卡片 Hero 与多余阴影，表格、提示、代码块和 FAQ 密度与工作台一致。
- 移动端布局完成专项修正：900px 下侧栏改为横向导航且不再被网格拉伸，390px 下编辑器标题恢复 22px、进入编辑页自动回到顶部，页面无横向溢出。
- Node.js ESM 服务端、管理台视图与静态资源路由。
- 管理台接口：数据源、接口定义、SQL 预览、SQL 执行、日志和 OpenAPI JSON。
- 状态持久化迁移到 SQLite：数据源、接口、参数和调用统计分表存储，配置写入不再全量重写 JSON 文件。
- 首次启动支持从旧 `data/state.json` 在单个事务中导入 SQLite；失败回滚并保留旧文件，初始化标记防止重复导入。
- `/openapi/*` 运行时改为读取内存路由索引，不再每个请求克隆全量状态；调用统计在内存累加并每 5 秒批量刷新 SQLite。
- Node.js 运行要求更新为 `>= 22.14`，使用内置 `node:sqlite`，不增加额外运行时依赖。
- 一键生成列表、详情、新增、更新、删除接口；MySQL / Oracle SQL 生成测试通过。
- Oracle 11g 兼容的 `ROWNUM` 分页绑定顺序和结果字段清理测试通过。
- Oracle `Y/N` 可空字段、大写元数据字段和主键读取测试通过。
- Oracle 11g 元数据分支已避开 12c 才有的 `IDENTITY_COLUMN`，并有测试覆盖。
- `node-oracledb` Thick 模式初始化配置和单次初始化测试通过。
- MySQL 与 Oracle 数据源同时存在、同时初始化并分别提供接口的处理器级测试通过。
- `#{name}` 安全绑定、`${name}` 显式原样拼接开关及模板错误测试。
- `<if>`、`<choose>`、`<foreach>`、`<set>`、`<where>` 动态 SQL 标签测试。
- 参数位置、类型转换、必填校验、默认值和分页参数测试。
- 查询超时：全局 `QUERY_TIMEOUT_MS`、接口级 `timeoutMs`、分页共享总预算、HTTP 504 / `DB_QUERY_TIMEOUT` 响应，以及 MySQL 连接销毁和 Oracle `callTimeout` / `breakExecution()` 中断路径。
- 管理台编辑页支持配置接口超时，管理 API 保存并回显 `timeoutMs`。
- Oracle 非查询语句启用 `autoCommit`，通过驱动选项测试确认 DML 执行后提交。
- 数据源支持持久化只读设置；运行时对非查询 SQL 返回 HTTP 403 / `DATASOURCE_READ_ONLY`，只读数据源的 CRUD 生成仅保留查询接口。
- 接口新增 `sql` / `script` 双引擎；脚本接口在独立 Worker 中执行，通过受控 `ctx` 提供参数、数据库、事务、外部 HTTP、共享脚本库和插件调用。
- 脚本接口新增 `api` / `ctx.api` 内部接口调用，支持 `request` 与 `get/post/put/patch/delete`，直接调用平台内已启用接口并按声明位置映射 query、body、header 参数；返回目标接口原始业务数据，带未启用目标校验、循环调用检测、8 层调用链限制和 Worker 错误状态码传递。
- 业务脚本第三方 HTTP 调用新增 `http.request` 与 `get/post/put/patch/delete` 快捷方法，支持 `options.query` 查询参数对象、数组多值、自动 JSON body、白名单配置提示和更明确的错误提示；继续要求接口开启「允许外部 HTTP」并命中 `SCRIPT_HTTP_ALLOWLIST`。
- 接口编辑页新增 AI 辅助编写：通过服务端代理调用 OpenAI Chat Completions 兼容服务，支持 SQL / JavaScript 脚本生成、参考数据表多选（最多 8 张，用于关联查询）、数据库类型与实际版本上下文（MySQL `VERSION()` / Oracle `product_component_version`）、已启用共享脚本的方法签名上下文、结果预览与一键替换；密钥不回传浏览器，SQL / 脚本结果先校验模板、语法和只读规则，未配置时保持普通编辑流程可用。
- 修复 Oracle 数据源「浏览表」报 `ORA-00923`：Oracle 保留字 `comment` 曾被用作未加引号的别名，且 `ALL_TABLES` / `USER_TABLES` 不包含 `COMMENTS` 列；现改用 `ALL_TAB_COMMENTS` / `USER_TAB_COMMENTS` 左连接并以 `table_comment` 别名读取表、视图注释。
- 接口列表使用分组下拉框：默认选中「默认分组」，自定义分组自动进入选项并显示接口数量；编辑接口时分组字段支持选择已有分组或手动输入。
- 新增内置操作手册：管理台侧边栏可打开 `/manual`，覆盖数据源、CRUD、接口分组、SQL / 脚本接口、共享脚本、调试、文档和排错；项目 `AGENTS.md` 已要求功能变更同步更新手册。
- 脚本数据库操作由主进程 RPC 执行，支持 MySQL / Oracle 手动事务，提交失败和脚本异常自动回滚。
- 共享脚本库支持管理台 CRUD、启停、描述、版本快照和历史恢复；接口与共享脚本每次保存都会追加版本，不覆盖旧版本。
- 脚本编辑器新增上下文补全：参数、`ctx` / `db` / `http` / `plugins` / `logger` API、已启用共享脚本及其方法按输入位置提示；支持键盘选择、手动触发和速查卡插入。
- 脚本接口支持执行超时、Worker 内存上限、返回结果大小上限、事务清理和 `SCRIPT_TIMEOUT` 错误。
- 外部 HTTP 默认关闭，接口显式开启后还需命中 `SCRIPT_HTTP_ALLOWLIST`；默认响应体上限 1 MB。
- 服务端插件从 `PLUGINS_DIR` 加载，只允许部署人员通过文件维护，不提供管理台上传入口。
- SQLite schema 升级到 v3，新增接口引擎、脚本代码、HTTP 开关、接口版本表、共享脚本表和共享脚本版本表；v2 数据库自动补列并回填接口版本。
- 修复只读 SQL 分类对外层括号、括号主查询、多个 CTE、CTE 列别名和带 `UNION` 的首个 CTE 分支的误判；写语句和写 CTE 仍会被拒绝。
- 修复 ESM 加载 CommonJS `oracledb` 时未解包 `default`、导致 `initOracleClient` 不可用的问题。
- 增加 Oracle 独立连接诊断脚本，输出 Thick 模式状态和真实账号认证结果。
- 修复 Oracle 连接池在认证失败时仍被缓存、导致修正密码后持续报 `ORA-01017` 的问题；连接池只在成功建立认证连接后缓存，草稿测试使用临时池并在结束后关闭。
- Oracle 数据源增加服务名 / SID 连接方式选择，SID 使用 `HOST:PORT:SID` 拼接；相应连接串、临时池和 SID 配置均有单元测试覆盖。
- 修复管理台 Oracle 服务名连接方式因后端大小写归一化错误而被拒绝的问题；`serviceName`、`service_name` 均保存为规范值 `serviceName`。
- Oracle `CLOB` / `NCLOB` 结果不再把驱动 `Lob` 流对象直接交给 JSON 序列化；长 CLOB 按 32767 字符分块读取并拼接为字符串，覆盖 `GETCLOBVAL()` 和嵌套结果字段。
- 修复 Oracle「浏览表」在未配置 Schema 时因用户名与当前 schema 不一致而返回空列表的问题：默认读取当前 schema 的 `USER_TABLES` / `USER_VIEWS`，显式 Schema 时读取 `ALL_TABLES` / `ALL_VIEWS`，并补充 Oracle 表列表单元测试与空状态提示。
- 管理台样式移除 Chrome 102 不支持的 `color-mix()` 等语法，暗黑模式背景、边框和提示色改为兼容的静态主题变量；SQL 编辑器选区改为高对比固定颜色。
- 管理台标签页图标替换为与侧边栏一致的紫渐变品牌标，并通过图标 URL 版本参数避开浏览器旧缓存。
- 管理 API 本机回环限制及 `ADMIN_TOKEN` 鉴权测试。
- 生成接口的 `OPENAPI_TOKEN` 鉴权与 CORS 实现。
- AES-256-GCM 数据源密码加密、密钥文件权限和响应脱敏测试。
- OpenAPI 3.0 文档生成测试。
- 内存调用日志，最多保留 200 条。
- 管理台主题切换图标改用可正常渲染的实心弯月路径，并增加渲染断言；已在 Chrome 中强制刷新后实测浅色月亮与深色太阳图标均可显示、可切换。
- README 使用文档与本路线图。
- 内网离线部署文档，覆盖 Node.js、Oracle Instant Client、Oracle 11g Thick 模式、离线 npm cache、systemd、日志与排障。

## 已实现，待真实数据库验证

- MySQL / Oracle 连接池与参数绑定适配。
- MySQL `information_schema` 与 Oracle `all_tab_columns` / `all_constraints` 真实查询。
- 数据源连接测试、表列表读取和表结构读取。
- CRUD 接口在真实数据库中的执行结果。
- Oracle 真实数据库中的分页和 `COALESCE` NULL 绑定行为。
- 真实 MySQL / Oracle 11g 下的慢 SQL 超时中断、连接池恢复和 Oracle `breakExecution()` 行为。
- Oracle 真实数据库中的 DML 自动提交、回滚行为和连接池恢复。
- 真实 MySQL / Oracle 中的脚本 `db.transaction()` 提交、异常回滚和连接池恢复。

## 已实现，待 GitHub Actions 验证

- 手动触发 `Build Offline npm Cache` workflow，在 Ubuntu x86_64 runner 上生成项目专属 npm cache。
- workflow 会删除 `node_modules` 后用 `npm ci --offline` 重新安装，检查 MySQL/Oracle 驱动、Linux x64 Oracle 二进制并运行测试。
- 产物为 `fastapi-npm-cache.tgz` 与 SHA-256 文件，保留 30 天。
- 本地已完成 YAML 解析、`npm test` 和 `npm run check`；尚未在 GitHub Actions 实际运行。

## 待验证

- 使用真实 MySQL 8 执行连接测试、读取表结构、运行 CRUD 和分页查询。
- 使用真实 Oracle 11g / 12c+ 执行连接测试、读取元数据、运行 CRUD 和 `ROWNUM` 分页。
- 验证 Oracle 更新语句中的 `COALESCE` 与 NULL 绑定行为。
- 验证 Oracle 元数据返回字段大小写和默认 schema / connect string 组合。
- 验证驱动缺失、网络中断、认证失败和数据库错误不会泄露数据源密码。
- 在 GitHub Actions 手动运行离线 npm cache workflow，并确认 artifact 可下载。
- 在内网 Ubuntu 20.04 x86_64 上使用下载的 cache 执行 `npm ci --offline`，验证 MySQL/Oracle 驱动可加载。
- 使用内网目标 Oracle 账号在管理台完成连接测试、元数据读取和实际接口调用。

## 待办

- 为真实 MySQL / Oracle 联调补充可重复的测试环境说明或容器配置。
- 增加 Oracle 11g 真实分页、更新置空和元数据大小写的联调测试。
- 评估管理台对多用户、接口级权限、限流和持久化审计的需求。
- 评估将后端 Node 内置 `http` 迁移到 Fastify；当前仅完成目录拆分和前端重构，Fastify 迁移未开始。
- 增加反向代理示例和备份恢复脚本。

## 当前阻塞

- 当前沙箱无法解析 npm registry：`npm view mysql2 version` 返回 `ENOTFOUND registry.npmmirror.com`；已提供 GitHub Actions 构建路径，待实际运行验证。
- 真实 MySQL / Oracle 数据库环境仍未接入，数据库联调尚未完成。

## 已知限制

- 状态库使用 SQLite WAL，但应用仍以单进程内存缓存为准，不支持多实例并发管理；进程异常退出时最多丢失最近 5 秒的调用统计。
- Node 22 的 `node:sqlite` 仍标记为实验特性，当前版本和测试通过，但后续升级 Node 时需要复查 API 兼容性。
- 自动 CRUD 只支持单列主键；联合主键和无主键表需要自定义 SQL。
- Oracle 默认大写对象名，大小写混合的 quoted identifier 不是主要支持路径。
- Oracle 11g 必须使用 Thick 模式；由序列和触发器生成的主键不能从元数据中自动识别。
- 自动更新使用 `COALESCE` 保留旧值，因此不能把字段显式更新为 `NULL`。
- 没有多用户、角色权限、租户隔离、接口级限流和持久化审计。
- 查询超时依赖客户端中断；Oracle 11g 上的服务端 SQL 是否立即结束仍需真实数据库验证。
- `${name}` 原样拼接需要接口级显式开启，开启后仍存在 SQL 注入风险。
- 脚本 Worker 与 `vm` 提供执行隔离，但不是对完全不可信代码的强安全沙箱；脚本接口只应开放给可信管理员。
- 脚本代码以明文存储在 SQLite 中，不能写入密码、令牌或其他密钥。
- 插件属于可信服务端代码，可调用完整 Node.js 能力，只能由部署人员维护。
- `SCRIPT_HTTP_ALLOWLIST` 只限制目标域名，未覆盖 DNS rebinding 等高级 SSRF 场景。

## 最近验证

2026-12-31：

- `npm test`：97 项通过，0 失败（包含生产构建与全部单元测试）。
- `npm run build`：通过，Vite 产物写入 `public/`。
- 新增定向测试覆盖脚本 `api` / `ctx.api` 五种快捷方法、内部参数分发、SQL / 脚本接口跨引擎调用、返回原始数据、未启用目标、直接与间接循环调用、8 层调用链边界和错误状态码传递。
- 新增定向测试覆盖第三方 HTTP 的 `http.post`、`ctx.http.request`、query 数组展开、请求头、JSON body、`set-cookie` 过滤、非法 query 和 GET body 拒绝。
- Oracle 元数据测试确认浏览表 SQL 使用 `LEFT JOIN all_tab_comments` / `user_tab_comments`、`COALESCE(c.comments, '') AS table_comment`，不再使用保留字别名 `AS comment`，也不直接从 `all_tables` / `user_tables` 读取 `comments`。
- 使用临时 SQLite 库在 `127.0.0.1:43129` 实际启动服务，`/magic/api/health`、`/manual`、`/magic/api/bootstrap`、`/magic/api/openapi.json` 均返回 HTTP 200；真实调用 `/openapi/combine` 成功经 `api.get('/echo/7', ...)` 返回 `{ id: 7, extra: 'x', tenant: 't1' }`。
- 使用本地模拟第三方 HTTP 服务实测真实进程调用：脚本 `http.post` 成功返回 HTTP 200，query 为 `source=erp&tag=a&tag=b`，请求头 `x-request-source` 与 JSON body 均正确到达，响应未泄露 `set-cookie`。
- 使用 1440px 无头 Chrome 截图核对 `/manual` 新增「调用平台内接口」章节，以及 JavaScript 业务脚本编辑页的 `api.get` 按钮、速查卡和说明文字，均正常显示且无横向溢出。
- 使用 1440px 无头 Chrome 截图核对 `/manual` 新增「调用第三方接口」章节，以及编辑页 `http.post` 按钮、速查卡和 `SCRIPT_HTTP_ALLOWLIST` 白名单提示，均正常显示且无横向溢出。
- 新增 AI 服务专项测试覆盖 SQL / 脚本上下文拼装、数据源密码隔离、共享脚本与插件提示、代码围栏清理、SQL 模板与只读校验、JavaScript 语法校验、AI 密钥不出现在 bootstrap、上游错误、非 JSON 响应和超时中止。
- 数据库版本上下文测试覆盖 MySQL `SELECT VERSION()`、Oracle `product_component_version`、AI 提示词中的实际版本号、Oracle 11g 与 12c+ 差异策略，以及版本查询失败时降级为未知且不阻断生成。
- 共享脚本方法上下文测试覆盖方法名、参数签名、`async` 标记、前导注释说明、动态库未识别提示、停用库过滤和源码不泄露；解析逻辑抽到 `shared/script-methods.js`，前端补全与后端 AI 共用同一实现。
- 使用本地模拟 OpenAI 兼容服务实测真实进程：`/magic/api/ai/generate` 的 SQL 与脚本生成均返回 HTTP 200，请求命中 `/v1/chat/completions` 且携带配置的模型与 Bearer 密钥，bootstrap 不包含密钥，提示词不包含数据库密码。
- 使用 1440px 无头 Chrome 实测编辑页：打开「AI 写 SQL」/「AI 写脚本」面板、输入需求、生成结果、修改预览、替换编辑器代码均正常；截图核对新面板与 `/manual`「AI 辅助编写」章节无横向溢出。
- 多表关联专项验证通过：参考表多选同时选择 `ORDERS`、`CUSTOMERS`、`ORDER_ITEMS` 后，服务端提示词包含三张表字段与 JOIN 约束，生成 SQL 包含 `JOIN CUSTOMERS` 和 `LEFT JOIN ORDER_ITEMS`；1440px 截图确认多选标签折叠为 `+ 2`，后端单元测试覆盖 8 张上限、重复表名去重和非法 `tableNames` 拒绝。
- 真实 MySQL / Oracle 数据库连接仍未验证；内部接口调用的 SQL 目标使用模拟驱动验证，Oracle `ORA-00923` 修复依据 Oracle 官方保留字与数据字典视图定义并通过 SQL 语句级测试，待在真实 Oracle 环境复测浏览表。
- 真实第三方 AI 服务未验证；AI 链路使用本地 OpenAI 兼容模拟服务完成端到端验证，部署时需按实际服务填写 `AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL` 后复测。

2026-11-26：

- `npm test`：76 项通过，0 失败。
- `npm run check`、`git diff --check`：通过。
- `npm run build`：通过，Vite 产物写入 `public/`；产物包含 `frontend/src/styles/workbench.css`。
- CSS 兼容测试已纳入 `workbench.css`，与 `app.css`、`manual.css` 一起检查 Chrome 102 不支持的语法。
- 使用 Chrome 复检 1440px 接口管理、接口文档、调用日志、接口编辑与操作手册；页面无横向溢出，接口列表、文档卡片、空状态和手册目录层级正常。
- 复检 900px、390px：`scrollWidth` 与视口宽度一致；900px 侧栏高度 102px、顶栏紧接其下；390px 侧栏高度 135px、编辑器标题 20px、进入编辑页 `scrollY = 0`；手册 390px 标题 26px。
- 第一轮仅调整视觉与页面模板结构，保留 Element Plus，用户操作方式未变化，操作手册正文无需变更。
- 接口页移除左侧分组栏，改为工具栏分组下拉框；默认显示「默认分组 · 数量」，切换分组后列表和搜索范围同步更新。
- 用 Chrome 实测 1440px、900px、390px 分组下拉框：默认值正确显示，三档宽度均无横向溢出；390px 下分组框和搜索框各占一行。
- 操作手册「接口与分组」和 README 已同步改为下拉框操作方式。
- 精简重复入口：移除侧边栏全局「新建接口」按钮，接口页只保留页面右上角的「新建接口」；同时移除接口页的「管理数据源」快捷按钮，数据源统一从侧边导航进入。
- 接口编辑页视觉重构：页头收口为独立卡片并展示保存状态；接口信息表单改为三列网格，名称、方法、路径、实现方式、数据源、分组三列两行，描述独占整行。
- 在线调试的渲染 SQL、接口返回和脚本日志结果块增加关闭操作；接口编辑页的 cURL 示例改为代码块标题栏内复制，不再使用独立按钮。
- Chrome 实测 1440px、900px、390px 接口新建页：三列表单在 1440px 和 900px 保持每行三个字段，390px 自动堆叠为单列；三档 `scrollWidth` 与视口一致，移动端页头操作区与返回按钮同排。
- 请求参数行删除操作改为右上角垃圾桶图标按钮，移除底部重复的「位置」图例；删除后参数行即时移除。
- 在线调试改为单列布局：页码、每页的标签与输入框同行，运行快捷键收进顶部工具栏，测试参数 JSON 独立成行，并移除无结果时的虚线占位块。
- Chrome 复检 1440px 和 390px 在线调试区，`scrollWidth` 与视口一致；SQL 预览结果仍可关闭。
- 使用现有示例接口实际运行只读查询并验证「接口返回」结果块可关闭；SQL 预览结果块同样验证可关闭。
- UI 优化交付验证：Vite 生产构建（`npx vite build --config frontend/vite.config.js`）通过，产物写入 `public/`；`node --test tests/*.test.js` 79 项全部通过（含 Chrome 102 CSS 兼容检查、静态页面与 OpenAPI 路由测试）；`git diff --check` 通过；`ManualView.vue` 已同步更新。

2026-11-25：

- `npm test`：76 项通过，0 失败。
- `npm run build`：通过，Vite 产物写入 `public/`。
- `npm run check`、`git diff --check`：通过。
- 临时服务实测：`/`、`/magic`、`/manual` 返回 200 HTML；`/magic/api/health`、`/magic/api/bootstrap`、`/magic/api/openapi.json` 返回 200 JSON；`/manual.html` 和未知路径返回 404。
- Playwright 冒烟通过且无 console 错误：接口列表、新建接口、创建成功提示、编辑接口、数据源页、数据源弹窗和操作手册均可访问。
- 浏览器专项验证通过：深浅色切换、共享脚本保存与版本弹窗、接口历史版本弹窗、脚本补全方向键选择与回车插入、使用模拟表元数据的 CRUD 生成和预览弹窗。
- 修复 Vue reactive proxy 导致 `structuredClone` 抛出 `DataCloneError` 的问题，以及旧原生 CSS 覆盖 Element Plus 输入框样式的问题。
- 修复 Element Plus 隐藏原生复选框被旧 CSS 放大并改变布局的问题，参数卡片的「必填」复选框已恢复横向排列。
- 视觉统一后使用 Playwright 复检浅色首页、编辑页、数据源弹窗、手册页、深色数据源页及 390px 移动端；移动端横向溢出已修复。
- UI 视觉细化后重新执行 `npm test`：76 项通过，0 失败；`npm run check` 与 `git diff --check` 通过。
- 使用 Chrome 复检 1440px 首页 / 数据源弹窗 / 操作手册，以及 900px、390px 首页与编辑器；900px 侧栏高度为 119px、顶栏紧接其下，390px 的 `scrollWidth` 与视口一致，进入编辑器后 `scrollY = 0`。
- 本轮仅调整视觉层级、中文标签和移动端布局，用户操作方式未变化，操作手册正文无需变更。
- 修复在线调试面板固定 `170px` 侧栏把 Element Plus 页码 / 每页数字输入中间区域压成 `0px` 宽的问题；在 1440px、900px、390px 三档宽度下复检，数字输入可正常显示且无横向溢出。
- 管理台渲染测试已改为覆盖 Vue store / UI 纯函数，CSS 兼容测试读取 `frontend/src/styles/*.css`。
- 更新 `AGENTS.md`、`README.md` 和 `docs/offline-deployment.md`，同步目录、构建流程和 `/manual` 真源。
- 真实数据库 CRUD 生成和执行仍需在具备 MySQL / Oracle 表结构的环境中验收。

2026-11-24：

- `npm test`：76 项通过，0 失败。
- `npm run check`：通过。
- `git diff --check`：通过。
- 新增 9 项脚本补全专项测试，覆盖共享脚本方法静态提取、嵌套对象与字符串干扰、`ctx.libs`、参数、插件、数据库/请求/接口上下文，以及字符串和注释内不触发补全。
- 管理台渲染测试覆盖「本接口可用 API」、共享脚本方法签名、代码展开和手动补全入口。
- Chrome 实测：切换 JavaScript 业务脚本后，`ctx.libs.` 自动列出启用库，`ctx.libs.test.` 列出 `normalize` / `findUser`；方向键切换高亮后回车 / Tab 可插入对应方法，插入后光标位于参数括号内；速查卡点击可插入共享脚本调用。
- 修复补全项索引属性不一致导致方向键只改内部索引、不移动界面高亮的问题。

2026-11-19：

- `npm test`：67 项通过，0 失败。
- `npm run check`：通过。
- `git diff --check`：通过。
- 新增脚本专项测试覆盖 Worker 参数与共享脚本注入、数据库查询与事务、脚本超时、HTTP 开关与白名单、插件加载、接口版本与共享脚本版本恢复，以及 schema v2 → v3 迁移。
- 新增或修改的脚本、插件、版本和迁移 JS 文件逐个通过 `node --check`。
- 使用临时 SQLite 库在 `127.0.0.1:43119` 再次启动服务，`/magic/api/health` 返回正常，`/magic/api/bootstrap` 返回 `datasources`、`endpoints`、`scripts`、`logs`、`config`，脚本和插件配置均可读取。
- 新增 SQLite 专项测试覆盖重启后数据源、接口、参数和统计持久化，调用统计批量刷新，旧 JSON 一次性迁移，旧文件保留，以及迁移失败回滚后修复重试。
- 使用真实 `data/state.json` 的临时副本完成迁移验证：1 个数据源、1 个接口、1 个参数、`callCount=1` 均正确导入，原 JSON 未改动。
- 使用临时 SQLite 库在 `127.0.0.1:43119` 实际启动服务，`/magic`、`/magic/api/health`、`/magic/api/bootstrap` 和 `/magic/api/openapi.json` 均返回 HTTP 200。

2026-11-17：

- `npm test`：56 项通过，0 失败。
- `npm run check`：通过。
- `git diff --check`：通过。
- 针对性测试已验证外层括号包裹的 CTE、括号主查询、多个 CTE、CTE 列别名、首个 CTE 分支接 `UNION` 的只读查询能够通过，括号中的 `DELETE` / `UPDATE` 和多个 CTE 后接写语句仍被拒绝。
- 针对性测试已验证只读数据源执行括号 CTE 查询不会被 `DATASOURCE_READ_ONLY` 拦截，并确认写操作仍在打开连接前被拒绝。
- 针对性测试已验证 Oracle 草稿测试接受管理台提交的 `serviceName`，服务名连接方式保持规范化，SID 方式不受影响。

2026-11-16：

- `npm test`：54 项通过，0 失败。
- `npm run check`：通过。
- 针对性测试已验证超时归一化、超时错误识别、分页共享总预算、接口覆盖全局超时、MySQL 超时销毁连接、Oracle 超时调用 `breakExecution()`、接口超时持久化与非法值拒绝、编辑页超时字段渲染和生成接口 504 / `DB_QUERY_TIMEOUT` 响应。
- 针对性测试已验证 Oracle 执行选项包含 `autoCommit: true`、只读数据源拒绝写操作且不打开连接、写请求 HTTP 403 / `DATASOURCE_READ_ONLY`、只读设置持久化与关闭、只读数据源 CRUD 生成限制，以及 SQL 注释和写 CTE 的分类。
- 针对性测试已验证 CommonJS 驱动从 ESM 命名空间解包后能取得 `initOracleClient`。
- 针对性测试已验证 Oracle 认证失败池不会进入缓存、修正配置后可重新创建连接，草稿测试使用临时池并关闭，以及服务名 / SID 连接串拼接。
- 针对性测试已验证超过单次读取块大小、包含中文和 emoji 的 Oracle CLOB 能按代码点正确分块并拼接为完整字符串。
- 针对性测试已验证管理台 CSS 不包含 Chrome 102 不支持的 `color-mix()`、`:has()`、容器查询、`oklch()`、`light-dark()` 和 `text-wrap: balance`，并确认普通选区与 SQL 编辑器选区都有显式高对比颜色。
- 用户已在内网使用 `scripts/check-oracle-connection.mjs` 完成目标 Oracle 账号的真实登录验证；管理台真实连接测试仍待修复版本部署后确认。
- 真实 MySQL / Oracle 11g 超时中断：未验证。
- 真实 Oracle 数据库中的自动提交结果：未验证。

2026-11-13：

- `npm test`：31 项通过，0 失败。
- `npm run check`：通过。
- `.github/workflows/build-npm-cache.yml`：YAML 语法解析通过。

2026-11-12：

- `npm test`：31 项通过，0 失败。
- `npm run check`：通过。
- 本地驱动检查：`mysql2@3.24.6`、`oracledb@6.10.0` 已安装。
- 应用处理器级测试已验证健康检查、管理鉴权、SQL 渲染、静态页面和 OpenAPI JSON 生成。
- 针对性测试已验证 Oracle 大写元数据字段、主键、`Y/N` 可空判断、11g 元数据分支、`ROWNUM` 分页、Thick 模式初始化顺序和 `COALESCE` 渲染。
- 管理台渲染测试已验证主题切换按钮输出 `moon-glyph` 图标与实心弯月路径。
- Chrome 实测：强制刷新后浅色主题显示月亮，切换深色主题显示太阳，切回浅色主题月亮仍正常显示。
- 双数据库测试已验证两个不同类型的数据源和接口可以同时存在并按各自方言运行。
- `node server/index.js`：因沙箱 `EPERM` 无法监听端口，未完成 HTTP 冒烟测试。
- 真实 MySQL / Oracle 连接：未验证。
