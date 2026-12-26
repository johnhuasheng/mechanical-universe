@echo off
chcp 65001 >nul
title 机械万象 Mechanical Universe — 3D工业机械拆解博物馆
cd /d "%~dp0"

echo ================================================================
echo   机械万象 — MECHANICAL UNIVERSE
echo   3D 工业机械拆解、运动仿真与虚拟装配数字博物馆
echo ================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js 环境，请先安装 Node.js 18+ 后重试。
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/2] 首次运行，正在安装项目依赖...
    call npm install
    if %errorlevel% neq 0 (
        echo [错误] 依赖安装失败，请检查网络连接。
        pause
        exit /b 1
    )
)

echo [2/2] 正在启动本地服务并打开浏览器 (http://localhost:5173) ...
start "" "http://localhost:5173"
call npm run dev -- --port 5173 --host 127.0.0.1
pause
