# Supabase Planner Sync

This app now has a first-pass phone + laptop sync path for the planner.

1. Create a Supabase project.
2. Open the Supabase SQL editor.
3. Run `planner_sync_schema.sql`.
4. Copy your project URL and anon key.
5. In the app, open Settings > Cloud Sync and save those values.
6. Use `sync now` on the phone and on the web app.

For local laptop access, run:

```sh
npm run web
```

Expo SQLite web needs COOP/COEP headers for persistent browser SQLite. The app config includes those headers for Expo Router/EAS Hosting. Other hosting providers need equivalent response headers:

```txt
Cross-Origin-Embedder-Policy: credentialless
Cross-Origin-Opener-Policy: same-origin
```

This first pass syncs planner projects, lists, tasks, and calendar events both ways. Journal entries keep the existing upload backup behavior.
