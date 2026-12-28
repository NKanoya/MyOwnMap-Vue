# 发布操作手册（Windows PowerShell）

适用于 `@nkanoya/my-own-map-vue`：检查 PR → 合并 → 同步 main → 更新版本 → 检查包 → 发布 npm → 同步 GitHub tag 和 Release。

**逐条执行，上一条成功后再继续。** 原生命令失败时检查 `$LASTEXITCODE`，非 `0` 就停止，不要继续发布。以下版本号和 PR 编号只是下一次发布的示例，必须按实际情况修改。

## 1. 设置本次参数

```powershell
Set-Location D:\Project\my-own-map-vue
$repo = 'NKanoya/MyOwnMap-Vue'
$package = '@nkanoya/my-own-map-vue'
$version = '2.1.1'  # 必须是尚未发布的新版本
$tag = "v$version"
$prNumber = 6       # 改为实际 PR 编号
```

首次准备环境时安装 Git、GitHub CLI、Node.js 和项目依赖。本项目要求 Node `^22.18.0 || >=24.12.0`；已有依赖可用时不必重复安装。

## 2. 检查并合并 PR

```powershell
git status --short
gh auth status
gh pr view $prNumber --repo $repo
gh pr diff $prNumber --repo $repo
gh pr view $prNumber --repo $repo --json mergeable,mergeStateStatus,statusCheckRollup
```

确认工作区干净、目标分支为 main、差异符合预期、没有阻塞缺陷和失败的必要检查。仓库可能没有配置 CI，空检查列表不代表已运行测试。

已有验证对应当前代码时直接复用。相关代码变化后才补跑：

```powershell
npm test
npm run build
# 涉及界面或手势时：npm run dev，再打开 /tests/browser-smoke.html
```

PR 沿用已有项目的英文 `Summary / Compatibility / Verification` 格式。确认后合并检查过的具体提交：

```powershell
$reviewedHead = gh pr view $prNumber --repo $repo --json headRefOid --jq '.headRefOid'
gh pr merge $prNumber --repo $repo --merge --match-head-commit $reviewedHead
git fetch origin
git switch main
git merge --ff-only origin/main
```

`--ff-only` 失败表示本地与远端有分叉，先处理分叉；不要直接 reset 或强推。

## 3. 检查 npm 认证和版本

```powershell
npm whoami
npm view $package versions dist-tags --json
```

新版本必须尚不存在。npm 不允许重新发布同一个版本。

若认证失败：

```powershell
npm login --registry=https://registry.npmjs.org/
npm whoami
```

**登录后仍返回 401：** 检查项目 `.npmrc` 是否有旧的 `//registry.npmjs.org/:_authToken=...` 覆盖用户目录中新登录的凭据。仅删除项目中的这条旧 token 配置，保留 registry 配置，然后重试。不要把 token 打印、提交到 Git 或粘贴到聊天中；项目 `.npmrc` 已被 Git 忽略。

## 4. 更新版本和发布文档

```powershell
npm version $version --no-git-tag-version
```

此命令同步 `package.json` 和 `package-lock.json`，暂不创建提交或 tag。

编辑并核对：

- `CHANGELOG.md`：将本次 `Unreleased` 改为 `v<版本号>`，写清新增功能、兼容性变化。
- `README.md`、`README.zh.md`：同步接口、示例和版本说明，删除本次功能“尚未发布”的提示。
- `docs/` 中涉及版本的说明，例如 `docs/tiles.md`。

## 5. 构建并检查发布包（只构建一次）

```powershell
npm pack --dry-run
git diff --check
git diff --stat
```

`npm pack --dry-run` 会自动执行 `prepack`，即 `npm run build:lib`，不必再单独构建组件库。

当前白名单应为 **8 个文件**：`package.json`、`LICENSE`、两个 README，以及 `dist/index.js`、`dist/index.cjs`、`dist/index.css`、`dist/types.d.ts`。不要包含地图、测试、切片工具、凭据或 node_modules。以后调整白名单时按新配置核对。

