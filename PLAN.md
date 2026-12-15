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
| `template_step` | kind, label, duration (min), buffer (min, moves only), move from/to + cargo, sort |

Step kinds: `move` · `pack` · `soundcheck` · `show` · `custom`.
- `show` is the **anchor**.
- A `move` ("Utazás") goes **from one place to another**: `homes` (each person's own address), `practice_room`, `venue`, or a custom address (e.g. a hotel). Cargo: people, gear or both.
- `pack` is one generic "Pakolás"; it reads as Bepakolás / Kipakolás depending on whether a gear move follows or precedes it.
- The default template has 4 moves: homes → practice room (Gyülekezés), practice room → venue, venue → practice room, practice room → homes (Hazaindulás).

### Events
| Entity | Fields |
|---|---|
| `event` | date, title, venue, source template, show start, start point, end mode, previous event, optional **pre-load**, parking, notes |
| `event_step` | event, kind, label, duration, start, **pinned**, skipped, sort; for moves: from/to, cargo, custom place, computed route minutes, `manifest_own` (false = still mirroring its source move) |
| `event_person` | event, person, attending, **goes direct to venue**, travel-mode override, origin override |
| `event_car` | move step, registered car (optional, "Kata autója" without plate), driver, computed route minutes |
| `event_seat` | event_car, person, stop (`home` \| `enroute` \| `none`) |
| `event_bundle` | move step, bundle, event_car |
| `person_move` | move step, person, own travel minutes / note (people not in a car) |

### Gear location & history
| Entity | Fields |
|---|---|
| `bundle_move` | bundle, effective time, to (`practice_room` \| car \| person home), source (`event` + event id/step \| `manual`), by person |
| `change_log` | time, actor (person), entity, entity id, human-readable summary ("Bence: hangpróba 17:30 → 17:45") |
| `route_cache` | key (origin, destination, waypoints, mode, departure bucket), duration, fetched at |

---

## Behaviour rules

### Timeline calculation
1. Creating an event means picking a venue, date, show start, and optionally a timeline template and a gear template.
2. **Anchor = show start.** Steps before it chain backwards, steps after it forwards. **Pinned steps** keep their time and restart the chain.
3. **Band moves** (neither end is `homes`) take the longest car route (with en-route pickups/drop-offs) + buffer, rounded up to 5 min, and shift the whole timeline.
4. **Homes moves** don't shift the band timeline: on the way there each car/person is timed to arrive by the move's end; on the way home each leaves at the move's start.
5. Warn (don't block) on overlaps and on cars over their seat count.

### Moves: who and what goes in which car
- Every move step has its own board: cars (registered with plate, or any person's own car without plate), driver, riders with a stop type, and gear (registered cars only).
- People not in a car travel on their own; their travel time is computed with their mode (transit checked for the actual time; late-night transit gaps give a warning).
- **Mirroring:** a move copies the latest earlier move with the reverse endpoints (stops reversed) until it is first opened or edited. From then on it is independent, and contradictions with its source are shown as warnings ("Kata came with Peti but nobody takes her home").
- **Personal plan per person:** leave home time, pickup ("be ready at"), drop-off and home arrival time. Napom shows these as personal steps before Gyülekezés and after Hazaindulás.

### Gear location tracking
- Every bundle always has a **current location**: practice room, a specific car, or a member's home.
- Location = the latest `bundle_move` whose effective time is now or earlier. Moves come from:
  - **Events** (generated and regenerated on every save): gear goes into its car at the pack before each gear move (or at pre-load), and back to its home location after a move that ends at the practice room or at homes. If the event ends in `continue`, or that pack/move is skipped, the gear **stays in the car**.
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
