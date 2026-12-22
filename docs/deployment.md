# Deployment

How [devlenshq.dev](https://devlenshq.dev) is hosted and how the npm packages are published. To run DevLens on your own machine, see the [README](../README.md#run-it-locally).

| Piece | Where |
|---|---|
| Dashboard and demo app | Two Railway services that deploy every push to `main` |
| PostgreSQL | Neon, with one database per app |
| DNS | Cloudflare, DNS only |
| Email | Resend |
| Uptime | UptimeRobot, on both home pages |

**Don't point an uptime monitor at `/api/health`.** It queries the database on every call, which can stop Neon from sleeping and use up the plan's compute hours. The home pages don't use the database for signed-out visitors. The trade-off is that the monitor won't notice an outage that affects only the database.

## Migrations

Migrations run after the build and before the new version starts. If one fails, the deploy stops and the old version keeps running. If the new version fails its health check instead, the old code runs on the new schema. So:

- **Migrations only add things.** To rename or drop something, first ship code that no longer uses it, then remove it in a later release.
- **Merge to `main` only when CI is green.** CI applies every migration to an empty database.

## Set up the services

Create two Railway services from this repository and leave the root directory empty. Railway builds as soon as the repository is connected, so the first build fails until these are set:

| Setting | Dashboard | Demo app |
|---|---|---|
| Build | `pnpm --filter dashboard build` | `pnpm --filter demo-app build` |
| Pre-deploy | `pnpm --filter dashboard exec prisma migrate deploy` | `pnpm --filter demo-app exec prisma migrate deploy` |
| Start | `pnpm --filter dashboard start` | `pnpm --filter demo-app exec next start` |
| Health check | `/api/health` | `/api/health` |
| Serverless | Off | Off |

Apply changed settings with **Deploy**. **Redeploy** on an old deployment reuses that deployment's old settings.

### Variables

[`.env.example`](../.env.example) describes each variable. In production:

| Variable | Value |
|---|---|
| `NODE_OPTIONS` | `--enable-source-maps`, on both services |
| `DATABASE_URL` | Neon's pooled URL, ending `?sslmode=verify-full&channel_binding=require` |
| `DIRECT_URL` | Neon's direct URL, ending `?sslmode=require&connect_timeout=15`, because a sleeping database can take over 5 seconds to wake |
| `AUTH_SECRET` | A new random value: `openssl rand -base64 32` |
| `AUTH_URL`, `APP_URL` | `https://devlenshq.dev`. Emailed links and the GitHub callback are built from these |
| `RESEND_API_KEY` | A key limited to sending from `devlenshq.dev` |
| `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` | A production OAuth app with the callback `https://devlenshq.dev/api/auth/callback/github`. Optional |
| `NEXT_PUBLIC_DEVLENS_ENDPOINT` | `https://devlenshq.dev/api/ingest`, on the demo app |
| `NEXT_PUBLIC_DEVLENS_KEY`, `DEVLENS_SECRET_KEY` | On the demo app, from the seed below |

### Domains

Add each custom domain in Railway, then create the records it shows in Cloudflare. Keep every record **DNS only**. Behind Cloudflare's proxy, Railway would see Cloudflare's addresses, and the login limits would treat all visitors as a few clients.

### Seed the demo project

Run this from your own machine, with single quotes around the URLs:

```bash
DATABASE_URL='…' DIRECT_URL='…' SEED_PASSWORD='…' DEMO_ORIGIN=https://demo.devlenshq.dev \
  pnpm --filter dashboard db:seed
```

It prints the project's keys once. Set them on the demo app and deploy it again: `NEXT_PUBLIC_*` values are fixed at build time.

## Check a new deployment

1. Both `/api/health` URLs return `{ "ok": true, "db": "up" }`.
2. Registering twice with the same email on the demo app creates a failed trace that ends at `DemoUser.create`.
3. Signing up sends an email from `noreply@devlenshq.dev`, with a link to `https://devlenshq.dev`.
4. Client addresses can't be faked. This fails six logins, each with a different forged address:

   ```bash
   URL=https://devlenshq.dev; J=$(mktemp)
   for i in 1 2 3 4 5 6; do
     T=$(curl -s -c $J -b $J $URL/api/auth/csrf | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')
     curl -s -o /dev/null -w "$i %{redirect_url}\n" -c $J -b $J \
       -H "X-Real-IP: 198.51.100.$i" -H "X-Forwarded-For: 198.51.100.$i" -H "CF-Connecting-IP: 198.51.100.$i" \
       --data-urlencode "csrfToken=$T" --data-urlencode "email=ip-check@example.com" \
       --data-urlencode "password=not-the-password" $URL/api/auth/callback/credentials
   done; rm -f $J
   ```

   The sixth line must end in `code=rate_limited`. If it ends in `code=credentials`, the login limits can be dodged: fix `clientIp` in `apps/dashboard/lib/login-guard.ts`.
5. Straight after that, try the same email from another network, such as a phone on mobile data. It must say the email and password don't match. "Too many attempts" means different visitors are being counted as one.

## Publishing the SDKs and the MCP server

The four packages in `packages/` are published to npm as `@devlenshq/*`. Inside the repository they are used from TypeScript source. Packing builds them and points their `exports` at `dist`.

1. Raise the versions. A published version can't be replaced.
2. Run `pnpm check:packages`. It installs the packed packages in an empty project and starts the MCP server.
3. Run `pnpm pack` in each package, then `npm publish <tarball> --access public`. Publish `shared` first, because both SDKs depend on it.

Imports inside the packages name real `.ts` files (`"./span.ts"`). Turbopack needs that, and the build rewrites them to `.js`.
