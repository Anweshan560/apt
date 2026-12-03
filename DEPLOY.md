# Hosting it

For one property this is a small job. A £4–6/month virtual server runs it with
room to spare, and Caddy handles HTTPS without you configuring anything.

Total: about twenty minutes, most of it waiting for DNS.

---

## What you need

- A **domain** (or a subdomain of one you own) — e.g. `estate.yourname.com`
- A **small server**. Anything with 1 GB of RAM is plenty:
  Hetzner CX22 (~€4), DigitalOcean, Vultr, Linode — all fine. Ubuntu 24.04.
- Ten minutes.

> **Why a domain?** HTTPS certificates are issued to names, not IP addresses.
> Without one you would be sending your password over plain HTTP.

---

## 1. Point the domain at the server

In your DNS provider, add an **A record**:

| Type | Name     | Value                |
| ---- | -------- | -------------------- |
| A    | `estate` | your server's IP     |

Check it has propagated before continuing — Caddy cannot get a certificate
until it has:

```bash
dig +short estate.yourname.com    # should print your server's IP
```

---

## 2. Set the server up

SSH in as root, then:

```bash
# Docker
curl -fsSL https://get.docker.com | sh

# A firewall that allows only SSH and the web
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

# A user to run the app, rather than root
adduser --disabled-password --gecos "" estate
usermod -aG docker estate
```

---

## 3. Put the app on it

```bash
su - estate
git clone <your-repo-url> estate && cd estate
cp .env.example .env
```

Edit `.env`:

```ini
DOMAIN=estate.yourname.com
ADMIN_EMAIL=you@yourname.com
ADMIN_PASSWORD=<a long random password>
ADMIN_NAME=Your Name
BACKUP_KEEP=14
```

Generate the password rather than inventing one — it is the key to everything:

```bash
openssl rand -base64 24
```

> The server **refuses to start in production** without `ADMIN_PASSWORD`. That
> is deliberate: it can never come up with an owner account whose password is
> published in this repository.

Create the data directory with the right owner. The container runs as an
unprivileged user (uid 1000), not root:

```bash
mkdir -p data && sudo chown -R 1000:1000 data
```

---

## 4. Start it

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

The first run builds the client, creates the database, applies migrations and
makes your owner account. Caddy requests the certificate in the background —
give it thirty seconds.

```bash
docker compose -f docker-compose.prod.yml logs -f
```

You are looking for `[server] listening` from the app, and a line from Caddy
about obtaining a certificate. Then open **https://estate.yourname.com** and
sign in with the email and password from `.env`.

There is **no demo data in production** — you start with an empty building.

---

## 5. Set up off-site backups

This is the step people skip, and it is the one that matters.

The app writes a consistent snapshot every night to `data/backups`, keeping
fourteen. Those are on the **same disk as the database** — they protect you from
a bad restore or a mistaken delete, not from losing the server.

```bash
# On the app server, as the estate user
crontab -e
```

```cron
17 3 * * * /home/estate/estate/scripts/backup-offsite.sh you@backup-host:/srv/estate >> /home/estate/backup.log 2>&1
```

The script rsyncs the snapshots somewhere else and then runs
`PRAGMA integrity_check` on the newest one, so a truncated or corrupt file is
noticed now rather than on the day you need it.

