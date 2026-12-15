# Tourvatis — Implementation Plan

> Shared understanding document. Drafted: 2026-12-14. Status: **confirmed — building steps 1–2**.

Band logistics for a single gig day (or a short chain of gigs): when to meet at the practice room,
which car carries which gear and which people, when we reach the venue, soundcheck / show / pack-out,
when we are back and when the day ends. Small app, ~5–10 users, Hungarian UI.

---

## Stack

| | |
|---|---|
| Framework | Next.js 16 (App Router, Server Components + Server Actions), TypeScript |
| Styling | Tailwind CSS 4 · shadcn/ui · clsx + tailwind-merge + CVA · lucide-react (same as csendhaboritas) |
| Database | Postgres on Neon (via Vercel Marketplace) · Drizzle ORM + drizzle-kit migrations |
| Validation | zod |
| Drag & drop | @dnd-kit (with tap-to-move fallback on mobile) |
| Maps | Google Routes API (`computeRoutes`, traffic-aware, departure time) · Places API (New) autocomplete for addresses |
| Dates | date-fns + date-fns-tz, all times in `Europe/Budapest` |
| Deploy | Vercel · @vercel/analytics |

---

## Access & identity

- **One shared password** (`SITE_PASSWORD` env). `proxy.ts` checks an HMAC-signed cookie and sends users to `/belepes` if it's missing.
- After login: **"Ki vagy?"**, a list of members you pick once per device (stored in a cookie, switchable in the header). Not security, just convenience. It drives *Napom* and the change log.
- **Everyone can edit everything.** Last save wins, with no conflict handling.

---

## Domain model

