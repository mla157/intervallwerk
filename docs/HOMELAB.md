# Running Intervallwerk in your homelab

Intervallwerk ships as a single, self-contained container image. No external database, Redis, queue or cloud service is needed.

| | |
|---|---|
| **Image** | `ghcr.io/mla157/intervallwerk` |
| **Platforms** | `linux/amd64`, `linux/arm64` (x86-64 servers/VMs/NAS and 64-bit ARM boards such as Raspberry Pi 4/5) |
| **Tags** | `latest`, `0.1.0`, `0.1` (see [Releases](https://github.com/mla157/intervallwerk/releases)) |
| **Port** | `3000` (HTTP) |
| **Data** | Volume mounted at `/data` (`coach.sqlite` + generated `secret.key`) |
| **Health check** | `GET /api/health` → `{"ok":true,"app":"intervallwerk",...}` |

The image contains **no credentials**. Your Intervals.icu API key and optional AI provider key are entered in the web UI and stored encrypted in the data volume.

## Option A — standalone Compose file (no repo checkout needed)

Create a folder such as `/srv/intervallwerk` and save this as `docker-compose.yml`:

```yaml
name: intervallwerk

services:
  intervallwerk:
    image: ghcr.io/mla157/intervallwerk:${INTERVALLWERK_VERSION:-latest}
    container_name: intervallwerk
    restart: unless-stopped
    ports:
      - "${APP_PORT:-3000}:3000"
    environment:
      DATA_DIR: /data
      # Local timezone for "today", check-in dates and the weekly scheduler.
      TZ: ${TZ:-Europe/Berlin}
      # Optional: set a fixed secret (openssl rand -hex 32).
      # Leave empty to generate one on first start and store it in the volume.
      APP_SECRET: ${APP_SECRET:-}
      # Uncomment to allow local AI endpoints such as Ollama on your LAN/host:
      # ALLOW_LOCAL_AI: "true"
    # Lets the container reach Ollama running on the Docker host:
    extra_hosts:
      - "host.docker.internal:host-gateway"
    volumes:
      - intervallwerk-data:/data
    healthcheck:
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))",
        ]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 20s

volumes:
  intervallwerk-data:
```

Optional `.env` next to it:

```sh
APP_PORT=3000
TZ=Europe/Berlin
INTERVALLWERK_VERSION=0.1.0
# optional, recommended: keep a copy with your backups
# APP_SECRET=<output of: openssl rand -hex 32>
```

Start it:

```sh
docker compose pull
docker compose up -d
docker compose logs -f intervallwerk
```

Open `http://<homelab-host>:3000`, create your admin password, connect Intervals.icu with your personal API key, optionally configure an AI provider, then follow the onboarding steps and generate your first draft plan.

## Option B — from the repository

```sh
git clone https://github.com/mla157/intervallwerk.git
cd intervallwerk
cp .env.example .env         # optional: APP_PORT, APP_SECRET, TZ, INTERVALLWERK_VERSION
docker compose pull app      # pulls ghcr.io/mla157/intervallwerk:<tag>
docker compose up -d
```

Want to build the image yourself instead of pulling it?

```sh
docker compose up -d --build
```

The repository's `docker-compose.yml` has a fixed project name (`intervallwerk`), so the volume is always `intervallwerk_intervallwerk-data` and the container is always `intervallwerk`.

## First-run checklist

1. Open the web UI and create the single admin password (stored as a scrypt hash locally).
2. In **Settings → Intervals.icu**, paste your personal API key and connect. Use the **Sync now** button afterwards; the in-process scheduler also syncs periodically.
3. Optional: configure an AI provider. Without one, the deterministic engine runs planning, readiness, weather rules, publishing, chat summaries and command-based proposals.
4. Go through the setup guide: sports, availability, goals and fixed sessions.
5. Generate a draft plan and generate/approve whatever you want published. Nothing is written to Intervals.icu without clicking **Approve & publish**.

## Reverse proxy and HTTPS

The container serves plain HTTP. Do not expose port 3000 directly to the public internet — run it on your LAN/VPN or publish it through your existing HTTPS reverse proxy. There is a single-admin login but no rate limiting, 2FA or multi-user support.

**Caddy**

```caddyfile
training.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

**Traefik** (labels on the `intervallwerk` service; attach it to your proxy network)

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.intervallwerk.rule=Host(`training.example.com`)
  - traefik.http.routers.intervallwerk.entrypoints=websecure
  - traefik.http.routers.intervallwerk.tls.certresolver=letsencrypt
  - traefik.http.services.intervallwerk.loadbalancer.server.port=3000
```

**nginx**

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

No WebSockets are required; server actions and chat use regular HTTP requests.

## Data, backups and updates

- Everything persistent lives in `/data` inside the container: `coach.sqlite` (athlete data, plans, chat, audit log) and `secret.key` (generated only when `APP_SECRET` is not set).
- Back up the volume **and** `APP_SECRET` together.

```sh
# Stop for a consistent SQLite snapshot (Docker Compose)
docker compose stop
docker run --rm \
  -v intervallwerk_intervallwerk-data:/data:ro \
  -v "$PWD:/backup" \
  alpine tar czf "/backup/intervallwerk-data-$(date +%F).tar.gz" -C /data .
docker compose start
```

Or with Compose directly: `docker compose cp intervallwerk:/data ./intervallwerk-data-backup` while the service is stopped.

- **Restore:** stop the service, copy the contents back into `/data` (or restore the `intervallwerk_intervallwerk-data` volume), start it. If credentials cannot be decrypted after a restore, you are missing the matching `APP_SECRET` (or the backed-up `secret.key`).
- **Update:**

  ```sh
  docker compose pull
  docker compose up -d
  ```

  With a floating `latest` tag this picks up the newest build. For predictable deployments pin `INTERVALLWERK_VERSION=0.1.0`; change the value and re-run `docker compose pull && docker compose up -d` to upgrade. Roll back by pinning the previous version.
- **Bind mount instead of a named volume:** mount `./data:/data`. The container runs as the unprivileged `node` user (UID/GID `1000:1000`), so `chown -R 1000:1000 ./data` first, otherwise SQLite cannot write and the app will fail to start.

## Timezone

"Today", check-in dates, the weekly plan day and the in-process scheduler all use the container's local time. The Compose files default `TZ` to `Europe/Berlin`; set `TZ` to your own IANA timezone (e.g. `Europe/London`, `America/New_York`) in `.env` if you live elsewhere.

## Local AI with Ollama

1. Run Ollama on the Docker host or another machine on your LAN.
2. Set `ALLOW_LOCAL_AI: "true"` for the `intervallwerk` service and restart it (`docker compose up -d`).
3. In **Settings → AI provider**, choose **Ollama (local)**, enter `http://host.docker.internal:11434/v1` (host Ollama) or `http://<lan-ip>:11434/v1` and a model name. No API key is needed.
4. Private/local endpoints are blocked by default; `ALLOW_LOCAL_AI=true` unlocks them. Cloud metadata addresses remain blocked.

OpenCode Console, generic OpenAI-compatible APIs and an optional self-hosted proxy for OpenCode Go also work; see the [AI providers section](../README.md#ai-providers).

## Platform notes

- **amd64 / arm64 only.** The image is built for both (`linux/amd64`, `linux/arm64`) and requires a 64-bit OS. 32-bit ARM is not supported.
- **Single replica.** SQLite and the scheduler run inside the one app container. Do not scale replicas or run multiple containers against the same volume.
- **Scheduler.** It runs inside the app (default enabled). Set `ENABLE_SCHEDULER=false` to disable it (for example while testing) and trigger jobs via `POST /api/cron/run` with the app's cron secret instead.
- **Resources.** A small VPS/NAS is plenty: around 256–512 MB of RAM and 1 CPU core are usually sufficient for a single athlete.
- **NAS / dashboards.** On Unraid, TrueNAS, Synology Container Manager or Portainer, create a stack from the YAML above, or run a container from `ghcr.io/mla157/intervallwerk:0.1.0` with port `3000`, volume `/data`, env `DATA_DIR=/data`, `TZ=Europe/Berlin`. The Compose healthcheck uses Node's built-in `fetch`, so no extra tools are needed in the image.
- **Health.** `docker inspect intervallwerk --format '{{.State.Health.Status}}'` should report `healthy`. `curl http://localhost:3000/api/health` returns `{"ok":true,"app":"intervallwerk",...}`.

## Security checklist for the homelab

- Keep the app on your LAN/VPN or behind an authenticating HTTPS reverse proxy; never publish port 3000 directly to the internet.
- Use a strong, unique admin password for the web UI.
- Keep `APP_SECRET` and the data volume private; back them up encrypted and separately.
- Use a dedicated Intervals.icu personal API key (it is scoped to your athlete) and revoke it in Intervals.icu if you suspect it leaked.
- Review every proposed plan, weather change and chat proposal before you click **Approve & publish**.
- This software provides coaching heuristics, not medical advice.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Container exits or restarts | `docker compose logs intervallwerk` — usually a permission problem with a bind-mounted `/data` (needs UID 1000) or a wrong `DATA_DIR`. |
| Health status stays `starting` / `unhealthy` | Check `docker logs`; verify the container port 3000 is not already used on the host (`APP_PORT` changes the published port, not the internal one). |
| Login says incorrect password but you are sure | Make sure you are using the password set in the current volume; recreating the volume without a backup resets the admin account. |
| Credentials fail after restoring a backup | The restored database needs the same `APP_SECRET` used when the keys were saved, or the backed-up `secret.key` from `/data`. |
| Reverse proxy returns 502 | The app is not healthy or not reachable on the proxy network; confirm the stack is `healthy` and the proxy targets `127.0.0.1:3000` (or `intervallwerk:3000` on a shared Docker network). |
| Local Ollama unreachable | Set `ALLOW_LOCAL_AI=true`, use `http://host.docker.internal:11434/v1` from the container, and make sure Ollama listens on an address reachable from the container. |
| Plan dates/“Today” are off by a day | Set `TZ` to your local IANA timezone in `.env` and restart. |
