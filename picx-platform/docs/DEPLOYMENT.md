# picX Deployment

Operational detail lives with the configs; this file is the map.

## Artifacts

| Path                                        | Purpose                                  |
| ------------------------------------------- | ---------------------------------------- |
| `infrastructure/docker/docker-compose.yml`  | postgres, redis, backend, web            |
| `infrastructure/docker/Dockerfile.backend`  | Python 3.12 slim + migrate-on-boot + uvicorn (ASGI) |
| `infrastructure/docker/Dockerfile.web`      | Node 22 multi-stage Next.js build        |
| `infrastructure/deployment/.env.production.example` | full production env contract     |
| `infrastructure/deployment/README.md`       | runbook with commands and checks         |

Docker is optional for development but is the recommended path for
single-host production deploys.

## Environments

### Development

Native services (Homebrew), `settings.development`, plain HTTP on
loopback. See `docs/DEVELOPMENT.md`.

### Production checklist

- [ ] `DJANGO_SECRET_KEY` from a CSPRNG (`openssl rand -base64 64`)
- [ ] `DJANGO_DEBUG=false` (enforced by `settings.production`)
- [ ] `DJANGO_ALLOWED_HOSTS` set to real hostnames
- [ ] `PICX_CORS_ALLOWED_ORIGINS` restricted to the web origin
- [ ] PostgreSQL: dedicated role, strong password, TLS or private network,
      backups enabled
- [ ] Redis: not exposed publicly; password/ACL if reachable off-host
- [ ] TLS terminated at proxy; proxy forwards `X-Forwarded-Proto`
- [ ] WebSocket upgrade headers passed through to port 8000
- [ ] Object storage (S3-compatible) configured via `PICX_S3_*` for
      attachments; bucket private with signed URLs
- [ ] Log aggregation on stdout (containers) — `PICX_LOG_LEVEL=INFO`
- [ ] `GET /api/v1/health/` wired into uptime monitoring
- [ ] Database migrations run before rollout (`manage.py migrate`)

## Scaling notes

- **Backend** — stateless HTTP+ASGI workers behind a load balancer; the
  Redis channel layer keeps WebSocket fan-out correct across replicas.
- **Web** — `next start` replicas; `NEXT_PUBLIC_*` values are baked at
  build time, so rebuild when the API origin changes.
- **Postgres/Redis** — managed services preferred beyond a single host.

## Rollbacks

- Backend: roll back the image/deploy and run the previous release's
  migrations forward-fix policy (avoid destructive down-migrations in
  production; prefer additive migrations).
- Web: previous image with matching `NEXT_PUBLIC_API_URL`.

## What is not yet deployable

The platform is pre-messaging. There is no E2EE yet (see
`docs/ENCRYPTION.md`), no push notifications pipeline, and no
autoscaling manifests. Do not describe a deployment as offering
end-to-end encryption.
