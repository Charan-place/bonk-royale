# Analytics

Daily totals only: no user ids, cookies or IP addresses. Nothing is sent when the browser sets Global Privacy Control or Do Not Track.

Events: `page_view`, `game_start`, `game_end` (with play time), `share`, `invite`, `room_create`.

There is no admin page. Run these from the project folder.

```bash
# popular games and finished games, last 7 days
npx wrangler d1 execute bonk-db --remote --command \
"SELECT game, name, SUM(count) n FROM metrics WHERE day >= date('now','-6 day') AND name IN ('game_start','game_end') GROUP BY game, name ORDER BY n DESC"

# average play time in seconds
npx wrangler d1 execute bonk-db --remote --command \
"SELECT game, ROUND(SUM(total_ms)/1000.0/SUM(count)) seconds FROM metrics WHERE name='game_end' GROUP BY game"

# phone against computer
npx wrangler d1 execute bonk-db --remote --command \
"SELECT device, SUM(count) n FROM metrics WHERE name='game_start' GROUP BY device"

# daily, monthly and returning players
npx wrangler d1 execute bonk-db --remote --command \
"SELECT SUM(last_seen > (unixepoch()-86400)*1000) daily, SUM(last_seen > (unixepoch()-2592000)*1000) monthly, SUM(last_seen - created_at > 86400000) returning_players FROM users"

# invitations, shares and rooms
npx wrangler d1 execute bonk-db --remote --command \
"SELECT day, name, SUM(count) n FROM metrics WHERE name IN ('invite','share','room_create') GROUP BY day, name ORDER BY day DESC LIMIT 30"
```

`last_seen` is updated when a returning player opens a page, so brand-new players appear from their second visit. For games started by returning and new players alike, use the `metrics` totals.