**Anywhere else works too** — another VPS, a NAS, or object storage via
[restic](https://restic.net) or `rclone`. What matters is that it is not this
machine.

### Test the restore, once

A backup nobody has restored is a guess:

```bash
scp you@backup-host:/srv/estate/estate-<date>.sqlite ./test.sqlite
sqlite3 test.sqlite 'SELECT COUNT(*) FROM rooms;'
```

---

## Day to day

```bash
cd ~/estate

# Update to a new version
git pull && docker compose -f docker-compose.prod.yml up -d --build

# Logs
docker compose -f docker-compose.prod.yml logs -f estate

# Stop / start
docker compose -f docker-compose.prod.yml down
docker compose -f docker-compose.prod.yml up -d
```

Migrations run automatically on start, so an update is just `up -d --build`.

**Before any update, take a backup.** One command:

```bash
cp data/estate.sqlite ~/estate-before-update.sqlite
```

---

## Adding your staff

Sign in as the owner → **Who can sign in** → add each person with the role they
need:

- **Manager** — floors, apartments, rooms and rent, but not accounts or backups
- **Staff** — room status and recording rent only
- **Can look only** — sees everything, changes nothing

They sign in at the same address from their own phones. Everyone sees the same
data, because it lives on the server now.

---

## If something goes wrong

**Caddy will not get a certificate.** Almost always DNS. Check
`dig +short your-domain` returns the server's IP, that ports 80 and 443 are open
(`ufw status`), and read `docker compose -f docker-compose.prod.yml logs caddy`.

**Permission denied on the database.** The bind mount is owned by the wrong
user: `sudo chown -R 1000:1000 data`.

**"Refusing to seed in production."** `ADMIN_PASSWORD` is not set in `.env`.

**You have locked yourself out.** The app will not let the last owner be demoted
or deleted, so this should not happen. If it somehow does, stop the app and fix
the row directly:

```bash
docker compose -f docker-compose.prod.yml down
sqlite3 data/estate.sqlite "UPDATE users SET role='admin', status='active' WHERE email='you@yourname.com';"
docker compose -f docker-compose.prod.yml up -d
```

---

## Hosting it for free

There is a real free option, but first the trap:

> **Most free tiers have an ephemeral filesystem.** Render, Railway, Vercel,
> Netlify, Heroku's old free dyno — they wipe the disk on every deploy, restart
> and idle-sleep. This app keeps everything in one SQLite file, so on those
> platforms **your rent records vanish silently**, usually days later when you
> notice a month is missing. Free is fine; free *without a persistent disk* is
> not, for this app.
>
> The rule: if you cannot point at where the file lives and say "that survives a
> restart", do not put your books on it.

### Option A — your own machine + Tailscale (recommended, genuinely free)

If you have any computer that can stay on — an old laptop, a Raspberry Pi, a
desktop — this is the best free answer, and arguably more secure than a public
server: **there are no open ports at all.**

```bash
# 1. Run the app, bound to localhost only
cp .env.example .env          # set ADMIN_EMAIL and ADMIN_PASSWORD
docker compose up -d

# 2. Install Tailscale (free for personal use: 100 devices, 3 users)
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up

# 3. Give it a real HTTPS address on your private network
sudo tailscale serve --bg 3000
```

That prints something like `https://your-machine.tailnet-name.ts.net`. It is a
**real certificate**, so no browser warnings, and it works from your phone
anywhere in the world as long as Tailscale is installed there too.

- Cost: **£0**
- Exposure: none — nothing is reachable from the public internet
- Staff: each person installs Tailscale and you invite them to your tailnet

> Enable **MagicDNS** and **HTTPS Certificates** in the Tailscale admin console
> first, or `serve` will not have a name to issue against.
>
> Want it public rather than private? `sudo tailscale funnel --bg 3000` puts the
> same URL on the open internet. Still free. Only do this once you are happy
> with the password you set.

**Backups still matter.** Add the cron job from step 5 above, pointed at any
other machine — a second computer, an external drive, a free cloud drive via
`rclone`. A house fire and a stolen laptop are the same event as far as your
data is concerned.

### Option B — Oracle Cloud Always Free (a real always-on server, £0)

Oracle's free tier is unusually generous and, unlike a trial, does not expire:
up to **4 ARM cores and 24 GB RAM**, or two small AMD machines, with persistent
block storage.

1. Sign up at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/) — a
   card is required for identity, but the Always Free resources are not charged.
2. Create an **Ampere (ARM) VM.Standard.A1.Flex** instance, Ubuntu 24.04.
3. Get a free subdomain from [DuckDNS](https://www.duckdns.org) —
   e.g. `yourname.duckdns.org` — and point it at the instance's public IP.
4. Follow steps 2–5 of this guide exactly, with `DOMAIN=yourname.duckdns.org`.
   Caddy will issue a real Let's Encrypt certificate for a DuckDNS name.

Two things that catch people out:

- Oracle's **security list** is a second firewall in front of `ufw`. You must
  open 80 and 443 in the VCN's ingress rules as well, or Caddy cannot get a
  certificate and you will blame DNS.
- ARM capacity in popular regions is often exhausted — "out of host capacity" is
  common. Retry, or pick a quieter region.

### Option C — a free tier that will lose your data

For completeness, so you recognise them: **Render** free web services have no
persistent disk and sleep after inactivity. **Railway**'s free credit runs out.
**Vercel** and **Netlify** do not run a persistent Node process at all. None of
them suit an app whose database is a file.

They become fine the moment you move to Postgres — and `server/db.js` is the
only file that would need rewriting — but that is not free either.

### Which to pick

| | Cost | Always on | Public URL | Effort |
| --- | --- | --- | --- | --- |
| **A — home + Tailscale** | £0 | while the machine is | private (or Funnel) | 10 min |
| **B — Oracle Always Free** | £0 | yes | yes | 30 min |
| **Paid VPS** (main guide) | ~£4/mo | yes | yes | 20 min |

For one property and one user, **Option A**. If the machine going to sleep would
annoy you, **Option B**. The paid VPS buys you nothing extra except somebody
else caring when the hardware dies — which, at £4, is still worth it once this
is holding real money.

---

## Alternative: no public server

If you would rather it never faced the internet — you are the only user and you
are happy to be on one network — run it at home on any always-on machine (a
Raspberry Pi is enough) and reach it through
[Tailscale](https://tailscale.com) or a
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/).

Both give you an encrypted address for your devices with **no open ports at
all**, which is a stronger position than any firewall rule. Use
`docker-compose.yml` (the plain one) rather than the Caddy file, since the
tunnel terminates TLS for you.

The trade-off is that anyone you add has to be on your tailnet.

---

## What this setup does not give you

Worth knowing up front:

- **One machine.** If it dies, you restore to a new one from a backup. Expect
  minutes of downtime, not seconds.
- **No email.** There is no password reset — an owner sets passwords from
  **Who can sign in**.
- **One building.** No per-property separation.
- **No monitoring.** The container restarts itself if it becomes unhealthy, but
  nothing tells you it happened. If that matters, point a free uptime checker
  (UptimeRobot, Healthchecks.io) at `https://your-domain/api/health`.
