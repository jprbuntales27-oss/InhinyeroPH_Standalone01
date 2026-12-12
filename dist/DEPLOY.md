# InhinyeroPH on Cloudflare

Live: https://inhinyeroph.com (also https://www.inhinyeroph.com and https://inhinyeroph.thryvoprints.workers.dev)

- `inhinyeroph.com` and `www` are Worker custom domains set in `wrangler.jsonc` (`routes`). The domain is registered at WordPress.com, with its nameservers pointed to Cloudflare; Titan email records (MX, SPF, DKIM, DMARC) live in Cloudflare DNS. Don't add A/CNAME records for `@` or `www` in Cloudflare: the custom domains own those names.
- Keep `"workers_dev": true` in `wrangler.jsonc`, or a deploy turns the workers.dev address off.

- `public/` is generated from `../InhinyeroPH_PRC_Calendar_Rev79.html` by `../build/split.py`. Don't edit files in `public/` by hand: every build overwrites them.
- `src/worker.js` is the account API (`/api/*`). Data is stored in the D1 database `inhinyeroph-db` (Asia-Pacific region).
- `../build/patches.py` connects the site's Members page, Forum and header to the account API. `../build/static/` holds `account.js`, `admin.html`, `google.html`, `privacy.html`, `terms.html` and `_headers`.

All commands below run from this `dist` folder. On this PC, use `npx.cmd` / `npm.cmd` in PowerShell.

## Update the site after editing the source HTML

```powershell
npm.cmd run build
npx.cmd wrangler deploy
```

The build needs Python 3.11 or newer.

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

- Members appear under their full name (see Real names below); the username is the account's id. **Edit profile** opens inside the Members page (not a pop-up) and has no PRC license option: the box is offered at registration only, and a saved license stays as it is.
- Members can change their username any time in Edit profile (up to 5 changes a day). Posts and messages follow automatically, since they store the account id. A freed username can be taken by someone else.

## Forum

- Questions, replies, Helpful votes, accepted answers, closing and reports are stored in D1 (`migrations/0002_forum.sql`). Follow, Save, drafts and the read-mark stay in each visitor's browser.
- Anyone can read. Signed-in members can post, reply, vote (not on their own replies), report, and delete their own posts. The question's author picks the accepted answer.
- Moderators and admins can also close or reopen discussions, delete any post, and handle reports: Forum → **Review flagged content** → Remove content or Dismiss report. Make someone a moderator in `/admin`.
- Deleting is a soft delete: the row stays in the database with `deleted = 1` and `deleted_by`. Posts by a deleted account stay up as "Former member".
- Limits per member: 10 new questions an hour, 30 replies an hour, 20 reports a day.
- "Applicable code or standard" and "Engineering tags" are optional. **Others** is a discipline of its own and the last subforum in every discipline (`FORUM_IDS` in `src/worker.js` and the `CATEGORIES` patch in `../build/patches.py`).
- Every new discussion also appears in the home feed as a forum card (a feed post of kind `forum` pointing at the thread; `FORUM_FEED_DISCIPLINE` maps forums to feed disciplines). Replying happens in the Forum: the card's Reply button opens the discussion. Deleting either the discussion or its card deletes both. Discussions from before this change were added to the feed by migration 0007.

## Real names

- Members appear under their full name everywhere (feed, comments, Messages, Forum, Members, header): first name, last name and an optional suffix (Jr., Sr., II–V). A member who ticks "I am a PRC-licensed engineer" and gives a license number appears as "Engr. Juan Dela Cruz". Server: `shownName()` / `publicMember()` in `src/worker.js`; nothing is stored in a new table (the names live in the profile JSON).
- The username stays the account's unique id: profile links, log-in and member search. It is not shown as the person's name.
- Rules: letters only (with ñ, accents, spaces, hyphens, periods, apostrophes); ALL-CAPS or all-lowercase names are put in Title Case; a typed "Engr." is removed from the name field. A name can be changed once every 30 days (setting it the first time does not count). Accounts without a first and last name cannot post, comment, start forum discussions or send messages until they add one.
- The PRC license number is private: only admins see it, on the admin page, where **Remove Engr. title** clears it (the member cannot add it back until an admin chooses **Allow Engr. title again**). Reports can use the reason "Not a real name or impersonation".

## Home news feed

