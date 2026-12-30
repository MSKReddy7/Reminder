# Optional verification service

## Configuration and deployment

Use Docker Desktop with Linux containers and Compose v2. Copy .env.example to .env only for a new environment. Generate independent 32-byte random hex values for POSTGRES_PASSWORD, INVITE_SECRET and PUSH_KEY using a password manager. Put the same database password in DATABASE_URL for host-side integration tests. Do not reuse credentials across deployments. The server reads environment variables at startup. The app doesn't need server credentials to work locally.

```powershell
docker compose config --quiet
docker compose up -d --build
docker compose ps
Invoke-RestMethod http://127.0.0.1:3000/health
```

For host integration tests instead use `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build`. The additional file binds PostgreSQL and Redis to loopback. Stop the same configuration with `down` without deleting volumes. Back up and test-restore PostgreSQL before migrations. Deploy one worker process initially. The container runs prisma migrate deploy, the HTTP API and BullMQ. Do not expose Postgres or Redis. Place an HTTPS reverse proxy with a valid certificate in front of loopback port 3000. Configure proxy throttling per client. Fastify's default limit is 60 requests per minute per socket IP, so a single proxy can share the limit. Monitor queue delays, migration failures, rejected push tickets and disk usage. Rotate the invite if disclosed. The stored session digest cannot be used to recover a lost device token.

In Settings enter the HTTPS origin without a trailing slash. Register with the server's invite or use Link device with a second device token issued by Pair device on an existing phone. Treat that token as full account access. Publish goals explicitly after editing. Automatic pulls import evidence and previously unseen accounts every five minutes while active. Local target edits remain local until publishing. Removing a local account does not erase its server copy, which can be imported again. A server account can be deleted in Settings.

## Routes

All request bodies use JSON. Except for health and registration send `Authorization: Bearer <device token>`. Invalid bodies give 400, invalid sessions 401, wrong invites 403 and throttled requests 429.

| Method and path | Input and result |
|---|---|
| GET /health | PostgreSQL probe returning ok |
| POST /register | invite, IANA zone and three ascending minutes since midnight, returns a random device token once |
| POST /devices | Issues another device token for this account |
| PUT /settings | zone and minutes, reschedules accounts |
| PUT /accounts | platform, handle, enabled, target 1–500 and rule, returns account id |
| GET /accounts | Accounts owned by the session with goals, sync state, 31 daily snapshots and up to 500 recent submissions per account |
| DELETE /accounts/:id | Delete one owned account and its evidence |
| PUT /push | token containing an Expo push token, or null to unlink |
| DELETE /me | Cascade deletion of the entire server account and all devices |

Example account body

```json
{"platform":"codeforces","handle":"your_handle","enabled":true,"rule":"accepted","target":1}
```

Supported server rules include codeforces accepted, any and unique, github PushEvent, IssuesEvent, PullRequestEvent and any, and codewars unique. The service never receives platform passwords or Monkeytype keys.

## Optional push

Configure a real Expo project ID, Android Firebase configuration and iOS provisioning using the [Expo push setup guide](https://docs.expo.dev/push-notifications/push-notifications-setup/). The checked-in Android project requires the matching Google Services Gradle configuration and local google-services.json when enabling FCM. Keep provider credentials out of source control. Set PUSH_KEY for authenticated encryption of device push tokens and EXPO_ACCESS_TOKEN if enabling enhanced Expo push security. Enable push explicitly from a linked device. Only a refresh hint is sent to the [Expo relay](https://docs.expo.dev/push-notifications/sending-notifications/). The phone then fetches authenticated data. Push tickets only indicate acceptance. Receipt polling, automatic token invalidation, direct ActivityKit APNs delivery and push-to-start are outstanding.