```powershell
git add -- package.json package-lock.json CHANGELOG.md README.md README.zh.md docs
git diff --cached --stat
git diff --cached
git commit -m $version
git push origin main
$releaseCommit = git rev-parse HEAD
```

推送成功后继续。若推送被拒绝，先同步远端；若代码变化，重新验证和构建。

## 6. 发布 npm

```powershell
npm publish --access public --tag latest --ignore-scripts --registry=https://registry.npmjs.org/
```

这里使用 `--ignore-scripts` 是因为第 5 步已经构建并检查了发布内容，避免再次构建。**检查后若修改了源码或构建配置，必须重新运行第 5 步。**

如出现网页认证链接，按提示按 Enter，在浏览器中完成认证，保持终端运行。看到 `+ @nkanoya/my-own-map-vue@<版本>` 表示 npm 已接受发布。

```powershell
npm view "${package}@${version}" version dist-tags --json --prefer-online
```

确认新版本存在且 `latest` 指向它。npm 可能提示正在处理，此时短暂 404 属于可能的传播延迟：等待 30～60 秒再查询，**不要立即重复 publish**。长时间不可查询时再检查 npm 状态或账户通知。

## 7. 推送 tag，创建 GitHub Release

先把本次英文发布说明保存到 `dist/release-notes.md`（该目录被 Git 忽略），使用 `Summary / Compatibility / Verification`，包含安装版本、PR 链接及未验证范围。

```powershell
notepad .\dist\release-notes.md
git tag -a $tag $releaseCommit -m $version
git push origin $tag
gh release create $tag --repo $repo --verify-tag --title $tag --notes-file .\dist\release-notes.md --latest
```

若已有同名 tag 或 Release，先检查它指向的提交，不要覆盖或盲目重建。

### Git 推送连接重置，但 GitHub API 正常时

先用下面的命令确认远端 tag 是否已存在；正常路径成功时无需执行本节。

```powershell
gh api "repos/$repo/git/ref/tags/$tag"
```

**仅在明确返回 404、tag 确实不存在时**，可以让 Release API 在指定提交上创建 tag：

```powershell
gh release create $tag --repo $repo --target $releaseCommit --title $tag --notes-file .\dist\release-notes.md --latest
$remoteTagCommit = gh api "repos/$repo/git/ref/tags/$tag" --jq '.object.sha'
if ($remoteTagCommit.Trim() -ne $releaseCommit.Trim()) { throw '远端 tag 指向不符，停止' }
$oldLocalTag = git rev-parse "refs/tags/$tag"
git update-ref "refs/tags/$tag" $remoteTagCommit.Trim() $oldLocalTag.Trim()
```

这个备用流程创建轻量 tag，并将本次正常流程中已创建的本地 tag 对齐到同一提交，不改写远端已有 tag。若之前没有创建本地 tag，改用 `git tag $tag $releaseCommit`，不执行最后两行。

## 8. 最后核对

```powershell
npm view "${package}@${version}" version dist-tags --json --prefer-online
gh release view $tag --repo $repo --json tagName,isDraft,isPrerelease,url
git rev-parse HEAD
git rev-parse "$tag^{}"
git rev-list --left-right --count origin/main...main
git status --short
```

应满足：npm 版本及 latest 正确、Release 已公开且不是预发布、HEAD 与 tag 指向版本提交、main 差异为 `0 0`、工作区干净。

## 减少重复操作

- 一次发布只检查相关差异；当前代码已有验证时，不重复全跑测试或打开浏览器。
- 打包预览完成构建后，publish 使用 `--ignore-scripts`；发布后只核对必要元数据。
- 网络失败先区分认证、传播延迟和连接错误，定位后再重试。
- 发布不可随意撤销。npm 已接受发布后，继续查状态并完成 GitHub 同步，不重复使用同一版本号。
