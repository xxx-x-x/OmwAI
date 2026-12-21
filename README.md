# OmwAI
AI一站式工作流，剧本创作者，小说工作者可用

## 本地开发

OmwAI 新功能放在 `video-canvas/` 之外。该目录是独立的 Git 子模块，主仓库只记录提交版本。

- 首次克隆后运行 `git submodule update --init --recursive`。
- 已初始化本机 PostgreSQL 的 Linux x64 环境可在单独终端执行 `make db`。使用其他 PostgreSQL 时，设置 `APP_DATABASE_DSN` 即可。
- 使用 Go、Bun 和 Make，执行 `make dev` 启动前后端，访问 http://localhost:5173 。画布 Agent 需要 Node.js 22.19+ 和 `npm ci --prefix video-canvas/agent`。
- 停止开发服务后执行 `make update-canvas` 拉取上游 master。验证后用 `git add video-canvas` 记录新版本，随 OmwAI 提交。日常启动不会更新子模块。
