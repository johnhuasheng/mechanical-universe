import type { HallDefinition } from '../types/museum';

export const HALLS: HallDefinition[] = [
  {
    id: 'power',
    code: 'HALL-01',
    name: { zh: '动力机械馆', en: 'Power Machinery Hall' },
    subtitle: {
      zh: '热功转换、活塞连杆机构与航空燃气涡轮推进系统',
      en: 'Thermodynamic Cycles, Reciprocating Engines & Aero Gas Turbines',
    },
    accentHex: '#e59934',
  },
  {
    id: 'electrical',
    code: 'HALL-02',
    name: { zh: '电气设备馆', en: 'Electrical Equipment Hall' },
    subtitle: {
      zh: '电磁感应、旋转磁场、定转子槽满率与特种电机控制',
      en: 'Electromagnetic Induction, Rotating Fields & Electric Machines',
    },
    accentHex: '#3b9eff',
  },
  {
    id: 'transmission',
    code: 'HALL-03',
    name: { zh: '机械传动馆', en: 'Mechanical Transmission Hall' },
    subtitle: {
      zh: '渐开线啮合、周转轮系、减速增矩与精密滚动支承',
      en: 'Involute Gear Meshing, Epicyclic Trains, Reducers & Bearings',
    },
    accentHex: '#22c55e',
  },
  {
    id: 'automation',
    code: 'HALL-04',
    name: { zh: '工业自动化馆', en: 'Industrial Automation Hall' },
    subtitle: {
      zh: '多自由度串联机械臂、正逆运动学、流体驱动与智能产线',
      en: 'Articulated Robotics, FK/IK Kinematics & Fluid Actuation',
    },
    accentHex: '#f59e0b',
  },
  {
    id: 'precision',
    code: 'HALL-05',
    name: { zh: '精密机械馆', en: 'Precision Mechanics Hall' },
    subtitle: {
      zh: '微米级擒纵调速、光学变焦凸轮与高密度机电微机构',
      en: 'Horological Escapements, Precision Optics & Micro-Mechanisms',
    },
    accentHex: '#a78bfa',
  },
];
