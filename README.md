# לוח משימות משפחתי

A Hebrew, right-to-left family task board. The parent site creates names and assigns tasks. The TV site lists every name and their remaining tasks. Select a name and press OK on a task to mark it complete. Use the remote's directional buttons to move focus and the on-screen ״חזרה ללוח״ button to return. The TV refreshes every second.

## Run from a GitHub checkout

With Node.js 20 or later installed, run this from the repository root. There are no npm dependencies to install.

```sh
npm start
```

For a local check, open [the parent view](http://localhost:3000/parents) and [the TV view](http://localhost:3000/tv/). On the server, use one Node process and run it under your preferred service manager.

## Connect the two domains

Point the DNS records for both hostnames to your server. Terminate HTTPS at a reverse proxy and forward both hostnames to the same Node process, preserving the original Host header. For example, with Caddy listening on ports 80 and 443:

```caddyfile
parents.gamebywacht.site, amazontv.gamebywacht.site {
    reverse_proxy 127.0.0.1:3000
}
```

When running behind a proxy on the same machine, set the following environment variables in your service manager or shell before starting Node:

| Variable | Value |
| --- | --- |
| HOST | `127.0.0.1` |
| PORT | Defaults to `3000`. Match this in the reverse proxy. |
| DATA_DIR | Optional absolute path to a persistent, writable directory. Defaults to `data/` inside the checkout. |
| PARENTS_PASSWORD | Set a strong password for the public parent site. The browser username is `parents`. |
| TV_PASSWORD | Set a strong password for a private TV board. The browser username is `tv`. |

Passwords are configured independently. A view with no password is accessible to anyone who can reach its address, including its task data and the actions it supports. Keep the parent password separate from the TV password. The TV's name picker selects whose tasks to show. It is shared by everyone with access to the TV view.

Back up `tasks.json` in the data directory. It contains names, tasks, and completion status. Keep it out of GitHub.


## Install the TV dashboard

Open https://amazontv.gamebywacht.site on a browser that supports installing web apps and use its install option. The install option depends on the browser and device. The TV dashboard remains usable as a regular website with the remote. The web app requires HTTPS in production. Without a connection, it shows a retry page. Names and tasks are fetched live, and completing a task requires a connection to the server.

## Quick add, rotations, and scores

Create reusable task buttons in the parent dashboard. Each button adds one copy of its task to the chosen person. The parent dashboard also lets you remove tasks, people, quick-add buttons, and whole rotations.

For a rotation, select at least two participants in the order in which they should take their turns. The first turn is available immediately. Marking a turn complete starts the waiting period. When it ends, the next turn appears and the open TV dashboard shows an alert. Select the acknowledgment button with the remote to stop the alarm. The updated Fire TV APK allows the sound to start automatically while the dashboard is open. Browser audio settings may prevent automatic sound in Silk or an installed PWA.

The scores view shows overall rankings, a leaderboard for each quick-add title, and a per-person count for every completed task title. Completed rotations count toward the total. Removing a person or a task preserves recorded completions. The first run with existing data counts any tasks still marked as completed.

## Android parent notifications

Update and restart the server before installing the parent APK. Open the APK, sign in to the parent dashboard if prompted, and tap הפעלת התראות. Allow Android notifications when asked. The app checks for completed tasks every 15 seconds using Android's foreground service and shows an ongoing monitoring notification. Monitoring can run while the dashboard is closed. After a phone restart or force stop, open the app again to resume. Android battery management and connectivity can delay delivery. Notifications start with new completions, including completed rotation turns. The parent APK uses the same password as the parent website when configured.

The Fire TV app continues to use its existing API and does not need an update. The parent-only completion feed keeps the latest 500 completions to cover temporary phone disconnects.
