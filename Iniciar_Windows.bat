@echo off
title Cuaderno Pedagogico Digital
color 0A
cls

echo.
echo  ============================================
echo   Cuaderno Pedagogico Digital
echo  ============================================
echo.

:: Check Node.js
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo  [ERROR] Node.js no esta instalado.
    echo.
    echo  Descargalo desde: https://nodejs.org
    echo  Instala la version LTS y vuelve a ejecutar.
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node --version') do set NODE_VER=%%v
echo  Node.js %NODE_VER% detectado.

:: Install dependencies if needed
if not exist "node_modules\express" (
    echo.
    echo  Instalando dependencias por primera vez...
    echo  Esto solo ocurre una vez, espera un momento.
    echo.
    call npm install
    if %errorlevel% neq 0 (
        echo.
        echo  [ERROR] Fallo la instalacion de dependencias.
        echo  Verifica tu conexion a internet e intenta de nuevo.
        echo.
        pause
        exit /b 1
    )
    echo.
    echo  Dependencias instaladas correctamente.
)

:: Find available port (default 3000)
set PORT=3000

echo.
echo  Iniciando servidor en http://localhost:%PORT%
echo  El navegador se abrira automaticamente...
echo.
echo  Para detener el servidor cierra esta ventana.
echo  ============================================
echo.

:: El servidor abre el navegador automaticamente
node server.js

pause
