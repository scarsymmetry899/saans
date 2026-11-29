# Saans · साँस · శ్వాస

**Live:** https://saans-abhitejachn-8733s-projects.vercel.app · **Code:** https://github.com/scarsymmetry899/saans · **Bot:** [@Saans_aqi_bot](https://t.me/Saans_aqi_bot) · MIT

Saans explains *why AQI apps disagree*, then turns the numbers into one plain decision for an elderly parent:
**walk now or wait, windows open or shut, purifier on, mask or not**. It can send that card to the parent on
Telegram in **Hindi, Telugu or English**, and shows you when they tap **Got it**.

No login. No tracking. The parent's profile (age band, conditions, daily routine) stays in your browser's localStorage.

**Built for PromptWars Virtual Challenge 06 (Urban Air Quality Assistant).** The site is public: a judge can use the whole web flow without an account. Telegram is optional.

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

## What it does, and what it does not

* Compares live sources (Open-Meteo, OpenAQ, and CPCB when the government feed is reachable), computes **Indian NAQI and US EPA 2024** AQI in code, and shows the working.
* Turns those numbers into a decision card and a **Your day** plan from the parent's own routine (walk, temple, market, yoga, school pickup, a doctor's visit, lighting a diya, or a custom activity). Each activity can have more than one usual time, and each slot gets its own line.
* Indoor air tips with sources, in Hindi, Telugu or English, plus an elder-sized layout.
* Optionally delivers the card on Telegram, with a Got-it receipt.

It does **not** invent a blended "Saans score", send WhatsApp messages, give medical advice, or claim to be an official CPCB bulletin. Advice is computed in code; Gemini may only reword those sentences, and answer Telegram questions from the same live data and engine (it cannot change a decision).

