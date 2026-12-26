# 三维模型资源及开放授权清单 (3D Model Assets & Open License Manifest)

本项目严格遵循开放授权合规与机械工程真实性原则。所有上线可交互展品的 `.glb` 资源均由 `tools/model-pipeline/` 八步自动化预处理管线生成并经过二进制 `glTF 2.0` 校验（机器可读校验报告见同目录 [MODEL_LICENSES.json](./MODEL_LICENSES.json) 及 `public/models/manifest.json`）。

---

## 一、已上线高精度可交互三维展品（共 11 套，全面覆盖五大展馆）

| 展品 ID | 展品名称 | 所属展馆 | 独立网格/总成 | 三角面数 | 文件大小 | 模型来源与构建方式 | SPDX 许可协议 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| `planetary-gearbox` | PLG-120 精密行星齿轮减速器 | 机械传动馆 | 12 | 34,960 | 954.2 KB | Blender 5.2 精确 20° 渐开线齿廓参数化 CAD (`Zs=18, Zp=27, Zr=72`) | `MIT AND CC0-1.0` |
| `auto-differential` | DIFF-BEVEL-4S 汽车锥齿轮差速器 | 机械传动馆 | 11 | 25,180 | 685.1 KB | Blender 5.2 锥齿轮主减 (13:39) 与对称差动行星锥齿轮 CAD（支持虚拟装配） | `MIT AND CC0-1.0` |
| `motor-3phase` | YE3-132M 三相异步鼠笼式电动机 | 电气设备馆 | 12 | 17,952 | 513.0 KB | Blender 5.2 参数化精密 CAD（IEC 132 散热筋机座、36槽定子、28导条斜槽转子） | `MIT AND CC0-1.0` |
| `motor-pmsm` | PMSM-IPM-8P 内置式 V 型永磁同步电机 | 电气设备馆 | 11 | 22,840 | 695.8 KB | Blender 5.2 参数化 CAD（螺旋水套、48槽 Hairpin 扁线、16块 V 型钕铁硼、旋变） | `MIT AND CC0-1.0` |
| `engine-4stroke` | DOHC-250 单缸四冲程内燃机 | 动力机械馆 | 14 | 28,248 | 844.9 KB | Blender 5.2 参数化精密 CAD（缸径 78mm、行程 72mm、四气门 DOHC、螺旋弹簧） | `MIT AND CC0-1.0` |
| `engine-v8` | ICE-V8-90 90° 十字曲轴 V8 发动机 | 动力机械馆 | 26 | 24,116 | 714.5 KB | Blender 5.2 参数化 CAD（90° V 缸体、十字曲轴、8 活塞与 8 连杆联动、双列凸轮） | `MIT AND CC0-1.0` |
| `aero-turbofan` | TF-900 高涵道比双转子涡扇航空发动机 | 动力机械馆 | 12 | 14,824 | 548.3 KB | Blender 5.2 参数化 CAD（18叶风扇、3-LPC、5-HPC、16喷嘴燃烧室、N1/N2 双轴） | `MIT AND CC0-1.0` |
| `robot-6axis` | IRB-2400 六轴串联工业机器人 | 工业自动化馆 | 12 | 39,112 | 1050.6 KB | **ROS-Industrial `abb_irb2400_support` 官方 CAD 铸件网格** + 内置伺服/RV与谐波减速器 | `Apache-2.0` / `MIT` |
| `robot-scara` | SCARA-SR600 四轴平面关节机械臂 | 工业自动化馆 | 10 | 16,948 | 479.0 KB | Blender 5.2 参数化 CAD（325+275mm 平面双臂、同步带、中空滚珠丝杠花键轴） | `MIT AND CC0-1.0` |
| `watch-escapement` | Calibre-M1 瑞士杠杆式机械表擒纵机构 | 精密机械馆 | 9 | 12,764 | 403.6 KB | Blender 5.2 微机械参数化 CAD（10:1 放大模型：15齿擒纵轮、红宝石叉、游丝） | `MIT AND CC0-1.0` |
| `camera-zoom-lens` | OPT-2470-F28 多曲线凸轮光学变焦镜头 | 精密机械馆 | 19 | 17,180 | 441.8 KB | Blender 5.2 光机参数化 CAD（三曲线螺旋凸轮、齐焦玻璃镜组、9 叶物理开合光圈） | `MIT AND CC0-1.0` |

---

## 二、外部开源 CAD 资源溯源与 SHA-256 校验摘要

### 1. ROS-Industrial `abb_irb2400_support`
- **上游仓库**：`https://github.com/ros-industrial/abb/tree/kinetic-devel/abb_irb2400_support`
- **版权与维护方**：Dan Solomon / Levi Armstrong (Southwest Research Institute, ROS-Industrial Consortium)
- **许可协议**：`Apache-2.0`（于上游 `package.xml` `<license>Apache2</license>` 验证通过）
- **使用文件**：
  - `urdf/irb2400_macro.xacro`（关节原点与旋转轴运动学参数基准）
  - `meshes/irb2400/visual/base_link.dae`、`link_1.dae` ~ `link_6.dae`（经 `cad_primitives.py::load_ros_collada_dae_into_bmesh` 转换为右手米制 Y-Up 坐标系并修复法线）

---

## 三、待完善目录展品诚实标注说明

对于展馆规划目录中其余 29 项工业设备（如 V8 发动机、内置式永磁同步电机、RV 减速器独立单体、SCARA 机械臂、多曲线凸轮变焦镜头等），由于在不降低内部机械结构真实性的前提下尚未引入经严格许可证核验的分体式内部 CAD 模型，系统中统一明确标记为 **`待完善 / PLANNED`**，仅提供经过考证的工程原理、结构说明与核心公式，**绝不使用粗糙几何体冒充真实内部零件**。

后续可通过 `python tools/model-pipeline/run_pipeline.py` 按统一八步流程无缝扩展新展品。
