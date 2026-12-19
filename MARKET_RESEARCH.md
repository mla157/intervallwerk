# Market Research — AI Endurance Coaching for Intervals.icu

**Date:** 19 December 2026  
**Companion to:** [`PLAN.md`](PLAN.md)  
**Method:** desk research using vendor websites, help centers, public reviews, GitHub, and third-party comparisons. No hands-on trials. Vendor claims are not independently verified; prices, features and plan limits change frequently. Symbols in this document are intentionally avoided where public evidence is thin — "not documented" means we did not find it, not that it cannot exist.

---

## 1. Executive summary

The AI endurance-coaching market is crowded, but most products cluster around the same feature set: an adaptive multi-week plan, a readiness/recovery score, structured workouts sent to a watch or trainer, and an AI chat. In 2026 the Intervals.icu ecosystem alone has 40+ coaching/AI tools, including several open-source or connector projects.

**Table stakes:** adaptive plan, recovery-aware day adjustment, structured workouts, Intervals.icu/Garmin/Zwift sync, chat, and explanations.

**Our realistic white space:**

1. **Self-hosted + MIT + bring-your-own AI** (including OpenCode Go/Console, generic OpenAI-compatible APIs, Ollama) with no vendor account required.
2. **A full 16-week planning horizon** — most competitors optimise in 1–2 week cycles or guard longer plans behind tiers; a visible, editable 16-week plan is unusual.
3. **All sports with cycling as the flagship** — not cycling-only and not shallow-everything; cycling gets the deepest templates and data use.
4. **Mandatory manual approval before anything reaches Intervals.icu** — predictable and safe, with no silent overnight rewrites.
5. **Transparent, deterministic engine** — load/readiness/safety computed in code; AI explains, selects and converses inside guardrails.
6. **Fixed real-life sessions and workout feedback as first-class inputs** — not just HRV/sleep and a generic calendar.