- The home page is a LinkedIn-style feed: a profile card and discipline filters on the left, posts in the middle, tools, trending topics and top contributors on the right. It replaces the old landing sections on Home; any link to one of them (Contact Us, Learning Paths, Contributors, …) shows the landing page again, and Home brings the feed back.
- Code: `../build/static/feed.js` and `feed.css`, added to the main page by the last `MAIN_PATCHES` entry in `../build/patches.py` (their URLs carry a content hash, so a new build is never served from an old cache). API: `/api/feed` in `src/worker.js`. Data: `migrations/0004_feed.sql`.
- Anyone can read. Signed-in members can write a post, question, article or calculation, mark other members' posts Helpful, comment, edit and delete their own posts, and delete comments on their own posts. Save and Follow stay in each visitor's browser. A link like `/#post-<id>` (the post menu's "Copy link") opens that post at the top of the feed.
- Reports from the feed join the forum's queue: Forum → **Review flagged content**. Moderators and admins can also delete any post or comment straight from the feed. Deletes are soft (`deleted = 1`, `deleted_by`).
- Limits per member: 10 posts an hour and 40 a day, 60 comments an hour, 20 photo uploads an hour and 60 a day.
- Photos: a member can add one photo to a post (Photo button, or paste or drop one into the post form); a post with a photo needs no caption. The browser shrinks it to at most 1600 px (JPEG, under 1.5 MB) and uploads it to `/api/feed/photos`; it is stored in D1 (`feed_photos`, `migrations/0006_feed_photos.sql`) and served from `/api/feed/photos/<id>` only while its post exists. Uploaded photos that were never posted are cleared after a day. Editing a post keeps its photo.
- Reactions: members react to a post with Appreciate (stored as `like`), Celebrate, Support, Love, Insightful or Funny (click Like; hover, Tab to, or hold it on a phone for the others). One reaction per member per post; members can react to their own posts. Stored in `feed_reactions.kind` (`migrations/0009_feed_reaction_kinds.sql`; earlier Helpful marks became Likes). The "Helpful received" count on the profile card is hidden for now.
- Videos: a member can add one video to a post instead of a photo (Video button, or drop one into the post form). MP4, WebM or MOV, up to 50 MB and 10 minutes; 6 uploads an hour and 15 a day. The browser checks it can play the file (if not, it asks for MP4/H.264), takes a poster frame (stored like a photo) and uploads the video to `/api/feed/videos` with a progress bar. Videos are stored in the R2 bucket `inhinyeroph-media` (binding `MEDIA` in `wrangler.jsonc`; table `feed_videos`, `migrations/0008_feed_videos.sql`) and streamed from `/api/feed/videos/<id>` with seeking (Range requests) only while their post exists. Unposted videos are deleted after a day. Create the bucket once before the first deploy that includes videos:

      npx.cmd wrangler r2 bucket create inhinyeroph-media
      npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote

- The discipline list is `FEED_DISCIPLINES` in `src/worker.js` and `DISCIPLINES` in `feed.js`; change both together.
- **For you**, for a signed-in member with no filter, mixes the newest 300 posts: posts from connections in random order, each followed by one or two of the latest posts from everyone else (`feedMix` in `src/worker.js`). The order is fixed for one page load, so "Show more posts" continues it. Guests and filtered views are newest first.
- **+ Follow** on posts became **+ Connect**, and the Following tab became **Connections**.

## Messages (private, member to member)

- The smiley button beside the message box opens an emoji picker; emojis go in at the cursor.

- A Messenger-style inbox: one-to-one conversations, unread badges on the blue Messages button and on the header's Messaging icon, "Seen" receipts, and members can remove their own messages (soft delete). It replaces the old Members Chat: that button and panel are hidden, and anything that still opens it opens Messages.
- Code: `../build/static/messenger.js` and `messenger.css`, added to the main page by the messenger entry in `MAIN_PATCHES` in `../build/patches.py`. API: `/api/dm/...` in `src/worker.js`. Data: `migrations/0005_direct_messages.sql`.
- Updates by polling: an open conversation every 3 s, the inbox every 6 s; while the panel is closed, the unread count comes from the live check (see Notifications). Nothing while the tab is hidden.
- Limits per member: 20 new conversations a day, 30 messages a minute, 1000 a day; up to 2000 characters a message.
- Only connected members can message each other (the server refuses otherwise). "New message" lists only your connections. An old conversation with someone you are no longer connected with stays readable, with a Connect button in place of the message box.
- **Pinned chats**: the pin button on a chat row (shown on hover) or in an open chat's header keeps that chat at the top of your own list, newest pin first; the other person's list is not affected. Up to 10 (`DM_PIN_MAX`). Deleting a conversation or leaving a group unpins it. Data: `migrations/0031_dm_thread_pins.sql`.
- **Files**: the paperclip (or drag-and-drop, or paste) sends a photo, a video or a file: PDF, Word, Excel, PowerPoint, TXT, CSV, ZIP, DWG or DXF, up to 25 MB. The server takes the type from the file's extension and refuses it if the first bytes don't match (`DM_FILE_TYPES`). Files are stored in R2 like photos (`dm/<id>`), are served only to members of that conversation, and always download (never open in the site). They count toward the same 40-an-hour / 150-a-day media limit. Data: `migrations/0032_dm_files.sql`.
- The Messages icon is InhinyeroPH's own: a hexagonal, hex-nut-shaped speech bubble with two lines of text (`chat` in `header.js` and `messenger.js`).

## Connections

- Members connect like on LinkedIn: **Connect** on a feed post, a member card or a profile sends a request; the other member accepts or declines it from the notification bell or from **My network** at the top of the Members page. Either can withdraw or remove it later.
- Connected members can message each other, see each other's posts under the feed's **Connections** tab and mixed into **For you**, and are notified of each other's new feed posts and forum discussions.
- Code: `../build/static/connect.js` (`window.IPH_CONNECT`; the framed Members page uses it as `parent.IPH_CONNECT`), Members page buttons and My network in `_MEMBERS_CONNECT` in `../build/patches.py`. API: `/api/connections` in `src/worker.js`. Data: `migrations/0007_connections_notifications.sql`.
- Limit: 50 connection requests a day per member.

## Notifications

- The bell in the header (it replaced What's New, which is still under **More**) opens a small pop-up list, like Facebook's: connection requests (with Accept / Decline) and acceptances, new feed posts and forum discussions from connections, messages from connections (one entry per conversation, cleared when you read it), and announcements.
- The red count is notifications not seen yet; opening the bell clears it. Unread entries keep a blue dot until opened; **Mark all as read** clears them all.
- Admins see **+ Announcement** in the pop-up: the text (and an optional link starting with `#`, `/` or `https://`) goes to every active member. Up to 10 a day.
- Code: `../build/static/connect.js` and `connect.css`, loaded in `<head>` by `MAIN_PATCHES`. API: `/api/notifications` in `src/worker.js`.
- Live updates without refreshing: the page asks `/api/live` (new notifications + unread messages, two small D1 counts) every 5 s while the tab is visible, every 30 s after 5 minutes with no mouse or keyboard use, and not at all while the tab is hidden (it checks at once when the tab comes back). When a number goes up, the badges change, the browser tab title shows the count, and the newest notification pops up at the bottom left for 7 s; clicking it opens it. Messages from the conversation already open on screen don't pop up. Each open tab of a signed-in member makes about 720 requests an hour while active; watch the Workers request count on the Cloudflare dashboard as the community grows (a WebSocket push service would replace this).

## Members Chat (old, hidden)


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

## Engineering Tools: Upcoming

Every discipline still lists its tools, but each tool is marked "Upcoming" and does not open (its links are removed, and a direct `#sizecalc-tool-…` link returns to the directory). This is one block at the end of `build/patches.py`; delete it and rebuild to open the tools again.

## Badges and reaction icons

**Community badges (32, in 4 groups).** The art is cut from `build/art/community-badges-32.jpg` by
`python -I build/badges32.py` into transparent PNGs in `build/static/badges/<id>.png` (served at `/badges/<id>.png`,
256 x 256; the sheet's emblems are only about 90 px tall, so they look soft at large sizes). The list is kept in
step in three places: `BADGE_IDS` in `src/worker.js`, `BADGE_NAME` in `../build/static/admin.html` and the badge block
at the end of `../build/patches.py` (names, rules, groups and labels shown on Members → Arcana badges).

Who shows which badge is decided by the server (`memberBadges` in `src/worker.js`) and sent with each member as
`earned`. A badge shows when an admin assigned it, or when it is automatic, meets its rule, and was not removed by
an admin (`/admin` → Badges). Automatic badges (`BADGE_AUTO`), counted from forum and feed data that is not deleted:

| Badge | Rule |
|---|---|
| Founding Member | Joined within 100 days of opening (`COMMUNITY_START`, Nov 21, 2026 PH time) |
| First Contribution | 1 contribution (forum discussion or reply, feed post or comment) |
| Active Contributor | 5 contributions in the last 90 days |
| Solution Contributor / Problem Solver | 3 / 10 forum replies accepted by the asker (not on your own discussion) |
| Technical Mentor | 10 forum replies and 5 Helpful votes on them from others |
| Community Expert | 200 points (discussion 2, reply 3, accepted answer 10, Helpful vote 1) and 10 accepted answers |
| Community Moderator | Role moderator or admin |
| Great Questioner | 5 feed questions or forum discussions with 3+ reactions from others |
| Consistent Contributor | A contribution in each of 6 calendar months in a row |
| First-Year Veteran | Account 1 year old and 10 contributions |
| Board Exam Mentor | 5 accepted replies in the Student or Careers & Licensure forums (`BOARD_FORUMS`) |

Every other badge (Founder, Community Builder, Resource Contributor, Field Experience Contributor, Knowledge Sharing
Champion, Verified Engineer, Newly Licensed, Safety Champion, Campus Ambassador, Toolbox Beta Tester, Template
Architect, Formula Sleuth, and the 8 humorous ones) is awarded by an admin in `/admin` → Badges → Assigned.
Automatic badges are worked out on every request, so a member loses one if the activity behind it is deleted.

The six reaction icons (and the old 12-badge art) come from `python -I build/badges.py <founder.jpg> <reactions.jpg>`;
don't run it again without `badges32.py` afterwards, or it overwrites the new badge art.

## Header icons, emoji, discipline defaults, drag and drop
- Header menu icons are PNGs in `build/static/badges/nav-*.png`, cut from the icon sheet by `python -I build/header_icons.py <sheet.jpg>`.
- `static/emoji.js` adds an "Emoji" picker to the Feed post editor and to the Forum's new-topic and reply boxes.
- The Feed and Forum editors pre-select the discipline from the member's profile (they can still change it).
- Drag a photo or video onto the post box on the Home page to start a post with it.

## New engineering tools are announced in the feed
- Every build writes `public/tools-manifest.json` from the Engineering Tools list (`sizeCalcTools`).
- When the feed loads (at most every 10 minutes per Worker instance), the Worker compares that list with the
  `feed_tool_announcements` table (migration `0010`) and posts each new tool as "InhinyeroPH" (Official).
  Three or fewer new tools get one post each; more than three get one round-up post.
- The first check after this migration only records the existing tools, so they are not all announced.
- To add a tool: add it to the tools list in the source page, build, apply migrations, deploy. The post appears by itself.
- To skip announcing a tool, insert its id first:
  `INSERT INTO feed_tool_announcements (tool_id, name, created_at) VALUES ('<id>', '<name>', 0);`

## InhinyeroPH names, comment reactions, notifications, registration, admin, group chat, online map (migration 0011)
- Header and labels use InhinyeroPH names: Engineering Feed, My Community, Engineering Academy, Career Hub,
  Engineer Connect, Professional Connections, Direct Message (`static/header.js`, `build/patches.py`).
- Comments in the feed have the same six reactions as posts (`feed_comment_reactions`).
- The bell tells members when someone comments on or reacts to their post, reacts to their comment, replies to their
  forum discussion, or marks their forum reply helpful; and about new group messages.
- Register and Edit profile open on the Members page (no pop-up). Institution (from `static/institutions.json`, made
  from the CHED list of higher education institutions, with "Others" + a text box) and Year graduated are required.
- `/admin` is for admins and moderators: overview counts; Members (admins only: edit details, roles, reset password,
  disable, delete); Feed posts, Feed comments, Forum discussions, Forum replies (remove / restore, close / reopen);
  Reports (dismiss, remove the reported item).
- Messages has group chats: the group icon in Engineer Connect starts one with two or more connections (up to 50).
  Group details: rename, add people, leave.
- Filipino Engineers Around the World shows only members online now (seen in the last 5 minutes; `users.last_seen_at`,
  updated by the live check at most once a minute).

## Home after sign-in, admin badges, message reactions, simpler profile card (migration 0012)

- Apply `migrations/0012_badges_message_reactions.sql` to the remote database before deploying the worker:
  `node node_modules/wrangler/bin/wrangler.js d1 migrations apply inhinyeroph-db --remote`
  It adds `users.badges` (admin overrides, JSON `{add:[], remove:[]}`) and the `dm_reactions` table.
- After logging in, registering or signing in with Google, members land on the main page (`#top`).
- The "I am a PRC-licensed engineer" option is gone from registration and Edit profile. Members already marked licensed keep "Engr.".
- Admin page → Members → **Badges**: set each badge to Automatic (its rule decides), Assigned (always shown) or Removed (never shown).
- Messages: hover a message and choose the smiley to react. There are 6 quick reactions, and **+** opens the full emoji list. Each person has one reaction per message; select your reaction again to remove it.
- The member profile card shows only the header, bio, industry, location, education, experience, expertise and earned badges.
- Feed and comment reactions are now Like, Appreciate, Support, Love, Brilliant, Eureka! and Smile, with new icons cut from `build/art/reactions-7.jpg` by `build/reactions7.py`. Saved reactions keep their meaning (stored keys: like, celebrate = Appreciate, support, love, insightful = Brilliant, eureka (new), funny = Smile). Database unchanged.

## Professional profile page (no database change)

- A member's profile opens as a full page in My Community instead of a pop-up: cover, photo, name, headline, location and school, connect/message actions, then About, Experience, Education, Technical expertise, Licenses and certifications, and their latest feed posts, with Badges and Details at the side. Your own profile also shows a profile-strength meter with what to add next.
- Names and pictures in the Engineering Feed (posts and comments) open that member's profile page.
- The floating **Messages** button (bottom right) shows on every screen size again. It is white with the same chat icon as Engineer Connect in the header.

## Institution search (no database change)

- The Institution field in registration and Edit profile is a search box with its own dropdown instead of the browser's long list. Type 2+ letters of the name, city or acronym (UP, PUP, TIP, Mapua). It shows up to 50 matches with the campus on a second line and matches highlighted, plus a fixed "Others" option. Arrow keys and Enter work; × clears the field.

## Profile photos (no database change; uses the R2 bucket MEDIA)

- Members change their photo with one click: the camera button on their photo (feed sidebar, their profile page), "Change profile photo" in the Me menu, "Add a photo" in Profile strength, or the photo field in Edit profile. A dialog lets them pick or drag a picture, position it in a circle (drag, zoom slider, mouse wheel, arrow keys) and save it at once. "Remove photo" is in the same dialog. On registration the photo is kept in the browser and uploaded right after the account is created.
- Photos are stored as 512 px JPEGs in R2 at `avatars/<user id>/<time>.jpg`, served from `/api/avatars/...` with a one-year cache; the profile stores only that path. The old file is deleted when a photo is replaced or removed, and when an account is deleted. Older inline photos keep working.
- The official InhinyeroPH account (announcements) uses `/badges/inhinyeroph-avatar.png`, made from the logo emblem. A square copy for an admin account is in `build/art/inhinyeroph-admin-photo.jpg`.

## Header without the search bar
- build/static/header.css hides `#iphHeader .iphh-search` (the markup stays in header.js because its script references `#iphhSearch`).
- On narrow screens the notification bell is pushed to the right edge.
- No worker or database changes: build and deploy only.

## Round D: Google sign-in to the feed, Seen marks, emblem badges, discipline before job role (no database change)
- Google sign-in: a returning member goes straight to the Engineering Feed. A new Google member fills in the profile form first, then goes to the feed when it is saved (or cancelled).
- Messages show Seen marks like Messenger: the reader's small photo sits under the latest message they have read (each member's photo in group chats; `GET /api/dm/threads/:id` now returns `reads` for groups). Your last message shows "Sent" until someone reads it. The inbox shows the person's small photo (or "Seen" for groups) when they have read your last message.
- The camera button on the feed sidebar photo is gone. The photo is still changed from the Me menu or your profile page.
- Arcana badges show as the emblem alone, 50 x 50 px; the badge name is in the tooltip and read by screen readers.
- The engineering discipline comes before the job role: in the registration and Edit profile forms, on profile headlines, in the feed, in messages, on the connections list and in the admin edit form.

## Round E: clean addresses, Career Hub tools, member cards, message edit/delete (migration 0013)
Run `migrations/0013_message_edits_cleared.sql` on the remote database before deploying (`d1 migrations apply inhinyeroph-db --remote`).
- Clean addresses: the address bar shows `/jobs`, `/members`, `/post-<id>` instead of `/#jobs`. `build/static/route.js` loads first in `<head>` and keeps the site's "#name" routing inside; `build/split.py` points the code's `location.hash` (and framed pages' `parent.location.hash`) at `IPH_ROUTE.hash`. Old `/#name` links still work: they are rewritten on load. The Worker (`servePage` in `src/worker.js`) answers page addresses that are not files with index.html; missing files under /assets and /pages still get a 404 (the page loader reloads once on that).
- Career Hub is a menu (Job Openings, CV / Resume Builder, Cover Letter Builder), and the Career Hub page links to both builders.
- "Engineering Feed" is now "Feed" in the header.
- Connect, Accept, Withdraw and Remove change the button at once; the server's answer then confirms it (or puts it back).
- Member directory: cards in 4 columns on desktop (3, 2, 1 on smaller screens). "Suggested for you" is the default order: "Members you may know" (same school, discipline, company, region, country or industry, with the reason shown; not people you are already connected with) first, then everyone else in a random order that stays the same for the visit. The other sort options are unchanged.
- Messages: your own messages can be edited (pencil); saving sends the message again, marked "Edited", unread and notified for the others. "Delete conversation" (trash in the conversation header and on each row of the list) removes it for you only; it comes back with the next new message, showing only the messages from then on.

## Round F: site dialogs, delete for you, shorter menu labels, minimalist member cards (migration 0014)
Run `migrations/0014_message_hidden.sql` on the remote database before deploying (`d1 migrations apply inhinyeroph-db --remote`).
- `build/static/dialog.js` (loaded in `<head>` right after route.js) replaces the browser's alert / confirm / prompt boxes with the site's own modal, in the main page and in every same-origin frame. Older code that calls confirm() from a click, submit or Enter key gets "cancel" at first; choosing OK replays that same click, and the call then answers OK. Calls made any other way (after a timer or a download) still get the browser's box. New code uses `IPH_DIALOG.confirm / alert / prompt / choose`, which return promises.
- Messenger: the trash on a message asks "Delete for everyone" (your own messages: shown as removed to all) or "Delete for you" (any message: hidden from you only, stored in `dm_hidden`; `DELETE /api/dm/messages/:id?for=me`).
- Header labels: Academy, Community, Connect.
- Member cards: avatar beside name, discipline · role and location, a "1st" mark on connections ("You" on your own card), badges, points and joined date, then two buttons.
- CV Builder and Cover Letter Builder no longer repeat the site logo, their title and the "Careers / Jobs" link under the site header.

## Round G: login page for visitors, emoticon shortcuts, "Write", new chat icon
No database change.
- `build/static/gate.js` (in `<head>` after dialog.js): visitors who are not signed in see only the login page (design "Blueprint Split", samples in `design/login-samples/`). It is drawn inside a shadow root, so the site's styles cannot change it. Sign in uses the account service; "Continue with Google" opens `/google` (hidden when no Google client ID is set). Register checks name, email, username and password, then opens the full registration form (`#members-register`, the one page open to visitors) with them filled in; the password stays in memory only. Signing in keeps the page that was asked for; signing out shows the login page again. This hides the site in the browser only: the public API (for example the feed) is still readable without signing in.
- Emoticon shortcuts in every text box and message field (in dialog.js, so frames get them too): :) 🙂, :( 🙁, :D 😃, ;) 😉, :P 😛, :O 😮, <3 ❤️, :'( 😢, XD 😆 and more, when typed on their own. Links, passwords, e-mail and username fields are left alone; Backspace right after a change undoes it.
- Feed: "Write article" is now "Write".
- Chat icon (Messages, Connect): a rounded speech bubble.

## New-message sound
No database change.
- `build/static/messenger.js`: a soft two-note chime (made with the browser's Web Audio, no sound file) when a new message arrives: the unread count rises, or a message from the other person appears in the open conversation. At most one chime per 1.5 s. Browsers allow sound only after the visitor has clicked or typed on the page. The speaker button at the top of Connect turns it off or on (kept in this browser, `iph_msg_sound`).
- The Google, Terms and Privacy pages show the InhinyeroPH logo in their header.
- Feed post box on phones held upright (760 px wide or less, portrait): Photo, Video, Ask, Write and Share calculation show as one row of icons; each keeps its name for screen readers and as a tooltip. Landscape phones, tablets and desktop keep the named buttons.

## Photos and videos in messages
Database change: run `0015_message_media.sql` remotely before deploying (`wrangler d1 migrations apply inhinyeroph-db --remote`).
- New table `dm_media`; `dm_messages` gains `media_id`, `media_kind`, `media_w`, `media_h`. Files are stored in the MEDIA R2 bucket under `dm/<id>`.
- `POST /api/dm/media?kind=photo|video&w=&h=&d=` uploads the raw file (photos are shrunk to JPEG in the browser; videos MP4, WebM or MOV up to 50 MB; 40 an hour, 150 a day). Files attached but never sent are removed after a day.
- `POST /api/dm/messages` accepts `media` (the upload id); the text is then optional. Notifications say "Sent a photo" / "Sent a video".
- `GET /api/dm/media/:id` serves the file only to members of that conversation, with byte ranges for video, and only while the message is not removed. "Delete for everyone" also deletes the file.
- `build/static/messenger.js` / `messenger.css`: photo button in the message box, preview before sending with remove, upload progress on the message, photos open full size, videos play in the chat (and keep playing when new messages arrive). Inbox shows "📷 Photo" / "🎥 Video" for a message with no text. Photo/video messages can be deleted but not edited.

## Voice messages
Database change: run `0016_message_voice.sql` remotely before deploying (adds `dm_messages.media_d`, the recording length).
- `POST /api/dm/media?kind=voice&d=` accepts browser recordings: WebM/Opus (Chrome, Edge, Firefox), MP4/AAC (Safari) or Ogg, up to 10 MB. Stored and protected like message photos and videos (`dm_media`, R2 `dm/<id>`).
- `build/static/messenger.js` / `messenger.css`: microphone button in the message box. Recording shows a red dot, timer, cancel and send; it stops and sends at 5 minutes, is discarded when leaving the conversation, and needs at least 1 second. Messages show a play/pause player with a seekable bar and the length; one plays at a time. Inbox shows "🎤 Voice message"; notifications say "Sent a voice message".

## Message sound and alerts in background tabs
No database change.
- `build/static/connect.js`: the live check keeps running while the tab is hidden (every 20 s for the first 30 minutes hidden, then every minute), so the message sound still plays when another tab or app is in front. Optional computer alerts (`Notification`): when the tab is hidden, new notifications show as a system alert (one per notification even with several tabs open); clicking it opens the site at that item. Switched on with the bell button at the top of Connect (`iph_desktop_alerts`); the browser asks permission once.
- `build/static/messenger.js`: with several tabs open, only the first tab to see a new unread total chimes (`iph_msg_dinged`).

## Phone and computer alerts when InhinyeroPH is closed (web push, migration 0017)
Members turn this on with the same bell button at the top of Connect. It then also works with no InhinyeroPH tab open or the phone locked, with the device's own notification sound.
- `build/static/sw.js` (service worker, served at `/sw.js` so it covers the whole site; `split.py` leaves it out of the `location.hash` rewrite): shows each push as a system notification; clicking it focuses an open InhinyeroPH tab and opens the item there, or opens `/?iph_open=<item>`, which `connect.js` reads on load. If an InhinyeroPH tab is open and in front, it shows nothing and lets the page show its own card and chime.
- `build/static/connect.js` (`IPH_ALERTS`): turning alerts on asks for permission, registers `/sw.js` and a push subscription, and saves it with `POST /api/push/subscribe` (once per member and device, again after a week). Turning off, or logging out, removes it (`/api/push/unsubscribe`). Members who had the older background-tab alerts on are moved to push on their next visit.
- Server (`src/worker.js`, section "web push"): `migrations/0017_push_subscriptions.sql` stores one row per device (at most 10 per member). Pushes go out for single-member notifications (messages, group messages, connection requests and acceptances, comments, forum replies, helpful votes, reactions); not for posts to all connections or admin announcements to everyone (too many at once; they still appear in the bell). Encryption is RFC 8291 `aes128gcm`, signing is VAPID (RFC 8292), WebCrypto only. A subscription the push service answers 404 or 410 for is deleted. Sending runs after the response (`ctx.waitUntil`), at most 40 devices per event. Without the VAPID secrets, push stays off and the bell works as before (alerts in background tabs only).
- `build/static/manifest.webmanifest` + `icon-192.png` / `icon-512.png`, linked from `index.html` by `split.py`: lets members install the site (Add to Home Screen). **iPhone and iPad** allow web push only for a site added to the Home Screen and opened from there (iOS 16.4 or newer). In Safari the bell explains this: Share → Add to Home Screen, open InhinyeroPH from the Home Screen, sign in, tap the bell.

### Turning it on live (once)
1. Make a VAPID key pair (run in this `dist` folder; it prints the two values, nothing is saved):

   ```powershell
   node -e "(async()=>{const S=crypto.subtle;const k=await S.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']);console.log('VAPID_PUBLIC_KEY='+Buffer.from(await S.exportKey('raw',k.publicKey)).toString('base64url'));console.log('VAPID_PRIVATE_KEY='+(await S.exportKey('jwk',k.privateKey)).d)})()"
   ```

2. Store them as Worker secrets (each command asks for the value; paste it). The subject is a contact address for push services, `mailto:you@yourdomain` or `https://inhinyeroph.com`:

   ```powershell
   npx.cmd wrangler secret put VAPID_PUBLIC_KEY
   npx.cmd wrangler secret put VAPID_PRIVATE_KEY
   npx.cmd wrangler secret put VAPID_SUBJECT
   ```

   Keep the same key pair afterwards: a new pair makes every saved subscription stop working until each member's browser subscribes again (it does that on their next visit, since `connect.js` compares the key).
3. Apply the migration before deploying the code: `npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote`, then build and deploy as usual.

Never commit the keys. For local testing, put a separate test pair in `dist/.dev.vars` (ignored by git; same three names, one `NAME=value` per line); `wrangler dev` reads it.

## Remove connection from the Community list
No database change.
- `build/patches.py` (members page): each Professional Connections row has a ⋯ menu with "View profile" and "Remove connection". Removing asks first in the site dialog ("Remove <name> from your connections?"); the other member is not notified, messaging needs a new connection, past messages stay. Toasts say "Removed from your connections." / "Request withdrawn." The full profile's Remove connection button uses the same dialog.

## Add people to chats; who can add people to a group
Database change: run `0018_group_invites.sql` remotely before deploying (adds `dm_threads.members_can_add`).
- Group admin = the creator while they are a member, otherwise the longest-standing member (`dmGroupAdmin`). `with.admin` and `with.membersCanAdd` are sent with each group.
- `POST /api/dm/groups/:id/members`: only the admin, or any member when `members_can_add` is on; each person adds only from their own connections. Adds a notice message (`media_kind = 'notice'`, e.g. "added Dante Testcase", shown centred) and a group notification. Notices can't be edited.
- `PUT /api/dm/groups/:id` accepts `membersCanAdd` (admin only); renaming is unchanged.
- `build/static/messenger.js` / `messenger.css`: "Add people" button in the chat header. In a one-to-one chat it starts a new group with that person and the people chosen (the one-to-one chat stays). In a group it opens the add list (shown only to people allowed to add). Group details shows an Admin badge and, for the admin, "Let all members add people"; others see who can add.

## Cost & Estimate overview polish
No database change. `build/patches.py` (`_COST_POLISH`, escaped srcdoc patches): inner spacing for the white panel, one tinted icon-tile style on the four overview cards, a "Get started" heading beside "Create New Estimate" (full-width button on phones), and Quick Calculators shows six calculators (Concrete, Reinforcements, Formworks, Masonry/CHB, Painting, Tile works), three per row (two on phones).

## Notification emails (migration 0019)

Four emails, from the approved drafts in `email-drafts/preview.html`:

| Email | From | When |
|---|---|---|
| Welcome | `info@inhinyeroph.com` | Right after registration (form or Google). |
| Replies to your topic or post | `info@` | Forum replies and feed comments still unseen 15 minutes later, grouped per topic or post. |
| Missed messages | `info@` | Private messages still unread 15 minutes later, when the member hasn't been on the site meanwhile. One email lists them all; one per conversation until it is opened. |
| Connection requests | `info@` | Requests still pending 15 minutes later; one per person. |

- Server (`src/worker.js`, section "email"): a cron trigger (`wrangler.jsonc`, every 5 minutes) reads recent unread notifications and emails them through Resend. `email_sent` keeps each notification from being emailed twice. Notifications more than 2 hours old are never emailed, so there's no backlog after a pause. At most 40 emails go out per run.
- Members choose which emails they get on `/email-settings` (Me menu → Email notifications, or the link in each email). Every notification email has a one-click unsubscribe (`List-Unsubscribe` headers, as Gmail and Yahoo require). The links carry a random per-member token (`users.email_token`), so they work without logging in.
- Email buttons open the site: `/?thread=<id>`, `/post-<id>`, `/?chat=<username>`, `/?profile=<username>` (handled in `connect.js`; if the member isn't signed in, it opens after they log in).
- `build/static/email-logo.png` is a 300 px copy of the logo (33 KB) for email.
- Without the `RESEND_API_KEY` secret, no email is sent and nothing else changes.

### Turning it on live (once)

1. Create a free account at https://resend.com. The free plan sends 3,000 emails a month, at most 100 a day.
2. In Resend: **Domains → Add domain → `inhinyeroph.com`**. Resend shows 3–4 DNS records (an MX and a TXT for `send.inhinyeroph.com`, and a DKIM TXT `resend._domainkey`). Add each one in **Cloudflare → inhinyeroph.com → DNS → Records** exactly as shown, with proxy off (grey cloud). Then click **Verify** in Resend; it usually takes a few minutes.
3. Also recommended, in Cloudflare DNS: a TXT record named `_dmarc` with the value `v=DMARC1; p=none; rua=mailto:you@example.com` (put in any mailbox you read). Gmail and Yahoo expect a DMARC record from senders.
4. In Resend: **API Keys → Create API key**, with permission "Sending access" for the domain `inhinyeroph.com`. Copy it, then in this `dist` folder:
   ```
   npx.cmd wrangler secret put RESEND_API_KEY
   ```
   and paste the key when asked.
5. Apply the migration and deploy:
   ```
   npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote
   npx.cmd wrangler deploy
   ```
6. Check: register a test account with your own email address (the welcome email arrives within a minute). Resend's **Emails** page lists every email sent and whether it was delivered. Worker errors show with `npx.cmd wrangler tail`.

All emails come from `info@inhinyeroph.com` (vars `EMAIL_FROM_WELCOME` and `EMAIL_FROM_NOTIFY` in `wrangler.jsonc`), a real Titan mailbox, so replies reach it. To use other sender addresses, set the vars `EMAIL_FROM_WELCOME` / `EMAIL_FROM_NOTIFY` in `wrangler.jsonc` (for example `"InhinyeroPH <team@inhinyeroph.com>"`); they must be on the verified domain. The welcome email's footer tells people to write to `community@inhinyeroph.com` if an account was made with their address without them; change it with the var `SUPPORT_EMAIL`. Mail for `@inhinyeroph.com` is handled by Titan (`mx1.titan.email`): create addresses there, and don't turn on Cloudflare Email Routing, which would replace Titan's mail records. Resend only uses `send.inhinyeroph.com`, so it doesn't affect Titan.

### Local tests

`.dev.vars` sends the emails to a local capture server instead of Resend (`EMAIL_API_URL=http://127.0.0.1:8799/emails`). Run `wrangler dev` with `--test-scheduled`, then open `http://localhost:8790/__scheduled?cron=*/5+*+*+*+*` to run the email job at once.

## Profile sections and recommendations
Migrations **0021_profile_sections.sql** and **0022_recommendations.sql** — apply with `--remote` before deploying.
- `build/static/sections.js` (loaded by the Members page; `build/patches.py` "Profile sections"): About, Work Experience,
  Education, Projects, Skills, Licenses & Certifications, Training and Seminars, Publications and Organizations on the
  profile page, with "Add profile section", edit and delete. API: `GET/PUT /api/me/sections`,
  `GET /api/members/<username>/sections` (signed-in members; credential IDs and certificate references are owner-only).
- Recommendations are written by connections and shown only after the member approves them:
  `GET/POST/DELETE /api/members/<username>/recommendations`, `POST /api/recommendations/request`,
  `POST /api/recommendations/<id>` (show / hide / delete). Notifications `rec_request`, `rec_received`, `rec_approved`.
- New members are offered the sections after sign-up. The CV / Resume Builder fills itself from the profile
  ("Create CV from profile", or More › Fill from my InhinyeroPH profile).

## Replies to feed comments and forum replies in the feed

Apply `migrations/0023_comment_replies.sql` (adds `feed_comments.parent_id`) before deploying the Worker.
- `POST /api/feed/posts/:id/comments` takes an optional `parentId` (a reply to a reply joins that comment's thread).
- `GET /api/forum/threads/:id/replies` returns one discussion's replies for the feed's forum cards;
  `POST .../replies?view=thread` returns the same instead of the whole forum.
- New notification type `comment_reply`.

## Engineering Tools: Upcoming until enabled in /admin

Apply `migrations/0024_tool_status.sql` (table `tool_status`, column `feed_posts.tool_ref`) before deploying.
- Every tool is Upcoming unless `tool_status.live = 1`; tools added in a new build have no row, so they start Upcoming.
- Admins enable or disable tools in /admin → Engineering Tools (`GET/POST /api/admin/tools`); enabling can post one
  feed post for the tools enabled together. `GET /api/tools/live` tells the Engineering Tools page which tools are open
  (admins may also open Upcoming tools to try them).
- New tools are no longer announced automatically when a build adds them (`feed_tool_announcements` is no longer used).

## Forum categories (migration 0033)

Apply `migrations/0033_forum_categories.sql` before deploying the Worker:
`npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote`. It moves older discussions into a listed place
(an unknown category goes to Others › General Discussion, an unknown sub-category to that category's "Others") and
adds an index on `forum_threads(forum, sub, deleted)`.
- Every discussion is in a category (`forum`) and a sub-category (`sub`). The list is `FORUM_TREE` in `src/worker.js`;
  `/api/forum` sends it as `categories` and the Forum page uses it. The page's built-in copy (`_FORUM_CATEGORIES` in
  `build/patches.py`) only shows until that answer arrives, so keep the two in step.
- `POST /api/forum/threads` now refuses a category or sub-category that is not listed ("Choose a sub-category of …").
- Moderators and admins can move a discussion: Move button on the discussion, `POST /api/forum/threads/:id/move`
  with `{ forum, sub }`. Its home-feed card follows (feed discipline from `FORUM_FEED_DISCIPLINE`).
- Forum page (`build/forum_categories.js`, patched into the page): the **board index** is the Forum's front page
  (`/forums`). Each lettered group is a bar with Topics, Posts and Last post columns. A group of several categories
  (B. Engineering Design) has a row per category, with a short description and its sub-categories listed under it.
  A group of one category has a row per sub-category. Groups fold up with the +/− button, remembered on that device.
  Moderators edit the descriptions (Moderation › Board); `IPH_FORUM_DESC` in `build/forum_categories.js` only shows
  until `/api/forum` answers. Counts and the last post come from the discussions the page already loads.
- **Sub-category index**: each category page (`/forums-electrical`) opens with a table of its sub-categories
  (Topics, Posts, Last post) above "Discussions in …"; a sub-category page keeps the quick bar of sub-categories.
  The side menu has counts, and "Ask" picks a category and a sub-category.
- Addresses: `/forums` (board index), `/forums-all` (all discussions), `/forums-<category>` (e.g. `/forums-electrical`)
  and `/forums-<category>-<sub-category>` (e.g. `/forums-electrical-cable-and-cable-tray-sizing`). The older
  `/forums-categories` still opens the board index. Back and Forward work; the category pages are listed in
  `/sitemap.xml`.
- Renaming a sub-category: do it in Forum › Moderation › Board (see below), which moves its discussions too.

## Forum moderation (migration 0034)

Apply `migrations/0034_forum_moderation.sql` before deploying the Worker:
`npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote`. It adds `forum_board` (the edited category tree),
`forum_threads.pinned_at` and `forum_modlog`.
- Admins and moderators see **Moderation** on the board index and in the account menu. It has three tabs:
  - **Board**: add, edit, reorder (↑ ↓) and delete groups (A., B., …), categories and sub-categories; give a
    category a description and lock it (only admins and moderators start discussions there; members can still
    reply). Renaming or deleting a sub-category, and deleting a category, moves its discussions in the same step.
    "Others" is always kept as the last sub-category, a group can only be deleted when empty, and the board keeps at
    least one category. Limits: 26 groups, 40 categories, 40 sub-categories each.
  - **Flagged content**: the reports queue as before.
  - **Log**: the latest 200 moderator actions. Board changes, pin, close, move, rename, deletions of other people's
    posts, bulk actions and report decisions are all recorded.
- A discussion has **Pin / Unpin** and **Rename** next to Move, Close and Delete. Pinned discussions are listed first
  (except in search results) with a "Pinned" label.
- A discussion list has **Select discussions**: pick rows (or "Select this page"), then Pin, Unpin, Close, Reopen,
  Move or Delete them together (`POST /api/forum/bulk`, up to 200).
- API (all admins and moderators only): `POST /api/forum/board { op, ... }`, `POST /api/forum/bulk`,
  `POST /api/forum/threads/:id/pin { pinned }`, `POST /api/forum/threads/:id/edit { title }`, `GET /api/forum/modlog`.
- Until the first board change the Worker uses `FORUM_TREE` in `src/worker.js`; after that the saved board in
  `forum_board` wins, so editing `FORUM_TREE` no longer changes the live board. To return to `FORUM_TREE`, run
  `DELETE FROM forum_board`, but first move every discussion out of categories that `FORUM_TREE` does not have:
  the Forum page cannot show a discussion whose category is missing.
- New categories file their home-feed cards under "General Engineering". The home feed's own Ask categories
  (`ASK_CATEGORIES` in `build/static/feed.js`) are a fixed list and do not follow board changes.

## Subscriptions with PayMongo (migration 0035)

Prepaid plans (1 month or 1 year, a year costs ten months): Free, Review Pass (PHP 99), Professional (PHP 199)
and Professional Plus (PHP 499). Members choose a plan on
**/plans** (Tools menu → Plans, or Me → My plan), pay on PayMongo's own checkout page (GCash, Maya, QR Ph, card,
GrabPay), and the plan turns on as soon as PayMongo confirms the payment. Nothing renews by itself. Paying again for
the same plan adds time to the end; a different plan starts today and the time left is converted at its value.

**Set it up (test mode first, no business documents needed):**
1. Apply the database change: `npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote`
2. Sign up at paymongo.com. In the dashboard, Developers → API keys, copy the **secret test key** (`sk_test_...`).
3. In `dist`, run `npx.cmd wrangler secret put PAYMONGO_SECRET_KEY` and paste the key when asked. Never put it in a file.
4. Deploy, then sign in as an admin: Me → Admin and moderation → **Plans** → **Set up the PayMongo webhook**.
   The tab then shows "TEST mode" and "webhook set up".
5. Try it: /plans → choose a plan → pay with PayMongo's test methods. No real money moves.

**Go live** (after PayMongo activates your account): repeat step 3 with the **live** key (`sk_live_...`), then press
**Set up the webhook again** on the Plans tab. Purchases made in test mode stay in the list, marked "test".

**Change things later:**
- Prices and plan names: `PLANS` in `src/worker.js` (centavos: `19900` = PHP 199.00). Deploy.
- Which tools each plan opens: the plan columns in `design/engineering-tools.xlsx`, then `python build/tool_plans.py`
  (writes `src/tool-plans.json`). Deploy. Without a Review Pass column, Review Pass opens the same tools as Free.
- Payment methods on the checkout page: the Worker variable `PAYMONGO_METHODS`, comma separated
  (default `qrph,gcash,paymaya,card,grab_pay`).
- Give or end a plan by hand (promos, refunds, partners): Plans tab → **Grant a plan**. Every grant is kept with its note.

**For the new tools:** the Worker answers `GET /api/billing/access?tool=EE-001` (`allowed`, `need`), and
`canUseTool(user, toolId)` in `src/worker.js` does the same check on the server. Admins can open every tool.

Local test: `PAYMONGO_API_URL` in `.dev.vars` points the Worker at a stand-in for PayMongo's API.

## Installed app (mobile plan, Phase 1; no database change)
InhinyeroPH installs from the site itself, with no app store. Deploy as usual (`npm.cmd run build`, `npx.cmd wrangler deploy`).
- `build/static/app.js` (loaded in `<head>` by `split.py`): registers `/sw.js` on every visit, not only when alerts are on. Signed-in members see a **Get the InhinyeroPH app** card from their second visit on: Android/Chrome/Edge get the browser's install prompt; iPhone/iPad get a Share → Add to Home Screen guide; Facebook, Messenger, Instagram and other in-app browsers get "open in your browser first", since they cannot install. **Not now** hides it for 14 days (`localStorage` `iph_app_install`). Me menu → **Install the app** does the same at any time. Home-screen shortcut `/?app=messages` opens Messages.
- `build/static/sw.js`: page loads go to the network (with navigation preload); with no connection they show `build/static/offline.html`. Files under `/assets/`, `/pages/` and `/vendor/` (content-addressed) are kept in the `iph-files-v1` cache (at most 400) so the app opens fast on mobile data. `/api/` is never cached. Change `SHELL` when `offline.html` or its icon changes. Cloudflare redirects `/offline.html` to `/offline`, so the worker stores a plain copy: a redirected response cannot be shown as a page.
- `manifest.webmanifest`: adds maskable icons (`icon-maskable-192.png`, `icon-maskable-512.png`, the logo padded into Android's safe zone) and long-press shortcuts (Messages, Forum, Community, Board Exam).
- App icon badge: `connect.js` (`setTitle`) puts the unread notification + message count on the installed app's icon; `sw.js` sets a dot when a push arrives while the app is closed.
