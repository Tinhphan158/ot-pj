-- The 12:00–13:00 lunch break no longer counts as overtime. Recompute the stored
-- hours of entries that run through it. Starts at the OT month open when the rule
-- came in (21/12/2026); earlier months are closed and their figures stay final.
UPDATE "overtimes"
SET "hours" = ROUND(
  (
    EXTRACT(EPOCH FROM ("end_time"::time - "start_time"::time))
    - EXTRACT(EPOCH FROM (LEAST("end_time"::time, TIME '13:00') - GREATEST("start_time"::time, TIME '12:00')))
  )::numeric / 3600,
  2
)
WHERE "date" >= DATE '2026-12-21'
  AND "start_time"::time < "end_time"::time
  AND "start_time"::time < TIME '13:00'
  AND "end_time"::time > TIME '12:00';
