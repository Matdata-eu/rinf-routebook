# routebook-dev.matdata.eu: RouteBook's main, for trying changes before a release

routebook-dev.matdata.eu runs the latest `main` of RouteBook, so a merged change can be tried on a
real server before a release (issue #60). Production ([routebook.matdata.eu](../matdata/README.md))
keeps running tagged releases. It follows the same pattern as rinf-atlas-dev.matdata.eu,
dev.tripletrail.eu and dev.viaferra.eu.

```
merge to main ─► "Docker image" ─► ghcr.io/matdata-eu/rinf-routebook:edge + :sha-<commit>
                                                   │ pulled every 5 min
          routebook-dev.matdata.eu ◄─ Cloudflare Access ◄─ tunnel ◄─ update.sh on the server
```

Nothing pushes to the server: a systemd timer on it pulls the public image, so there is no SSH
deploy key, token or secret in any repository or workflow. A merge shows up on dev about the
image build time plus up to 5 minutes later.

Because the only way in is an outgoing Cloudflare Tunnel, dev can run on any Docker host with
systemd: the Hetzner host next to rinf-atlas-dev, or the home Docker VM next to production. It
needs no open port, no reverse proxy entry and no A or AAAA record.

## What it adds to the host, and nothing else

- `/opt/routebook-dev`: `.env` (dev's own settings and tunnel token; never production's),
  `update.sh`, `releases/<commit>` (that commit's `deploy/` folder, from GitHub), `current` (the
  release that runs), `status.log`.
- The compose project `routebook-dev` ([`docker-compose.yml`](docker-compose.yml)): RouteBook on
  the local image tag `routebook-dev:current`, its own `data` volume and network, and `cloudflared`.
- One loopback port, `127.0.0.1:8099`, for `update.sh`'s health check (`ROUTEBOOK_DEV_PORT`;
  on the Hetzner host 8010, 8011 and 8079 to 8098 are taken by production Atlas, ViaFerra, the TripleTrail demo
  and dev, and Atlas dev).
- The systemd units `routebook-dev-update.service` and `.timer`, which run
  [`update.sh`](update.sh) every 5 minutes.
- Caps: 3 GB and one CPU for RouteBook (`ROUTEBOOK_DEV_MEM`, `ROUTEBOOK_DEV_CPUS`), a quarter of
  the CPU weight of other containers when the host is busy, and a high OOM score so the kernel
  kills dev first.

| | Production (routebook.matdata.eu) | Dev (routebook-dev.matdata.eu) |
|---|---|---|
| Configuration | [`../matdata/`](../matdata/README.md) | this folder |
| Compose project, data | `rinf-routebook`, its own volume | `routebook-dev`, its own volume |
| Image | a release (`1.0.0`) | main's newest build (`edge`) |
| Data | every dataset, PROD and UAT | `NOR,SWE`, PROD and UAT (`ROUTEBOOK_DATASETS` in `.env`) |
| Deployed by | by hand | `update.sh`, every 5 minutes |
| Who | everyone | MatData only: Cloudflare Access |
| Aerial background | Esri, with production's key | none, unless `ESRI_API_KEY` is set in dev's `.env` |

## Set it up (once)

**In Cloudflare** (the account with matdata.eu). Keep the host name one level below matdata.eu:
Cloudflare's free certificate covers `*.matdata.eu` only.

1. Access controls, Applications: a self-hosted application `routebook-dev` for
   `routebook-dev.matdata.eu` with the policy `MatData dev` (the one rinf-atlas-dev uses).
2. Networking, Tunnels: a tunnel `routebook-dev` (cloudflared), with the published application
   route `routebook-dev.matdata.eu` to `http://routebook:8080`. That route makes the DNS record (a
   proxied CNAME to the tunnel). Copy the tunnel's token (its page, Tunnel token):
   `install.sh` asks for it.

**On the server**, as an admin user:

```sh
curl -fsSL https://codeload.github.com/Matdata-eu/rinf-routebook/tar.gz/main | tar -xz -C /tmp
sudo bash /tmp/rinf-routebook-main/deploy/dev/install.sh     # asks for the tunnel token
```

[`install.sh`](install.sh) writes `.env` from [`.env.example`](.env.example) with the tunnel token,
installs the timer, then runs `update.sh` once: it pulls `edge`, starts dev and waits until
`/healthz` answers. The sync then fetches Norway and Sweden from PROD and UAT (a few minutes per
country); the Datasets dialog shows how far it is.

## How an update goes

[`update.sh`](update.sh) pulls `ghcr.io/matdata-eu/rinf-routebook:edge` and reads the commit it
was built from (the image's `org.opencontainers.image.revision` label). When it is a new image, it
downloads that commit's `deploy/` folder from GitHub into `releases/<commit>`, so the image and the
compose file and config it runs with always match, tags the image `routebook-dev:current` (the one
before becomes `:previous`) and starts it. If it is not healthy (`/healthz`) within 10 minutes, it
goes back to the build that ran before and skips this image until `main` moves on. `update.sh`
updates itself from each new release.

- Update now: `sudo /opt/routebook-dev/update.sh`.
- What runs and what happened: `tail /opt/routebook-dev/status.log`, `journalctl -u routebook-dev-update`.
- Pause: `sudo systemctl stop routebook-dev-update.timer` (`start` to resume).
- Other datasets: `ROUTEBOOK_DATASETS=` in `/opt/routebook-dev/.env`, then
  `sudo rm /opt/routebook-dev/current && sudo /opt/routebook-dev/update.sh` (forces a restart).
  For `all`, also `ROUTEBOOK_DEV_MEM=8g` and `ROUTEBOOK_DEV_NODE_OPTIONS=--max-old-space-size=6144`.

Dev's data is disposable: a new `FETCH_VERSION` on main makes its sync fetch everything again,
which is the point of trying it there first. To start from nothing:

```sh
cd /opt/routebook-dev/current && sudo docker compose -p routebook-dev --env-file /opt/routebook-dev/.env \
  -f deploy/dev/docker-compose.yml down -v
sudo rm -f /opt/routebook-dev/current /opt/routebook-dev/skip; sudo /opt/routebook-dev/update.sh
```

## Remove it

```sh
sudo systemctl disable --now routebook-dev-update.timer
sudo rm /etc/systemd/system/routebook-dev-update.{service,timer} && sudo systemctl daemon-reload
cd /opt/routebook-dev/current && sudo docker compose -p routebook-dev --env-file /opt/routebook-dev/.env \
  -f deploy/dev/docker-compose.yml down -v
sudo rm -rf /opt/routebook-dev
# then delete the tunnel and the Access application in Cloudflare Zero Trust
```
