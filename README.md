# 组织人事管理工具（个人销售工具）

单文件离线网页工具：无需安装环境，双击 HTML 即可使用。数据保存在本机浏览器 localStorage，支持导出 PNG / Excel / JSON 备份。

## 文件结构

| 路径 | 说明 |
|---|---|
| `佰祥销售工作台.html` | 桌面版主界面：产品线、客户管理、日程安排、数据统计；内嵌 `index.html` 作为客户管理工具 |
| `index.html` | 客户管理工具独立页（项目管理 / 报价 / 送样 / 套账），桌面版通过 iframe 内嵌使用 |
| `versions/v1.0.0.html` | v1.0.0 版本快照（首次 GitHub 备份版本） |
| `versions/` | 后续每次更新新增一个版本快照文件，按版本号分别保存 |

## 功能模块

1. **人员档案**：姓名、性别、部门（可手动输入或选择已有部门）、职位、籍贯、履历、电话、邮箱、住址、生日、兴趣、家庭情况、备注；部门与职位列点击表头可筛选。
2. **组织架构**：树状图、节点任意拖动、父子联动、对齐参考线、四向新增、连线拖拽改层级、全公司/单部门视图。
3. **项目信息**：项目进度；成员按部门分组、同部门多人、同一人可跨部门；产品对应软件/硬件/项目经理/采购（均可多选，确认后名字显示在方框中）；物料品牌/型号/单机用量/附件上传。
4. **报价明细**：项目、品牌、料号、对接人、附件、预估月用量、单价、总价自动计算；表头可筛选与拖动排序。
5. **送样明细**：关联项目、物料、状态（已申请/已送样/测试中/测试OK/测试NG，双击切换）；表头可筛选与排序。
6. **跟进进度**：事项、关联项目、负责人、状态、进度（按住滑动，0–100% 按 10% 步进）、日期、备注；表头可筛选与排序。
7. **其它待办**：完成状态、优先级、负责人、状态、截止日期、备注。

## 导出

右上角「导出 ▾」菜单支持：
- 架构图 PNG（1x / 2x / 3x）
- Excel 工作簿（8 个工作表）
- JSON 全量备份 / 恢复
- 可自定义保存位置（默认开启）

## Windows 桌面版（EXE）

`desktop/` 为 Electron 工程，把「佰祥销售工作台 + 客户管理工具」封装成 Windows 应用。

| 产物 | 说明 |
|---|---|
| `desktop/dist/佰祥销售工作台-安装版-1.0.0.exe` | NSIS 安装程序，约 84MB，生成桌面/开始菜单快捷方式 |
| `desktop/dist/佰祥销售工作台-便携版-1.0.0.exe` | 免安装单文件，约 77MB |
| `desktop/dist/安装说明.md` | 给最终用户的使用说明 |

技术要点：
- 自定义协议 `app://workbench/` 提供稳定 origin，IndexedDB / localStorage 可长期保存
- 数据目录 `%APPDATA%\baixiang-sales-workbench`，卸载不删除
- 单实例锁，避免多窗口并发写同一份数据
- 重新构建：`cd desktop && npm run dist`（改完 HTML 会自动 `copy` 到 `app/`）