High PM2.5 is also shown as a rough comparison: **cigarettes today**, using [Berkeley Earth](https://berkeleyearth.org/air-pollution-and-cigarette-equivalence/) (22 µg/m³ over 24 hours ≈ 1 cigarette a day), and as a multiple of the [WHO 2021 24-hour guideline](https://www.who.int/publications/i/item/9789240034228) of 15 µg/m³. A daily **How did today go?** check-in then estimates exposure avoided from the answers (infiltration, a closed-room purifier, N95, or a cleaner window) and turns that into the same cigarette scale, or a calm, sourced warning if the advice was not followed. Assumptions sit behind **How we estimate**. Check-ins stay in localStorage; Telegram has a Check in button and `/checkin`.

## How a judge can try it in 3 minutes

Web-only (no account, no Telegram):

1. Open the [live app](https://saans-abhitejachn-8733s-projects.vercel.app). You should see today's PM2.5 for Delhi (or allow location / pick another city).
2. Tap the big number or a source chip. The sheet shows which source was used, a small comparison, and the India / US working. CPCB may show **Unavailable** from Vercel's servers even though the key is configured — we never invent a number.
3. Tap **Set up for someone** (or Setup). Add a parent, pick their language, and tap the activities they actually do. Finish setup.
4. Read the decision card and **Your day**: each activity is go, shift to a cleaner hour, do it indoors, or skip. Open **Tips** for sourced indoor hacks. Switch the site language to Hindi or Telugu; turn on the large type / elder layout if you want.

Optional Telegram path:

5. Open [@Saans_aqi_bot](https://t.me/Saans_aqi_bot). Pick a language and city in the chat (or create a link from **Send** and press **Start**). `/start` sends today's card. Use the menu, `/language`, or type a question such as “is a walk all right this evening?” — Gemini answers from the app's live data. `/stop` turns messages off.

## Screens

Home · Air (why the numbers differ) · Setup (3 steps, including a routine picker) · Card (decision, **Your day**, Listen, why/sources sheets) · Tips (sourced) ·
Send (DM or family group, QR + deep link) · Status (waiting / Got it / failed, one reminder per 3 h) · Family · Neighbours (bilingual card).
A quiet row of source chips under the main PM2.5 (Open-Meteo, CPCB, OpenAQ) opens a **How we got this number** sheet: raw readings, the official NAQI and EPA 2024 working, and why apps disagree. Missing or blocked sources stay marked unavailable — we never invent a value, and we never blend sources into a fourth score.
Every screen is available in **hi / te / en**; the UI language and the parent's card language are independent. Elder mode keeps Send, Listen and routine settings within reach.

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

* **Walk:** Good/Satisfactory → go. Otherwise look for a clearly cleaner 2-hour window between 10:00 and 16:00 IST
  (today before 16:00, else tomorrow). A later window is suggested only when it is a cleaner band, or at least 25% lower
  and at most Poor. On Very poor / Severe days the default is to wait, but a clearly cleaner window is still offered
  when it qualifies. "~30% cleaner" = (now − window mean) / now.
* **Your day:** each saved activity is independently **go**, **shift** to that window, **do it indoors**, or **skip**.
  Doctor visits and school pickups are never skipped (mask and a short route instead). Incense is skipped from Moderate
  up; cooking and cleaning get seal / wet-mop hints.
* **Windows:** open at Good/Satisfactory, otherwise shut.
* **Purifier:** with one → run it in a closed room (bedroom). Without → seal one room, wet-mop, no incense.
* **Mask:** not needed (Good), optional (Satisfactory), N95 needed (Moderate+; short trips only at Very poor+).
* **Primary source:** fresh nearest ground station with a live hour → model current hour → 24 h mean (flagged).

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

Saans is not medical advice and is not an official CPCB or government air-quality bulletin; the card says so.

## Telegram flow

The live bot is [@Saans_aqi_bot](https://t.me/Saans_aqi_bot). A parent can use it without opening the website.

1. **Set up in the chat:** `/start` (no code) offers हिंदी / తెలుగు / English, then a city from the same list as the app. The area is stored on the link (city and coordinates only — no name or health data). `/language` switches later. A persistent menu covers today's air, Your day, check-in, language, help and stop.
2. **Or start from the website:** Send screen calls `POST /api/telegram/link` → one-time code (18 random bytes), valid 60 min, shown as a `t.me/<bot>?start=<code>` (or `startgroup=`) link and a QR. After Start, the parent may still be asked for a city if one is not saved.
3. Once linked with an area, `/start` sends today's card. `POST /api/telegram/send` also sends an HTML-escaped card with **Got it**, **I'll wait / Go later**, and **Check in**.
4. Taps arrive as callback queries → delivery acknowledged; the Check in button stays. The Status screen polls and shows it.
5. Free-text questions are answered by Gemini with tool calls (`getAir`, `getDecision`, `getRoutine`, `getTips`, `getCheckin`) into the same live data and engine. Numbers must come from those tools; unsourced numbers fall back to a template. Limit: 10 questions per hour per chat.
6. One gentle reminder per 3 hours while unacknowledged (`/api/telegram/nudge`, 429 on cooldown).
7. `/stop`, a 403 from Telegram, or the bot being removed from a group revokes the link.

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

**281 tests**, all passing, in about 2 seconds:

```bash
npm test            # vitest: unit + API + accessibility
npm run lint && npm run typecheck && npm run build
```

* **Unit** (`tests/unit`): NAQI/EPA breakpoints and edges, NowCast, engine branches, routine/activity decisions,
  cigarette and avoided-dose math, source adapters and tie-break, i18n parity across all three languages, card copy and Gemini validation, security
  (escaping, input cleaning, CSP, secret compare), stores.
* **API** (`tests/api`): every route, including 400/413/415/429, Telegram disabled (503), link create/status (no chat id),
  webhook auth, `/start` binding and today’s card for a linked chat, in-Telegram city setup, language switch, menu keys, `/help` in the chat language, Gemini tool-calling answers, one-time codes, Got-it ack, `/stop`, group removal, blocked-bot revoke, nudge cooldown.
* **Accessibility** (`tests/a11y`): axe-core on the decision card in hi/te/en, elder and group cards, sources, the
  how-sheet, routine picker, Your day, sheets (role, aria-modal, Esc), controls and the Setup/Home screens.

CI runs lint, typecheck, tests and build on every push (GitHub Actions, Node 22, `npm ci`).

## Accessibility

* Atkinson Hyperlegible + Noto Devanagari/Telugu, three text sizes (the largest switches to a big "elder" card layout).
* `lang` set on every card and on `<html>`, so screen readers switch voice; **Listen** reads the card with the browser's speech engine.
* Every control is a real button/link, visible focus rings, sheets trap focus and close on Esc, `prefers-reduced-motion` respected.
* Colour is never the only signal: bands always carry a word and an icon. Contrast was checked in the design system
  (axe colour-contrast is disabled in jsdom because it has no layout).
* Mobile Lighthouse on the live home page (29 Nov 2026): **Performance 94**, **Accessibility 100**,
  **Best Practices 96**. SEO scores 66 only because Vercel sends `X-Robots-Tag: noindex` on every `*.vercel.app`
  host; `robots.txt` allows `/` and the app itself does not add a noindex tag.

## Security and privacy

Per-request CSP nonce with `strict-dynamic`; API responses use `default-src 'none'`; HSTS, `X-Content-Type-Options`,
`Referrer-Policy`, `Permissions-Policy` (geolocation self only). All inputs are zod-validated with bidi/control
characters stripped; Telegram text is HTML-escaped with only `<b>`, `<i>`, `https` links. Per-IP / per-code rate limits.
The server stores link codes, chat ids, delivery status, and, if set in Telegram, a city, coordinates and an activity
routine (ids and usual times only). No names, ages or health conditions leave the browser except inside a single
`/api/copy` request, which is not logged.

## Limits and known gaps

* **No voice-note sending** (needs server-side TTS); "Listen" uses the browser's Web Speech voice.
* **No daily scheduled send:** the card goes when you tap Send (a free cron could be added later).
* **Groups:** Telegram does not let bots list members, so a group shows one shared "Got it" status, not per person.
* **Rate limits and the memory store are per serverless instance.** Fine for a demo; Supabase makes links durable.
* **Hindi and Telugu** copy should get a native-speaker review before wide use.
* Model data is a ~45 km grid. OpenAQ ground stations appear when `OPENAQ_API_KEY` is set.
* **CPCB / data.gov.in:** the API key is configured, and a direct fetch from a non-cloud network works, but
  `data.gov.in` currently refuses connections from Vercel's servers (ECONNREFUSED). The app shows that chip as
  **Unavailable** rather than a made-up number.
* PM2.5 only: other pollutants (O₃, NO₂) can raise CPCB's official AQI above what Saans shows.

## License

[MIT](./LICENSE), Copyright 2026 Abhi Teja.
