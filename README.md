# 码上学 · Python 在线练习

面向管理员、老师和学生的 Python 练习与考试应用。当前包含教师工作台、管理员创建教师、教师创建班级和导入学生、Skill 与 AI 题目草稿、教师模型配置、学生练习与作答复核、限时考试和家长只读结果页。

## 本地启动

```bash
npm install
cp .env.example .env.local
```

填写 Neon PostgreSQL 连接地址，以及至少 32 字符的 `SESSION_SECRET`。`MODEL_KEY_ENCRYPTION_SECRET` 使用 32 字节 Base64 密钥；可用 `openssl rand -base64 32` 生成。运行迁移并创建第一个管理员：

```bash
npm run db:migrate
npm run admin:create
npm run dev
```

首次管理员通过 `.env.local` 中的 `ADMIN_USERNAME`、`ADMIN_PASSWORD` 和可选的 `ADMIN_DISPLAY_NAME` 创建；密码至少 6 位。随后从 `/login` 登录。管理员创建老师；老师创建班级、导入学生、创建 Skill 和布置练习。学生导入后的初始密码是 `123456`。

如果尚未设置 `DATABASE_URL`，首页会以预览模式展示设计用的演示数据。预览数据不会保存。

## Neon 数据库

Drizzle schema 位于 `src/lib/db/schema.ts`，迁移文件位于 `drizzle/`。应用查询使用 `DATABASE_URL`；数据库迁移优先使用非 pooler 的 `DATABASE_URL_UNPOOLED`。

## 教师模型配置

老师在“模型设置”填写 DeepSeek、OpenAI 或 OpenAI 兼容服务。API 密钥使用 AES-256-GCM 加密保存，密钥本身只从服务端读取。自定义域名必须通过 `ALLOWED_MODEL_HOSTS` 加入平台白名单。不要把任何真实密钥写入仓库。

AI 生成内容先保存为草稿，老师审核后发布。生成提示词需明确写出题型、数量、难度和内容范围；缺少信息时接口返回待补充项。学生作答由 AI 分析逻辑与运行信息，低置信度及服务故障会进入老师复核。

## 代码运行服务

学生代码不会在 Next.js 进程中执行。需要单独部署隔离运行服务，并配置 `CODE_RUNNER_URL` 与 `CODE_RUNNER_TOKEN`。服务接收如下 JSON：

```json
{
  "language": "python",
  "source": "print(1 + 1)",
  "tests": [],
  "limits": {
    "timeoutMs": 3000,
    "memoryMb": 128,
    "network": false,
    "filesystem": "ephemeral"
  }
}
```

服务必须在容器或微虚拟机中执行代码，禁用网络访问，限制 CPU、内存和执行时间；返回 `stdout`、`stderr`、`timedOut`、`passed`、`total` 和 `results: [{ passed, message }]`。没有配置运行服务时，应用会拒绝执行代码。

## 家长考试结果

创建考试时会生成学生答题链接和家长只读链接。家长使用学生账号登录；家长链接会在考试结束前拒绝访问，只返回考试说明与成绩，不返回答题过程或代码。学生答题链接要求学生属于考试班级。
