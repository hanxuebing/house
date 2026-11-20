# 实施与验证

本方案已于 2026-11-20 被服务器仅发布 ASI 的规则替代，以下保留历史实施步骤。现行流程见[自建部署说明](../../../deploy/self-hosted/README.md)。

验收见 [spec.md](spec.md)，证据见 [change-record.yaml](change-record.yaml)。

1. 用现有 Node HTTP 服务验证游戏与 Go 后台同源访问，包括仅联调启用、表单、Cookie、重定向、请求体限制和上游故障。
2. 调整联调 Compose 和发布脚本。提前验证配置，切换时释放旧 `14179`，验证游戏、健康、内容和登录入口。数据库卷及公网 Compose 沿用原配置。
3. 刷新仓库及宿主机运维文档。旧发布快照可用于回滚，切换失败时按原 Compose 恢复活跃版本。
