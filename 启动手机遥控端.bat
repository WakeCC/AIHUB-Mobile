@echo off
chcp 65001 >nul
title AIHUB 手机遥控端 (17891)
cd /d "%~dp0"
node server.js
pause
