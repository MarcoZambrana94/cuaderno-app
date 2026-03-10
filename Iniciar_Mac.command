#!/bin/bash

# Cuaderno Pedagogico Digital — Launcher macOS
# Doble clic para iniciar

# Move to script directory
cd "$(dirname "$0")"

echo ""
echo " ============================================"
echo "  Cuaderno Pedagogico Digital"
echo " ============================================"
echo ""

# Check Node.js
if ! command -v node &>/dev/null; then
    osascript -e 'display alert "Node.js no está instalado" message "Descárgalo desde https://nodejs.org (versión LTS) e instálalo. Luego vuelve a abrir esta aplicación." buttons {"Abrir nodejs.org","Cerrar"} default button 1' \
    && open "https://nodejs.org"
    exit 1
fi

NODE_VER=$(node --version)
echo " Node.js $NODE_VER detectado."

# Install dependencies if needed
if [ ! -d "node_modules/express" ]; then
    echo ""
    echo " Instalando dependencias por primera vez..."
    echo " Esto solo ocurre una vez, espera un momento."
    echo ""
    npm install
    if [ $? -ne 0 ]; then
        osascript -e 'display alert "Error de instalación" message "No se pudieron instalar las dependencias. Verifica tu conexión a internet." buttons {"Cerrar"}'
        exit 1
    fi
    echo ""
    echo " Dependencias instaladas correctamente."
fi

PORT=${PORT:-3000}

echo ""
echo " Iniciando servidor en http://localhost:$PORT"
echo " Para detener: Cmd+C en esta ventana"
echo " ============================================"
echo ""

# Open browser after short delay
(sleep 2 && open "http://localhost:$PORT") &

# Start server
PORT=$PORT node server.js
