# 机械万象 — 工程原理与数学建模参考资料 (Engineering Principles & References)

本文档汇总“机械万象 (Mechanical Universe)”各展馆设备运动学求解器 (`src/engine/kinematics.ts`) 与工程知识库 (`src/data/`) 所依据的经典教材、国际标准及数学模型边界说明。

---

## 一、运动学精确建模公式与边界声明

### 1. 2K-H 行星齿轮减速器 (`planetary-gearbox`)
- **转化机构法（威利斯公式 Willis Equation）**：
  $$i_{sH}^r = \frac{\omega_s}{\omega_H} = 1 + \frac{Z_r}{Z_s}$$
  当太阳轮 $Z_s = 18$、固定内齿圈 $Z_r = 72$ 时，传动比 $i = 5.0$。
- **同心条件与均布安装条件**：
  $$Z_r = Z_s + 2 Z_p \implies Z_p = 27, \qquad \frac{Z_s + Z_r}{k} = \frac{18 + 72}{3} = 30 \in \mathbb{Z}$$
- **行星轮绝对角速度（保证渐开线轮齿无干涉纯滚动啮合）**：
  $$\omega_p = \omega_H \left(1 - \frac{Z_r}{Z_p}\right) = \frac{\omega_s}{5}\left(1 - \frac{72}{27}\right) = -\frac{1}{3}\omega_s$$

### 2. 三相异步鼠笼式电动机 (`motor-3phase`)
- **气隙基波旋转磁场同步转速**：
  $$n_s = \frac{60 f_1}{p} \quad (\text{RPM})$$
- **异步转差率与转子实际机械转速**：
  $$s = \frac{n_s - n}{n_s}, \qquad n = n_s(1 - s), \qquad f_2 = s \cdot f_1$$
- **边界声明**：三维视口中的旋转磁场矢量 $\vec{B}_s$ 与 $2p$ 极闭合磁感线用于直观呈现三相合成磁动势空间极对数及定转子转差滞后现象，属于**电机学基波原理示意**，未耦合非线性硅钢磁饱和有限元麦克斯韦场求解。

### 3. 单缸四冲程 DOHC 内燃机 (`engine-4stroke`)
- **中心曲柄滑块机构精确解析运动学**（曲柄半径 $R = 36\text{ mm}$，连杆长 $L = 126\text{ mm}$）：
  $$y(\theta) = R\cos\theta + \sqrt{L^2 - R^2\sin^2\theta}, \qquad \beta(\theta) = \arcsin\left(\frac{R}{L}\sin\theta\right)$$
  该解析式保证在任意曲柄转角 $\theta \in [0, 4\pi)$ 下，连杆小头严格锁合活塞销中心、连杆大头严格包络曲轴连杆轴颈，几何装配误差为 $0$。
- **配气正时耦合**：进、排气双顶置凸轮轴严格按 $\omega_{\text{cam}} = \frac{1}{2}\omega_{\text{crank}}$ 联动，每 $720^\circ\text{ CA}$ 完成进气、压缩、做功、排气四冲程循环。
- **边界声明**：气缸内混合气色彩演化与进排气粒子流为奥托热力循环阶段示意，非三维可压缩湍流化学反应 CFD 数值仿真。

### 4. 高涵道比双转子涡扇发动机 (`aero-turbofan`)
- **同心双转子动力学解耦**：
  - 低压转子系统 (`N1`)：18 叶宽弦风扇 + 3 级低压增压级 (LPC) + 中心穿透长轴 + 3 级低压涡轮 (LPT)。
  - 高压核心转子系统 (`N2`)：5 级高压压气机 (HPC) + 外层空心套轴 + 1 级单晶高压涡轮 (HPT)。
- **理想开口布雷顿热力循环效率与双涵道推力**：
  $$\eta_{\text{th}} = 1 - \text{OPR}^{-(\gamma - 1)/\gamma}, \qquad F_N = \dot{m}_c(V_{j,c} - V_0) + \dot{m}_b(V_{j,b} - V_0)$$

### 5. 六轴串联工业机器人 (`robot-6axis`)
- **正运动学 (FK)**：严格采用 ABB IRB 2400 官方 URDF 关节坐标变换链：
  $${}^{0}\mathbf{T}_{6}(\boldsymbol{\theta}) = \prod_{i=1}^{6} \operatorname{Trans}(\mathbf{p}_i)\operatorname{Rot}(\hat{\mathbf{u}}_i, \theta_i)$$
- **逆运动学 (IK)**：采用关节限位约束下的阻尼循环坐标下降法 (Damped Cyclic Coordinate Descent, CCD) 实时求解三维末端目标坐标，并实时监测 $\theta_5 \to 0^\circ$ 腕部奇异位姿。

### 6. 瑞士杠杆式机械表擒纵调速机构 (`watch-escapement`)
- **摆轮游丝简谐等时谐振**：
  $$T = 2\pi\sqrt{\frac{I}{K}}, \qquad \text{vph} = 7200 f, \qquad n_{\text{esc}} = \frac{60 f}{15}$$
  摆轮每经过平衡零点触发一次红宝石擒纵叉双稳态翻转，放行 15 齿擒纵轮离散步进 $12^\circ$（半齿距）。

---

## 二、权威教材与工业标准文献

1. **机械原理与齿轮传动**
   - 孙桓, 葛文杰. 《机械原理》（第9版）. 北京: 高等教育出版社, 2021.
   - 成大先. 《机械设计手册》（第6版, 第1–5卷）. 北京: 化学工业出版社, 2016.
   - **ISO 6336:2019** — *Calculation of load capacity of spur and helical gears*.
   - **ISO 281:2007** — *Rolling bearings — Dynamic load ratings and rating life*.
2. **电机学与电气控制**
   - Stephen J. Chapman. *Electric Machinery Fundamentals* (5th Edition). McGraw-Hill, 2012.
   - 汤蕴璆. 《电机学》（第5版）. 北京: 机械工业出版社, 2014.
   - **IEC 60034-30-1:2014** — *Rotating electrical machines — Efficiency classes of line operated AC motors (IE code)*.
3. **内燃机与航空燃气涡轮推进**
   - John B. Heywood. *Internal Combustion Engine Fundamentals* (2nd Edition). McGraw-Hill, 2018.
   - H.I.H. Saravanamuttoo, G.F.C. Rogers, H. Cohen, P.V. Straznicky. *Gas Turbine Theory* (7th Edition). Pearson, 2017.
   - Rolls-Royce plc. *The Jet Engine* (5th Edition). Wiley / Rolls-Royce Technical Publications, 2015.
4. **工业机器人学**
   - John J. Craig. *Introduction to Robotics: Mechanics and Control* (4th Edition). Pearson, 2017.
   - **ISO 9409-1:2004** — *Manipulating industrial robots — Mechanical interfaces — Plates*.
5. **精密机械与现代钟表学**
   - George Daniels. *Watchmaking* (Revised Edition). Philip Wilson Publishers, 2011.
   - Charles-André Reymondin et al. *The Theory of Horology* (2nd Edition). Swiss Federation of Technical Colleges (FET), 2003.