The first draft of the plan already covered the core loop. This research identified **nine features worth adding to the MVP** (including WeatherAdjustments, promoted to MVP at the product owner's request on 19 Dec 2026) and a longer v1.1 backlog.

---

## 2. Market map

### 2.1 Intervals.icu-native and open-source tools

| Product | Type / price (public, Dec 2026) | Sports | What it does well | Notes / gaps vs. our concept |
|---|---|---|---|---|
| **IntervalCoach** | SaaS; free tier, Pro from €3/mo, Max higher | 9+ (cycling, running, trail, swim, triathlon, strength, HYROX, hiking) | Daily adaptation from 60+ recovery signals, weekly plans, Coach+ chat, workout builder, on-demand "JustTrain", race pace plans, Race Recon (GPX climb analysis), post-workout analysis, Agent Log, mobile apps | Closed SaaS. Third-party comparison (7 Dec 2026) reports Pro = 4 weeks planned ahead, Max = 8 weeks; check current pricing. Chat limited on lower tiers |
| **LeCoach** | SaaS; ~€7.99/mo, yearly discount | Cycling, running, plus strength | Strong guardrails and approval for bigger changes; nightly small safe changes with undo; Plan Health Score; Monday roundup; chat; smart-trainer player; strength with 3D demos; weight/habits; public Intervals.icu forum thread | Paid. Smaller sport breadth (no swim/tri plans per comparison). Not self-hosted |
| **Coach Watts** | **Open source (Apache-2.0), self-hostable**; free tier then paid hosted tier | Cycling, running, triathlon | Closest open-source competitor. Broad integrations (Intervals.icu, Garmin, Strava, Whoop, Oura, Withings, Polar, Wahoo, Hevy, Rouvy, Telegram, etc.), AI dashboard, daily recommendations, chat, workout analysis, adaptive plans, nutrition tracking, 10+ languages | Nuxt/Postgres/Trigger.dev stack; Google Auth + Gemini setup; approval step not clearly documented; broader "unified dashboard + AI" than approval-first deterministic planner |
| **Montis.icu** | Assistant, partly free | Endurance | Deterministic analysis layer over Intervals.icu data; query via its app, ChatGPT or Claude; asks before changing calendar | Analysis-first, not an autonomous daily coach |
| **PacePartner** | SaaS; ~$4–$8/mo | Running, cycling, triathlon | Two-way Intervals.icu link, calendar writes, transparent metric drivers, Telegram briefing, public tools | Chat-led; newer product; less emphasis on a pre-session morning adaptation pass |
| **MyTrainPal / PlanWatts / RestOrTrain** | SaaS; credits or subscription | Cycling, running, swim, strength, tri | Chat-first plan/workout creation; some proposals wait for approval | Smaller products; inconsistent public depth; not self-hosted |
| **Section 11 / icuSync** | Open connectors/protocols | Any Intervals.icu sport | Let your own AI (ChatGPT, Claude, Grok) read data, preview changes and push after review | You bring the coaching logic; no built-in periodization/readiness engine |
| **Intervals.icu itself** | Free analysis/planning platform (+ optional Supporter) | All activity types | System of record: calendar, workout builder, device sync, fitness/fatigue/form, wellness, power/pace curves, eFTP, API | Analysis/calendar tool, not a coach; our product builds on top |

### 2.2 Established training platforms

| Product | Sports | What it does well | Feature gaps relative to our concept |
|---|---|---|---|
| **TrainerRoad** | Cycling + triathlon plans (run/swim often descriptive) | Deepest indoor/structured cycling engine; Adaptive Training; Athlete/Progression Levels per zone; AI FTP Detection & 4-week FTP/fatigue prediction; fatigue red/yellow days; post-workout surveys; TrainNow; Workout Alternates; group/solo ride constraints; huge workout library | Closed ecosystem; no sleep/HRV input (per comparisons); no plan-changing chat; workout player focus; paid |
| **JOIN** | Cycling | 400+ workouts; availability-driven plans; Readiness from self-report + Oura + WHOOP; eFTP; Workout Score; athlete feedback resets readiness; period tracker; workout player; strong mobile UX | Cycling-only; no chat; closed; limited manual plan control |
| **Xert** | Cycling | Fitness Signature (TP/HIE/PP) from every ride; XSS strain; Forecast AI plans to event/goal; hard/easy weekday constraints; Magic Buckets (turn any ride into target stimulus); freshness feedback; "what would improve fitness fastest" levers; AI assistant + ChatGPT/Claude connector with approval | Jargon-heavy historically (Simple Mode added Dec 2026); cycling-only; training model is proprietary; paid |
| **TrainingPeaks / Zwift / Wahoo SYSTM** | Various | Human-coach workflow, indoor riding, structured content | Not AI-adaptive planners in the same sense; mostly out of competitive scope |

### 2.3 AI multisport and specialist coaches

| Product | Sports | What it does well | Feature gaps relative to our concept |
|---|---|---|---|
| **Enduco** | Running, cycling, swimming, triathlon | Season planning with multiple A/B/C races; availability and max sessions; 24/7 plan adaptation; sick/injured pause + return; daily check-ins; AI chat with limited messages; session edits (duration, warm-up, interval intensity); strong Intervals.icu/Zwift/device export | Paid mobile-first; closed; strength limited; no self-host |
| **MATS** | Swim, bike, run, duathlon, triathlon, HYROX + strength | Readiness, illness/injury risk insights, capacity; calendar, workout library/builder, smart trainer, nutrition planner, weather, group sessions, availability profiles; World Class AI Coach modelled on real coaches; coach chat; 14-day trial | Paid (AI coach €29–€39/mo); proprietary; risk scores are black-box |
| **AI Endurance** | Running, cycling, triathlon, duathlon | ML "Digital Twin" learns individual response; optimises 2-week cycles; predicts race performance; thresholds without tests; durability; split cardio vs. muscles/joints recovery; check-ins; chat that edits plan with confirmation cards; fixed club/commute sessions; natural-language plan instructions; race-climb GPX upload; nutrition; connectors for ChatGPT/Claude/Gemini | Paid ($20/mo); ML models need history and are less transparent; digital twin not feasible for v1 self-host project |
| **Athletica** | Running, cycling, triathlon, duathlon, rowing, HYROX, XC ski | Science-based periodization; adaptive AI coach; **Workout Wizard** short-on-time alternates; **Athletica U** micro-education; pre-workout guidance; post-workout RPE/comments; HRV/wellness from Intervals.icu; Workout Reserve; strong brand/credibility | Paid ($19.90/mo); criticised for repetitive bike sessions in long-term reviews; chat mainly explains/suggests rather than acting as an autonomous planner |
| **Humango (Hugo)** | Running, cycling, fitness, triathlon, duathlon, swimrun | Dynamic replanning around time, missed sessions, health metrics, feedback; multiple goals; race planner with pacing/finish prediction; recalibration tests; broad device support; AI chat | Paid; tiered (multisport on expensive tier); mobile-first; closed |
| **TriDot** | Triathlon / run | Assessment-driven personalized intensities; heat/humidity/altitude adjustments; race-day split predictions; large device reach | Closed, expensive tiers, limited manual editing |
| **Transition / YOUB / Nua / Athlete Space** | Multi-endurance | Chat-first or mobile-first adaptive coaching; proactive check-ins; Nua adds nutrition photo logging, weather-based routes, reminders, messaging apps; YOUB ranked high on documented capability breadth | Mostly closed, early-stage or bundled with services; feature breadth varies; little or no self-host/BYO-model option |
| **Spoked** | Cycling | Formerly a simple adaptive cycling app with readiness and personal feedback | Shut down in summer 2026 (per cyclingcoachai comparison) — a reminder that small closed coaching apps can disappear; self-hosting and data portability matter |

### 2.4 General-purpose AI + connectors

ChatGPT, Claude and Gemini can now read Intervals.icu or Xert data through MCP/connectors or community tools (Montis, Section 11, icuSync, Xert Connect AI). They are good at explanation and ad-hoc analysis, but they do not supply a deterministic periodization engine, reliable load math, structured device-ready workouts, auditability or a guided daily workflow. **They are complements, not replacements** — and a future read-only API/MCP endpoint for our app would fit this trend.

---

## 3. What the first draft missed

### 3.1 Already covered in `PLAN.md` (no change needed)

- Multi-week planning, phases, taper, recovery weeks, A/B/C events.
- HRV/RHR/sleep/load + subjective readiness, confidence, overrides.
- Daily recovery-based adjustment proposals, illness/injury pause and return-to-train.
- Availability by weekday, rest day, long-session day, missed-session rules.
- Structured workouts written to Intervals.icu; one-click approval; audit log.
- Chat that proposes changes; manual approval; AI provider choice.
- Post-workout comparison against intent.
- Explainability and no silent auto-publishing.

### 3.2 Feature gap register

**Priority key:** **P0** = add to MVP · **P1** = v1.1 · **P2** = later / selective · **No** = deliberately out of scope.

| # | Feature | Seen in | Why it matters for an intermediate athlete | Decision | How to implement in our app |
|---|---|---|---|---|---|
| 1 | **Structured post-workout feedback** (completion, RPE, how it felt, pain/niggle, short note) that feeds the next session and weekly plan | TrainerRoad surveys; JOIN post-ride feedback/Workout Score; Athletica RPE/comments; Enduco check-ins | Data alone misses “felt terrible”, “legs heavy”, “had to stop after 2 reps”. Feedback closes the loop and makes adaptation feel personal | **P0** | 15-second survey on Today/History: completion (full/partial/missed), RPE 1–10, feel (good/ok/bad), pain flag + location/note, optional comment. Store locally, summarize into next plan run; do not auto-write to ICU in v1 |
| 2 | **Fixed sessions, group rides, commutes, club swims** | AI Endurance fixed club/commute sessions; TrainerRoad group/solo rides; MATS group sessions; Xert hard/easy weekdays | Real weeks are anchored by Tuesday chaingang, Saturday group ride, commute, swim squad. A plan that ignores them is unrealistic | **P0** | First-class `fixed_sessions` (weekly or one-off): sport, day/time, duration, expected intensity/RPE or linked activity; marked locked, never moved/deleted; count toward load and hard-day spacing |
| 3 | **Time-crunched alternates / “fit my time”** | Athletica Workout Wizard; TrainerRoad Workout Alternates; IntervalCoach builder/JustTrain; Enduco duration edits | “I only have 45 minutes today” is the most common real-life deviation. Giving up or cramming is worse than a shorter effective session | **P0** (variants); P1 (on-demand) | Every template defines 30/45/60/90-min-ish duration variants preserving the stimulus; Today shows a “Fit my time” button. On-demand workout generator in v1.1 |
| 4 | **Performance goals beyond races** (FTP, 5K/10K time, distance, consistency) | AI Endurance goals (FTP, critical power, ultra power); Humango “Improve performance”; Xert Forecast AI; JOIN eFTP | Not every cycle ends at a race. Cyclists often train for FTP/W/kg or a sportive; runners for a 10K time | **P0** | Goal types: event A/B/C; performance (metric + optional target, e.g. FTP, 5K/10K/half, 100 km ride); consistency/health. Show a goal-feasibility band (“realistic / stretch / unlikely at current ramp”) rather than a guaranteed prediction |
| 5 | **Threshold/zone change awareness without tests** | TrainerRoad AI FTP Detection; AI Endurance no-test thresholds; JOIN eFTP; Xert Fitness Signature; Vekta dynamic zones | Zones go stale; testing disrupts training. Athletes need to know when their settings no longer match performance | **P0** awareness; P1 proposals | Relative targets already inherit ICU zones. On sync, diff cached sport settings; if changed, re-render future drafts and notify. Weekly, compare ICU eFTP/sportInfo vs setting; suggest review/test or accept-eFTP proposal (never silent). v1.1: parse recent best efforts |
| 6 | **Stimulus variety and progression memory** | TrainerRoad Progression Levels; Xert low/high/peak strain; reviewer criticism of repetitive Athletica bike weeks; AI Endurance 2-week cycles | Repeated identical VO2/threshold sessions stall adaptation and motivation; consistent load without progression is not a plan | **P0** basic; P1 per-zone levels | `stimulus_history` from completed activities (zone times, intervals) + planned sessions. Variety guard: avoid same primary template more than once in a week (unless goal-specific) and more than twice in 3 weeks. Rotate variations; progress duration before intensity. v1.1: per-energy-system progression ledger |
| 7 | **Pre-session execution brief and micro-education** | Athletica pre-workout guidance + Athletica U; IntervalCoach coaching notes; TrainerRoad “why this workout” | Athletes execute better and trust the plan when they know the purpose, cues and what “good” looks like | **P0** | Workout card: one-line purpose, 3 execution cues (“keep cadence 85–95, don’t chase power on rollers”), success criterion, optional 30-second “why” explainer. Reuse AI text, deterministic facts |
| 8 | **Indoor/outdoor workout variants** | TrainerRoad Outside Workouts; JOIN; Enduco indoor/outdoor; Zwift/head-unit ecosystem | Same stimulus needs different structure indoors (ERG-friendly steady blocks) vs outdoors (hill reps, lap-based) | **P0** | Each cycling template has indoor (trainer/Zwift-friendly) and outdoor (lap/hill/cadence-friendly) rendering hints and selection preference from availability; all still land in Intervals.icu |
| 9 | **Dual readiness: cardio vs musculoskeletal** | AI Endurance two recovery scores; JOIN soreness + recovery; TrainerRoad fatigue red/yellow days | A cyclist can have good HRV but sore legs or a niggle; one blended score can hide that | **P1** | Compute two sub-scores (systemic/cardio vs muscle/joint from soreness, pain flags, load). Keep one headline plus driver breakdown; a red musculoskeletal flag blocks intensity regardless of cardio |
| 10 | **Race-day planner: pacing + fuelling** | AI Endurance nutrition; Humango Race Planner; TriDot splits; IntervalCoach race pace + fuel; Enduco | Intermediate athletes often lose more on race-day pacing/fuel than on fitness | **P1** | Rule-based pacing from goal, ICU zones, course elevation if GPX added; carb/fluid per hour ranges; printable race card. Bonus: GPX climb analysis/interval matching (P2) |
| 11 | **WeatherAdjustments** — forecast-driven, sport-aware session adjustments (heat, cold, wind, rain, snow, storm) + manual override | TriDot heat/humidity/altitude adjustments; Nua weather/routes; manual flags in many apps; Intervals.icu weather forecast API | Heat lowers sustainable power and raises HR; cold, wind, rain and storms can ruin a key session or make it unsafe. Athletes need a concrete alternative, not just a warning icon | **P0** (promoted from P1 on 19 Dec 2026) | Deterministic rules on Intervals.icu forecast locations/forecast (`weather-config`, `weather-forecast`) + manual tags; use feels-like temp, humidity, wind/gusts, precipitation, snow, conditions. Only keep/ease/relocate/shorten/downgrade: advisory, warm-up extension, 3–5% intensity cap, cooler/drier slot, indoor variant, shorten 20–30%, Z2 downgrade, swap day, rest. Most restrictive of readiness + weather wins; lightning/ice = no outdoor. Fixed sessions advisory-only; all calendar changes proposals requiring manual approval. Post-workout actual weather from activity weather-summary. No route generation. Full spec in `PLAN.md` §4.7 |
| 12 | **Personal calendar busy-block awareness** | MATS personal calendar integration | Work/family events cause missed sessions; seeing them early lets the planner schedule around them | **P1** | Read-only ICS calendar subscription import (URL) or manual import; use busy blocks as unavailable time. Keep local, no write-back to calendar |
| 13 | **Plan health / feasibility dashboard** | LeCoach Plan Health Score; JOIN Progress; TrainerRoad projections | Athletes want to know “am I on track?” between workouts | **P1** | Rule-based signals: ramp vs target, missed key sessions, readiness red streaks, TSB before race, adherence, feedback trend; show “On track / Watch / Off track” with reasons |
| 14 | **On-demand workout (“TrainNow”)** | IntervalCoach JustTrain; TrainerRoad TrainNow; Xert recommended training | Sometimes you did not plan to train today or the planned session is unsuitable | **P1** | Same engine/catalog: pick sport, available time, indoor/outdoor, how hard → valid draft session for today; approval to publish |
| 15 | **Notifications and digests** | IntervalCoach emails; Coach Watts Telegram; PacePartner Telegram; Nua messaging apps | Morning readiness and plan-day reminders keep the loop alive without opening the app | **P1** | In-app first; ntfy/email in v1.1; optional Telegram bot later. Concise, no spam, configurable quiet hours |
| 16 | **MCP / read-only API for your own AI assistant** | Montis, Section 11, icuSync, AI Endurance connectors, Xert ChatGPT/Claude | Fits the BYO-AI philosophy: ask Claude/ChatGPT about your plan using the same deterministic snapshots | **P1** | Expose read-only MCP-style resources + `propose_plan_changes` tool behind a local token; approvals still in app |
| 17 | **Menstrual-cycle-aware load** | JOIN Period Tracker; menstrual phase fields already in ICU wellness | Useful for female athletes; ignoring it can reduce trust | **P1** | Optional, off by default; use ICU `menstrualPhase`/predicted + self-reported symptoms as a readiness modifier only, never deterministic restriction; easy disable/delete |
| 18 | **Strength/mobility progression and instruction** | LeCoach strength + 3D demos; MATS strength videos; Coach Watts Hevy integration; Athletica strength | Strength supports durability and injury resistance, especially for cyclists | **P1/P2** | MVP: simple strength/corner templates with text cues and load-managed scheduling. v1.1: exercise library, sets/reps progression, optional Hevy import; videos later |
| 19 | **Coach style / philosophy and adaptivity controls** | MATS World Class coach styles; Enduco adaptivity/volume progression; Xert programs; IntervalCoach multiple periodization models | Athletes differ in how aggressive vs conservative they want the plan | **P1** | Presets: “Balanced intermediate” (default), “Polarized”, “Time-crunched”, “Conservative masters”. Controls: ramp rate, hard-day count, rest day, plan adaptivity (lock future weeks) |
| 20 | **Advanced ML digital twin, durability, performance prediction** | AI Endurance; Xert; JOIN eFTP/progress; TrainerRoad predictive simulation | Personalisation beyond rules is powerful but data-hungry and hard to validate | **P2** | Rely on Intervals.icu models/eFTP first. Later add simple durability/zone-trend analytics; do not advertise ML predictions we cannot validate |
| 21 | **Nutrition logging, meal plans, photo food** | Coach Watts; AI Endurance; Nua; LeCoach | Popular, but large scope and separate domain | **No** (race fuelling is P1) | Keep out of v1; optional race-day fuel guidance only |
| 22 | **Smart-trainer control / workout player** | TrainerRoad, JOIN, LeCoach, MATS, Xert, Zwift | Execution is already solved by Intervals.icu → Zwift/Garmin/Wahoo/Zwift; building a player duplicates a commodity | **No** | Verify exported sessions parse and let Intervals.icu sync them; add “download .zwo/.fit” links |
| 23 | **Weather-routed rides / navigation** | Nua | Nice convenience, not coaching core | **No** | WeatherAdjustments use forecast + deterministic rules only; no map/routing service |
| 24 | **Illness/injury risk prediction scores** | MATS | Claims are hard to validate; false reassurance or anxiety | **No** | Conservative symptom flags and rest advice only; no risk scores or diagnosis |
| 25 | **Social/community, coach marketplace, leaderboards, billing** | IntervalCoach, Enduco, MATS | Out of scope for a single-athlete self-hosted tool | **No** | Optional export/share later, not core |
| 26 | **3D/video exercise demos** | LeCoach, MATS | Production-heavy licensing/production | **No** | Text cues + user’s own strength knowledge; link out if needed |

### 3.3 Which P0 items were added to `PLAN.md`

All P0 rows were folded into the revised plan: post-workout feedback survey, fixed sessions, time variants, performance goals, zone-change awareness, stimulus/variety memory, pre-session briefs, indoor/outdoor variants, **WeatherAdjustments**, all-sport templates with cycling depth, 16-week hard cap, manual-only publishing and MIT licence.

### 3.4 Notable v1.1 differentiator ideas

- **MCP/read-only endpoint:** rare among full coaches; natural fit for self-hosters who already bring their own AI.
- **Race-day fuel + pacing card** generated from the plan and actual zones.
- **Plan health with plain reasons** — similar to LeCoach’s Plan Health Score, but open and inspectable.
- **Dual readiness inside Intervals.icu**, using ICU wellness fields plus local pain/soreness feedback.

---

## 4. Positioning against the market

| Dimension | Typical competitor | This project |
|---|---|---|
| Hosting | Vendor SaaS | Self-hosted Docker Compose, local SQLite |
| Cost | €3–€39+/month | App MIT/free; AI cost depends on provider (€0 with local Ollama) |
| AI choice | Vendor-selected model | BYO key/model: OpenCode Go/Console, OpenAI-compatible, Ollama |
| Plan horizon | 1–2 week optimisation cycles; longer plans vary by product/tier | Up to **16 weeks** visible and generatable, hard cap |
| Sports | Cycling-only, running-only, or broad-and-shallow | **All sports** as first-class schedule/load citizens; **cycling deepest** |
| Plan changes | Often automatic/silent or chat-only | **Every write to Intervals.icu is manually approved**; drafts, diffs, audit log |
| Logic | ML/black box or LLM-driven | Deterministic engine for load/readiness/safety; LLM for explanation, selection, conversation |
| Real-life inputs | Varies; fixed sessions rare | Fixed group/commute sessions, post-workout feedback, time variants in MVP |
| Data ownership | Vendor copy of training data | Intervals.icu stays system of record; local cache + export/delete |

**Closest competitors to watch**

- **Coach Watts** — open-source, self-hosted, broad integrations and nutrition; validates that there is demand for self-hosted coaching. Our differentiation: MIT (vs Apache-2.0 — both permissive), no Google login dependency, provider-agnostic AI including OpenCode/Ollama, mandatory approval, explicit 16-week deterministic plan, all-sport cycling-first design, simpler single-user deployment.
- **LeCoach** — closest philosophy (code-first, guardrails, approval for bigger changes, plan health). Differentiation: self-hosted/free, 16 weeks, all sports, BYO AI, manual-only writes.
- **IntervalCoach** — closest Intervals.icu-native feature breadth (daily adaptation, race recon, race pace, on-demand). Differentiation: self-hosted, 16-week horizon, deterministic transparency, manual approval, BYO AI.
- **AI Endurance / Athletica / TrainerRoad** — strongest in individual specialisms (digital twin, Workout Wizard/education, structured cycling progression). Take inspiration from their best ideas (feedback loop, fixed sessions, time-fit variants, no-test threshold awareness, pre-session education) without copying their proprietary content.

---

## 5. Recommendations

1. **Ship the P0 additions in the MVP** — they are small compared with the core planner and close the biggest realism gaps.
2. **Do not chase ML modelling in v1** — use Intervals.icu data, deterministic rules and transparent baselines. Revisit digital-twin features only after real usage data exists.
3. **Keep the 16-week horizon as a headline feature**, but generate it in weekly batches with deterministic guardrails and allow the athlete to start with a rolling default and expand to 16 weeks.
4. **Make manual approval a selling point**, not a limitation: “nothing changes on your Intervals.icu calendar without your click.”
5. **Build the MCP/read-only API in v1.1** — low effort, high fit with the self-hosted/BYO-AI audience.
6. **Keep WeatherAdjustments deterministic and forecast-driven** — promote indoor/safer-slot alternatives and most-restrictive safety rules; never auto-write to Intervals.icu and do not drift into route generation or weather-routing.
7. **Avoid scope creep into nutrition, routing, smart trainers and video libraries** — integrate/execute via Intervals.icu and chosen devices instead.

---

## 6. Sources (accessed 19 December 2026)

**Intervals.icu**
- OpenAPI spec: https://intervals.icu/api/v1/docs
- Open API overview: https://www.intervals.icu/features/open-api
- API access guide, rate limits, source caveats: https://forum.intervals.icu/t/api-access-to-intervals-icu/609
- API Terms and Developer Guidelines: https://www.intervals.icu/api-terms
- Workout builder syntax: https://forum.intervals.icu/t/workout-builder/1163 ; https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701
- Uploading planned workouts: https://forum.intervals.icu/t/uploading-planned-workouts-to-intervals-icu/63624
- Weather Forecasts feature: https://www.intervals.icu/features/weather-forecasts
- API weather-forecast response example/schema note: https://forum.intervals.icu/t/api-access-to-intervals-icu/609?page=24
- Weather forecasts on calendar / 3-hourly data: https://forum.intervals.icu/t/weather-forecasts-on-calendar/8447

**Intervals.icu-native / open source**
- IntervalCoach: https://www.intervalcoach.app/en/platform/ai-coaching ; https://www.intervalcoach.app/en/how-it-works ; https://www.intervalcoach.app/en/intervals-icu
- IntervalCoach capability/price notes (third party, updated 12 Dec 2026): https://aicoachingapps.com/compare/ ; https://aitoolsbakery.com/blog/best-ai-cycling-coach-apps
- LeCoach landscape comparison: https://lecoach.app/best-ai-coach-for-intervals-icu ; https://lecoach.app/best-ai-cycling-coach
- Coach Watts GitHub/README: https://github.com/watt-mind/coach (also referenced as github.com/newpush/coach)
- Montis.icu (mentioned in comparisons): https://montis.icu/
- PacePartner comparisons: https://pacepartner.app/blog/best-ai-coaching-tools-intervals-icu-2026

**Established platforms**
- TrainerRoad Adaptive Training: https://www.trainerroad.com/adaptive-training
- TrainerRoad Athlete Levels: https://support.trainerroad.com/hc/trainerroad-support/articles/4404665021595-athlete-levels
- TrainerRoad AI FTP Detection: https://support.trainerroad.com/hc/trainerroad-support/articles/4415864080155-ai-ftp-detection
- TrainerRoad fatigue detection: https://support.trainerroad.com/hc/trainerroad-support/articles/20753792083995-red-light-green-light
- TrainerRoad AI update: http://trainerroad.com/blog/whats-new-with-trainerroad-ai
- JOIN readiness: https://help.join.cc/hc/en-150/articles/22387845984657-What-is-Readiness-in-JOIN ; https://help.join.cc/hc/en-150/articles/22558409565329-How-should-I-use-my-Whoop-Oura-Garmin-or-Fitbit-with-the-Readiness-and-Recovery-Score-in-JOIN
- JOIN new plan/features: https://join.cc/cycling-tips/meet-the-new-join-plan-your-complete-training-picture ; https://play.google.com/store/apps/details?id=cc.join.cycling
- Xert how it works: https://www.baronbiosys.com/how-it-works/ ; feature table: https://www.xertonline.com/API-features.html
- Xert updates (hard/easy days, AI assistant/connector): https://the5krunner.com/2026/11/10/quick-read-xert-predictive-mode/ ; https://the5krunner.com/2026/12/13/quick-read-xert-simple-mode/

**AI multisport**
- Enduco: https://enduco.app/ ; https://enduco.app/blog/relaunch-with-strategy-enduco-launches-version-7-featuring-new-technology-and-creator-collaborations ; https://appsforstrava.com/app/enduco
- MATS: https://www.mats.coach/world-class-coach ; https://www.mats.coach/features
- AI Endurance: https://aiendurance.com/en/product ; https://aiendurance.com/en/ai-cycling-coach ; https://aiendurance.com/en/faq
- Athletica: https://www.athletica.ai/ ; https://athletica.ai/frequently-asked-questions ; https://athletica.ai/athletes-fitness-coaching ; https://athletica.ai/blog/meet-your-new-24-7-training-partner-athletica-ai-coach
- Humango: https://humango.ai/how-it-works/athletes ; https://humango.ai/app ; https://humango.ai/faqs
- Transition comparison: https://www.transition.fun/tr/blog/transition-vs-tridot-athletica-humango-ai-endurance-trainingpeaks ; https://www.thenextrace.app/blog/ai-triathlon-coach-apps-compared
- Nua comparison: https://nua.coach/en/learn/mejores-apps-coach-ia-ciclismo
- Cycling Weekly on AI coaching platforms: https://www.cyclingweekly.com/news/gadget-knows-best-how-are-ai-coaching-platforms-changing-how-we-train
- Cycling Coach AI comparison (Spoked discontinued, other apps): https://cyclingcoachai.com/best-cycling-training-apps
- Spoked (historical): https://www.spoked.ai/how-it-works
