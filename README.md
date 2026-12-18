# Neon™ NxT CRISPR RNP 工作台

一个轻量、离线可用的单页 Web 工具，专为 **Invitrogen™ Neon™ NxT 电转染系统（单通道，10 µL / 100 µL）** 设计，用于快速规划 CRISPR-Cas9 RNP（KO / KI）配方、孔板排布与实验操作单。

- **在线使用**：[https://cam39.github.io/neon-nxt-rnp/](https://cam39.github.io/neon-nxt-rnp/)
- **手机 / iPad**：用 Safari 打开后点击「分享 → 添加到主屏幕」即可作为桌面 App 使用。

## 主要功能

1. **样本与电转矩阵**：支持单样本独立配置 `KO / KI`、重悬 Buffer（`Buffer R / GE Buffer / Buffer T`）、电转参数（`V / ms / p`）与细胞密度；提供卡片与批量表格双视图，内置 **4 维动态摸条件梯度生成器**（电转参数、Donor 浓度、细胞密度、RNP 倍数）。
2. **配方与体系计算**：基于 IDT 官方两步法 RNP 流程，自动按 Buffer 合并 Cas9 总 Mix（表 2A），并计算各 sgRNA 组装、Donor 分装（表 2B）、干粉多浓度溶解（表 1）以及细胞计数、离心与重悬体积（表 3）。
3. **交互式培养孔板**：支持 6 / 12 / 24 / 48 / 96 孔板排布，默认同配方同色（色盲友好），单击互换孔位、双击样本孔直接编辑并全局联动，支持导出矢量 SVG 与 2× 高清 PNG。
4. **完整 Protocol 与导出**：*Nature Protocols* 风格可勾选操作单（带行内倒计时、大字专注模式、物资速备清单、逐样本结果回填及官方异常排查）；支持黑白友好无框 A4 打印 PDF、单页关键参数表复制/打印、Markdown、CSV 与 JSON。

## 数据与隐私说明

- 本工具为**纯本地单机静态网页**，不上传任何实验配方、序列或结果数据到云端。
- 自定义细胞库（内置 24 种预设）、试剂库与多套实验方案均保存在当前浏览器 `localStorage` 中；更换设备或清理浏览器缓存前，请点击页面中的「导入 / 备份」导出 `.json` 文件进行一键迁移。

## 参考资料

- [IDT — *Alt-R™ CRISPR-Cas9 System: Neon RNP Electroporation Protocol* (2019)](https://idtsfprod.blob.core.windows.net/sitefinity/docs/default-source/protocol/alt-r-crispr-cas9-user-guide-ribonucleoprotein-electroporation-neon-transfection-system0601611532796e2eaa53ff00001c1b3c.pdf?sfvrsn=6c43407_28)
- [Thermo Fisher Scientific — *Delivery solutions for immune cells* (Table 3)](https://www.thermofisher.com/sg/en/home/life-science/cell-culture/cell-culture-learning-center/cell-culture-resource-library/cell-culture-transfection-application-notes/delivery-solutions-immune-cells.html)
- [Thermo Fisher Scientific — *Neon™ NxT Electroporation System User Guide* (MAN0026677)](https://documents.thermofisher.com/TFS-Assets/LSG/manuals/MAN0026677-neon-nxt-UG.pdf)
- [Thermo Fisher Scientific — *Transfection Protocols & Citations*](https://www.thermofisher.com/hk/en/home/life-science/cell-culture/transfection/protocols-citations.html)