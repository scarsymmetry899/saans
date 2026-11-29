# Saans · साँस · శ్వాస

**Live:** https://saans-abhitejachn-8733s-projects.vercel.app · **Code:** https://github.com/scarsymmetry899/saans · MIT

Saans explains *why AQI apps disagree*, then turns the numbers into one plain decision for an elderly parent:
**walk now or wait, windows open or shut, purifier on, mask or not**. It can send that card to the parent on
Telegram in **Hindi, Telugu or English**, and shows you when they tap **Got it**.

No login. No tracking. The parent's profile (age band, conditions, walk time) stays in your browser's localStorage.

---

## The problem

In a Delhi winter one app says "AQI 293", another says "195", a third says "500+". All three can be right:

| Why they differ | What Saans does |
|---|---|
| India's NAQI and the US EPA AQI use different breakpoints for the same PM2.5 | Computes **both** in code from the same µg/m³ and shows them side by side |
| Some apps show the 24-hour mean, others the current hour (or EPA NowCast) | Labels which one each source is using |
| Satellite/model grids (~45 km) vs a ground station that may be 4 km away | Shows distance and source type, prefers a fresh nearby station |
| Stale stations (sensor offline for hours) | Marks anything older than 6 h as stale and does not use it for the decision |
| Many scales cap at 500 | Flags when a value is capped |

Families still have to translate this into "should Papa go for his 6:30 walk?". Saans does that translation
deterministically and explains it in the parent's language.

## Screens

Home · Air (why the numbers differ) · Setup (3 steps) · Card (decision, Listen, why/sources sheets) · Tips (sourced) ·
Send (DM or family group, QR + deep link) · Status (waiting / Got it / failed, one reminder per 3 h) · Family · Neighbours (bilingual card).
A subtle per-source row under the main PM2.5 (Open-Meteo, CPCB, OpenAQ) opens a **How we got this number** sheet: raw readings, the official NAQI and EPA 2024 working, and why apps disagree. Missing sources stay quietly marked "not connected" — we never invent a value, and we never blend sources into a fourth score.
Every screen is available in **hi / te / en**; the UI language and the parent's card language are independent.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js pages<br/>hi / te / en] -->|profile in localStorage| UI
  end
  UI -->|GET /api/air, POST /api/copy| API
  subgraph Vercel["Vercel (Hobby) – Next.js 16 route handlers"]
    API[API routes<br/>zod + rate limits + CSP] --> CMP[compare.ts<br/>parallel, 4 s timeouts, 15 min cache]
    CMP --> OM[(Open-Meteo / CAMS<br/>live, no key)]
    CMP -.optional.-> CPCB[(CPCB via data.gov.in)]
    CMP -.optional.-> OAQ[(OpenAQ v3)]
    CMP --> IDX[NAQI + EPA 2024<br/>computed in code]
    IDX --> ENG[Deterministic decision engine]
    ENG --> TPL[en/hi/te templates]
    TPL -.optional, words only.-> GEM[(Gemini)]
    API --> TG[Telegram Bot API]
    WH[/api/telegram/webhook<br/>secret token/] --> ST
    API --> ST[(Supabase: links + deliveries<br/>RLS on, service key server-only)]
  end
  TG --> Parent[Parent / family group]
  Parent -->|/start code, Got it| WH
