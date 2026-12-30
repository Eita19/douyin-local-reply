@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where node.exe >nul 2>&1 || (echo Please install Node.js 22+ first. & pause & exit /b 1)
node.exe scripts\windows.cjs %*
if errorlevel 1 (pause & exit /b 1)
