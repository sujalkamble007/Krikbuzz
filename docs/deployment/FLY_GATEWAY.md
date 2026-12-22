# Phase 15 same-origin gateway

## Current evidence and proposed routing

On 22 December 2026, production `https://krikbuzz-omega.vercel.app` returned the home page and `/api/health` with HTTP 200. Fly returned HTTP 200 for `/api/health`, `/api/ready`, and `/api/metrics`. Its direct native WSS endpoint accepted an upgrade with the Vercel `Origin` header and returned a ball. Vercel's public `/ws?matchId=demo&since=0` returned HTTP 404, while the Fly origin's root path also returned HTTP 404. The existing paths therefore require a common ingress before submission under the project contract.

The draft retains the existing Fly app and Vercel website. Caddy runs alongside NestJS in the Fly container. Fly terminates public HTTPS and forwards to Caddy on port 8080. NestJS listens on loopback 3001. The supervisor forwards termination to both children and exits if either fails, allowing Fly to restart the container. Fly configuration retains one minimum running Machine, disables autostop and leaves memory and CPU unchanged. No new cloud service is required.

| Public path on the Fly origin | Target |
|---|---|
| `/api` and `/api/*` | Local NestJS port 3001, original path and request body |
| `/ws` | Local NestJS port 3001, native upgrade with original path and query |
| Any remaining GET or HEAD | Fixed HTTPS Vercel host with upstream TLS verification and matching Host |
| Other methods outside application API paths | HTTP 405 |

The gateway uses Caddy 2.11.7 with a pinned multi-architecture OCI digest. It disables the Caddy admin interface and automatic TLS. TLS is provided by Fly at the public ingress. Caddy binds IPv4 only to avoid private IPv6 network bypass, and the API should bind loopback with `TRUST_LOOPBACK_PROXY=true`. Browser authorization and cookies remain with the API paths. Frontend page and asset requests strip credentials before reaching the Vercel host. Upstream redirects that target the Vercel origin are rewritten to the Fly origin. The upstream cannot be selected by the requester.

Fly Proxy overwrites `Fly-Client-IP` on its normal public HTTP ingress. The gateway uses this value as the sole forwarded IP for NestJS and does not propagate arbitrary inbound `X-Forwarded-For` chains. Trust the loopback proxy only when the gateway is enabled and the API cannot be reached directly. Verify rate limiting through the actual Fly ingress, including separate client IPs. See [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy), [Fly HTTP service configuration](https://fly.io/docs/reference/configuration/), and [Fly Proxy client IP guidance](https://community.fly.io/t/security-guidance-verifying-fly-proxy-socket-peers-and-forwarded-headers/28891).

## Local validation

```bash
bash -n infrastructure/gateway/start.sh
docker run --rm -v "$PWD/infrastructure/gateway/Caddyfile:/etc/caddy/Caddyfile:ro" \
  caddy:2.11.7-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker build -f Dockerfile.api -t krikbuzz-phase15-gateway-local:review .
```

The config validation and Bash syntax check passed. A temporary localhost-bound Caddy 2.11.7 instance using this configuration successfully returned `/`, `/login`, `/matches/demo`, `/manifest.webmanifest`, `/sw.js` and a JavaScript asset under `/_next/static/` with HTTP 200. This confirms the frontend reverse-proxy route over HTTPS. Local image build and end-to-end API/WebSocket verification must be recorded separately once complete.

## Production acceptance and rollback

Deployment requires approval. Before rollout, update `CORS_ORIGINS` in Fly's secret configuration to include both `https://krikbuzz-omega.vercel.app` and `https://krikbuzz-live-api-sujal.fly.dev` exactly, with no trailing slash. Existing secrets remain private and must be preserved during the rollout. Keep a record of the last known healthy release and the prior origin allowlist.

After an authorized rollout, open the Fly HTTPS origin and verify page rendering and assets, navigation, auth, PWA registration, exact health response, readiness, API methods and native `/ws` upgrades. Connect using the Fly page's origin and test the Vercel page separately. Verify both the original deployment URL and gateway URL continue to work. Run the production 50-client acceptance test with a common starting sequence and absolute latency measurements. Confirm memory remains within the existing 512 MB allocation and check Fly machine health and simulator cadence. The local proxy smoke check cannot demonstrate these production gates.

If the gateway rollout fails, restore the last known healthy Fly application release and its original internal port/configuration, preserving the database, Redis and Vercel application. Recheck direct Fly health and WebSocket plus Vercel frontend availability. The current direct Fly service remains usable until a gateway deployment has passed the checks above.