## 版本记录

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.1.28 | 2026-12-10 | 版本 v1.1.28 自动备份 |
| v1.1.27 | 2026-12-06 | 版本 v1.1.27 自动备份 |
| v1.1.26 | 2026-12-06 | 客户管理与产品线规格书改版：客户独立模块/简介文档卡片/客户等级/详情入口与按钮精简，附件链接自愈，日程按钮，规格书关联明细跳转 |
| v1.1.25 | 2026-12-05 | 人员档案侧栏收窄、列表去除现住址/籍贯列；待办截止日期同步到日程；日历双击新增日程 |
| v1.1.24 | 2026-12-05 | 备份脚本升级为多文件版（Git Data API 增量提交） |
| v1.1.23 | 2026-12-04 | Move book storage from localStorage to IndexedDB (5MB cap removed): auto-migrate existing books, in-memory cache + debounced persistence, quota-aware restore |
| v1.1.22 | 2026-12-04 | Fix package restore failing on storage quota: capacity pre-check, transactional write with full rollback, keep original book ids |
| v1.1.21 | 2026-12-04 | Add hash routing (`#project`/`#quote`…) so the sales workbench iframe can deep-link to a tab |
| v1.1.0 | 2026-12-03 | Add per-customer books with switching isolated data and package backup |
| v1.0.33 | 2026-11-30 | Fix modal closing when dragging text selection onto mask |
| v1.0.32 | 2026-11-30 | Fix top tab order and disable tab drag reorder |
| v1.0.31 | 2026-11-30 | Remove customer column from quote table header search and excel export |
| v1.0.30 | 2026-11-30 | Remove remaining toolbar and node hint text |
| v1.0.29 | 2026-11-30 | Remove org chart operation hint text from toolbar and canvas |
| v1.0.28 | 2026-11-30 | Make project info view width responsive to full screen |
| v1.0.27 | 2026-11-30 | Add related quote sample followup and todo info to people archive |
| v1.0.26 | 2026-11-30 | Remove customer field from quote form and link contact person to archive |
| v1.0.25 | 2026-11-30 | Add related project info to people archive list and drawer |
| v1.0.24 | 2026-11-30 | Remove follow-up text summary from material row |
| v1.0.23 | 2026-11-30 | Add simple follow-up notes to each project material |
| v1.0.22 | 2026-11-30 | Revert manual member entry and make unassigned chip open person picker |
| v1.0.21 | 2026-11-30 | Project members support manual name entry beyond archive |
| v1.0.20 | 2026-11-30 | Halve level navigator width with edge auto-hide and expand ancestors on lower level click |
| v1.0.19 | 2026-11-30 | Status bar becomes clickable level navigator with expand collapse |
| v1.0.18 | 2026-11-30 | Add expand status bar and conditional minimap to org canvas |
| v1.0.17 | 2026-11-30 | Fold button moved to node bottom, hover-only, border color |
| v1.0.16 | 2026-11-30 | Org chart collapsible branches with auto layout on expand |
| v1.0.15 | 2026-11-30 | Gender options kept male and female only |
| v1.0.14 | 2026-11-30 | Org chart canvas background changed to blank white |
| v1.0.13 | 2026-11-30 | Org node responsible person accepts direct name input |
| v1.0.12 | 2026-11-30 | Add responsible person to up/left/right add-node dialogs |
| v1.0.11 | 2026-11-30 | People: keep only dept/position filter, remove header sort |
| v1.0.10 | 2026-11-29 | All headers filterable with drag-to-scroll |
| v1.0.9 | 2026-11-29 | Searchable person selectors across all dialogs |
| v1.0.8 | 2026-11-29 | Excel contact import with standard template |
| v1.0.7 | 2026-11-29 | Store attachments in IndexedDB |
| v1.0.6 | 2026-11-29 | Add sample attachment and remove attachment size limit |
| v1.0.5 | 2026-11-29 | Soften female name color |
| v1.0.4 | 2026-11-29 | Gender-based person name colors |
| v1.0.3 | 2026-11-29 | Auto-close drawer after adding a person |
| v1.0.2 | 2026-11-29 | Rename department option to Sales Dept |
| v1.0.1 | 2026-11-29 | Add auto-backup script, verify full push flow |
| v1.0.0 | 2026-11-29 | 首次 GitHub 备份。含全部 7 个模块及此前 12 轮迭代成果：组织架构对齐参考线、报价/送样字段改造与表头筛选、负责人多选与确认按钮、人员部门/职位字段、按钮可读性优化等。 |

> 说明：GitHub 备份开始前的历史迭代没有保留独立文件，因此从 v1.0.0 起按版本分别保存。后续每次交付会新增版本快照文件并更新本记录。

## 使用方式

下载 `index.html` 到本地，用 Edge 或 Chrome 双击打开即可。数据只存在本机浏览器中，不会自动上传；建议定期使用「导出 → 全部数据 → JSON 备份」留存数据。
