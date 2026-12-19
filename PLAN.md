# Intervallwerk — AI Endurance Coach for Intervals.icu · Product & Build Plan

**Product name:** Intervallwerk (*Intervall* + *Werk* — reads as "interval work" in English) · tagline *Your intervals, in gear.* (`Dein Training. In Gang gebracht.`) · independent project, not affiliated with, sponsored or endorsed by Intervals.icu  
**Status:** Revised plan (v3) · 19 December 2026  
**Locked constraints:** self-hosted, MIT licence, free to use, Intervals.icu via personal API key, bring-your-own AI key/provider (including OpenCode Go via the optional companion `go-proxy` using the `x-opencode-session` injection pattern already used in `zettelrobbe-go`), **max 16-week training-plan horizon**, **all sports with cycling as the flagship**, **manual approval for every Intervals.icu write**, **WeatherAdjustments included in the MVP**.  
**Market research:** see the companion [`MARKET_RESEARCH.md`](MARKET_RESEARCH.md) for the competitor scan, full feature-gap register and sources.

---

## 1. Executive summary

Build a **single-athlete, self-hosted web app** that turns Intervals.icu into an adaptive coaching loop:

> **Sync data → assess recovery → plan the next weeks → get approval → write structured workouts back to Intervals.icu → review what happened.**

The product should feel like a simpler, transparent, self-hosted mix of IntervalCoach, Enduco, MATS and the strongest ideas from the wider market:

- **From IntervalCoach:** recovery-aware daily adaptation, weekly planning, explainable decisions, post-workout review, coach chat, on-demand sessions and race-day guidance.
- **From Enduco:** goals/races across a season, availability constraints, illness/injury handling, visible multi-week structure.
- **From MATS:** availability profiles, readiness, calendar-centric workflow and a recognizable coaching philosophy.
- **From the wider market (see `MARKET_RESEARCH.md`):** fixed group/commute sessions, time-crunched workout variants, structured post-workout feedback, threshold-change awareness, variety/progression memory, pre-session cues, performance goals, indoor/outdoor variants and **WeatherAdjustments**.

**The core design principle:** a deterministic training engine owns load math, recovery scoring and safety limits. The LLM interprets, selects, writes coaching text and converses — it does **not** calculate training load, diagnose illness or write directly to Intervals.icu. This keeps the coach cheap, explainable and safe enough to trust with a real training plan.

**Locked MVP decisions**

| Area | Decision |
|---|---|
| Users | One athlete per install (you); no SaaS/multi-tenant in v1 |
| Sports | **All sports**, with **cycling as the flagship**: deepest templates, power/zone use and indoor/outdoor variants. Structured templates cover cycling, running, swimming, rowing, strength and generic endurance/cross-training; every Intervals.icu activity type can be scheduled, logged and load-managed |
| Plan horizon | **Hard maximum 16 weeks.** Generate a plan for any window of 1–16 weeks; default rolling view is 2 weeks detailed with a 16-week block overview. If the A event is more than 16 weeks away, plan the next 16-week cycle and roll the window forward |
| Write-back | **Manual approval only** — nothing is published to Intervals.icu without an explicit athlete action; no auto-publish mode |
| WeatherAdjustments | **MVP** — Intervals.icu forecast + manual override; deterministic sport-aware adjustments (advisory, longer warm-up, intensity cap, cooler/drier time slot, indoor variant, shorten, swap, rest); proposals only, manual publish |
| AI | Provider-agnostic; OpenCode Go via the optional companion `go-proxy` (separate sibling project, not bundled in this repo); also OpenCode Console, generic OpenAI-compatible APIs and local Ollama |
| Stack | Next.js + TypeScript, SQLite + Drizzle, separate worker process, Docker Compose |
| Licence | **MIT** |
| Cost | App is free; Intervals.icu free tier is sufficient; AI cost depends on chosen provider (€0 with a local model or existing OpenCode Go allowance) |
| Effort | ~25–39 focused build days, typically ~30–35 (about 6–8 weeks part-time; comfortably inside 16 calendar weeks) |

---

## 2. Product definition

### 2.1 Target user and problem

You are an intermediate endurance athlete who already records training in Intervals.icu, understands the basics (FTP, zones, CTL/ATL/TSB) and wants a coach that:

1. Remembers the goal and the calendar, not just today.
2. Reacts when recovery is poor, a session is missed or life gets in the way.
3. Produces real structured workouts that land on the Intervals.icu calendar and sync to Zwift/Garmin/Wahoo.
4. Explains *why* a session is planned or changed.
5. Does not require another subscription or hand over health data to a closed SaaS.

### 2.2 What "good" looks like

- **Recovery-first, not recovery-themed:** readiness actually changes today's session, and sometimes the week.
- **Goal-aware:** every week is connected to a phase and an event date.
- **Multi-week from day one:** not a random daily workout generator.
- **Two-way with Intervals.icu:** reads activities, wellness, zones, events; writes planned workouts to the calendar.
- **Inspectable:** every plan/adaptation has a reason, the data used and an audit entry.
- **Athlete in control:** approve changes, override readiness, lock workouts, pause the plan.
- **Cheap and portable:** works with a small/cheap model or local model; can switch providers without losing data.

### 2.3 Feature teardown → v1 decision

| Feature | Seen in | v1 decision |
|---|---|---|
| Weekly plan + daily adaptive workouts | IntervalCoach, Enduco, TrainerRoad, AI Endurance | **MVP** |
| Readiness from HRV/RHR/sleep/load + subjective feel | All coaches | **MVP** (confidence + manual check-in fallback) |
| Structured workouts written to Intervals.icu | IntervalCoach, LeCoach, Enduco | **MVP**, manual publish only |
| Periodization around A/B/C events and performance goals | Enduco, MATS, AI Endurance, Humango, Xert | **MVP** |
| Availability by weekday, rest day, preferences | Enduco, MATS, JOIN | **MVP** |
| **Fixed sessions:** group rides, commutes, club swims, hard/easy weekday anchors | AI Endurance, TrainerRoad, MATS, Xert | **MVP** |
| Missed session / illness / travel handling | Enduco, MATS, AI Endurance | **MVP** (simple pause + return-to-train rules) |
| Chat coach that can change the plan | All major coaches | **MVP**, proposals only; approval required |
| Post-workout comparison + **structured feedback survey** | IntervalCoach; TrainerRoad, JOIN, Athletica for feedback | **MVP** (RPE, completion, feel, pain flag, note) |
| Explainability / decision log | IntervalCoach ("Agent Log"), LeCoach guardrails | **MVP** — a differentiator for trust |
| **Time-crunched variants** (`Fit my time`) and indoor/outdoor variants | Athletica Workout Wizard, TrainerRoad Alternates, Enduco, JOIN | **MVP** variants; on-demand "TrainNow" **v1.1** |
| **16-week plan horizon** | Rare: many use 1–2 week optimisation cycles or tier-capped horizons | **MVP** — hard max 16 weeks, visible and generatable |
| **All sports with cycling depth** | IntervalCoach, Athletica, Enduco, MATS cover many; most others are single-sport | **MVP** — cycling flagship, all other sports schedulable/load-managed |
| **Threshold/zone-change awareness** | TrainerRoad AI FTP Detection, AI Endurance, JOIN eFTP, Xert, Vekta | **MVP** detect ICU settings changes + staleness warning; **v1.1** accept-eFTP proposals |
| **Stimulus variety + progression memory** | TrainerRoad Athlete Levels, Xert strain, AI Endurance cycles | **MVP** basic stimulus ledger + variety guard; **v1.1** per-zone levels |
| **Pre-session execution brief + short "why"** | Athletica pre-workout guidance and U, IntervalCoach notes | **MVP** |
| Race pace/fuelling plans, GPX race recon, course climbs | IntervalCoach, AI Endurance, Humango, TriDot | Race-day pacing/fuel **v1.1**; GPX race recon **Later** |
| Dual readiness (cardio vs musculoskeletal) | AI Endurance, JOIN, TrainerRoad fatigue flags | **v1.1** |
| **WeatherAdjustments** — deterministic, sport-aware changes from forecast (heat, cold, wind, rain, storms) plus manual override | TriDot heat/humidity/altitude; Nua weather; manual flags in many apps | **MVP** — Intervals.icu forecast + full rule engine/proposals (see §4.7) |
| Calendar busy blocks, plan-health dashboard, MCP connector, notifications | MATS, LeCoach, Montis/Section 11/icuSync, IntervalCoach/Coach Watts | **v1.1** |
| ML digital twin / durability / illness-risk scores | AI Endurance, Xert, MATS | **Later / not planned** (no unvalidated risk scores) |
| Smart-trainer player, nutrition logging, meal plans, route generation, 3D/video exercise demos, clubs/leaderboards, coach marketplace, payments | TrainerRoad, JOIN, LeCoach, MATS, Nua, Coach Watts, Enduco, IntervalCoach | **Out of scope** |

Do not copy competitor training content, names or proprietary plans. Build an original workout catalog and encode publicly known endurance-training principles.

### 2.4 Scope

**MVP (must have)**

- Single-admin setup, encrypted secret storage, Docker Compose deployment, MIT licence.
- Intervals.icu connection test, initial + incremental sync of athlete, sport settings, activities, wellness and calendar.
- Goals: A/B/C events, performance goals (e.g. FTP, 5K/10K/half time, distance) and consistency/health focus; availability by weekday; constraints; fixed sessions (weekly or one-off).
- **16-week planner:** hard cap at 16 weeks; user chooses detailed horizon 1–16 weeks (default rolling 2 weeks) plus a 16-week block/phase overview; rolling window when the A event is further than 16 weeks away.
- **All-sport model:** cycling flagship; structured templates for cycling, running, swimming, rowing, strength and generic endurance/cross-training; any other Intervals.icu activity type can be scheduled and load-managed. Indoor/outdoor variants and time-crunched variants for every template.
- Structured workout rendering, validation, preview and **explicit manual publish** to Intervals.icu; unpublish/delete only app-owned drafts.
- Daily readiness score and deterministic adaptation proposal; weekly roll-forward job.
- **WeatherAdjustments:** read forecast locations/forecast from Intervals.icu (plus manual weather override); deterministic heat/cold/wind/rain/storm rules per sport; weather-adjusted proposals using existing variants (indoor, shorter, easier, cooler slot, swap day); forecast shown on Today/Plan; no forecast needed for core planning.
- Post-workout comparison + 15-second feedback survey; stimulus history and variety guard; pre-session briefs.
- Zone/threshold change awareness from Intervals.icu settings and eFTP signals.
- Coach chat with read-only context tools + plan-change proposals + approval.
- Audit log, data export, disconnect/delete-data controls.

**Should have (v1.1)**

- On-demand "What can I do today?" session generator (`TrainNow`).
- Dual readiness (systemic/cardio vs musculoskeletal), built on soreness/pain feedback.
- Race-day pacing + fuelling card.
- Plan-health dashboard (ramp, missed key sessions, readiness streaks, race-day TSB, adherence, goal feasibility).
- Read-only ICS calendar busy-block import.
- Automatic threshold/zone proposals from eFTP/best efforts (never applied silently; ICU remains source of truth).
- Per-zone/sport progression levels; advanced holiday/training-camp blocks.
- Notifications via ntfy/email; PWA install.
- Read-only MCP endpoint / personal API token for your own AI assistant, with proposal-only changes.
- Strength progression library, coach philosophy presets, optional menstrual-cycle-aware modifiers.
- Multi-athlete household via per-user login; OAuth + Postgres only if distributed as a multi-user app.

