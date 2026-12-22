#!/usr/bin/env bash
set -eu

api_pid=""
gateway_pid=""

# The container must fail and restart if either required process exits.
# On a normal Fly stop, forward the signal to both processes and reap them.
shutdown() {
    trap - TERM INT
    if [[ -n "$gateway_pid" ]]; then
        kill -TERM "$gateway_pid" 2>/dev/null || true
    fi
    if [[ -n "$api_pid" ]]; then
        kill -TERM "$api_pid" 2>/dev/null || true
    fi
    wait "${gateway_pid:-0}" 2>/dev/null || true
    wait "${api_pid:-0}" 2>/dev/null || true
}

on_signal() {
    shutdown
    exit 0
}

trap on_signal TERM INT

node apps/api/dist/main.js &
api_pid=$!

caddy run --config infrastructure/gateway/Caddyfile --adapter caddyfile &
gateway_pid=$!

set +e
wait -n "$api_pid" "$gateway_pid"
status=$?
set -e

shutdown
if [[ "$status" -eq 0 ]]; then
    # A normal child exit is still an unexpected loss of one service.
    status=1
fi
exit "$status"
