# InhinyeroPH on Cloudflare

Live: https://inhinyeroph.thryvoprints.workers.dev

- `public/` is generated from `../InhinyeroPH_PRC_Calendar_Rev79.html` by `../build/split.py`. Don't edit files in `public/` by hand: every build overwrites them.
- `src/worker.js` is the account API (`/api/*`). Data is stored in the D1 database `inhinyeroph-db` (Asia-Pacific region).
- `../build/patches.py` connects the site's Members page, Forum and header to the account API. `../build/static/` holds `account.js`, `admin.html`, `google.html`, `privacy.html`, `terms.html` and `_headers`.

All commands below run from this `dist` folder. On this PC, use `npx.cmd` / `npm.cmd` in PowerShell.

## Update the site after editing the source HTML

```powershell
npm.cmd run build
npx.cmd wrangler deploy
```

If the build stops with "patch target found 0 times", the source HTML changed in a spot that `build/patches.py` edits. Update that patch.

## Run locally (site + API + a local test database)

```powershell
npx.cmd wrangler d1 migrations apply inhinyeroph-db --local --persist-to .wrangler/state
npx.cmd wrangler dev --persist-to .wrangler/state
```

Then open http://localhost:8787. Local test accounts never reach the live database.

## Database changes

Add a new numbered file in `migrations/`, test it locally, then apply it live **before** deploying code that needs it:

```powershell
npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote
```

## Admin

- The first account registered became the admin. Admins manage accounts at `/admin`: reset passwords, disable or enable accounts, add or remove admins and forum moderators, delete accounts.
- A forgotten password: reset it in `/admin` and send the member the temporary password privately. They must choose a new one when they log in.
- To make someone admin from the command line:

  ```powershell
  npx.cmd wrangler d1 execute inhinyeroph-db --remote --command "UPDATE users SET role='admin' WHERE username='their_username'"
  ```

## Names and usernames

- Members appear by username everywhere (directory, forum, chat, reports). The Worker never sends full names to other people (`publicMember`, `authorView`); the page shows your own username too. Full names stay in the account, editable in Edit profile, and visible to admins in `/admin`.
- Members can change their username any time in Edit profile (up to 5 changes a day). Posts and messages follow automatically, since they store the account id. A freed username can be taken by someone else.

## Forum

- Questions, replies, Helpful votes, accepted answers, closing and reports are stored in D1 (`migrations/0002_forum.sql`). Follow, Save, drafts and the read-mark stay in each visitor's browser.
- Anyone can read. Signed-in members can post, reply, vote (not on their own replies), report, and delete their own posts. The question's author picks the accepted answer.
- Moderators and admins can also close or reopen discussions, delete any post, and handle reports: Forum → **Review flagged content** → Remove content or Dismiss report. Make someone a moderator in `/admin`.
- Deleting is a soft delete: the row stays in the database with `deleted = 1` and `deleted_by`. Posts by a deleted account stay up as "Former member".
- Limits per member: 10 new questions an hour, 30 replies an hour, 20 reports a day.

## Members Chat

- Messages are stored in D1 (`migrations/0003_chat.sql`), in 7 fixed rooms (General, Electrical, Mechanical, Civil, Plumbing, Fire, PRC Study). The room list is `CHAT_ROOMS` in `src/worker.js` and `rooms` in the chat script of the source HTML; change both together.
- Members only: guests see a sign-in prompt and cannot read messages. Names come from each member's profile.
- The panel checks for new messages every 4 seconds while it is open and the tab is visible, and stops when it is closed.
- Members can delete their own messages; moderators and admins can delete any. Deleted messages stay in the database (`deleted = 1`).
- Limits per member: 10 messages a minute, 500 a day. Each room shows the latest 100 messages.
- The chat code is patched into the main page by `MAIN_PATCHES` in `../build/patches.py`.

## Turn on "Continue with Google"

Done on 2026-12-07: the Client ID is in `wrangler.jsonc`, and the Google Cloud project "InhinyeroPH" has its Branding set (home page, `/privacy`, `/terms`, authorized domain `thryvoprints.workers.dev`). Google sign-in runs on the top-level page `/google` (`build/static/google.html`); the Members login button only links there. It cannot run inside the site's embedded pages: they are `about:srcdoc` frames whose `location.origin` is `null`, and Google rejects that with "Error 400: invalid_request". The steps below are for a new domain or a new project. With a custom domain, add it to the client's Authorized JavaScript origins and to Branding → Authorized domains.

1. Go to https://console.cloud.google.com/ → create a project (e.g. "InhinyeroPH").
2. **APIs & Services → OAuth consent screen**: choose External, then fill in the app name, support email and the site address.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → type **Web application**.
   - Authorized JavaScript origins: `https://inhinyeroph.thryvoprints.workers.dev` (add your custom domain later too).
   - No redirect URI is needed.
4. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). It's public, not a secret.
5. Paste it into `wrangler.jsonc` → `vars.GOOGLE_CLIENT_ID`, then run `npx.cmd wrangler deploy`.

## Notes

- The site must be served at the root of its domain (`/`).
- Files in `assets/`, `pages/` and `vendor/` are cached for a year. Their names change when their content changes. A tab left open during a deploy reloads itself once if it needs a file that no longer exists.
- Still kept only in each visitor's browser: contribution drafts. File attachments on forum posts are not supported yet.
- Login is rate-limited: 8 wrong passwords per account, or 20 per network, within 15 minutes triggers a 15-minute lockout.
