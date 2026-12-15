#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js is not installed. Get it from https://nodejs.org"; read -n1; exit 1; }
[ -d node_modules/socket.io ] || npm install
(sleep 1.5; open http://localhost:3000 2>/dev/null || xdg-open http://localhost:3000) &
node server.js
