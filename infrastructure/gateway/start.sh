#!/usr/bin/env bash
set -eu

api_pid="" # gitleaks:allow
secondary_pid="" # gitleaks:allow
gateway_pid=""
export API_UPSTREAMS="127.0.0.1:3001"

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
    if [[ -n "$secondary_pid" ]]; then
        kill -TERM "$secondary_pid" 2>/dev/null || true
        wait "$secondary_pid" 2>/dev/null || true
    fi
    wait "${gateway_pid:-0}" 2>/dev/null || true
    wait "${api_pid:-0}" 2>/dev/null || true
}

on_signal() {
    shutdown
    exit 0
}

trap on_signal TERM INT

if [[ "${API_DUAL_PROCESS:-false}" == "true" ]]; then
    export REDIS_PUBSUB_ENABLED=true
    export API_UPSTREAMS="127.0.0.1:3001 127.0.0.1:3002"
    PORT=3002 SIMULATOR_ENABLED=false COMMENTARY_WORKER_ENABLED=false node apps/api/dist/main.js &
    secondary_pid=$!
fi

node apps/api/dist/main.js &
api_pid=$!

caddy run --config infrastructure/gateway/Caddyfile --adapter caddyfile &
gateway_pid=$!

set +e
if [[ -n "$secondary_pid" ]]; then
    wait -n "$api_pid" "$secondary_pid" "$gateway_pid"
else
    wait -n "$api_pid" "$gateway_pid"
fi
status=$?
set -e

shutdown
if [[ "$status" -eq 0 ]]; then
    # A normal child exit is still an unexpected loss of one service.
    status=1
fi
exit "$status"
