#!/bin/bash

# Cuaderno Pedagogico Digital — Launcher Linux
# Ejecutar con doble clic o: bash Iniciar_Linux.sh

cd "$(dirname "$0")"

echo ""
echo " ============================================"
echo "  Cuaderno Pedagogico Digital"
echo " ============================================"
echo ""

# Check Node.js
if ! command -v node &>/dev/null; then
    echo " [ERROR] Node.js no está instalado."
    echo ""
    echo " Instálalo con:"
    echo "   Ubuntu/Debian: sudo apt install nodejs npm"
    echo "   Fedora:        sudo dnf install nodejs"
    echo "   O desde:       https://nodejs.org"
    echo ""
    read -p " Presiona Enter para cerrar..."
    exit 1
fi

NODE_VER=$(node --version)
echo " Node.js $NODE_VER detectado."

# Install dependencies if needed
if [ ! -d "node_modules/express" ]; then
    echo ""
    echo " Instalando dependencias por primera vez..."
    npm install
    if [ $? -ne 0 ]; then
        echo " [ERROR] Falló la instalación. Verifica tu conexión."
        read -p " Presiona Enter para cerrar..."
        exit 1
    fi
    echo " Dependencias instaladas correctamente."
fi

PORT=${PORT:-3000}

echo ""
echo " Iniciando servidor en http://localhost:$PORT"
echo " Para detener: Ctrl+C"
echo " ============================================"
echo ""

# Open browser after delay (try multiple browser commands)
(sleep 2 && (xdg-open "http://localhost:$PORT" 2>/dev/null || \
             sensible-browser "http://localhost:$PORT" 2>/dev/null || \
             x-www-browser "http://localhost:$PORT" 2>/dev/null)) &

PORT=$PORT node server.js