**Later / out of scope**

- Public hosted service, billing, native iOS/Android apps, social/community features.
- Auto-publish of any kind — **manual approval is a permanent product rule**, not a v1 limitation.
- ML digital twin, ML threshold inference, injury/illness risk scores, race recon from GPX (unless promoted later).
- Smart-trainer control/player, nutrition logging or meal plans (race fuel guidance only), weather-routed rides, video/3D exercise demos, workout marketplace, copying competitor libraries.
- Deep analytics dashboards: keep the minimum needed for decisions and link to Intervals.icu for the rest.

### 2.5 Market scan: the features worth adding

A full scan of 20+ products (Intervals.icu-native apps, open-source coaches, established platforms, AI multisport apps and connectors) is in [`MARKET_RESEARCH.md`](MARKET_RESEARCH.md). Nine gaps were folded into the MVP:

1. **Post-workout feedback loop** — a 15-second survey (completion, RPE, feel, pain/niggle, note) that affects the next sessions, not just a report.
2. **Fixed sessions** — group rides, commutes, club swims and hard/easy weekday anchors are locked and planned around.
3. **Time-crunched variants** — every template scales to the time actually available; "Fit my time" on the Today screen.
4. **Performance goals beyond events** — FTP/W/kg, 5K/10K/half time, distance challenges, consistency.
5. **Threshold/zone-change awareness** — future relative targets inherit ICU changes; stale zones trigger a review/test suggestion.
6. **Stimulus variety + progression memory** — avoid repeating the same session type; track recent zone distribution and progress duration before intensity.
7. **Pre-session briefs** — purpose, three execution cues, success criterion, optional 30-second "why".
8. **Indoor/outdoor variants** — the same stimulus rendered for trainer/Zwift or for outdoor roads.
9. **WeatherAdjustments** — forecast-driven, sport-aware adjustments for heat, cold, wind, rain and storms; advisory or concrete alternative session; manual override when forecast is unavailable.

**Top v1.1 ideas from the scan:** dual readiness (cardio vs musculoskeletal), race-day pacing/fuelling card, plan-health dashboard, on-demand workout, ICS calendar busy blocks, and a read-only MCP endpoint for your own AI assistant. **Deliberately rejected:** auto-publish, ML/black-box predictions, nutrition logging, weather-routed rides/navigation, smart-trainer player, video libraries and social features — see the research register for reasoning.

---

## 3. Core user journeys

### 3.1 First run

1. Open app → create admin password (or use setup token).
2. Paste Intervals.icu API key → **Test connection** shows athlete name, sports, FTP/zones, latest activities and wellness available.
3. Choose AI provider → enter key/base URL/model → **Test AI**.
4. Pick sports: **cycling** is the default/flagship; add any other sports you train (running, swimming, rowing, strength, hiking, etc.). Intervals.icu sport settings and zones are imported automatically.
5. Set goals: A/B/C events, performance goals (FTP, 5K/10K time, distance), or general fitness; add availability by weekday, rest day, long-session day, constraints ("no intervals Monday", "max 90 min weekdays", indoor/outdoor) and **fixed sessions** (Saturday group ride, Tuesday commute, swim squad).
6. Weather setup: select a forecast location from Intervals.icu (or rely on manual overrides), set typical training time per weekday, indoor-access defaults and weather sensitivity.
7. Choose plan horizon: **1–16 weeks** of detailed scheduling (default rolling 2 weeks) plus a 16-week phase overview; if the A event is more than 16 weeks away the window stops at 16 weeks and rolls forward.
8. Generate plan → see block overview and the selected detailed weeks as drafts → review/adjust → **Approve & publish to Intervals.icu** (always manual).

### 3.2 Weekly loop

- **Plan day (default Sunday evening):** worker drafts the next week and tops up the rolling horizon up to the athlete's setting (maximum 16 weeks); athlete reviews volume and key sessions → approves/publishes.
- **Daily / weather refresh:** sync wellness, activities and forecast → compute readiness and weather adjustments → Today shows "keep / ease / indoor / cooler slot / swap / rest" recommendation(s) with reasons. One click approves a proposal; only then is it synced to Intervals.icu.
- **After each activity:** sync detects completion → 15-second feedback survey (completion, RPE, feel, pain/niggle, note) → compare with planned session and actual weather → short review and implication for next sessions.
- **Anytime:** chat ("move Thursday's intervals to Friday, I'm travelling") → AI returns a concrete change set → athlete approves → synced.
- **Fixed sessions are sacred:** group rides, commutes and club sessions stay on the calendar; the planner counts them toward load and schedules the rest of the week around them.

### 3.3 Illness or disruption

- Athlete taps **Sick**, **Injured**, **Travel** or **Missed**.
- Plan pauses/removes affected sessions; after "sick" ends, app proposes a return-to-train sequence: easy Z1 → Z2 → reintroduce intensity only after easy sessions are tolerated (conservative default, not medical advice).
- Missed sessions are never blindly "made up"; remaining load is redistributed only within guardrails. A missed key session can hold progression instead of forcing a make-up.

### 3.4 Real-life variants

- **Short on time:** Today offers "Fit my time" variants (e.g., 30/45/60/90 min) that preserve the day's stimulus, or "swap to recovery" if readiness is low.
- **Unplanned free day:** "Train me now" is a v1.1 on-demand extension; in v1 the athlete can pull any catalog template into Today as a draft.
- **Threshold changed in Intervals.icu:** cached sport settings diff triggers re-rendering of future drafts with relative targets; athlete is notified. If eFTP suggests stale zones, app proposes a review/test (never changes ICU settings silently).

### 3.5 Weather-adjusted day

