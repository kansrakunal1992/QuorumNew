# Sprint 3 — optional lean/priority, business priorities, funnel events

## SQL to run (both additive; deploying the app first is safe)
1. `supabase/sprint_instinct_skipped_v1.sql` — adds `sessions.instinct_skipped` (default false). Until it runs, a person who skips the
   lean still gets their session, but the session page asks "where are you leaning?" as it always did.
2. `supabase/sprint_business_priorities_v1.sql` — widens the `optimization_priority` check so `revenue`, `customer_retention` and
   `execution_risk` can be stored. Until it runs, those three are saved as `other` (a warning is logged), nothing else is affected.

## What a skipped answer looks like in the data
| Person did | `initial_instinct` | `instinct_skipped` | `optimization_priority` |
|---|---|---|---|
| answered both | accept / reject / unsure | false | a value |
| skipped the lean | NULL | true | a value, or NULL |
| skipped the priority | accept / reject / unsure | false | NULL |
| tapped "Not sure yet" | `unsure` | false | … |
`unsure` is only ever a choice the person made. The prediction needs both, so it is simply not started when either is missing.

## New events (counts, timings, booleans only)
`verdict_shown` (`live`, `ms_to_verdict` for a run that streamed in front of the person), `record_save_clicked`, `record_saved`,
`record_save_failed`, `tour_offer_shown`, `tour_offer_accepted`, `tour_offer_dismissed`. `council_launch_requested` now also carries
`priority_saved`. Time to first useful response is the existing `api_ms` on `intake_step_shown`; time to full verdict is `ms_to_verdict`.

Funnel steps and where they are recorded: landing view and CTA click are on the website (separate codebase); app arrival =
`landing_view`; first message = `decision_started`; first question shown = `intake_step_shown`; Convene = `council_launch_requested`;
verdict shown = `verdict_shown`; save = `record_save_clicked` → `record_saved`.

## Removing the anonymous test run (look first, delete second)
The test run was anonymous, so it has a `device_id` and no `user_id`. Find it by time window:
```sql
select device_id, min(created_at) as first_seen, max(created_at) as last_seen, count(*) as events
from events
where user_id is null
  and created_at between '2026-12-01' and '2026-12-09'      -- set the window of the test
  and event in ('decision_started', 'decision_checkpointed')
group by device_id
order by first_seen;
```
When you are sure which `device_id` it is, review what would go, then remove it:
```sql
select event, count(*) from events where device_id = '<device_id>' group by event order by 2 desc;
-- delete from events where device_id = '<device_id>';
```
(The session and its record live in `sessions`; leave them, or delete by that session's id if you want it gone completely.)
