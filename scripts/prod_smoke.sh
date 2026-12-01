#!/usr/bin/env bash
set -euo pipefail

base_url=${F1_BASE_URL:-https://f1.diegodella.ar}
curl --fail --silent --show-error --max-time 15 "$base_url/weekend" >/dev/null
curl --fail --silent --show-error --max-time 15 "$base_url/strategy" >/dev/null
curl --fail --silent --show-error --max-time 15 "$base_url/track" >/dev/null
curl --fail --silent --show-error --max-time 15 "$base_url/compare" >/dev/null
curl --fail --silent --show-error --max-time 15 "$base_url/season" >/dev/null
curl --fail --silent --show-error --max-time 15 "$base_url/manifest.webmanifest" >/dev/null
health=$(curl --fail --silent --show-error --max-time 15 "$base_url/api/v1/health/data")
meeting=$(curl --fail --silent --show-error --max-time 15 "$base_url/api/v1/weekend/current")
catalog=$(curl --fail --silent --show-error --max-time 15 "$base_url/api/v1/season/2026")
replay=$(curl --fail --silent --show-error --max-time 15 "$base_url/api/v1/replay/sessions")

node -e '
const health = JSON.parse(process.argv[1]);
const meeting = JSON.parse(process.argv[2]);
const catalog = JSON.parse(process.argv[3]);
const replay = JSON.parse(process.argv[4]);
if (health.provider !== "openf1-free") throw new Error("Unexpected provider");
if (!["schedule", "historical"].includes(health.mode)) throw new Error("Unexpected free-data mode");
if (!String(meeting.id).startsWith("meeting:openf1:")) throw new Error("Current meeting is not OpenF1");
if (!Array.isArray(meeting.sessions) || meeting.sessions.length === 0) throw new Error("Current schedule is incomplete");
if (!meeting.sessions.every((session) => String(session.id).startsWith("session:openf1:"))) throw new Error("Replay session leaked into current schedule");
if (replay.sessions?.length !== 0) throw new Error("Replay is enabled in production");
if (catalog.schemaVersion !== 2) throw new Error("Season catalog schema is stale");
if (catalog.drivers?.length !== 22 || catalog.teams?.length !== 11 || catalog.circuits?.length !== 25) throw new Error("Incomplete 2026 catalog");
' "$health" "$meeting" "$catalog" "$replay"

echo "Production smoke passed: $base_url"
