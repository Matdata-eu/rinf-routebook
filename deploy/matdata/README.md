# The public instance: routebook.matdata.eu

This folder is the configuration of the public demo that [Matdata](https://matdata.eu) runs, next to [RINF Atlas](https://rinf-atlas.matdata.eu), with the complete RINF data. It is here so that the configuration and the privacy statement are versioned and reviewable, and as an example of a complete deployment. Deployers of their own instance: start from [docs/deployment.md](../../docs/deployment.md) and replace the publisher and the privacy statement with yours.

| File | What |
|---|---|
| `docker-compose.yml` | the image from `ghcr.io/matdata-eu/rinf-routebook`, every dataset (`ROUTEBOOK_DATASETS=all`) of PROD and of UAT (`ROUTEBOOK_ENVIRONMENTS=prod,uat`, the PROD / UAT switch) kept current by the hourly sync, a bigger heap for the largest networks, the data in a volume, the port bound to localhost for the reverse proxy |
| `config.json` | title, Esri World Imagery as the default background (`aerial`, through the tile proxy with the key from `.env`), the disclaimer naming Matdata, the privacy statement, the links into RINF Atlas |
| `privacy.html` | the privacy statement: Matdata as publisher and host, the map providers, no tracking |
| `.env.example` | `ESRI_API_KEY`, the host port and address, the data volume or folder |
| `install.sh`, `update.sh` | automatic deploys of each new release (below) |

A second instance that follows `main`, routebook-dev.matdata.eu, is set up from [`../dev/`](../dev/README.md).

## Running it

```bash
git clone https://github.com/Matdata-eu/rinf-routebook.git
cd rinf-routebook/deploy/matdata
cp .env.example .env                 # ESRI_API_KEY
docker compose up -d
curl -s http://127.0.0.1:8081/healthz
```

The server answers at once; the sync fetches the datasets one after the other, a few hours for all of RINF (`docker compose logs -f` shows each dataset and, at the end of each pass, the peak memory). The app lists each dataset as *Fetching* until it is there, and `/healthz` counts `loaded`, `pending` and `failed`.

The reverse proxy that fronts RINF Atlas gets one more virtual host with TLS, forwarding `routebook.matdata.eu` to `127.0.0.1:8081` with the `Accept-Encoding` header passed through (the bundles are served precompressed); see [Behind a reverse proxy](../../docs/deployment.md#behind-a-reverse-proxy). Nothing in the proxy needs to cache: the server sets the cache headers and ETags itself.

## Updating

```bash
docker compose pull && docker compose up -d
```

The data stays in the `routebook-data` volume; a new image does not refetch it. The sync picks up new ERA publications on its own. Watch `/healthz` (`failed` above zero means a dataset's last fetch failed; the previous data stays on offer) and the container's health, which Docker checks every 30 s.

## Automatic deploys

On Matdata's server each new release goes live by itself, the way [routebook-dev.matdata.eu](../dev/README.md) follows `main`:

```
release tag vX.Y.Z ─► "Docker image" ─► ghcr.io/matdata-eu/rinf-routebook:X.Y.Z + :latest
                                                   │ pulled every 15 min
                    routebook.matdata.eu ◄─ update.sh on the server
```

[`update.sh`](update.sh), run by the systemd timer `rinf-routebook-update.timer`, pulls `latest` (which only a release tag moves, never `main`) and reads its version. For a new version it downloads that tag's `deploy/` folder into `/opt/rinf-routebook/releases/X.Y.Z`, starts the release pinned to `X.Y.Z` and waits for `/healthz`. If it is not healthy within 10 minutes, it goes back to the release before and skips this one until a newer release comes out. It never goes back to an older version by itself. Nothing pushes to the server, so there is no deploy key or secret in the repository. The data stays where it is; a release that changes `FETCH_VERSION` refetches in the background as always.

### Set it up (once)

As root, from a copy of the repository at `main`. To take over an instance that already runs (for example a Portainer stack), stop that one first and point the settings at its data, port and container name:

```sh
curl -fsSL https://codeload.github.com/Matdata-eu/rinf-routebook/tar.gz/main | tar -xz -C /tmp
sudo ROUTEBOOK_DATA=/docker-volumes/rinf-routebook/data ROUTEBOOK_PORT=8091 ROUTEBOOK_HOST_IP=0.0.0.0 \
     ROUTEBOOK_CONTAINER=rinf-routebook bash /tmp/rinf-routebook-main/deploy/matdata/install.sh   # asks for the Esri key
```

[`install.sh`](install.sh) writes `/opt/rinf-routebook/.env` (mode 600) from `.env.example` with these settings and the key, installs the timer, and runs `update.sh` once, which starts the latest release. Leave the settings out for a new instance with a named volume on `127.0.0.1:8081`. Run `install.sh` again with other settings to change them: it writes the ones it is given into `.env` and starts the release again. A host folder for `ROUTEBOOK_DATA` must belong to uid 1000: `install.sh` creates a missing one that way and hands over an empty one, but leaves a folder that already holds data as it is. A named volume (the default) needs none of this. `update.sh` asks `/healthz` inside the container, so another service on the same host port cannot pass for RouteBook.

- Update now: `sudo /opt/rinf-routebook/update.sh`.
- What runs and what happened: `tail /opt/rinf-routebook/status.log`, `journalctl -u rinf-routebook-update`.
- Pause (for example to hold a release back): `sudo systemctl stop rinf-routebook-update.timer` (`start` to resume).
- Go back to a release by hand: `cd /opt/rinf-routebook/releases/X.Y.Z && sudo ROUTEBOOK_IMAGE=ghcr.io/matdata-eu/rinf-routebook:X.Y.Z docker compose -p rinf-routebook --env-file /opt/rinf-routebook/.env -f deploy/matdata/docker-compose.yml up -d`, with the timer paused.
- Remove: `sudo systemctl disable --now rinf-routebook-update.timer`, remove `/etc/systemd/system/rinf-routebook-update.{service,timer}`; the container keeps running until you stop it.
