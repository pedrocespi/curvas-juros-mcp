#!/bin/bash
# Inicia o curvas-juros-mcp em background
# Uso: ./start.sh [stop|status]

PID_FILE="/tmp/curvas-juros-mcp.pid"
LOG_FILE="/tmp/curvas-juros-mcp.log"
DIR="$(cd "$(dirname "$0")" && pwd)"

case "${1:-start}" in
  start)
    if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
      echo "curvas-juros-mcp já está rodando (PID $(cat "$PID_FILE"))"
      exit 0
    fi
    cd "$DIR"
    node dist/index.js >> "$LOG_FILE" 2>&1 &
    echo $! > "$PID_FILE"
    echo "curvas-juros-mcp iniciado (PID $!) em porta 3001"
    echo "REST API: http://localhost:3001/api/*"
    echo "MCP:      http://localhost:3001/mcp"
    ;;
  stop)
    if [ -f "$PID_FILE" ]; then
      kill "$(cat "$PID_FILE")" 2>/dev/null && echo "Parado." || echo "Processo não encontrado."
      rm -f "$PID_FILE"
    else
      echo "Não está rodando."
    fi
    ;;
  status)
    if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
      echo "Rodando (PID $(cat "$PID_FILE"))"
      curl -s http://localhost:3001/health | python3 -m json.tool 2>/dev/null
    else
      echo "Parado."
    fi
    ;;
  *)
    echo "Uso: $0 {start|stop|status}"
    exit 1
    ;;
esac
