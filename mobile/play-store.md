# Google Play: store listing and forms

Drafts to paste into Play Console (https://play.google.com/console). Steps and order: [README.md](README.md), "Release
to Google Play". Check every answer against the site as it is on the day you submit.

## App details

| Field | Value |
|---|---|
| App name (max 30) | InhinyeroPH |
| Default language | English (United States) or English (United Kingdom) |
| App or game | App |
| Free or paid | Free |
| Category | Social (alternative: Education) |
| Tags | Social networking, Education, Professional networking |
| Contact email | a mailbox you read, e.g. info@inhinyeroph.com |
| Website | https://inhinyeroph.com |
| Privacy policy | https://inhinyeroph.com/privacy |

## Store listing

**Short description** (max 80 characters):

> The community for Filipino engineers: forum, messages, tools and PRC exam help.

**Full description** (max 4,000 characters):

> InhinyeroPH is the online community for Filipino engineers, students and PRC board exam reviewees.
>
> CONNECT WITH ENGINEERS
> • Build your professional profile: discipline, experience, education, projects and licenses.
> • Find members by name, discipline or company and send connection requests.
> • Message one person or a group, with photos, files, voice messages and replies.
> • Get alerts for new messages, replies, mentions and connection requests.
>
> ASK AND ANSWER
> • Ask technical questions in the Forum and get answers from practising engineers.
> • Mark helpful replies and accepted answers so the best advice rises to the top.
> • Share updates, photos and videos on the Feed.
>
> ENGINEERING TOOLS
> • Calculators and design aids across the engineering disciplines, from the General Engineering toolbox up.
>
> CAREER AND PRC BOARD EXAMS
> • PRC board exam schedules and pages for reviewees.
> • The Career Hub for jobs and growth.
>
> Your account works the same on the app and on https://inhinyeroph.com. Sign in with your username and password or
> with Google.

**Graphics** (Play Console → Grow users → Store presence → Main store listing):

- App icon: 512 × 512 PNG, from `assets/icon-only.png` (resize to 512).
- Feature graphic: 1024 × 500 PNG or JPG, no transparency: logo and "The community for Filipino engineers" on white or
  the site's blue (#0071E3).
- Phone screenshots: 2 to 8, 9:16 (for example 1080 × 1920). Suggested: Feed, Forum discussion, Messages chat, a member
  profile, Engineering Tools, PRC calendar. Use a test account, not real members' names or messages.

## App content (Policy and programs → App content)

- **Privacy policy**: https://inhinyeroph.com/privacy
- **App access**: "All or some functionality is restricted". Give the review team a test account (username and
  password) with a filled-in profile, a connection and a chat, and say: "Sign in on the start page with Log in."
  Make the account for review only and keep it.
- **Ads**: No, the app has no ads.
- **Content rating** (IARC questionnaire): category "Social or communication". Users can interact and exchange
  messages: Yes. Users can share their location: No. Shares photos and videos that users make: Yes. Digital purchases:
  No (plans cannot be bought in the app). No violence, sexual content, gambling or drugs.
- **Target audience**: 18 and over (not designed for children). This keeps the app out of the Families program.
- **News app**: No.
- **Health apps**, **Financial features**, **Government app**: No.
- **Account deletion**: the app lets people create accounts, so Play asks for:
  - In the app: yes, Members page → account menu → Delete account.
  - Web link: https://inhinyeroph.com/privacy#keeping-and-deleting-your-data (explains in-account deletion and how to
    ask the administrator).

### Data safety

Data is encrypted in transit (HTTPS): Yes. People can ask for their data to be deleted: Yes.

| Data type | Collected | Shared | Why | Optional |
|---|---|---|---|---|
| Name | Yes | No | Account management, App functionality | No (profile) |
| Email address | Yes | No | Account management, Communications | No |
| User IDs (username, Google account id) | Yes | No | Account management | No |
| Photos and videos | Yes | No | App functionality | Yes |
| Voice or sound recordings (voice messages) | Yes | No | App functionality | Yes |
| Files and docs (chat attachments) | Yes | No | App functionality | Yes |
| Other user-generated content (posts, forum, comments) | Yes | No | App functionality | Yes |
| Messages (in-app messages) | Yes | No | App functionality | Yes |
| Other info: profile details (discipline, company, education, licenses) | Yes | No | App functionality | Yes |
| Device or other IDs (alert token, only with alerts on) | Yes | No | App functionality (alerts) | Yes |

Not collected: location, contacts, calendar, health, financial info in the app, web browsing history, app activity
analytics, crash logs. "Shared" means given to a third party for its own use; service providers that work for the
site (Cloudflare, Google Firebase for alerts, Resend for email) do not count as sharing.

## Permissions the app asks for

- Notifications (Android 13+): only when the member taps the bell in Connect.
- Microphone: only when recording a voice message.
- Camera and files go through Android's own picker; the app holds no camera or storage permission.

## Payments

Paid plans are sold only on the website (PayMongo). In the app the Plans page shows plans without a way to buy
(`build/static/pricing.html`, `inApp`), as Play requires its own billing for digital goods sold in apps. A plan bought
on the website works in the app.
