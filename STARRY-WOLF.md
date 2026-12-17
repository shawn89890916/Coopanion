# Starry Wolf · 星星小狼 — 2026-12-17

An independent desktop edition derived from Pal-AI-Lab/Coopanion v0.2.28. Not an official Pal-AI-Lab release.

**Windows x64**: extract the ZIP to its own folder, then open **Starry Wolf.exe**. **macOS 13+**: choose the Apple silicon (arm64) or Intel (x64) DMG, drag **Starry Wolf.app** to Applications, then launch it. Windows builds are unsigned. Mac builds use an ad hoc signature, without Developer ID or Apple notarization.

Starry Wolf appears at first launch. No Island app, plugin installation, model login or costume selection is required for the pet. Right-click for settings, chat and appearance. The default introduction keeps the wolf; an explicit choice of another persona can change the figure. AI replies require a provider you configure. There is no bundled API key. System permissions are optional. The original Island notifications and docking connection are not part of this standalone build.

Settings, history and appearance are separate from stock Coopanion. The app uses %APPDATA%\\Starry Wolf on Windows and ~/Library/Application Support/Starry Wolf on macOS. Replace the app, not the profile, when updating. The update link targets this fork. Do not install the upstream application over this one.

这是基于 Pal-AI-Lab/Coopanion v0.2.28 的独立修改版，非原作者官方发行。

**Windows x64**：解压到独立文件夹，双击 Starry Wolf.exe。**macOS 13 及以上**：按芯片选择 Apple Silicon 或 Intel 版，将 Starry Wolf.app 拖入「应用程序」并打开。Windows 未签名，macOS 仅使用临时签名，未经 Apple 公证。

首次打开就是星星小狼，不需要安装灵动岛、导入形象包或登录模型。右键打开设置、聊天或装扮。初始引导默认保留小狼，主动选择其他性格可改变外观。AI 回复需要自己连接模型，未提供共享密钥。独立版不包含灵动岛停靠或系统事件联动。

设置、历史和外观独立于原版 Coopanion。Windows 保存在 %APPDATA%\\Starry Wolf，macOS 保存在 ~/Library/Application Support/Starry Wolf。更新时仅替换应用，不要删除资料文件夹。

## Source, notices and reproducible checkout / 源码与版权

- Fork: https://github.com/shawn89890916/Coopanion/tree/review/starry-wolf-standalone . The exact commit is included in SOURCE-REVISION.txt alongside packaged candidate artifacts.
- Upstream: https://github.com/Pal-AI-Lab/Coopanion/tree/8d3b478fcd37d735608e2a9b12a36ce1762636e2 . Copyright © 2026 Pal-AI-Lab. Modified 2026-12-17 by Starry Wolf contributors: built-in wolf, setup, app identity, profile and packaging isolation. AGPL-3.0-or-later, with the upstream additional permission; see LICENSE. No warranty.
- Cortico: https://github.com/Pal-AI-Lab/Cortico/tree/ff80a1be12f7f4d0c8d7517b075c9b865b623e11 (MIT). See build/cortico/LICENSE and node_modules/cortico-world-desktop-pet/THIRD_PARTY_NOTICES.md in the unpacked app.
- Starry Wolf adapter and original owner-approved poses: https://github.com/shawn89890916/windows-dynamic-island/tree/dcf039ceb4bee618e76be82321c684c8751208f2/src-tauri/coopanion-runtime/web/ruian-wolf and four PNG files from the v0.9.58 corresponding source (SHA-256 8ef17ccfee5d05a2401559922151572efda4f554ef746dc46399c3b2ee28ffbf). Artwork provenance: web/ruian-wolf/ASSET-PROVENANCE.md. Other separately licensed upstream character textures and external voice bank are excluded from the packaged app; it uses synthesized reaction sounds.
- Clone this fork recursively at the matching commit. Use Node 22.18+ and pnpm 11.28.6. Run "pnpm install --frozen-lockfile", "pnpm run dev" to develop or "pnpm run build:installer" to package. Set PACK_ARCH=x64 or arm64 on macOS; build x64 on Windows. Builds are native to their target OS.

## 0.2.29 additions / 新增内容

LXK is bundled as an optional appearance. A locally imported LXK takes precedence and is never silently replaced. 27 package files are copied byte-for-byte from the [approved LXK 2.0.0 source](https://github.com/shawn89890916/Coopanion/tree/566c2f831bd73c51b9f51d1a2ee6285f6a3205e8/skins/lxk) (ZIP SHA-256 `9e522595463701afa5476985f54d7a64c3020d44a22c1d04e600cfa921f35b3a`). Only the finished licensed appearances are included; see the package notice for the limited portrait permission. The product icon uses a crop of the original Starry Wolf sprite and no portrait assets.

LXK 是可选内置外观，已导入的同名外观优先，不会被自动替换。其成品来自上述精确版本。应用新图标裁自星星小狼原图，不包含真人肖像。独立版基于 Pal-AI-Lab/Coopanion 修改，并非原作者官方发行。

## Signed updates / 签名更新

Signed Windows portable builds download updates to their own folder. Open the same shortcut to use the verified version on the next launch. If the trial cannot start, reopen the same shortcut to return to the last working version. Keep the entire extracted folder together. Read-only folders require a manual download. On Mac, the app verifies the DMG and shows it in Finder on request. Quit Starry Wolf before replacing it in Applications. Existing releases without automatic updates require a one-time manual upgrade.

支持自动更新的 Windows 便携版会在原目录下载新版。下次照常打开即可使用，若新版启动失败，再开一次可回到上次正常启动的版本。请保留完整目录；只读目录需要手动下载。Mac 版会下载并验证安装包。在访达中找到它，退出星星小狼后再拖入「应用程序」替换。旧版需要先手动更新一次。
