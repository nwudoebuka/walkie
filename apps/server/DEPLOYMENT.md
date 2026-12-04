# Deploying the server to Fly.io

Production runs as two Fly apps in Amsterdam (`ams`):

| Fly app | What it runs | Reachable from |
| --- | --- | --- |
| `walkie-server` | The server image as two process groups: **`api`** (HTTP + WebSocket, public at `https://walkie-server.fly.dev`) and **`worker`** (catch-up summary worker, no public traffic) | Internet (api only) |
| `walkie-redis` | Redis 7 with a password, append-only persistence, `noeviction`, data on a Fly volume | Fly private network only (`walkie-redis.internal`) |

```
 phones / Postman ──HTTPS / WSS──▶ Fly proxy (TLS) ──▶ walkie-server [api] ×2 ──┐
                                                                              ├──▶ walkie-redis (private, volume)
                                         walkie-server [worker] ×1 ──────────┘
                                         api + worker ──HTTPS──▶ OpenAI
```

Config files:

| File | Purpose |
| --- | --- |
| [`fly.toml`](../../fly.toml) (repo root) | `walkie-server`: build from `apps/server/Dockerfile`, process groups, `/readyz` health checks, 20 s graceful shutdown, `TRUST_PROXY=true` |
| [`deploy/redis/`](../../deploy/redis) | `walkie-redis`: Dockerfile, start script (password from a secret, AOF, `noeviction`, 384 MB cap) and `fly.toml` |
| [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) | Optional "Deploy server" button in GitHub Actions |

Secrets never go in these files. They are set with `fly secrets set` and reach the processes as environment variables.

Rough cost: four small shared-CPU machines (2 api, 1 worker, 1 redis) at 512 MB plus a 1 GB volume. Expect roughly $10–15 a month; check Fly's pricing page for current numbers.

---

## One-time setup

Run everything from the **repo root** (`walkie/`).

### 1. Install the Fly CLI and log in

```sh
brew install flyctl            # or: curl -L https://fly.io/install.sh | sh
fly auth login                 # opens the browser; add a payment card in the dashboard if asked
```

### 2. Create and deploy Redis

```sh
fly apps create walkie-redis
fly volumes create redis_data --app walkie-redis --region ams --size 1 --yes

export REDIS_PASSWORD=$(openssl rand -hex 24)
fly secrets set REDIS_PASSWORD="$REDIS_PASSWORD" --app walkie-redis --stage

fly deploy deploy/redis --ha=false --remote-only
```

- `--ha=false` keeps one Redis machine, because one volume can only attach to one machine.
- `--remote-only` builds on Fly's builders as linux/amd64, which matters on an Apple Silicon Mac.
- **Keep the terminal open.** The next step needs `$REDIS_PASSWORD`. Fly secrets can't be read back, so if you lose it, generate a new one and set it on both apps.

Check it's running: `fly status --app walkie-redis` should show one machine, `started`.

### 3. Create the server app and set its secrets

```sh
fly apps create walkie-server

fly secrets set --app walkie-server --stage \
  JWT_SECRET="$(openssl rand -base64 48)" \
  OPENAI_API_KEY="sk-...your key..." \
  REDIS_URL="redis://default:${REDIS_PASSWORD}@walkie-redis.internal:6379?family=6"
```

`?family=6` is required: Fly's private network is IPv6-only, and the Redis client defaults to IPv4.

### 4. Deploy the server

```sh
fly deploy --remote-only
fly scale count api=2 worker=1 --app walkie-server --yes
```

There are two `api` machines on purpose. Floors, presence and fan-out go through Redis, so the two nodes behave as one server. This deploy shows the multi-node design actually working.

### 5. Verify

```sh
fly status --app walkie-server                          # 2 api + 1 worker machines, checks passing
curl https://walkie-server.fly.dev/healthz              # {"status":"ok"}
curl https://walkie-server.fly.dev/readyz               # {"status":"ready","checks":{"redis":"ok"}}
pnpm --filter @walkie/server simulate --url https://walkie-server.fly.dev --name Sam
```

The simulator should end with `transcript.ready`. A pure tone usually transcribes to empty text, which is expected. Then:

- **Postman:** import `apps/server/postman/walkie-prod.postman_environment.json`, select **Walkie Prod (Fly.io)** and run **Auth → Create guest session** first.
- **Mobile app:** set `EXPO_PUBLIC_API_URL=https://walkie-server.fly.dev` and `EXPO_PUBLIC_WS_URL=wss://walkie-server.fly.dev/v1/ws`.
- **Logs:** `fly logs --app walkie-server`. They are structured JSON and contain no tokens, secrets, audio or transcripts.

---

## Day to day

| Task | Command |
| --- | --- |
| Deploy a new version | `fly deploy --remote-only` (rolling; old machines get SIGTERM, close sockets with code 1001 and finish in-flight transcriptions within 20 s) |
| Deploy from GitHub | Once: `fly tokens create deploy --app walkie-server`, then save it as the repo secret `FLY_API_TOKEN`. Then run **Actions → Deploy server → Run workflow** |
| Roll back | `fly releases --app walkie-server --image`, then `fly deploy --image <previous image> --remote-only` |
| Scale | `fly scale count api=3 --app walkie-server` (more listeners), `fly scale count worker=2` (more summaries) |
| Rotate the OpenAI key or JWT secret | `fly secrets set OPENAI_API_KEY=... --app walkie-server` (restarts machines; rotating `JWT_SECRET` logs everyone out) |
| Redis shell | `fly ssh console --app walkie-redis -C "redis-cli -a <password> --no-auth-warning"` |
| Metrics | `fly proxy 3000 --app walkie-server`, then `curl localhost:3000/metrics` |

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Machines restart with `Invalid server environment: …` | A secret is missing. Check the names with `fly secrets list --app walkie-server` |
| `Dependency "redis" is not reachable` | `walkie-redis` is stopped, the password is wrong, or `?family=6` is missing from `REDIS_URL` |
| WebSocket connects then closes with 1008 | Missing or expired token. Create a new session |
| Health checks fail right after deploy | Wait out the 15 s grace period. If they keep failing, check `fly logs` |
| Every transcript fails | OpenAI key, credit or rate limit. `fly logs` shows `transcription failed` with the reason |

