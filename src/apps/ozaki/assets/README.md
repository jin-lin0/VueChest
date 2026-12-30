# 尾崎八项场景纹理

`divide.png` 的天空取自项目内 Poly Haven 的 [Snowy Field](../../../../public/assets/racing/snow/snowy_field_1k.hdr)（[CC0](../../../../public/assets/racing/LICENSES.md)）。叠加程序生成的雪线、山脊和雾层，水平视角 200°，仰角从 −8° 到 59°。

`cliff.jpg` 和 `schist.jpg` 分别来自 Amal Kumar 在 Poly Haven 发布的 [Marble Cliff 04](https://polyhaven.com/a/marble_cliff_04) 和 [Dark Rock](https://polyhaven.com/a/dark_rock)（[CC0](https://polyhaven.com/license)）。RG 保存 OpenGL 法线的水平、垂直分量，B 保存归一化的石材亮度与环境遮蔽的乘积。以 4:4:4 采样保留各通道的空间分辨率，按线性数据读取。

以下贴图也来自 Poly Haven，按 [CC0](https://polyhaven.com/license) 授权使用，游戏运行时仅使用本地文件。

| 文件 | 来源 | 处理 |
| --- | --- | --- |
| summits.jpg | Andreas Mischok · [Lago di Sola](https://polyhaven.com/a/lago_disola) | 雪山 HDR 色调映射，保留仰角 −22.5° 到 90° |
| horizon.jpg | Andreas Mischok · [Pizzo Pernice](https://polyhaven.com/a/pizzo_pernice) | 山谷 HDR，取景范围同上 |
| swell.jpg | Dimitrios Savva、Jarod Guest · [Ivy Beach Sunrise](https://polyhaven.com/a/ivy_beach_sunrise) | 海岸 HDR，取景范围同上 |
| strata.jpg | Dario Barresi、Rico Cilliers · [Rock Face 03](https://polyhaven.com/a/rock_face_03) | RG 为法线分量，B 为岩面亮度与环境遮蔽的乘积 |
| powder.jpg | Rob Tuytel · [Snow 02](https://polyhaven.com/a/snow_02) | RG 为法线分量，B 为环境遮蔽 |

其余纹理均为程序生成的线性数据。表中的通道顺序为 RGB。

| 文件 | 内容 |
| --- | --- |
| current.png | 水面法线的两个分量和泡沫噪声 |
| foam.jpg | 多尺度 Voronoi 气泡边缘、泡沫网和破浪水帘的密度，按线性数据读取 |
| hypalon.png | 艇身织物与水珠的切线空间法线 |
| fir.png | 三种针叶树各占一个通道，亮度同时用于裁剪轮廓 |
| sprig.png | 漂流、翼装与滑雪近景共用的云杉枝条。沿主枝分出侧枝、细梢和针叶，单通道灰度记录覆盖与明暗 |

## 运动员模型

`athlete.glb` 为本项目原创的连体运动服人体模型，单位为米。按截面和体积场造型，离线提取连续曲面并用 meshoptimizer 简化为 17,400 个三角形。顶点色存放半球采样的环境遮蔽，23 根骨骼含肩、肘、髋、膝的辅助骨。运行时由 `suit.ts` 着色和解算关节，`athlete.ts` 按项目装配器材，模型无外部贴图依赖。

## 海岛植被

`grove.png` 是本项目程序生成的 768 × 768 线性枝叶图集。左上、右上和左下分别为三种俯视林冠。沿树杈分枝铺开叶片后，根据叶面倾角、周围枝叶的遮蔽与天空可见度计算亮度。RGB 保存太阳方位分别为 0°、120°、240° 时的结果，渲染时按每株树的朝向插值。右下角三个通道分别存放三种侧枝的遮罩。图集使用 256 色索引，远近景共用同一株树的根部变换。