### Master data
| Entity | Fields |
|---|---|
| `person` | name, role (`member` \| `crew`), phone, home address + lat/lng, default travel mode (`DRIVE` \| `TRANSIT` \| `BICYCLE` \| `WALK`), active |
| `car` | owner (member), license plate, model, seats (incl. driver), notes |
| `bundle` | name, home location (`practice_room` \| a person's home), notes |
| `bundle_item` | bundle, name, sort (contents list, informational only) |
| `venue` | name, address + lat/lng, parking notes, contact name, contact phone, notes (map link derived from coordinates) |
| `settings` | practice room address + lat/lng, default buffers |

### Templates
| Entity | Fields |
|---|---|
| `template` | name, end mode (`return` \| `continue`) |
| `template_step` | kind, label, duration (min), buffer (min, drive steps only), sort |

Step kinds: `meet` · `load` · `drive_out` · `load_in` · `soundcheck` · `show` · `load_out` · `drive_back` · `unload` · `finish` · `custom`.
`show` is the **anchor**. `drive_*` durations come from the Routes API, plus the template's buffer.

### Events
| Entity | Fields |
|---|---|
| `event` | date, title, venue, source template, show start, start point (`practice_room` \| `previous_event` \| custom address), end mode, previous event (for chains), optional **pre-load** (start time, duration) on an earlier day, notes |
| `event_step` | event, kind, label, duration, start time, **pinned**, skipped, sort |
| `event_person` | event, person, attending (default: all active members), **goes direct to venue**, travel-mode override, origin-address override, computed leave time |
| `event_car` | event, leg (`out` \| `back`), car, driver, computed route duration |
| `event_car_stop` | event_car, sort, type (`pickup` \| `dropoff`), person, address + lat/lng, computed time |
| `event_seat` | event_car, person |
| `event_bundle` | event, leg, bundle, event_car |

### Gear location & history
| Entity | Fields |
|---|---|
| `bundle_move` | bundle, effective time, to (`practice_room` \| car \| person home), source (`event` + event id/step \| `manual`), by person |
| `change_log` | time, actor (person), entity, entity id, human-readable summary ("Bence: hangpróba 17:30 → 17:45") |
| `route_cache` | key (origin, destination, waypoints, mode, departure bucket), duration, fetched at |

---

## Behaviour rules

### Timeline calculation
1. Creating an event means picking a template, venue, date and show start. Steps are copied from the template.
2. **Anchor = show start.** Steps before it chain backwards (each ends where the next begins). Steps after it chain forwards.
3. **Pinned steps** (edited by hand, shown with a pin icon) keep their time and restart the chain from themselves. Changing the show start, venue or durations recalculates only unpinned steps. A pin can be removed.
4. `drive_out` = **the longest outbound car route** (practice room → that car's en-route pickups → venue) + buffer, rounded up to 5 min. **A detour between the practice room and the venue shifts the whole band timeline.**
5. `drive_back` works the same way, using the longest return route (including drop-offs).
6. Warn (don't block) on overlapping/negative gaps and on a car over its seat count.

### Personal departures (separate "personal" lane, not part of the band timeline)
- **Picked up by a car:** "Be ready at HH:MM" (pickup time from that car's route).
- **Driver with pickups before the practice room:** leave home = meet − (home → pickups → practice room) − buffer. **These pickups do not shift the band timeline.**
- **Everyone else:** leave = meet − travel time (their mode, home or overridden origin) − buffer.
- **Goes direct to venue:** leave = `load_in` start − travel time (home/origin → venue) − buffer. Skips the practice room entirely.
- Home address and travel mode are defaults, overridable per event.

### Cars, seats, pickups
- Each event has an **outbound** and a **return** board: one column per car, plus an "unassigned" pool of people and bundles. Drag and drop, or tap to move.
- The owner is the default driver; anyone can be set as driver. Cars from any member can be added to an event.
- Pickup stops are added per car (a person picked up from home, or at an address along the way). Non-members (crew) are saved people and can have pickups too.
- **Return defaults to a mirror of outbound:** same cars, seats and gear, and people picked up from home are dropped off at home. It can be edited, or reset to empty ("újrakezdés").

### Gear location tracking
- Every bundle always has a **current location**: practice room, a specific car, or a member's home.
- Location = the latest `bundle_move` whose effective time is now or earlier. Moves come from:
  - **Events** (generated and regenerated on every save): at `load` → into the assigned outbound car; at `load_out` → into the assigned return car; at `unload` → back to the bundle's home location. If the event ends in `continue`, or `unload` is skipped, the gear **stays in the car**.
  - **Manual moves**, by anyone, at any time.
- **Planning a new event:** the outbound board is pre-filled from each bundle's projected location at that event's start (gear already in car A → assigned to car A). If someone reassigns it anyway, the event shows a move instruction: "Basszusláda: A → B, a próbateremben".
- **Gear at a member's home travels with that member:** it goes automatically into the car carrying that member, or shows "X hozza" if they travel on their own. On return it goes back home with them.
- No item checklist ticking. Moving bundles into cars on the board is enough.

### Pre-load the day before
- An event can have an optional **pre-load block** (date + time + duration, e.g. the evening before). It is outside the duration chain and shown at the top of the timeline.
- Gear moves into the outbound cars at pre-load time. On the gig day the `load` step is skipped automatically.
- Gig day: people either still meet at the practice room (`meet` → `drive_out` as usual), or cars go **direct** from their drivers' homes (driver marked "goes direct"; the car's route is driver home → pickups → venue, timed to reach `load_in`). If every car goes direct, `meet` / `drive_out` are skipped.
- Unloading on a later day is just the gear staying in cars (skip `unload`) followed by a manual move, or by the next event's flow.

### Chained gigs (no pack-out in between)
- An event with end mode `continue` has no `drive_back` / `unload`. Gear stays in cars.
- An event with start point `previous_event` starts from the previous venue or a custom address (e.g. a hotel). Cars, seats and gear are pre-filled from the previous event's return board.

---

## Screens (Hungarian)

```
/belepes                 → password
/ki-vagy                 → pick who you are
/                        → Napom: next event — my leave time, my car (plate), driver, seat, my gear, band timeline
/esemenyek               → event list (upcoming / past)
/esemenyek/uj            → create from template (venue, date, show start)
/esemenyek/[id]          → tabs: Menetrend · Autók (out/back boards) · Emberek (attendance, personal times) · Cuccok
/cuccok                  → bundles, contents, current location, manual move, move history
/autok · /emberek · /helyszinek · /sablonok
/naplo                   → change log
/beallitasok             → practice room address, default buffers
```

Mobile-first. *Napom* is the primary screen. Editing screens work on phones but are also comfortable on desktop.

---

## Build order

1. ✅ Scaffold (Next 16, Tailwind, shadcn, Drizzle + Neon), password proxy, "Ki vagy?"
2. ✅ Master data CRUD: people, cars, bundles (+items), venues, settings, address autocomplete
3. ✅ Templates + event creation + timeline engine (pure function with unit tests: anchor, pins, warnings). Times are computed on read; only pinned times are stored.
4. ✅ Routes API integration + cache, drive steps, personal departures (stored on the event; recomputed on edits and via "Menetidők frissítése")
5. ✅ Car boards (outbound/return, pickups with Google-optimized order, mirror/reset, gear per car)
6. ✅ Gear moves (event-generated + manual), projected location, pre-fill, move instructions
7. ✅ Chained events (start from the previous venue or a custom address, pre-filled board)
8. ✅ Napom view (both trips, who rides with you, venue quick links, end of day, later gigs), change log (filters, day headers, links, per-event list)
9. ✅ Deploy to Vercel (push to main; production deploys apply migrations)

## Out of scope (v1)
Personal accounts, calendar export (.ics), packing checklist ticking, notifications, offline mode, edit-conflict handling.

## Open points
- Assumption: all active members attend by default, toggled per event. Crew are added per event.
- Infra: set up by you, with guidance. Code uses `.env.local` placeholders until the keys exist.
10. ✅ Weather at the venue (Google Weather API): hourly within 48 h, daily up to 10 days, on Napom and the event page
11. ✅ Profile pictures (people, cars, gear; resized in the browser, stored in Postgres, served from `/kep/<id>` behind the password)
12. ✅ Gear sizes (S/M/L) and boot space per car: a seat holds 1 large / 2 medium / 4 small; gear beyond the boot takes passenger seats, with an informative warning only
13. ✅ Gear templates (`gear_template`) and per-event gear list (`event_need`); timeline and gear templates are both optional when creating an event
14. ✅ Colour system: indigo brand, one colour per car (chosen or automatic), timeline phases (travel sky, gear amber, soundcheck teal, show violet), avatars; colour is never the only cue