- **Example:** Thursday's published session is "Threshold 4×8 outdoor at 18:00". The refreshed forecast for the selected location shows 33 °C feels-like at 18:00, 26 °C at 07:00, and the athlete has indoor access. The weather rule engine proposes **"Do indoor variant"** with the reason "feels-like 33 °C — heat level 2; indoor keeps the threshold stimulus without heat load", plus optional **"Move to 07:00"**.
- Athlete picks a proposal → clicks **Approve & publish** → the app updates the app-owned Intervals.icu event via a diff card. Declining leaves the calendar untouched.
- If the forecast improves before the session, the advisory clears automatically in the app; a published change is not reverted without another manual approval.
- **No forecast configured:** Today shows "Add a forecast location in Intervals.icu — or set weather manually" and offers one-tap manual tags (hot / cold / windy / rain / storm / indoor). Manual tags feed the same deterministic rule engine.
- **Fixed session (e.g., Saturday group ride):** never moved or deleted; the app shows a weather advisory and may adjust other sessions around it (e.g., swap Sunday's intervals to a shorter indoor set), subject to approval.

---

## 4. How the coach decides

### 4.1 Division of responsibility

| Deterministic engine (code) | LLM (constrained) |
|---|---|
| CTL/ATL/TSB projections, weekly load and duration budgets | Interpret goals and preferences into structured input |
| Readiness score, baselines, confidence, red flags | Explain readiness drivers in plain language |
| Periodization phases, taper, recovery weeks, 16-week cap | Choose session types/order from an approved catalog within constraints |
| Hard limits: ramp rate, hard-day spacing, availability, fixed-session locks, sport priority, time variants, variety guard | Fill session intent, title, execution cues, parameter tweaks |
| Stimulus ledger, progression rules, threshold/zone-change detection | Chat responses, plan rationale, feedback summaries |
| **WeatherAdjustments:** forecast parsing, threshold rules, most-restrictive combination, allowed actions/variants | Explain weather rule outcome and adjustment in plain language; write cues for the chosen variant |
| Workout parsing, duration/load calculation, validation | Call read tools and **propose** changes (never write directly) |
| Calendar state machine and manual-approval writes to Intervals.icu | Turn athlete feedback into structured flags (not load math) |

If the LLM fails, times out or returns invalid output, the engine falls back to a rule-based template plan. The app remains usable offline from AI.

### 4.2 Data read from Intervals.icu

| Domain | Fields used | Endpoint |
|---|---|---|
| Athlete + sport settings | timezone, weight, date of birth (if present), FTP, indoor FTP, LTHR, max HR, threshold pace, power/HR/pace zones, activity types | `GET /athlete/0` (whitelist fields), `GET /athlete/0/sport-settings` |
| Wellness / recovery | `id`, `hrv`, `hrvSDNN`, `restingHR`, `sleepSecs`, `sleepScore`, `sleepQuality`, `avgSleepingHR`, `soreness`, `fatigue`, `stress`, `mood`, `motivation`, `injury`, `readiness`, `comments`, `weight`, `ctl`, `atl`, `rampRate`, `sportInfo` | `GET /athlete/0/wellness?oldest=…&newest=…` |
| Activities | `id`, `type`, `start_date_local`, `moving_time`, `distance`, `icu_training_load`, `icu_intensity`, `icu_average_watts`, `icu_weighted_avg_watts`, `average_heartrate`, `average_speed`, `threshold_pace`, `icu_zone_times`, `icu_hr_zone_times`, `icu_rpe`, `feel`, `paired_event_id`, `source`, interval data when needed | `GET /athlete/0/activities?oldest=…&newest=…`, `GET /activity/{id}?intervals=true` |
| Calendar / goals | all events in range, especially `RACE_A`, `RACE_B`, `RACE_C`, `HOLIDAY`, `SICK`, `INJURED`, notes and planned workouts owned by the app | `GET /athlete/0/events?oldest=…&newest=…` |
| Weather | configured forecast locations; forecast daily + 3-hourly temperature, feels-like/apparent temperature, humidity, wind/gusts, precipitation, snow, conditions; post-workout actual weather summary | `GET /athlete/0/weather-config`, `GET /athlete/0/weather-forecast`, `GET /activity/{id}/weather-summary` |
| Performance context (optional, later) | Power/pace curves for strengths/weaknesses | `GET /athlete/0/power-curves.json`, `/pace-curves.json` |

**Important:** the athlete object can contain `icu_api_key` and private fields. Whitelist and persist only needed fields; never log raw response bodies. **Weather caveat:** the published OpenAPI schema for `WeatherDTO`/`Forecast` is incomplete (it lists only location metadata); the live forecast response is reported to include nested `daily` and 3-hourly data. Capture the actual shape in Phase 0 and parse defensively.

### 4.3 Readiness score (deterministic, explainable)

A transparent heuristic, not a validated medical model. Every driver is shown to the athlete.

1. Build personal baselines from history: 28-day rolling median and MAD (or IQR) for HRV, resting HR, sleep duration/score; minimum 7 valid readings; wider 60-day context for load.
2. Compare today's values as robust z-scores, clip at ±2.5. HRV is compared only within the same metric/source (`hrv` rMSSD vs `hrvSDNN` are not interchangeable).
3. Starting weights (tunable constants, not LLM output):

| Signal group | Starting weight | Notes |
|---|---:|---|
| HRV vs baseline | 25% | Requires consistent metric; skip group if absent |
| Resting HR vs baseline | 15% | Higher than baseline is negative |
| Sleep duration + sleep score | 25% | Uses available sleep fields |
| Subjective: soreness/fatigue/stress/mood/motivation + own check-in | 20% | Verify field scale direction in Phase 0 — some Intervals scales are inverted |
| Load context: TSB, ramp rate vs plan, recent monotony | 15% | Penalizes deep fatigue or excessive ramp |

4. Missing groups are removed and remaining weights renormalized — missing data never counts as "bad recovery".
5. Confidence: **high** with ≥4 groups, **medium** with 3, **low** with 2; below 2 groups show "Check in" instead of a numerical score. A quick in-app check-in (sleep, energy, soreness, stress, illness) fills the gap. v1 stores check-ins locally and does not write them back to Intervals.icu.
6. Output: score 0–100, status, top 2–3 positive/negative drivers, confidence, and a deterministic action ceiling.

| Status | Score | Allowed action on today's session |
|---|---|---|
| Green | 70–100 | Proceed as planned |
| Amber | 45–69 | Reduce intensity, shorten 15–30%, swap to Z2, or rest; **never increase load** |
| Red | 0–44, or explicit illness/injury | Rest or 20–40 min Z1; no intervals; flag the week for review |

Active illness/injury overrides every score. A pain/niggle flag from post-workout feedback blocks intensity for that sport until the athlete marks it resolved (override allowed and logged). The athlete can always override the status; every override is logged and shown in the audit trail. **v1.1:** split readiness into a systemic/cardio score and a musculoskeletal score (soreness, pain flags, recent impact load); a red musculoskeletal flag blocks intensity regardless of HRV.

### 4.4 Planning model, 16-week cap and guardrails

**Horizon rules (hard maximum = 16 weeks)**

- Planning window: `planStart` = today or next Monday; `maxPlanEnd = planStart + 16 weeks - 1 day`. No workout, phase target or calendar event is generated beyond 16 weeks.
- **A event within 16 weeks:** plan runs up to race week, including taper and race week.
- **A event more than 16 weeks away (or no event):** plan the next 16-week cycle only (bounded also by chosen horizon). The A event is shown as a countdown/target outside the window; once it enters the 16-week window, weekly roll-forward switches to race-specific phases and taper.
- **Detailed horizon `H` is selectable from 1 to 16 weeks.** Default is rolling 2 weeks of concrete workouts plus a 16-week block/phase overview. Athletes can generate all 16 weeks in detail; weekly roll-forward tops up to `H`.
- Generating 16 detailed weeks runs the deterministic macro/load planner first, then batches AI session selection per week with template fallback and validation; athlete reviews by week and publishes manually.
- **Locked weeks/workouts** are never altered by roll-forward, readiness adaptation or chat proposals unless the athlete explicitly unlocks/edits them. Reducing `H` archives drafts beyond the new horizon; already-published app-owned events stay until the athlete unpublishes them.

**Macro → block → week → day**

1. **Macro (window ≤16 weeks):** phases — Base → Build → Peak → Taper, with recovery weeks every 4th week (3:1 loading) by default. No A event → a 12–16 week Maintain/Develop plan with 3:1 blocks. B and C events adjust the weeks around them.
2. **Load trajectory:** target CTL path from current CTL and chosen ramp; simulate Intervals.icu's EWMA dynamics to derive daily/weekly load budgets, then calibrate against actual `icu_ctl` and created event loads during Phase 0. Rule of thumb only: steady-state weekly load ≈ `CTL × 7`.
3. **Block (3–4 weeks):** weekly intent, key session types and target hours/load. Recovery week drops load to ~60–75%.
4. **Week:** place fixed sessions and busy days first, then key sessions, then supporting volume. The engine checks hard-day spacing, sport priority and load budget; the LLM chooses session templates, variants and parameters within the allowed set.
5. **Day:** readiness ceiling + status + feedback/pain flags select the permitted adaptation.

**Starting guardrails for an intermediate athlete** (all configurable within safe bounds):

- Ramp rate: default **+3 to +5 CTL/week**, hard cap +7; recovery weeks flat or negative.
- Hard sessions: **max 2 per week** by default (up to 3 if athlete opts in); no two hard days back-to-back; ≥48 h between key intensity **across all sports**.
- At least **1 full rest day** per week (default), respecting the chosen rest day.
- Weekly volume increase ≤10–15% versus last non-recovery week.
- Long session ≤110–120% of recent longest for that sport and always within declared availability.
- **Cycling is the default priority sport** for load allocation (e.g. 50–70% of weekly load for a cycling-focused athlete); other selected sports share the rest according to goals and preferences. Triathlon brick sessions count as one training block but both activities are scheduled.
- Taper: last 2 weeks before an A race reduce volume ~40–60% while keeping short intensity touches; B race ~1 week; goal race-day TSB roughly +5 to +15 (tunable).
- Never schedule on unavailable days or inside holiday blocks; max one session/day unless athlete enables doubles.
- **Fixed sessions count:** a hard group ride/club session consumes a hard-day slot even though the athlete placed it; the rest of the week adapts around it.
- No make-up doubling after missed sessions. If more than two key sessions slip, regenerate the week rather than cramming.
- **Variety guard:** the same primary stimulus/template is not repeated more than once in a week or twice in a rolling 3 weeks unless event-specific (e.g. race simulation); rotate variations and progress duration before intensity.
- Relative targets are written where Intervals.icu supports them (`% FTP`, `Z2`, `% Pace`, `Z2 HR`, pace per 100m) so updated zones flow into prescriptions; explicit values are re-rendered when cached sport settings change.

### 4.5 All-sport model and workout catalog (cycling flagship)

| Sport family | Intervals.icu `type` examples | Prescription style | Template depth |
|---|---|---|---|
| **Cycling — flagship** | `Ride`, `VirtualRide`, `GravelRide`, `MountainBikeRide`, `EMountainBikeRide`, `TrackRide`, `EBikeRide`, `Cyclocross`, `Handcycle`… | Power first (`% FTP`, indoor FTP, zones, cadence, ramps), HR/RPE fallback; native ICU workout text | **Deepest:** recovery, endurance, long ride, tempo, sweet spot, threshold, VO2max, anaerobic/sprints, low-cadence torque, hill simulation, race simulation, FTP test; Zwift/trainer-friendly **indoor** and road-friendly **outdoor** variants |
| **Running** | `Run`, `TrailRun`, `VirtualRun` | Pace (`% Pace` or absolute) and/or HR/RPE; time- or distance-based | Easy, long, tempo, threshold, VO2, strides, hill reps, fartlek, progression run, race simulation; trail/hill guidance |
| **Swimming** | `Swim`, `OpenWaterSwim` | Distance/time + pace per 100 m/100 yd or CSS percentage, HR/RPE; technique notes | Technique/drills, CSS/threshold sets, VO2 sets, open-water simulation, long swim |
| **Rowing** | `Rowing`, `VirtualRow` | Power (`% FTP` where set) or pace/500 m, HR/RPE | Steady, threshold, intervals, technique |
| **Strength** | `WeightTraining` | Sets/reps/RPE as readable text; scheduled duration; load counted only when logged or estimated | Cycling-relevant lower-body, core and durability templates (text cues, no video library); optional Hevy import later |
| **Generic endurance / cross-training** | `Hike`, `Walk`, `AlpineSki`, `NordicSki`, `RollerSki`, `Kayaking`, `StandUpPaddling`, `Elliptical`, `StairStepper`… | Duration + HR/RPE/zone text | Generic low, moderate, hard and long-duration sessions; load comes from ICU activity |
| **Other / mixed** | Team/racquet sports, `Yoga`, `Other`… | Scheduled as fixed/cross-training; counted from ICU activities | No structured target templates; load and recovery context only |

**Rules**

- Every Intervals.icu activity type can be selected, scheduled, displayed on the calendar and included in load/recovery context.
- Structured target templates exist for the six families above in the MVP. Cycling gets extra templates, cycling-specific cues, FTP/W/kg goals, indoor/outdoor variants and the default Today view.
- Onboarding pre-selects cycling and shows the other sports as optional; an athlete who only cycles never sees irrelevant sport UI.
- If an event type does not parse as a structured workout (expected for strength/cross-training), it is still created as a `WORKOUT` event with readable description + duration; verify parser behavior per sport in Phase 0. Never fake a power target for a sport that has none.

### 4.6 Workout generation, variants and validation

- **Catalog:** every template defines a structured step model, default targets, suitable phases, duration range, **time variants** (e.g. 30/45/60/90/120 min versions preserving the stimulus), primary stimulus tag and indoor/outdoor hints.
- **LLM job:** given week constraints and candidate templates, return JSON session drafts: template ID, variant, duration, repeat count, target ranges, title, purpose, three execution cues, success criterion and a one-line "why". Validated with Zod + domain validator.
- **Deterministic renderer:** turns the validated step model into native Intervals.icu workout text. Cycling example:

```text
Warmup
- 12m ramp 50-70%
- 3m 70%

Main Set 4x
- 8m 88-94% 85-95rpm
- 4m 55%

Cooldown
- 10m ramp 65-50%
```

Running example (pace-relative):

```text
Warmup
- 15m Z2 Pace

Strides 4x
- 20s 108% Pace
- 40s Z1 Pace

Main Set 4x
- 6m 95-100% Pace
- 2m Z1 Pace

Cooldown
- 10m Z1 Pace
```

- **Strength/cross-training:** readable description (exercise, sets × reps, RPE, rest, cues), scheduled `moving_time`, no invented structured syntax. If ICU's parser accepts only certain step lines for those types, keep the event as a `NOTE`-style planned session or plain description — decide in Phase 0; always appear on the athlete's calendar.
- **Validator checks:** parseable syntax, positive durations, targets within template/phase bounds, total time within slot/availability, expected load within ±10% of slot budget, hard-day counts across sports, injury/pain exclusions. Local validator uses a conservative estimate; Intervals.icu computes the real load.
- **Preview before publish:** purpose, execution cues, success criterion, rendered steps, expected duration/load, indoor/outdoor and available time variants. "Fit my time" chooses the closest variant.
- **Variety:** selection excludes recently overused templates/stimuli via the stimulus ledger unless the phase calls for a specific repeat; if validation fails twice, the template default is used. The athlete never sees an invalid workout on the Intervals.icu calendar.

### 4.7 WeatherAdjustments (MVP)

**Purpose and boundaries**

- Adjust **outdoor** sessions for forecast conditions so the athlete keeps the intended stimulus safely — or moves it to a better window, place or format.
- Weather can only **keep, ease, relocate, shorten or downgrade** a session. It never adds training load, raises intensity or upgrades a session because conditions are pleasant; the only time addition is an easy warm-up extension for heat/cold safety.
- **Most restrictive wins:** readiness ceiling is applied first, then weather. A Red readiness day stays rest/easy regardless of a beautiful forecast; a heat/wind rule can tighten an Amber/Green day further.
- Works only inside the **usable forecast window** returned by Intervals.icu (exact horizon/keys confirmed in Phase 0; likely a few days of 3-hourly plus daily data). Later weeks are planned normally and evaluated as they enter forecast range.
- Forecast comes from the athlete's enabled **Intervals.icu forecast location** (OpenWeather provider): `GET /athlete/0/weather-config` lists locations, `GET /athlete/0/weather-forecast` returns forecast data. One location is the default; with multiple locations the athlete picks the training location in Settings or per session.
- Weather never writes to Intervals.icu. Drafts are tagged locally; changes to published app-owned sessions are **proposals requiring manual approval**. Fixed sessions only receive an advisory.

**Inputs**

- **Forecast slice:** the 3-hourly forecast point closest to the session start time (explicit time if set, otherwise the weekday's configured training time, default 08:00). If only daily data is usable, evaluate the conservative worst case (max feels-like, max gust, total precipitation) and label lower precision.
- **Fields:** air temperature, feels-like/apparent temperature, humidity, wind speed, wind gusts, rain amount/probability, snow, condition/description. Use metric internally; display athlete units. Intervals.icu does not provide air-quality data — a manual "poor air" tag is supported, no automatic AQI rule.
- **Session:** sport, indoor/outdoor, primary stimulus, duration, fixed vs app-owned, locked; **athlete options:** indoor access, alternative time slots that day, openness to swapping days, weather sensitivity.
- If feels-like is missing, estimate heat load conservatively from temperature + humidity, or fall back to air-temperature thresholds and mark confidence lower.

**Starting threshold rules** (tunable; sensitivity setting Low/Standard/High shifts heat thresholds by roughly ±2–3 °C and cold thresholds by ±2 °C; hard storm/ice rules are not relaxed by sensitivity)

| Hazard | Starting trigger (outdoor) | Level 1 — advisory / soft change | Level 2 — relocate or downgrade |
|---|---|---|---|
| **Heat** | Feels-like ≥28 °C (or air temp ≥30 °C) | Keep if athlete wants; extend warm-up 5–10 min; cap work intensity **3–5%** (power targets scaled down, or pace targets become HR/RPE caps); hydration/cooling note; prefer shade/early hours | Feels-like ≥32 °C or air ≥35 °C (or hot + high humidity): move key session **indoors** or to the coolest available slot at least ~3 °C cooler; if neither exists, downgrade intervals to Z2/endurance and shorten by 20–30%; no VO2/sprint outdoors. Feels-like ≥36 °C: no outdoor quality — indoor ≤45 min easy or rest |
| **Cold** | Feels-like ≤5 °C | Extend warm-up ~10 min; layers/keep moving; no long static stops | Feels-like ≤0 °C, or wet + ≤5 °C: move VO2/sprint/threshold **indoors** or downgrade outdoor session to Z2/tempo with no max efforts; ice risk → indoor/rest |
| **Wind** | Sustained ≥30 km/h or gusts ≥45 km/h | Cycling: choose sheltered route, no exposed/ridge/track efforts; running: effort-based, not pace; no sprint/attack focus | Cycling: key intervals indoors or downgrade to easy Z1–Z2; running/rowing/open-water: indoor variant or cancel outdoor quality; combine with storm rule below |
| **Rain / storm** | Rain ≥5 mm in the session window, thunderstorm/lightning in forecast, or athlete manual "storm" tag | Light rain (<5 mm): easy endurance may continue with wet-weather notes; no weather-based upgrade | Moderate/heavy rain: key session **indoors** or to a dry slot; **lightning/thunderstorm = never outdoors** — indoor or rest, no exceptions via sensitivity; athlete override requires explicit confirmation and is logged |
| **Snow / ice** | Snow accumulation or ice risk | — | No outdoor quality session; indoor trainer/rower/cross-training or rest |

**Combination:** evaluate every applicable rule and take the **most restrictive** action. Weather can never cancel a readiness adjustment upward. Fixed sessions are never moved, edited or deleted; they show an advisory (e.g. "34 °C at 18:00 — consider swapping your other key session indoors").

**Allowed actions (ordered by how much they preserve the training plan)**

1. `advisory` — keep the session, add execution/cooling/hydration/layers/route notes.
2. `warmup_extend` — add 5–10 min easy warm-up (only added time; no extra load target).
3. `intensity_cap` — scale work targets down 3–5% or replace pace/power with HR/RPE caps; keep the structure.
4. `time_shift` — same day, move to a forecast slot that drops the hazard a level or more, within the athlete's allowed hours and without hard-day/availability conflicts.
5. `indoor_variant` — render the existing template as its indoor variant when indoor access exists and the template supports it (cycling trainer/Zwift, treadmill, indoor rower, pool, gym strength).
6. `duration_shorten` — reduce 20–30% while keeping warm-up, cooldown and at least a minimal effective main set.
7. `downgrade_endurance` — replace a key intensity session with a Z2/endurance equivalent; mark the skipped key stimulus for progression review (no make-up cramming).
8. `swap_day` — exchange with another app-owned session/day only if no fixed-session, hard-day spacing, availability or load-budget rule is broken and total load does not rise.
9. `rest` / recovery — when no safe alternative exists or the athlete has no indoor access.

**Selection preference:** for key sessions, prefer `indoor_variant` if indoor access exists, else `time_shift` to a safer slot, else `downgrade_endurance` or `duration_shorten`, else `rest`. For easy/recovery sessions, prefer `advisory` or `time_shift`; no need to relocate easy sessions for a minor shower.

**Sport-specific handling**

| Sport | Weather behavior |
|---|---|
| **Cycling** (flagship) | Indoor trainer/Zwift variant for heat, heavy rain, storms, ice, high wind or freezing cold; heat power caps; sheltered/low-wind notes outdoors; never downgrade a trainer session because of weather |
| **Running** | Heat: switch pace targets to HR/RPE cap, slow pace is expected; cold/wind: effort-based and layers; ice/lightning: treadmill/indoor or rest |
| **Swimming** | Pool sessions are unaffected; open-water: wind, poor visibility, cold water or lightning → pool/indoor or rest; lightning is an absolute no |
| **Rowing** | Outdoor rowing: high wind/rain/heat → indoor rower variant or downgrade; indoor sessions unaffected |
| **Strength / generic endurance** | Outdoor sessions follow heat/cold/rain/lightning rules; move to gym/indoor where possible; indoor sessions unaffected |
| **Fixed/group sessions** | Advisory only; never changed automatically or by proposal without the athlete editing the fixed session themselves |
| **Other/mixed sports** | Weather context shown as advisory only; no structured adjustment unless the athlete converts it to a fixed/manual note |

**Proposal lifecycle and staleness**

- `weather:refresh` runs at morning readiness, every 3–6 hours, and on Today open when data is stale. It fetches config + forecast, slices the forecast per session and evaluates rules.
- **Drafts (not yet in Intervals.icu):** apply the weather variant locally, flag `weather_adjusted` + rule IDs; locked drafts are not touched. Local draft edits are visible before publishing; publishing always requires the normal manual approval.
- **Published app-owned sessions:** create one active `PlanChangeProposal` (source `weather`) per affected session with before/after diff and reason. Approve → update (or unpublish/publish if the variant changes) via existing manual write service. Reject → keep as is; the advisory stays visible for that day unless dismissed.
- **Dedupe/supersede:** new refresh replaces a pending weather proposal if the rule set changed; if the forecast no longer triggers a hazard, the pending proposal is withdrawn and the advisory clears. Already-published weather changes stay until the athlete approves a new revert proposal.
- **No forecast / no location / stale forecast / API error:** never block planning or invent weather. Show "Weather unavailable — add a forecast location in Intervals.icu or use a manual tag", keep sessions unchanged, and allow one-tap **manual overrides** per day/session: `hot`, `very hot`, `cold/freezing`, `windy`, `rain`, `storm/lightning`, `ice`, `poor air`, or `weather OK`. Overrides use the same rule engine, expire at end of local day, and are logged.
- **Approval:** every Intervals.icu write remains manual. Fixed, foreign or locked sessions cannot be changed by a weather proposal.

**Explanation and post-workout**

- The athlete sees the forecast values, hazard level, rule ID/threshold, proposed action, confidence and what changes in the workout. The LLM may phrase this, but cannot invent or bypass rules.
- After an outdoor activity, `GET /activity/{id}/weather-summary` provides actual conditions (temperature/feels-like, wind/gusts, rain, headwind/tailwind). Show actual vs forecast in the review; if RPE was unusually high in heat/wind, note it as context. Automatic sensitivity learning is v1.2+; the athlete can change sensitivity manually.
- These rules are conservative coaching heuristics, **not medical advice**. Heat illness/lightning/ice safety overrides convenience; the athlete can override with explicit confirmation, which is logged in the audit trail.

### 4.8 Post-workout feedback and learning loop

- When a new activity links to a planned workout, the engine compares duration, load, target compliance/zone distribution, any ICU `icu_rpe`/`feel`/comments, and **actual weather from `GET /activity/{id}/weather-summary`**, then shows a short review.
- If an outdoor session was weather-adjusted, the review shows whether the forecast matched actual conditions (e.g. "forecast 33 °C, actual average 31 °C") and whether the adjustment achieved the intended stimulus.
- Athlete is prompted for a **15-second survey**: completion (full / partial / missed), RPE 1–10, feel (good / ok / bad), pain or niggle (yes/no + area + note), optional comment. Skipping is allowed; ICU data is used as fallback.
- **Feedback effects (deterministic):**
  - pain/niggle flag → remove intensity for that sport and suggest easy/rest until athlete marks it resolved (override allowed and logged);
  - "very hard / failed / partial" → hold or reduce next progression, verify readiness; never punish with make-up volume;
  - "easy / completed well" with good readiness → allow normal or +1 progression step;
  - RPE much higher than prescribed for similar power/pace → flag fatigue/heat/stale zones for review.
- **Stimulus ledger:** derive actual zone/intensity distribution and completed stimulus from ICU activities plus planned drafts. Used by the variety guard and progression; v1.1 adds per-energy-system progression levels.
- The LLM summarizes feedback into structured flags and narrative only; it cannot override safety rules or diagnose injury. Feedback is stored locally in v1 (not written back to ICU).

### 4.9 Write-back rules (manual approval only)

- **Hard rule: no automatic publishing.** Plans, roll-forward drafts, readiness adaptations, weather adjustments, time-variant swaps and chat proposals never touch Intervals.icu until the athlete clicks **Approve & publish**. Drafts live only in the app. A batch "Approve selected / Approve all drafts" click is still an explicit manual action.
- App owns only events it created. Store returned Intervals.icu event IDs; also set a namespaced `external_id` (e.g. `intervallwerk:<uuid>`) for reconciliation.
- Read the calendar first. Events created by the athlete or other apps are **constraints** (races, holidays, fixed sessions, manually added workouts), never edited or deleted.
- Publish with `POST /athlete/0/events/bulk?upsert=true` containing `category: "WORKOUT"`, `start_date_local: "YYYY-MM-DDT00:00:00"`, `type`, `name`, `description`, `moving_time`, `target` (`POWER`/`HR`/`PACE`/`AUTO` or omit for strength/cross-training), `external_id`.
- After creation, fetch the returned event/`workout_doc` to confirm Intervals.icu parsed the steps as intended. Update with event ID; delete with `PUT /events/bulk-delete` only for app-owned IDs.
- If the athlete moves or edits an app workout directly in Intervals.icu, detect drift (`updated`/content mismatch) and treat the calendar version as intentional: don't overwrite without confirmation.
- Phase 0 must verify `external_id`/`upsert` behavior for API-key callers and parse/update/delete behavior for each sport family; do not rely on upsert alone.

---

## 5. AI layer and bring-your-own key

### 5.1 Provider options

| Provider | How it connects | Notes |
|---|---|---|
| **OpenCode Go** (default if user has a Go plan) | App → optional companion `go-proxy` (separate project, `../go-proxy`) → `https://opencode.ai/inference/go/openai/v1` | Reuses the `zettelrobbe-go` header-injection pattern: adds stable `x-opencode-session` + client `User-Agent`. Default model suggestion: `deepseek-v4.1-flash`. |
| **OpenCode Console / pay-as-you-go** | Direct to `https://opencode.ai/inference/openai/v1` with Console balance key | No session header required; avoids Go's coding-agent usage-policy ambiguity. |
| **Generic OpenAI-compatible** | Base URL + API key + model | OpenAI, OpenRouter, Groq, etc. |
| **Anthropic** | Native adapter (optional) | Only if easy via the chosen AI SDK; otherwise via an OpenAI-compatible gateway. |
| **Ollama / local** | `http://ollama:11434/v1` | Zero marginal cost, best privacy; use a tool-capable model and expect slower/less consistent structured output. |

### 5.2 OpenCode Go "session injection" via the companion go-proxy

OpenCode Go is reached through **go-proxy**, a separate companion project that lives outside this repository as a sibling folder/repository (`../go-proxy`, with its own git repo, README, Dockerfile, `docker-compose.yml` and tests). It is **not part of this repository and not bundled** in Intervallwerk's Docker Compose. It generalises the proven pattern from `zettelrobbe-go/go-proxy/server.js`.

```text
Browser → Intervallwerk app → companion go-proxy (../go-proxy, :8080) → opencode.ai/inference/go/openai/v1
                              adds x-opencode-session: ses_intervallwerk_<install>
                              sets User-Agent: go-proxy/1.0 (PROXY_USER_AGENT)
```

- Generic, dependency-free Node >= 22 header-injecting reverse proxy for OpenCode Go / OpenAI-compatible upstreams: forwards `/v1/...` to `UPSTREAM`, preserves the caller's `Authorization` header, sets `x-opencode-session` from `GO_SESSION_ID`, replaces `User-Agent` with `PROXY_USER_AGENT` (default `go-proxy/1.0`), exposes `/health`, enforces body-size/timeout limits, logs no bodies or headers and does not store keys.
- Defaults: `HOST=127.0.0.1` (bare Node), `PORT=8080`, `UPSTREAM=https://opencode.ai/inference/go/openai/v1`, `GO_SESSION_ID=ses_go_proxy_01`, `PROXY_USER_AGENT=go-proxy/1.0`; its Docker Compose publishes `127.0.0.1:8080:8080`.
- Start it separately: bare Node `cd ../go-proxy && npm start` (or `node server.js`); Docker `cd ../go-proxy && docker compose up -d --build`.
- Intervallwerk's own `docker-compose.yml` runs a single `app` service (container `intervallwerk`) on `${APP_PORT:-3000}:3000`, volume `intervallwerk-data` at `/data`, and passes `GO_PROXY_URL` (compose default `http://host.docker.internal:8080/v1`, with `extra_hosts: host.docker.internal:host-gateway`; this reaches the host-loopback proxy directly on Docker Desktop, while on Linux a shared Docker network with the proxy is the reliable path and `GO_PROXY_URL` can be overridden to `http://go-proxy:8080/v1`). No `go-proxy` service, container or network inside this repo, and no `depends_on` go-proxy. Locally the app defaults to `GO_PROXY_URL` or `http://localhost:8080/v1`.
- `GO_SESSION_ID` is a stable per-install value kept constant so routing/cache stays warm; it is not an API key. The key enters the proxy only via the app's `Authorization` header per request; it is never baked into an image or exposed to the browser.
- Prefer configuring provider/model/key in the UI (encrypted at rest) with optional env-var override. `docker-compose.yml` shows placeholders only.
- For OpenCode Console through the proxy, set the proxy's `UPSTREAM=https://opencode.ai/inference/openai/v1`.
- Environment variables owned by the companion project: `GO_SESSION_ID`, `UPSTREAM`, `PROXY_USER_AGENT`, `PORT`, `HOST`, `MAX_BODY_BYTES`, `UPSTREAM_TIMEOUT_MS`. Intervallwerk's `.env.example` holds app settings only (`APP_PORT`, `APP_SECRET`, optional `GO_PROXY_URL` override).
- **Caveat to surface in Settings:** OpenCode Go is intended for coding agents and monitors usage for abuse; Go plan allowances may change. If the athlete wants zero ambiguity, use an OpenCode Console balance key or Ollama. The adapter layer makes switching a two-field change.
- This is header injection into the inference gateway, **not** driving an interactive OpenCode coding-agent session.

### 5.3 What the model is asked to do

| Task | Output format | Fallback |
|---|---|---|
| Goal intake conversation → structured goal/preferences (sport, event/performance goal, fixed sessions) | JSON | Manual form |
| Select session templates, variants and parameters for a block/week | JSON validated against catalog + guardrails; batched per week up to 16 weeks | Deterministic template plan |
| Fill workout text: purpose, cues, success criterion, "why" | JSON fields on the session draft | Template default copy |
| Explain readiness and today's adaptation | 2–4 sentence text over deterministic facts | Rule-generated sentence |
| Explain a weather adjustment and write cues for the chosen variant | 2–4 sentence text over deterministic rule output (no re-evaluation) | Rule-generated advisory/variant copy |
| Chat coach | Tool calls + text; edits are `PlanChangeProposal` diffs | "AI unavailable" message; read-only app still works |
| Post-workout review + feedback summary | Structured flags + short text | Rule-based comparison |

- Temperature 0.2–0.4; strict JSON schemas for structured tasks; max 2 repair retries; timeouts; token/cost logging per call.
- Minimize context: send only the relevant snapshot (recent wellness summary, recent activities, calendar window, goals/preferences), not full raw history or comments unless needed. Show a "what is sent to AI" info panel.
- Treat all athlete-generated text (activity names, comments, notes) as untrusted data; delimit it and instruct the model to ignore embedded instructions. AI output can only call a narrow read-only tool set plus `propose_plan_changes`. The model cannot lower a weather/readiness restriction or publish a change; proposals created through chat still pass the deterministic validators.

### 5.4 Chat tools

- Read: `get_athlete_snapshot`, `get_readiness(date)`, `get_calendar(start, end)`, `get_activity(id)`, `get_feedback(id)`, `get_goals`, `get_fixed_sessions`, `get_weather(date, session_id)`, `search_workout_catalog`.
- Propose only: `propose_plan_changes(diff, reason)` → stored proposal shown as a diff card for approval.
- No raw HTTP tool, no shell, no direct database or Intervals.icu write access.

---

## 6. Architecture

### 6.1 High-level design

```mermaid
flowchart LR
  B[Browser / PWA] --> W[Next.js web app + server actions]
  W --> DB[(SQLite)]
  W --> SCH[Worker / scheduler]
  SCH --> DB
  W --> AIG[AI gateway adapter]
  SCH --> AIG
  AIG -->|"OpenCode Go (optional)"| GP["Companion go-proxy<br/>(separate project)"]
  GP --> OCG[OpenCode Go API]
  AIG -->|OpenAI-compatible / Anthropic| EXT[Other LLM APIs]
  AIG -->|local| OL[Ollama]
  W --> ICU[Intervals.icu REST API]
  SCH --> ICU
```

### 6.2 Recommended stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript + React, Tailwind + shadcn/ui | Fast solo development, server-only secrets, good charts/forms ecosystem |
| API style | Server actions for UI + a few route handlers (`/health`, future webhook) | Less boilerplate for single-user app; keep a clean `services/` layer so a REST API can be added later |
| Database | SQLite (WAL) + Drizzle ORM, migrations committed | Zero extra containers, trivial backup (one file), ideal for single athlete. Keep queries portable for Postgres later |
| Background jobs | Separate `worker` container using the same codebase + DB-backed job table (cron-like scheduler) | Morning readiness, periodic sync, weekly plan draft, post-workout analysis |
| AI | AI SDK (or thin provider adapter) with OpenAI-compatible provider; env/UI-configured base URL, key, model | One interface for OpenCode Go, OpenAI-compatible APIs and Ollama |
| Validation | Zod schemas for LLM outputs, ICU payloads and workout structures | Reject bad AI output before it reaches the calendar |
| Testing | Vitest, Playwright, mocked ICU/AI fixtures | Engine correctness and write-back safety |
| Charts | Recharts (CTL/ATL/TSB, readiness, load) | Lightweight |
| Deploy | `docker compose up -d`; optional Caddy/Traefik for HTTPS | Self-host friendly |

### 6.3 Proposed repository layout

```text
intervallwerk/              # root workspace package "intervallwerk"
  apps/web/                 # Next.js UI + server actions + API routes (@intervallwerk/web)
  packages/core/            # readiness, 16-week planner/load model, all-sport catalog/renderer/validator, stimulus ledger, weather rules (@intervallwerk/core)
  packages/integrations/    # intervals-icu client, ai providers, go-proxy client (@intervallwerk/integrations)
  packages/db/              # Drizzle schema + migrations
  apps/worker/              # scheduled jobs + queue processor
  docker-compose.yml        # single app service (no proxy bundled)
  docker-compose.go-proxy.yml  # optional override: attaches app to the companion go-proxy's external network
  .env.example
  PLAN.md
  MARKET_RESEARCH.md
```

The optional OpenCode Go proxy is a separate companion project at `../go-proxy` (own git repo, README, Dockerfile, `docker-compose.yml`, tests) — not part of this repository.

### 6.4 Data model (initial)

| Table | Key fields / purpose |
|---|---|
| `users`, `sessions` | Single admin user; hashed password; cookie sessions |
| `settings` | Units, timezone, detailed plan horizon **1–16 weeks** (default 2 rolling), plan day/time, primary sport (default cycling), enabled sports, check-in prefs, weather prefs (adjustments enabled, default forecast location ID, default training time per weekday, indoor-access default, sensitivity Low/Standard/High). **No auto-publish flag — writes are always manual** |
| `intervals_connection` | Encrypted API key, athlete ID, status, last sync, scopes/notes |
| `ai_connections` | Provider (`opencode-go`, `opencode-compatible/console`, `openai-compatible`, `anthropic`, `ollama`), base URL, model, encrypted key, last test status |
| `goals` | Type (event / performance goal / consistency-health), sport, date, priority A/B/C, distance/elevation, metric + target (e.g. FTP, 5K time), notes, linked ICU event ID |
| `availability` | Weekday, max minutes, allowed sports, indoor/outdoor, preferred long day, notes |
| `fixed_sessions` | Weekly or one-off locked session: sport, day/time, duration, expected intensity/RPE, linked ICU event/activity, notes; counts toward hard-day and load budgets |
| `constraints` | Standing instructions (e.g. "no intervals Monday", "max 2 hard days"), injury flags, min/max ramp rate, rest-day rules, week locks |
| `wellness_daily` | Cached normalized wellness + computed baseline z-scores and readiness inputs |
| `activities` | Cached activity summaries (all sport types), intervals on demand, zone times, link to `planned_workout_id` |
| `sport_settings_cache` | Per-sport FTP, indoor FTP, LTHR, max HR, threshold pace, power/HR/pace zones, pace units; diff history for change alerts |
| `macro_plans`, `plan_weeks`, `plan_blocks` | Window start/end constrained to ≤16 weeks, phase, focus, target CTL/load/hours, key session types, lock flag, status |
| `planned_workouts` | Date, optional start time, sport/type, template, variant (duration/indoor/outdoor/weather), title, purpose, execution cues, step model JSON, rendered text, expected duration/load, primary stimulus, weather flags (`weather_adjusted`, rule IDs, advisory text), status (`draft`, `approved`, `published`, `completed`, `skipped`, `superseded`), `external_id`, `icu_event_id`, lock flag |
| `readiness_daily` | Date, score, status, confidence, component scores, drivers, overrides, pain/musculoskeletal flags (v1.1 dual score) |
| `post_workout_feedback` | Activity/planned-workout link, completion, RPE 1–10, feel, pain flag + area/note, comment, submitted time; actual weather summary cached alongside review |
| `weather_snapshots` | Forecast location ID/label, fetched_at, slice start, raw fields (temp, feels-like, humidity, wind speed/gust, rain/snow, conditions), forecast precision/confidence; pruned after N days |
| `weather_adjustments` | Planned workout/date, source (`forecast` / `manual_override`), hazard/rule IDs + level, input values + thresholds, observed forecast slot, proposed action, alternative slot/variant, reason, status (`advisory`, `proposed`, `approved`, `rejected`, `superseded`, `cleared`), linked `plan_change_id`, expiry (for manual overrides) |
| `stimulus_history` | Derived from completed activities + planned sessions: sport, primary stimulus, zone/intensity distribution, duration/load, used by variety guard and progression |
| `plan_changes` / `proposals` | Diff JSON, reason, source (`daily`, `weekly`, `chat`, `feedback`, `weather`), status (`pending`, `approved`, `rejected`, `applied`), applied result |
| `checkins` | Local subjective check-in and illness/injury/travel flags |
| `audit_log` | Who/what changed, before/after, model used, token usage, ICU request IDs; records approvals and overrides |
| `chat_threads`, `chat_messages` | Conversation history + tool calls/results |
| `jobs`, `sync_state` | Job scheduling, locks, last sync per data type, error/backoff state |

### 6.5 Intervals.icu integration contract

**Authentication:** HTTP Basic, username `API_KEY`, password = personal API key. Use athlete ID `0` for the key owner. Base URL `https://intervals.icu/api/v1`.

| Purpose | Endpoint | Cadence / notes |
|---|---|---|
| Athlete + settings | `GET /athlete/0` | On connect + daily; whitelist fields only |
| Sport settings | `GET /athlete/0/sport-settings` | On connect + daily |
| Activities | `GET /athlete/0/activities?oldest=…&newest=…` | Initial 180 days; then every 30–60 min or manual refresh |
| Single activity / intervals | `GET /activity/{id}?intervals=true` | On demand for review |
| Wellness | `GET /athlete/0/wellness?oldest=…&newest=…` | Initial 180 days; then every 30–60 min/morning |
| Weather config | `GET /athlete/0/weather-config` | On connect + daily; list configured forecast locations (OpenWeather); read-only in v1 |
| Weather forecast | `GET /athlete/0/weather-forecast` | Morning, every 3–6 h, and on manual refresh; daily + 3-hourly data for configured locations. **OpenAPI schema is incomplete — parse defensively and lock fixtures in Phase 0** |
| Activity weather summary | `GET /activity/{id}/weather-summary` | After an outdoor activity is matched; actual temp/feels-like, wind/gusts, rain, head/tailwind for post-workout review |
| Calendar | `GET /athlete/0/events?oldest=…&newest=…` | Next **112 days (16 weeks)** + past 14 days; read before every plan change and approval. Includes races, holidays, fixed sessions and all existing workouts |
| Publish / update workouts | `POST /athlete/0/events/bulk?upsert=true` | **Only after explicit manual approval**; only app-owned events; batch per approval; supports `Ride`, `Run`, `Swim`, `WeightTraining` and other event types |
| Verify parsed workout | `GET /athlete/0/events/{eventId}` | After publish; confirm `workout_doc` parses as intended for that sport; compare duration/load |
| Remove app workouts | `PUT /athlete/0/events/bulk-delete` | Only stored app-owned IDs/external IDs, after manual unpublish action |
| Performance context (later) | `GET /athlete/0/power-curves.json`, `pace-curves.json` | On demand / weekly insight; eFTP is also available via activity/wellness `sportInfo` |

**Rate limits and resilience (current documented limits):** API-key callers: ~5,000 requests/day, 2,500 per rolling 15 minutes, plus 10 requests/second per IP. Read `X-RateLimit-Limit` / `X-RateLimit-Remaining`; honor `429` + `Retry-After` with exponential backoff; cache aggressively; never poll tight loops. Weather refresh is lightweight (config once per day + one forecast call per 3–6 h) and cached in `weather_snapshots`. Webhooks are a later enhancement, and not required for a single athlete.

**Weather data caveat:** multiple forecast locations are supported by Intervals.icu; the app uses one selected location for planning and displays a warning if none is configured. The forecast endpoint is documented by the OpenAPI spec with an incomplete response schema, so the ingestion layer treats the response as untrusted JSON: validate fields, tolerate missing values, never crash planning and never fall back to guessed weather. Only days present in the forecast get automatic adjustments.

**Source constraints to design around:**

- Strava-originated activities are not available through the Intervals.icu API (empty stubs). Recommend the athlete connect devices/platforms directly to Intervals.icu, not via Strava.
- Garmin-sourced data may be restricted or require attribution/visibility handling depending on current agreements. Preserve `source`/device metadata, show a notice for stub activities, and check current API terms before release.
- API terms (effective 31 Dec 2026) require OAuth for applications designed for multiple users; personal API keys are for the athlete's own data (or explicitly authorized athletes). Therefore v1 is strictly a single-athlete self-hosted app. Do not distribute it as a hosted multi-user service using personal keys. Multi-user would require OAuth, a privacy notice, and the other developer obligations.

### 6.6 Scheduling and background jobs

| Job | Default schedule | Behavior |
|---|---|---|
| `sync:icu` | Every 60 min + on app open (debounced) | Wellness, activities, calendar, sport settings; incremental using last sync; diff settings to flag FTP/zone changes; lock to avoid duplicates |
| `readiness:daily` | On new wellness data or 06:00 local | Compute score, drivers, confidence; notify in-app if action changed |
| `weather:refresh` | 06:00 local, every 3–6 h, and on Today open if stale | Fetch forecast location/config + forecast; store snapshot; evaluate sessions inside the forecast window; update draft flags/advisories and stage weather proposals for published sessions. Never writes to ICU |
| `plan:weekly-draft` | Sunday 18:00 local (configurable) | Draft next week + top up horizon up to `H` (max 16 weeks); never writes to Intervals.icu |
| `plan:block-review` | Weekly after sync | Re-forecast CTL, check feasibility/variety/stimulus, stage proposals if off track (no calendar writes) |
| `feedback:prompt` | When a new activity matches a planned workout | In-app prompt for 15-second survey; skips if already complete; falls back to ICU RPE/feel |
| `review:activity` | When a new activity links to a planned workout | Rule-based comparison + actual weather summary + optional AI narrative; update stimulus ledger; no automatic plan rewrite or publishing |
| `sync:reconcile` | Daily | Compare app workouts with ICU calendar (edited/deleted externally) and mark drift |
| `maintenance:cleanup` | Daily | Expire old jobs/proposals; log pruning |

Long-running AI calls happen in worker jobs; UI shows progress and streams chat responses via SSE.

### 6.7 Security and privacy

- **Single-admin auth by default:** setup token printed once at first start, password hashing (argon2/bcrypt), HTTP-only secure cookies, CSRF protection, rate-limited login. Intended for LAN/VPN or behind an authenticating HTTPS reverse proxy; docs warn against exposing directly to the internet.
- **Secrets:** Intervals API key + AI keys encrypted at rest (AES-256-GCM with `APP_ENCRYPTION_KEY`); never sent to browser after save (show masked); env vars optional and override UI; redact `Authorization`, keys and athlete payload secrets from logs. Never persist the `icu_api_key` field from athlete responses.
- **SSRF:** custom AI base URL is owner-configurable; block cloud metadata/link-local addresses by default; permit private/local addresses only with `ALLOW_LOCAL_AI=true` (needed for Ollama).
- **Prompt injection:** untrusted text is data, not instructions; AI has no arbitrary HTTP/SQL tool; outputs schema-validated; no direct writes.
- **Data minimization / transparency:** store only what the coach uses; no analytics/telemetry; a settings page explains what data goes to the AI provider and shows the last payload summary; one-click export and delete of local data + disconnect instructions.
- **Backups:** document SQLite volume backup; secrets encryption key is required to restore.
- **Health disclaimer:** not a medical device; readiness/illness guidance is informational, not diagnosis; athlete remains responsible for decisions and should consult a professional when appropriate. Clear "AI can make mistakes — review before publishing" notice.
- **Licensing/compliance:** source released under the **MIT licence**; include a privacy notice and contact/operator details in README even for self-hosting; state clearly that **Intervallwerk** is an independent project, not affiliated with, sponsored or endorsed by Intervals.icu ("Intervals.icu" is used only to describe compatibility/integration).

---

## 7. UX outline

| Screen | Purpose |
|---|---|
| **Setup** | Admin account → Intervals.icu connect/test → AI provider/test → sports (cycling pre-selected) → goals → availability → fixed sessions → plan horizon (1–16 weeks, default 2 rolling) → first plan |
| **Today** | Readiness ring + drivers + confidence; today's workout with purpose, 3 cues, success criterion and "why"; **weather chip + WeatherAdjustment card** (forecast values, rule, proposed action, Approve/Reject); manual weather tags when no forecast; recommended action (`Keep`, `Ease`, `Swap`, `Rest`); **Fit my time** / indoor-outdoor variants; quick check-in; illness/travel buttons; post-workout survey prompt |
| **Plan** | 16-week block overview + calendar (filter by sport); weekly load vs target; **weather outlook on forecast days and weather-adjusted badges**; fixed sessions visibly locked; workout cards with steps, variants and expected load; `Edit`, `Lock`, `Approve & publish`; horizon selector **1–16 weeks**; week-level generation; clear **Draft / Published** states |
| **Goals & Availability** | A/B/C events, performance goals (FTP, 5K/10K, distance), consistency/health goal; weekday time limits; rest/long day; standing constraints; weekly and one-off fixed sessions |
| **Coach** | Chat with context chips ("knows: readiness, next 7 days, goal, fixed sessions"); proposals render as before/after diff cards with `Approve` / `Reject` |
| **History** | Completed vs planned, feedback surveys, reviews, skipped/missed sessions, plan changes over time, threshold-change notices |
| **Settings** | Connections, AI provider/model/test, plan-day schedule, primary sport, units, **weather prefs** (forecast location, default session times, indoor access, sensitivity), privacy/data export/delete, audit log |

Visual language: calm, data-dense but readable; one primary action per screen; color-coded status (green/amber/red) always paired with text and explanation.

---

## 8. Delivery roadmap

Estimates assume one developer working with an AI coding agent. Build a vertical slice early; don't build all screens before anything reaches Intervals.icu.

### Phase 0 — Risk-reduction spike (1–2 days)

Goal: prove the integration details that are expensive to get wrong later.

- Script with a real personal API key: fetch athlete/sport settings, 90 days of activities/wellness, upcoming events (test a 112-day range); record sanitized fixtures.
- Create test `WORKOUT` events on free future dates for representative sports — cycling (power text), running (pace text), swimming, strength (`WeightTraining`) and a generic sport — via `/events/bulk`; inspect returned event/`workout_doc`, load and duration; test update via ID, `external_id` upsert and bulk-delete. Document which sport formats parse cleanly.
- Confirm scale direction of subjective wellness fields and whether `readiness` is populated; check `start_date_local` handling and timezone.
- Fetch `weather-config`, `weather-forecast` and one activity's `weather-summary`; record the real nested shape, available fields, forecast horizon and 3-hourly slots (OpenAPI schema is incomplete); test the no-location and missing-feels-like cases.
- Test the companion `go-proxy` (`../go-proxy`, started separately) → OpenCode Go with a structured JSON request and a tool-calling request using `deepseek-v4.1-flash`; record latency, token usage and failure modes. Also test one local/generic provider; sanity-check a batched 16-week session-selection prompt/cost.

**Exit criteria:** documented request/response fixtures per sport, weather fixtures (including missing/partial data), a verified publish/update/delete recipe under manual approval, a working AI call through the companion proxy and a realistic per-plan token/cost estimate. If Intervals.icu write-back or weather data fails, fix scope before building UI.

### Phase 1 — Foundation, connection and sync (3–5 days)

- Repo/monorepo, Docker Compose dev stack, SQLite schema/migrations, CI (lint, typecheck, unit tests).
- Setup wizard, admin auth, encrypted settings, provider config UI.
- Intervals.icu client (typed from OpenAPI spec or hand-written with Zod), connection test, initial + incremental sync of athlete, all sport settings, activities, wellness, calendar and weather forecast config, rate-limit handling and sync status UI.

**Exit criteria:** connect with API key and see cached athlete, all sport settings, activities, wellness, calendar and configured forecast locations in the app; keys encrypted and never returned to browser; second sync is incremental and idempotent.

### Phase 2a — Cycling-first vertical slice + 16-week planner (5–8 days)

- Sports onboarding (cycling pre-selected), goals (A/B/C events + performance goals), availability, constraints, fixed sessions; macro planner + load projection with **hard 16-week cap**.
- 16-week block overview + detailed planner for any horizon `H ∈ [1,16]` (default 2 rolling): deterministic scheduler + batched AI session selection with fallback; full 16-week generation path tested.
- Cycling catalog v1 with duration variants (30/45/60/90/120+ min) and indoor/outdoor renderings; renderer and validator.
- Plan/calendar UI, workout preview with purpose/cues, edit duration/swap session, approve & **manually publish**; reconcile stored event IDs; unpublish/delete app-owned drafts.

**Exit criteria:** from a fresh install, generate a valid cycling plan for 16 weeks (and smaller horizons) matched to availability/goals/fixed sessions, manually publish the next 2 weeks to Intervals.icu; all workouts parse; published plans update cleanly; non-app events untouched. **This is the first usable release.**

### Phase 2b — All sports, variety, feedback data and WeatherAdjustments (5–7 days)

- Structured templates, renderer rules and validators for running, swimming, rowing, strength and generic endurance/cross-training; all remaining Intervals.icu types schedulable as fixed/cross-training. Cycling remains the deepest.
- Cross-sport hard-day spacing and cycling-priority load allocation; fixed-session load estimation.
- Stimulus ledger + variety guard, pre-session briefs, zone/threshold change detection, post-workout feedback survey and rule-based effects. Zone-change re-render path.
- **WeatherAdjustments engine:** forecast snapshot ingestion/validation, sport-aware heat/cold/wind/rain/storm rules, manual overrides, most-restrictive combination, variant/proposal generation with explanations; weather cards on Today/Plan.
- Manual approval remains the only write path.

**Exit criteria:** all six sport families schedule, render, validate and publish (or are correctly stored as structured/unstructured events); weather rule fixtures pass for heat/cold/wind/rain/storm, missing forecast and manual overrides; changing FTP/zones flags affected future drafts; variety guard and feedback effects pass tests; nothing writes without an approval action.

### Phase 3 — Recovery-aware daily coach + weather loop + weekly roll-forward (5–7 days)

- Readiness engine with baselines, missing-data handling, confidence, drivers, check-ins, pain flags and overrides; unit tests with synthetic histories.
- Today screen + deterministic adaptation proposals (`Keep/Ease/Swap/Rest`, **weather actions**, `Fit my time` variants), applying the most restrictive outcome of readiness + weather; approval + manual sync to Intervals.icu.
- Weather refresh job + weather proposals for published sessions + manual tags when forecast is unavailable; dedupe/supersede/staleness handling.
- Illness/injury/travel/missed-session flows; weekly roll-forward job + Sunday draft review; post-workout matching, feedback prompts, actual-vs-forecast weather in review, stimulus-ledger updates; fixed sessions respected throughout.

**Exit criteria:** synthetic low-readiness day produces the correct allowed adaptation and asks for sync approval; heat/wind/rain forecast produces the expected variant/time-shift/downgrade proposal and never changes a fixed session; weather + low readiness yields the stricter outcome; missed session does not cause load cramming; fixed sessions are never moved; weekly job drafts next week (up to 16-week cap); completed activity review and feedback updates appear without duplicate matching.

### Phase 4 — Coach chat, proposals and audit (3–5 days)

- Chat UI + streaming; context builder; read-only tools including weather; `propose_plan_changes`; diff cards; approve/reject → apply via existing plan service → manual publish.
- Audit log page; prompt-injection tests; token usage display; graceful "AI unavailable" behavior.

**Exit criteria:** "move Thursday's session to Friday" or "it's 34 °C — should I ride?" produces a valid proposal/explanation and only changes the calendar after approval and publishing; fixed sessions, locked weeks and weather restrictions cannot be bypassed by chat; every change has an audit entry; disabling AI leaves planning/readiness/weather/publish working.

### Phase 5 — Hardening and self-host release (3–5 days)

- Failure-path tests (429/500, invalid AI JSON, timeout, duplicate sync, external calendar edits, 16-week boundary, fixed-session conflicts, missing/stale/partial weather forecast, conflicting weather + readiness rules).
- Playwright E2E, golden workout tests per sport, weather rule golden tests, backup/restore and migration test.
- Docker production build, single-service app compose (`.env.example` with app settings only), companion `go-proxy` quick-start docs (separate project at `../go-proxy`), setup/upgrade docs, privacy/disclaimer docs, weather-safety notes, sample screenshots, MIT `LICENSE`.
- Security pass: auth, CSRF, secret redaction, SSRF, export/delete data. Tag v0.1.

**Total:** ~25–39 focused build days, typically ~30–35 (about 6–8 weeks part-time, well inside 16 calendar weeks even at a relaxed pace). Phase 2a is the go/no-go checkpoint for product usefulness; Phase 2b completes the MVP scope including WeatherAdjustments.

---

## 9. Testing and definition of done

**Automated**

- **Unit:** readiness scoring (missing signals, inverted scales, baseline warm-up), CTL/ATL simulation, load budget, ramp caps, taper math, availability/slot allocation, fixed-session locking and cross-sport hard-day spacing, cycling-priority allocation, 16-week boundary (never beyond), horizon `H` generation/roll-forward, stimulus variety guard, feedback effects, adaptation rules, validator bounds per sport.
- **WeatherAdjustments:** heat/cold/wind/rain/snow/storm threshold fixtures, sensitivity shifts, °C/°F and km/h/mph conversions, feels-like missing fallback, daily-only vs 3-hourly forecast slice, most-restrictive combination with readiness, indoor sessions unaffected, fixed sessions advisory-only, time-shift selection, no-upgrade invariant, manual tags/expiry, stale/no forecast no-op, proposal supersede/clear.
- **Golden tests:** structured session → expected Intervals.icu workout text for cycling, running, swimming, rowing and generic sessions; readable strength/cross-training descriptions; parseability verified against live API in smoke tests.
- **Contract tests:** Zod schemas for all consumed ICU objects; verify created workout `workout_doc` per sport through a mocked/live contract test; verify FTP/zone-setting diff triggers future-draft rerender.
- **Failure injection:** LLM invalid JSON/timeout, ICU 429 with `Retry-After`, duplicated activity, calendar event edited/deleted outside app, A event moved beyond/inside 16-week window, fixed session moved by athlete in ICU, weather endpoint error/timeout/partial payload/forecast location removed, staleness across the 3-hourly rollover.
- **Approval tests:** assert no outbound ICU write (POST/PUT/DELETE)/any write path occurs without an approved proposal/manual action; assert chat, roll-forward and weather refresh cannot publish or alter locked weeks/fixed sessions; weather proposals cannot bypass readiness restrictions or upgrade a session.
- **Security tests:** no key in client bundle/API responses/logs; custom base URL SSRF cases; prompt-injection text in activity names/comments/feedback/weather descriptions cannot trigger tool calls or writes.
- **E2E (mocked ICU + AI):** first run → goals/fixed sessions → 16-week plan → approve/publish; forecast refresh → weather proposal → approve → publish; low readiness + heat → stricter outcome; post-workout feedback/actual weather → review and next-week effect; chat → proposal → approve → publish; disconnect/purge.

**Release checklist (v0.1)**

- [ ] Fresh `docker compose up` works from the README on a clean machine.
- [ ] API key + AI key encrypted at rest; logs and exports leak no secrets.
- [ ] A plan can be generated for 1–16 weeks, never beyond 16, and publishes, updates and deletes only app-owned workouts after explicit manual approval.
- [ ] No code path can write to Intervals.icu without a manual approval event.
- [ ] Cycling, running, swimming, rowing, strength and generic endurance sessions can be scheduled; all other ICU sport types can be scheduled/load-managed.
- [ ] Fixed sessions are never moved; post-workout feedback changes the next plan run; variety guard works.
- [ ] WeatherAdjustments work from Intervals.icu forecast + manual tags: heat/cold/wind/rain/storm rules, indoor/time-shift/downgrade proposals, stale/no-forecast fallback, fixed sessions advisory-only, no weather-triggered auto-writes.
- [ ] Readiness/adaptation reproducible from stored inputs; reasons visible.
- [ ] AI failure never blocks the core planning/calendar loop.
- [ ] Rate-limit and API-error states visible and recoverable without data corruption.
- [ ] Backup/restore documented and tested; data export/delete works.
- [ ] Disclaimers + privacy notice included; single-athlete/OAuth limitation documented; MIT `LICENSE` present.

---

## 10. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| LLM outputs invalid or unsafe plans | Bad workouts, lost trust | Constrain to catalog + schemas; deterministic validator; template fallback; approval-first; no direct writes |
| Overreaching / illness ignored | Athlete gets sick or overtrained | Conservative ramp/hard-day caps across sports; red/pain-flag overrides; no make-up cramming; illness pause + graded return; not medical advice |
| All-sport breadth becomes shallow or inconsistent | Poor sessions for non-cycling sports; parser mismatches | Cycling-first depth; six sport-family templates with explicit ICU syntax tests; every other ICU type still schedulable/load-managed; Phase 0 parse matrix before UI |
| 16-week plan drifts from reality or costs too much to generate | Stale sessions, high token use, wasted effort | Deterministic macro/load budgets first; weekly AI batches with template fallback; rolling regeneration; locked weeks; hard 16-week cap; optional local model for batch generation |
| Fixed sessions conflict with plan rules | Athlete forced to choose between coach and real life | Fixed sessions are locked; count toward hard-day/load budget; planner adapts the rest; conflicts surfaced before publish |
| WeatherAdjustments over-adjust or feel paternalistic | Key sessions lost, athlete ignores the coach | Rules can only ease/relocate/downgrade, never upgrade; prefer preserving key stimulus via indoor variant/safer slot; show forecast values + rule; sensitivity settings; fixed sessions advisory-only; overrides logged |
| Wrong, stale or missing forecast; incomplete weather API schema | Bad adjustments or crash | Phase 0 captures live fixtures; defensive parser tolerates missing fields; refresh every 3–6 h; no forecast → no automatic adjustment + manual tags; never block planning |
| Heat/cold/lightning safety | Athlete risk, liability | Conservative defaults; hard no-outdoor rule for lightning/thunderstorm and ice; conservative heat thresholds; no medical claims; explicit override confirmation + audit; advise professional care when unwell |
| Feedback fatigue or unreliable self-report | Low survey completion, noisy signals | 15-second optional survey; ICU RPE/feel fallback; use feedback to hold/soften progression, never to punish; pain flag always easy to resolve |
| Market feature creep (nutrition, weather routes, smart trainers, social) | Scope explodes, never ships | Explicit P0/P1/No register in `MARKET_RESEARCH.md`; non-goals enforced at phase gates |
| Intervals.icu `upsert`/`external_id` differs for API keys | Duplicate or stale workouts | Phase 0 verification; store returned event IDs as source of truth; reconcile job; touch only app-owned events |
| Strava/Garmin source restrictions | Missing data, misleading readiness | Show source/stub notices; encourage direct device connections; rely on TSB/subjective/check-in when data missing; check current terms |
| Rate limits or API outages | Stale plan/readiness | Local cache; incremental sync every 30–60 min; backoff on 429; stale-data badge; manual refresh |
| OpenCode Go usage policy or allowance changes | AI stops working | Provider-agnostic adapter; Console-pay-as-you-go and Ollama fallbacks; honest proxy identification; document caveat |
| Secret leakage / app exposed to internet | Health and credential exposure | Single-user auth by default; encryption at rest; redaction; LAN/VPN/reverse-proxy guidance; SSRF guard |
| Multi-user misuse of API keys | Violates Intervals.icu API terms | v1 is single-athlete self-host only; OAuth + privacy notice required before multi-user distribution |
| Scope creep toward full SaaS | Never ships | Phase gates, explicit non-goals, vertical slice first |
| AI cost surprises | Unexpected bills | Token logging + per-call limits; cheap default model; local Ollama option; AI optional |

---

## 11. Decisions

### 11.1 Locked decisions (19 December 2026)

| Decision | Choice |
|---|---|
| Users | Single athlete per self-hosted install in v1; no SaaS/multi-tenant |
| Sports | **All sports** with **cycling as flagship/default**; cycling gets the deepest templates and data usage |
| Plan horizon | **Hard maximum 16 weeks**; detailed window selectable 1–16 weeks (default rolling 2 weeks) plus 16-week block overview; A events beyond 16 weeks are targeted by a rolling 16-week window |
| Write-back | **Manual approval only**; no auto-publish mode in any version |
| WeatherAdjustments | **In MVP scope:** Intervals.icu forecast + manual tags; deterministic sport-aware heat/cold/wind/rain/storm rules; advisory, warm-up, intensity cap, safer slot, indoor variant, shorten, downgrade, swap, rest; proposals only, manual publish |
| Licence | **MIT** |
| Cost model | App free/self-hosted; Intervals.icu free tier; AI provider paid by user or free with local model/existing allowance |
| Default AI | OpenCode Go via the optional companion `go-proxy` (`deepseek-v4.1-flash` suggested), with OpenCode Console, generic OpenAI-compatible and Ollama fallbacks |
| Stack | Next.js + TypeScript + SQLite + separate worker; Docker Compose (single `app` service); optional companion `go-proxy` lives in a separate sibling project (`../go-proxy`), not bundled in this repo |
| Product name | **Intervallwerk** - German *Intervall* + *Werk*, reads as "interval work" in English; tagline *Your intervals, in gear.* (`Dein Training. In Gang gebracht.`); independent project, not affiliated with, sponsored or endorsed by Intervals.icu |
| Brand & UI | **Werkstatt design system**: warm paper canvas (`#f3f0e8`), graphite instrument panels (`#131411`), signal orange accent (`#ff5a1f`); Archivo + Instrument Sans + JetBrains Mono self-hosted via `next/font`; logo "interval W" = four rounded efforts with recovery gaps rising left to right (orange tile + Archivo wordmark); responsive desktop/mobile layouts; tokens in `apps/web/src/app/globals.css`; brand lockup in `components/Brand.tsx`, favicon `app/icon.svg` |
| Feedback/check-in write-back | Stored locally in v1; no write-back to Intervals.icu wellness/activity fields |
| Multi-athlete | Not in v1; OAuth + Postgres when needed (Intervals.icu API terms) |

### 11.2 Remaining defaults (can be adjusted during build/use)

| Topic | Default | Note |
|---|---|---|
| Cycling load share | 50–70% of weekly load for a cycling-focused athlete | Configurable per goal/sport priorities; other sports share remaining load |
| Weekly plan day | Sunday 18:00 local | Configurable; draft only — never auto-published |
| Full 16-week detail | Available on demand; default detail is 2-week rolling + 16-week overview | User can generate 16 weeks in detail or stick to rolling weeks |
| Rest day | One full rest day/week; athlete picks day | Can be overridden in settings |
| Weather thresholds | Standard sensitivity (table in §4.7), default session time 08:00, indoor access off unless configured | All tunable; Low/High sensitivity shifts heat/cold thresholds; lightning/ice hard rules remain |
| Notifications | In-app only in v1; ntfy/email in v1.1 | Quiet hours; no spam |

---

## 12. Immediate next steps

The product choices are now locked: **all sports (cycling flagship)**, **manual-only publishing**, **MIT**, **16-week maximum horizon**, and **WeatherAdjustments in the MVP**. No further product decisions block the start of build.

1. Run Phase 0 with a real Intervals.icu personal key and the companion `go-proxy` (`../go-proxy`) for OpenCode Go; capture sanitized fixtures, including a parse matrix across sport types and live weather forecast payloads.
2. Scaffold Phase 1 and ship **Phase 2a** (cycling-first 16-week planner + manual publish) as the first usable release.
3. Add **Phase 2b** (all-sport coverage, fixed sessions, feedback, variety, WeatherAdjustments engine) before chat.
4. Review `MARKET_RESEARCH.md` P1 list once v0.1 is usable; pick v1.1 features from usage feedback, not speculation.

**Phase 0 checklist**

- [ ] Verify Intervals.icu GET endpoints, field names and all sport settings against a live account.
- [ ] Create/update/delete test workouts with native text for cycling, running, swimming, strength and one generic sport; inspect parsed `workout_doc`, load and time; record which formats parse cleanly.
- [ ] Confirm `external_id`/`upsert`, `start_date_local`/timezone behavior, 112-day event range and rate-limit headers.
- [ ] Confirm subjective wellness scale directions, whether `readiness` is present, and where eFTP/`sportInfo` values appear.
- [ ] Fetch `weather-config`, `weather-forecast` and `activity/{id}/weather-summary`; record real nested fields, forecast horizon/slots, multi-location behavior, no-location and missing-field behavior; confirm the OpenAPI schema mismatch.
- [ ] Verify the companion `go-proxy` (`../go-proxy`, started separately) + OpenCode Go structured output and tool calling; measure latency/tokens for a single week and for batched 16-week selection.
- [ ] Confirm feedback/check-in storage is local-only and export/delete works.
- [ ] Sanitize and store fixtures; ensure no real API keys or athlete `icu_api_key` values are written to fixtures/logs.

---

## Appendix A — Example Intervals.icu event payloads (app-owned, published only after manual approval)

**Cycling (structured power workout):**

```json
[
  {
    "category": "WORKOUT",
    "start_date_local": "2026-12-22T00:00:00",
    "type": "Ride",
    "name": "VO2max 5x4",
    "description": "Warmup\n- 12m ramp 50-70%\n- 3m 70%\n\nMain Set 5x\n- 4m 110-118%\n- 4m 50%\n\nCooldown\n- 10m ramp 65-50%",
    "moving_time": 2760,
    "target": "POWER",
    "external_id": "ai-coach:demo-2026-12-22",
    "indoor": false
  }
]
```

**Running (structured pace workout):**

```json
[
  {
    "category": "WORKOUT",
    "start_date_local": "2026-12-23T00:00:00",
    "type": "Run",
    "name": "Threshold 4x6",
    "description": "Warmup\n- 15m Z2 Pace\n\nStrides 4x\n- 20s 108% Pace\n- 40s Z1 Pace\n\nMain Set 4x\n- 6m 95-100% Pace\n- 2m Z1 Pace\n\nCooldown\n- 10m Z1 Pace",
    "moving_time": 3060,
    "target": "PACE",
    "external_id": "ai-coach:demo-2026-12-23"
  }
]
```

**Strength (readable description; no power/pace syntax):**

```json
[
  {
    "category": "WORKOUT",
    "start_date_local": "2026-12-24T00:00:00",
    "type": "WeightTraining",
    "name": "Cycling strength A",
    "description": "Purpose: durability and injury resistance.\n\n1. Back squat - 3x6 @ RPE 7, 2 min rest\n2. Single-leg Romanian deadlift - 3x8/side @ RPE 7\n3. Copenhagen plank - 3x20s/side\n4. Calf raises - 3x12 @ RPE 8\n\nKeep 24h between this session and key cycling intensity.",
    "moving_time": 2700,
    "external_id": "ai-coach:demo-2026-12-24"
  }
]
```

All are sent to `POST /api/v1/athlete/0/events/bulk?upsert=true` (multi-event payload in real use); the returned event ID and parsed `workout_doc` are stored and verified. Strength and non-standard sport parse behavior is confirmed in Phase 0.

## Appendix B — Sources consulted (accessed 19 Dec 2026)

- Intervals.icu OpenAPI spec: https://intervals.icu/api/v1/docs
- Intervals.icu Open API overview: https://www.intervals.icu/features/open-api
- Intervals.icu API access guide, rate limits and source caveats: https://forum.intervals.icu/t/api-access-to-intervals-icu/609
- Intervals.icu API Terms and Developer Guidelines (effective 31 Dec 2026): https://www.intervals.icu/api-terms
- Intervals.icu API Integration Cookbook: https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090
- Uploading planned workouts to Intervals.icu: https://forum.intervals.icu/t/uploading-planned-workouts-to-intervals-icu/63624
- Intervals.icu Workout Builder syntax: https://forum.intervals.icu/t/workout-builder/1163 and https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701
- Intervals.icu Weather Forecasts feature: https://www.intervals.icu/features/weather-forecasts
- Intervals.icu API weather-forecast response shape note: https://forum.intervals.icu/t/api-access-to-intervals-icu/609?page=24
- Intervals.icu weather forecasts on calendar / 3-hourly data: https://forum.intervals.icu/t/weather-forecasts-on-calendar/8447
- IntervalCoach product/features: https://www.intervalcoach.app/en/platform/ai-coaching, https://www.intervalcoach.app/en/how-it-works, https://www.intervalcoach.app/en/intervals-icu
- Enduco product/reviews: https://enduco.app/, https://enduco.app/blog/relaunch-with-strategy-enduco-launches-version-7-featuring-new-technology-and-creator-collaborations, https://appsforstrava.com/app/enduco
- MATS AI Coach/features: https://www.mats.coach/world-class-coach, https://www.mats.coach/features
- **Market scan sources (LeCoach, Coach Watts, AI Endurance, Athletica, TrainerRoad, JOIN, Xert, Humango, TriDot, Nua, etc.): see `MARKET_RESEARCH.md` §6**
- Existing local session-injection pattern: `zettelrobbe-go/README.md` and `zettelrobbe-go/go-proxy/server.js`
