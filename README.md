# DS余额显示 0.1.2

DSH Web 悬浮额度面板，适配 **DeepSeek Harness 0.3.0-rc.4 Web**。插件只使用 Web 端 bundle patch 和 client overlay，不依赖外部前端资源。

## 功能

- DeepSeek 官方余额显示
- DeepSeek 今日已用额度估算
- DeepSeek 高峰与空闲时段显示
- DeepSeek 高峰、空闲消费分色
- 火山方舟 Agent Plan 的 5 小时、7 天、月额度显示
- 每个火山额度窗口显示距离重置的倒计时
- 面板底部显示距离下一次自动刷新的倒计时
- 火山额度已用百分比、进度条和重置时间
- 圆球显示 DeepSeek 剩余额度或今日已用额度
- 圆球显示火山 5 小时、7 天或月额度
- 火山预警阈值和 DeepSeek 余额预警
- 自动刷新间隔设置
- 圆球固定在左下角、右下角或自由移动
- 详情页、设置页支持自由移动
- 窗口尺寸变化后自由移动圆球回到右下角
- AK/SK 设置保存在当前浏览器本地，并在 DSH 重启后恢复到本机 Host

## 适配与安装

适配版本为 **DeepSeek Harness 0.3.0-rc.4 Web**。当前版本是 `0.1.2`。

在压缩包所在目录执行：

```powershell
dsh plugin --profile web add ./ds-balance-display-0.1.2.tgz
```

安装后重启 DSH Web。卸载命令如下：

```powershell
dsh plugin --profile web remove ds-balance-display
```

不要与旧的同类悬浮额度插件同时启用，否则可能出现两个悬浮窗。

## 凭据

DeepSeek 余额查询使用 DSH 中的 `DEEPSEEK_API_KEY`。

火山方舟额度查询使用：

- `ARK_QUOTA_ACCESS_KEY`，Access Key ID
- `ARK_QUOTA_SECRET_KEY`，Secret Access Key

也可以在插件设置里填写 AK/SK。插件将其保存在当前浏览器的本地存储，并通过同一台机器上的 DSH 本地接口交给 Host 查询。不会上传到第三方服务器。请不要把 AK、SK 或 DeepSeek API Key 发给任何人。

## 数据说明

DeepSeek 今日已用金额依据余额采样差额估算。充值、赠金变化、其他设备共用账户、计费延迟或长时间离线都可能造成误差。跨峰谷切换的差额计入前一次采样所在时段。

高峰时段按北京时间工作日 09:00–12:00、14:00–18:00 判断。周末与已内置节假日为空闲时段。节假日表需要随未来官方安排更新。

火山方舟额度由 Agent Plan 查询接口返回。没有 AK/SK、权限不足或账号未订阅时，对应额度会显示为不可用，不会伪造为零。

余额账本保存在 `DSH_HOME` 下的 `ds-balance-display` 目录，只记录余额采样和本地用量统计。

## 开源说明

本包包含可运行的 JavaScript 源码、插件 patch、图标、语言文件和本地测试脚本。许可证为 MIT。