```

* **Decision engine is pure code** (`src/lib/decision/engine.ts`). Gemini never decides anything: it may only reword the
  template sentences, its output is schema-validated, and it is rejected if it adds any number that is not already in the
  template. On any error or timeout (4 s) the template is used (`via: "fallback"`).
* **GET /api/air** returns the same compare payload plus a `breakdown` (chosen source, per-source snapshots, NAQI/EPA steps).
  The how-sheet and the chips use this as the single source of truth. `/api/compare` and `/api/copy` also include `breakdown`.
* **Graceful degradation:** with no keys at all Saans runs on Open-Meteo alone ("model-only mode"), uses templates,
  an in-memory store, and shows a clear "Telegram sending is off" state with **Copy card as text** instead.

## Score maths

Both indices use the standard linear interpolation
`I = (I_hi − I_lo) / (C_hi − C_lo) × (C − C_lo) + I_lo`.

**India NAQI, PM2.5 sub-index (CPCB 2014).** Concentration truncated to whole µg/m³.

| PM2.5 µg/m³ | 0–30 | 31–60 | 61–90 | 91–120 | 121–250 | 251–430 (>430 → 500, capped) |
|---|---|---|---|---|---|---|
| Index | 0–50 Good | 51–100 Satisfactory | 101–200 Moderate | 201–300 Poor | 301–400 Very poor | 401–500 Severe |

**US EPA AQI, PM2.5 (breakpoints effective 6 May 2024).** Concentration truncated to 0.1 µg/m³.

| PM2.5 µg/m³ | 0.0–9.0 | 9.1–35.4 | 35.5–55.4 | 55.5–125.4 | 125.5–225.4 | 225.5–325.4 (> → 500, capped) |
|---|---|---|---|---|---|---|
| AQI | 0–50 Good | 51–100 Moderate | 101–150 USG | 151–200 Unhealthy | 201–300 Very unhealthy | 301–500 Hazardous |

Worked example, PM2.5 = 118: NAQI = 99/29 × 27 + 201 = **293 (Poor)**; EPA = 49/69.9 × 62.5 + 151 = **195 (Unhealthy)**.
The **How we got this number** sheet shows this working with the live concentration, including truncation and substitution.
With only PM2.5 this is a sub-index, not CPCB's official multi-pollutant AQI; the app says so.

**Decision rules** (bands are NAQI bands; "sensitive" = age 70+ or any condition):

* **Walk:** Good/Satisfactory → go. Otherwise find the cleanest 2-hour window between 10:00 and 16:00 IST on the plan day
  (today before 16:00, else tomorrow) from the hourly forecast. Moderate → go in the window if it is Moderate or better
  (sensitive: only if it is a *cleaner band*). Poor → window only for non-sensitive people and only if cleaner. Very poor /
  Severe → wait. "~30% cleaner" = (now − window mean) / now.
* **Windows:** open at Good/Satisfactory, otherwise shut.
* **Purifier:** with one → run it in a closed room (bedroom). Without → seal one room, wet-mop, no incense.
* **Mask:** not needed (Good), optional (Satisfactory), N95 needed (Moderate+; short trips only at Very poor+).
* **Primary source:** fresh nearest ground station → model current hour → 24 h mean (flagged).

## Sources and citations

Live data: [Open-Meteo Air Quality API / CAMS](https://open-meteo.com/en/docs/air-quality-api) (no key),
[OpenAQ v3](https://docs.openaq.org/) when `OPENAQ_API_KEY` is set (nearest *fresh* station, current PM2.5 sensor if a site also has a legacy one),
optional [CPCB real-time AQI on data.gov.in](https://www.data.gov.in/resource/real-time-air-quality-index-various-locations) when `DATA_GOV_IN_API_KEY` is set (the feed's `pollutant_avg` / `avg_value` is a typically 24-hour mean, labelled as such and not used as this hour's concentration).

Index definitions: [CPCB National AQI](https://cpcb.nic.in/National-Air-Quality-Index/) ·
[US EPA PM2.5 AQI fact sheet, Feb 2024](https://www.epa.gov/system/files/documents/2024-02/pm-naaqs-air-quality-index-fact-sheet.pdf).

Tip claims (each tip in the app links its source; wording is softened where evidence is general):

* Delhi winter PM2.5 source shares (vehicles ~20–25%, biomass ~17–26%, rubbish burning ~8%):
  [IIT Kanpur for DPCC, 2016](https://home.iitk.ac.in/~mukesh/Publications/DPCC_2016_SA%20study%20IIT%20Kanpur%20report_Comprehensive%20Study%20on%20Air%20Pollution%20and%20Green%20House%20Gases%20(GHGs)%20in%20Delhi.pdf)
* Purifiers work best in a closed room: [US EPA, Guide to Air Cleaners in the Home](https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home)
* One clean room: [US EPA, Create a clean room](https://www.epa.gov/indoor-air-quality-iaq/create-clean-room-protect-indoor-air-quality-during-wildfire)
* Cooking, incense and mopping: [US EPA, Indoor particulate matter](https://www.epa.gov/indoor-air-quality-iaq/indoor-particulate-matter)
* N95 respirators: [AirNow (US EPA) factsheets](https://www.airnow.gov/wildfire-guide-factsheets/)
* Health context: [WHO, Ambient air quality and health](https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health)

Saans is not medical advice; the card says so.

## Telegram flow

1. Send screen calls `POST /api/telegram/link` → one-time code (18 random bytes), valid 60 min, shown as a
   `t.me/<bot>?start=<code>` (or `startgroup=`) link and a QR.
2. Parent taps Start → webhook gets `/start <code>` → chat bound, welcome in the card language.
3. `POST /api/telegram/send` sends an HTML-escaped card with **Got it** and **I'll wait / Go later** buttons.
4. Taps arrive as callback queries → delivery acknowledged, keyboard removed; the Status screen polls and shows it.
5. One gentle reminder per 3 hours while unacknowledged (`/api/telegram/nudge`, 429 on cooldown).
6. `/stop`, a 403 from Telegram, or the bot being removed from a group revokes the link.

Chat ids are never returned to the browser. The webhook rejects any request without the exact
`X-Telegram-Bot-Api-Secret-Token` (constant-time compare) and always answers 200 to valid calls so Telegram does not retry-storm.

## Setup

```bash
git clone https://github.com/scarsymmetry899/saans && cd saans
npm ci
cp .env.example .env.local   # all optional
npm run dev                  # http://localhost:3000
```

**Supabase (free):** create a project, run `supabase/schema.sql` in the SQL editor, then set `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` (server env only, never `NEXT_PUBLIC_`).

**Telegram:** create a bot with [@BotFather](https://t.me/BotFather), set the three `TELEGRAM_*` vars in Vercel, redeploy, then:

```bash
TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... npm run telegram:set-webhook -- https://saans-abhitejachn-8733s-projects.vercel.app
```

Group privacy mode can stay on: Saans only needs `/start` commands and button taps, which bots receive with privacy mode on.

### Environment variables

| Variable | Needed for | Without it |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Sending cards | Send screens show "Telegram sending is off" + Copy card as text |
| `TELEGRAM_BOT_USERNAME` | Deep links (no `@`) | Same as above |
| `TELEGRAM_WEBHOOK_SECRET` | Webhook auth (A–Z a–z 0–9 _ -, 32+ chars) | Webhook returns 503 |
| `GEMINI_API_KEY` | Warmer wording | Built-in templates |
| `GEMINI_MODEL` | Override model (default `gemini-3.5-flash-lite`) | Default model |
| `DATA_GOV_IN_API_KEY` | CPCB ground stations | Model-only mode |
| `OPENAQ_API_KEY` | OpenAQ stations | Skipped, listed as "not configured" |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Durable links and Got-it status | In-memory store (per serverless instance; links can be lost) |

`GET /api/health` reports which of these are on (booleans only, never values).

## Tests

```bash
npm test            # vitest: unit + API + accessibility
npm run lint && npm run typecheck && npm run build
```

* **Unit** (`tests/unit`): NAQI/EPA breakpoints and edges, NowCast, engine branches, source adapters and tie-break,
  i18n parity across all three languages, card copy and Gemini validation, security (escaping, input cleaning, CSP,
  secret compare), stores.
* **API** (`tests/api`): every route, including 400/413/415/429, Telegram disabled (503), link create/status (no chat id),
  webhook auth, `/start` binding, one-time codes, Got-it ack, `/stop`, group removal, blocked-bot revoke, nudge cooldown.
* **Accessibility** (`tests/a11y`): axe-core on the decision card in hi/te/en, elder and group cards, sources, sheets
  (role, aria-modal, Esc), controls and the Setup/Home screens.

CI runs lint, typecheck, tests and build on every push (GitHub Actions, free for public repos).

## Accessibility

* Atkinson Hyperlegible + Noto Devanagari/Telugu, three text sizes (the largest switches to a big "elder" card layout).
* `lang` set on every card and on `<html>`, so screen readers switch voice; **Listen** reads the card with the browser's speech engine.
* Every control is a real button/link, visible focus rings, sheets trap focus and close on Esc, `prefers-reduced-motion` respected.
* Colour is never the only signal: bands always carry a word and an icon. Contrast was checked in the design system
  (axe colour-contrast is disabled in jsdom because it has no layout).

## Security and privacy

Per-request CSP nonce with `strict-dynamic`; API responses use `default-src 'none'`; HSTS, `X-Content-Type-Options`,
`Referrer-Policy`, `Permissions-Policy` (geolocation self only). All inputs are zod-validated with bidi/control
characters stripped; Telegram text is HTML-escaped with only `<b>`, `<i>`, `https` links. Per-IP / per-code rate limits.
The server stores only link codes, chat ids and delivery status; no names, ages or health conditions leave the browser
except inside a single `/api/copy` request, which is not logged.

## Limits and known gaps

* **No voice-note sending** (needs server-side TTS); "Listen" uses the browser's Web Speech voice.
* **No daily scheduled send:** the card goes when you tap Send (a free cron could be added later).
* **Groups:** Telegram does not let bots list members, so a group shows one shared "Got it" status, not per person.
* **Rate limits and the memory store are per serverless instance.** Fine for a demo; Supabase makes links durable.
* **Hindi and Telugu** copy should get a native-speaker review before wide use.
* Model data is a ~45 km grid. OpenAQ ground stations appear when `OPENAQ_API_KEY` is set; CPCB still needs a data.gov.in key (signup requires a phone OTP).
* PM2.5 only: other pollutants (O₃, NO₂) can raise CPCB's official AQI above what Saans shows.
