// Exports credentials for the x-activity-probe: the app bearer token from
// .env plus a fresh user-context access token from the database (refreshing
// via X's token endpoint if expired). Never prints secret values.
// Run from the project root: node --env-file=.env scripts/export-probe-env.mjs

import { writeFileSync } from "node:fs";
import pg from "pg";

const PROBE_ENV = "/Users/vighneshs/Desktop/x-activity-probe/.env";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const { rows } = await client.query(
  `SELECT id, access_token, refresh_token, expires_at, "providerAccountId"
   FROM "Account" WHERE provider = 'twitter' LIMIT 1`
);
if (rows.length === 0) {
  console.error("No twitter account in DB — sign in to Like Tracker first.");
  process.exit(1);
}

let { id, access_token, refresh_token, expires_at, providerAccountId } = rows[0];
const now = Math.floor(Date.now() / 1000);

if (expires_at && expires_at <= now + 60) {
  console.log("Access token expired — refreshing…");
  const basic = Buffer.from(
    `${process.env.AUTH_TWITTER_ID}:${process.env.AUTH_TWITTER_SECRET}`
  ).toString("base64");
  const res = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token,
      client_id: process.env.AUTH_TWITTER_ID,
    }),
  });
  if (!res.ok) {
    console.error(`Refresh failed (${res.status}):`, await res.text());
    process.exit(1);
  }
  const tokens = await res.json();
  access_token = tokens.access_token;
  await client.query(
    `UPDATE "Account" SET access_token = $1, refresh_token = $2, expires_at = $3 WHERE id = $4`,
    [
      tokens.access_token,
      tokens.refresh_token ?? refresh_token,
      now + tokens.expires_in,
      id,
    ]
  );
  console.log("Refreshed and persisted.");
} else {
  const mins = expires_at ? Math.round((expires_at - now) / 60) : "?";
  console.log(`Access token still valid (~${mins} min left).`);
}

if (!process.env.BEARER_TOKEN) {
  console.error("BEARER_TOKEN missing from Like Tracker .env — add it first.");
  process.exit(1);
}

writeFileSync(
  PROBE_ENV,
  [
    `BEARER_TOKEN="${process.env.BEARER_TOKEN}"`,
    `USER_TOKEN="${access_token}"`,
    `USER_ID="${providerAccountId}"`,
    "",
  ].join("\n"),
  { mode: 0o600 }
);
console.log(`Wrote ${PROBE_ENV} for X user id ${providerAccountId}`);
await client.end();
