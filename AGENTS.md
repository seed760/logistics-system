# 项目说明

开始本仓库的后续工作前，先读 [agent.md](agent.md) 和 [数据与接口契约](docs/04-data-and-interface-contract.md)，其中记录课程设计的已定决策、当前进度、数据标准和接入验收条件。

## 本机存储与环境硬性约束

- **严禁向 C 盘写入任何项目文件、依赖、缓存或测试临时目录**（包括 `%TEMP%`、pip/uv/torch/huggingface/matplotlib 缓存、`pytest` 临时目录和虚拟环境）。
- 所有命令、安装与测试前，先在 PowerShell 中执行 `. .\scripts\use_local_env.ps1`，将临时目录和缓存全部重定向至项目内的 `.tmp/` 与 `.cache/`；Python 虚拟环境统一建在项目根目录 `.venv/`。
- 阶段性文档、代码、配置与轻量复现说明尽早提交并推送到远端仓库 `origin/main`，本地不长期堆积可重建或非必要大产物。
