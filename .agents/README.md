# 项目 Skills 配置说明

本仓库按模块分层提供 `skills.json` 清单，支持放入项目内 Skill 目录或引用外部公共 Skill：

- 根目录全局清单：[skills.json](./skills.json)（统一汇总全项目共用 `.agents/skills` 及各子模块 `.agents/skills`）
- 共用核心包：`shared/survival-engine/.agents/skills.json`
- 游戏前端：`frontend/game/.agents/skills.json`
- 遥测管理后台前端：`frontend/admin/.agents/skills.json`
- 游戏后端：`backend/game/.agents/skills.json`
- 遥测管理后台后端：`backend/admin/.agents/skills.json`

## 1. 直接放入项目内 Skill

在对应层级的 `.agents/skills/<skill-name>/SKILL.md` 下新建目录即可（例如全项目通用放 `.agents/skills/`，仅遥测后台前端使用放 `frontend/admin/.agents/skills/`）。`SKILL.md` 需包含标准 YAML Frontmatter：

```markdown
---
name: my-project-skill
description: 说明该技能的用途与触发时机。
---

# 技能操作步骤
```

## 2. 通过 `skills.json` 挂载其他目录或继承外部清单

在 `skills.json` 中可通过 `entries` 扫描额外目录（单层扫描 `<skill-name>/SKILL.md`），或通过 `inherits` 继承其他 `skills.json`，并支持 `include_only` 与 `exclude` 过滤：

```json
{
  "inherits": [
    {
      "path": "~/shared-team-configs/skills.json",
      "include_only": ["my-skill-a"],
      "exclude": ["deprecated-.*"]
    }
  ],
  "entries": [
    {
      "path": ".agents/skills"
    },
    {
      "path": "~/my-common-skills",
      "exclude": ["experimental-.*"]
    }
  ]
}
```
