# Agent Skills

Two independent skills for planning a change and reviewing the real result.

两个可独立安装的技能，用于开发前对齐方案和交付前核验真实界面。

| Skill | Purpose / 用途 |
| --- | --- |
| [dev-standards](skills/dev-standards/SKILL.md) | Design, implementation and review principles · 开发、交互和评审规范 |
| [ui-diff-preview](skills/ui-diff-preview/SKILL.md) | 2× component snapshots plus interactive before/after views · 深浅色组件截图与真实双栏交互 |

## Install / 安装

From a clone, run either command. Replace `.` with the public repository URL for remote installation.

在克隆目录执行以下命令。发布后可将 `.` 换成仓库地址。

```sh
npx skills add . --skill dev-standards --skill ui-diff-preview
# Or link one skill manually / 也可单独软链
mkdir -p ~/.agents/skills
ln -s "$PWD/skills/ui-diff-preview" ~/.agents/skills/ui-diff-preview
```

## Preview / 预览

Use Node 22+ and npm. First use installs a pinned runtime in the user cache.

首次运行自动准备独立环境。以下示例可直接在仓库根目录执行。

```sh
skill=skills/ui-diff-preview
node "$skill/scripts/preview.mjs" export \
  --before tests/fixtures/static --after tests/fixtures/static \
  --spec "$skill/examples/shots.json" --adapter "$skill/examples/adapter.mjs" \
  --after-script "$skill/examples/after.js" --out preview.html
node "$skill/scripts/preview.mjs" serve \
  --before-url http://localhost:3000 --after-url http://localhost:3001 --open
```

Use A for annotations, T for theme. Export verifies the declared scenarios offline. Use serve for SSR, live APIs and complex routing.

按 A 切换标注，按 T 切换主题。离线导出会断网重放清单中的场景。SSR、在线接口和复杂路由使用本地服务。

[Git builds and compatibility / 构建与兼容性](skills/ui-diff-preview/references/compatibility.md) · [Mock and themes / 数据与主题](skills/ui-diff-preview/references/adapter.md) · [Tests / 测试](CONTRIBUTING.md) · [MIT](LICENSE)