## Production notes

- **TLS** is handled by Fly. The phones must use `https://` and `wss://`, because release builds block plain `ws://`.
- **`auto_stop_machines = "off"`:** a walkie-talkie keeps long-lived sockets open, so machines must not be stopped when idle.
- **Redis is the one stateful part.** It holds channels, transcripts (7-day retention), floors, presence and the summary queue, and never audio. Fly takes daily volume snapshots. It is a single machine: fine for a demo, while production would use a managed Redis with a replica.
- **Rate limiting is per client IP** (`TRUST_PROXY=true` reads `X-Forwarded-For` set by the Fly proxy) and is shared across api machines through Redis.

---

## Running on AWS instead

The server isn't tied to Fly. It is one Docker image configured entirely by environment variables, plus a Redis. Moving it means replacing `fly.toml` and `deploy/redis/`, with no code changes. Why Fly was chosen for now: [ADR-005](../../README.md#adr-005-host-on-flyio-with-a-documented-path-to-aws).

### Architecture

```
 phones ──HTTPS / WSS──▶ ALB (ACM certificate) ──▶ ECS Fargate service "api" ×2 ──┐
                                                                              ├──▶ ElastiCache Redis (private subnets)
                         ECS Fargate service "worker" ×1 (no load balancer) ───┘
                         api + worker ──HTTPS──▶ OpenAI (through a NAT gateway or public subnets)
```

| Piece | Fly today | AWS equivalent |
| --- | --- | --- |
| API (HTTP + WebSocket) | `api` process group | ECS Fargate service behind an Application Load Balancer. ALBs support WebSockets natively |
| Summary worker | `worker` process group | A second ECS service from the same image, `PROCESS_ROLE=worker`, no load balancer |
| Redis | `walkie-redis` app + volume | ElastiCache for Redis or Valkey, with a replica and Multi-AZ for failover |
| Image registry | Fly's builders | ECR |
| TLS and domain | automatic `walkie-server.fly.dev` | ACM certificate on the ALB, with a Route 53 record |
| Secrets | `fly secrets set` | Secrets Manager or SSM Parameter Store, referenced in the task definition's `secrets` |
| Health check | `/readyz` in `fly.toml` | ALB target group health check on `/readyz` |
| Logs | `fly logs` | CloudWatch Logs through the `awslogs` driver. The output is already structured JSON |
| Deploys | `fly deploy` | Push the image to ECR, then update the ECS service, from GitHub Actions with OIDC rather than stored AWS keys |

Don't use **AWS App Runner**. It looks like the simplest option, but it doesn't support WebSockets.

### Settings that matter

| Setting | Value | Why |
| --- | --- | --- |
| `TRUST_PROXY` | `true` | The ALB sets `X-Forwarded-For`, and rate limiting is per client IP |
| `REDIS_URL` | `rediss://:<auth-token>@<primary-endpoint>:6379` | Use `rediss://` with in-transit encryption turned on. Drop Fly's `?family=6` |
| ElastiCache `maxmemory-policy` | `noeviction`, in a custom parameter group | Required by BullMQ, and channels and transcripts must not be evicted |
| ALB idle timeout | 60 s (default) or more | Must exceed `HEARTBEAT_INTERVAL_MS` (30 s), or idle sockets get cut |
| Target group deregistration delay | 30 s | Gives sockets time to receive close code 1001 and reconnect elsewhere |
| ECS `stopTimeout` | 30 s | Longer than the server's 15 s graceful shutdown, so in-flight transcriptions finish |
| Target group stickiness | off | Nodes share all state through Redis, so any node can serve any client |
| Security groups | ALB → api on 3000; api and worker → Redis on 6379; nothing else inbound | Redis is never public |
| Task size | 0.25 vCPU / 512 MB per task to start | Matches the Fly machines. Scale the api service on CPU or connection count |

### Rough monthly cost (small setup, eu-west-1)

| Item | Approx. |
| --- | --- |
| ALB | $16–20 |
| ElastiCache, smallest node (one replica doubles it) | $12–25 |
| Fargate: 3 small tasks | $10–30 |
| NAT gateway, if tasks sit in private subnets | ~$32 + data |
| **Total** | **~$50–90**, against ~$10–15 on Fly |

These figures are estimates; check current AWS pricing. Running the tasks in public subnets with public IPs (inbound still locked to the ALB by security groups) removes the NAT gateway cost.

### When to switch

AWS is worth it when the organisation already runs on it; when you need managed Redis with replicas and failover (on Fly, Redis is a single machine); when IAM, VPC isolation or compliance requirements apply; or when traffic needs autoscaling policies. The infrastructure should then be code (CDK or Terraform) in `deploy/aws/`, not console clicks.
