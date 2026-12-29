# StayPatch technical report

## Operational question

Can a property accept one more stay by changing only pre-arrival room assignments? A per-night count hides which bookings span several nights. The [channel distribution FAQ](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/22066119732507-Channel-Distribution-FAQ) describes this availability problem. The [reservation guide](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/217997248-Create-a-new-reservation-in-Cloudbeds-PMS) documents split stays. [OPERA Cloud](https://docs.oracle.com/en/industries/hospitality/opera-cloud/22.5/ocsuh/t_managing_reservations_marking_room_as_do_not_move.htm) documents fixed room assignments. These references motivate the model. All inputs here are synthetic. The value of comparing every possible switch night and identifying changes shared across optimal plans remains a product hypothesis.

## Algorithm and limits

The JS module in core.mjs runs identically in the CLI and the static app. Each additional assignment consumes one eligible room for a half-open interval. At each boundary release departures before inserting arrivals. Enumerate every injective mapping of active bookings to eligible rooms. Original rooms are unique among active bookings, so a 3-bit slot per original room identifies the new room, with a separate slot for the request. Zero denotes absence. Only currently active assignments can constrain a future placement.

For equal active mappings keep the lowest rank. A changed booking adds 121 times its weight plus one, once on insertion. With at most 120 changes, any one-point saving dominates every secondary difference. For equal ranks, sum counts, intersect sets of unavoidable changes, union sets of possible changes and retain one complete witness. Counts, sets and witnesses use arbitrary-precision integers. Every partial placement has a unique insertion history, so ties count distinct assignments. A more expensive prefix cannot improve a completion with the same active mapping.

The final empty mapping gives the best continuous plan. Reverse time and check the continuous optimum, count and both sets again. In each sweep save the mappings between removal and insertion at every interior request boundary. For a switch, pair two maps agreeing on every crossing booking but assigning the incoming guest different rooms. Each such pair combines independently. A crossing booking is counted in both costs, so subtract its fixed rank once. Multiply counts and take unions of the two sides’ required sets and possible sets. A change is unavoidable for a pair if either side requires it. Otherwise independent choices can avoid it on both sides. Each full switched plan decomposes uniquely. Merge equal-cost, equal-size alternatives as before. An empty set of pairs certifies infeasibility in this model.

For R rooms there are at most R! live mappings per step. Extension and pair lookup try at most R rooms per state. The two sweeps scan N bookings at T boundaries. Expected map work is O(TN + (N+T) R! R), plus result materialization and variable-width arithmetic. Stored tables take O(T R!) states. The six-room cap matters. Larger properties would need a different performance evaluation. Room lists encode hard eligibility, not soft preferences. Honor all existing commitments through locks. Multiple simultaneous requests, cleaning buffers, revenue, staff workload, physical accessibility checks and incentives to switch are outside the model.

## Evaluation

Failures include any wrong small-instance optimum, count, change set or witness, any silently accepted control, loss against local repair on a common feasible job, stress time ≥5 seconds or process peak RSS ≥384 MiB. The static release requires matching downloads, four widths, no unexpected console or resource errors and no outstanding automated accessibility violations. Reproduction uses Node 24.22.3, Python 3.12.14, Chromium 156.0.8078.79 on Linux x86-64, AMD EPYC 9V74. Times are observations on a shared CPU.

- 22 Node tests include high-index change masks, 120 assignment decisions across the calendar, 5^42 distinct optima, touching intervals, a secondary tie, and a damaged [count](evidence/damaged.json). Run the commands in README. Verifying the damaged file against examples/lodge.json must exit 1.
- [Python enumeration](evidence/reference.txt) independently enumerates complete room vectors and checks every path and witness. Seed 20261229 generates 600 small jobs plus six fixed cases. All 1,282 options agreed, including 272 ties and 10 with different sets of changes among winners. All 14 injected errors were detected, including a valid minimum-weight solution with too many changes.
- [Independent recursion](evidence/exhaustive.txt) covers all non-overlapping two-room, three-night calendars up to ID and row order, with weights equal to length, both lock states and all request intervals and room subsets. All 50,430 options across 30,258 jobs agreed on feasibility, objective, count and change sets. Neither exercise proves arbitrary large-job correctness.

### Matched comparison

[Saved benchmark](evidence/benchmark.json) uses seed 1296127025, 24 warmups, 96 cases per group, 3–6 rooms and 8–19 nights. Each of 24 method orders occurs four times per group. Same input, single thread and no per-method timeout. Timing excludes the separate witness check. The exact call also validates, computes all switch options and counts ties. The simpler methods answer narrower questions. The local method tries every eligible room and moves only conflicting bookings from it. Those bookings cannot overlap each other, so independently choosing any free eligible destination solves this restricted model exactly.

| Method | Yes | Continuous fits missed | False positives | Median ms | p95 ms |
|---|---:|---:|---:|---:|---:|
| Eligible vacancy every night |334|63|65|0.00260|0.01167|
| Same room already free |112|220|0|0.00249|0.01356|
| Local reassignment |252|80|0|0.00435|0.01946|
| Full reassignment |332|0|0|0.07919|1.06214|

The reference for this table is the full model's continuous result. Only the small suites have independent enumeration. Local repair tied the full objective in 235 cases and cost more in 17. The heavily locked group had no local misses. Of the 80 misses, 49 came from two deliberately dense groups with a single eligible room or high occupancy around rotating vacancies. The generator favors difficult conflicts. These rates cannot estimate a hotel's conversion rate.

Allowing one switch added 38 feasible cases and improved the existing-booking objective in 155 already feasible cases. 206 still had no solution. Eight illustrative inputs and outcomes, including ties, misses and failures, are under examples in the benchmark output. The example in the UI has a cost-10 continuous alternative that leaves Ash in place. Its cost-4 plans all move Ash. A required change is relative to optimality for the selected option.

The stress job packs 120 bookings into 24 consecutive batches of five, leaving a rotating vacancy for 42 nights. A fixed room is free for four batches, so continuous cost is 20, with six choices. Switching inside a batch is impossible. After i batches, let r be i modulo six. When r is positive the best first room gains one extra free batch and the best last room comes from the complementary set, yielding cost 19 and r(6−r) paths. At complete cycles all 30 distinct ordered pairs tie at cost 20. The script checks all 42 results against these formulas. Observed 24 feasible options, 39.33 ms solve and 83,416 KiB peak RSS for the benchmark process.

## Browser and packaging

Run after the core checks with chromium on PATH. Use fresh output names. The two ZIP builders use explicit file lists. The source manifest covers the files inside it. The site contains only first-party runtime files, the synthetic example, MIT license and .nojekyll.

```sh
python3 -I -B release.py ../source.zip
python3 -I -B release.py --site ../site.zip
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
```

[Browser replay](evidence/browser.txt) stages the actual project subpath, checks HTML and assets, exercises both languages, touch emulation, keyboard, invalid data, locks, maximum input, reset and reload. It reconstructs intervals from calendar cells and compares downloads with CLI and Python checks. A delayed example cannot replace an applied user calendar. Regression tests cover pasted 120 nights and an unsafe CSV code. [Twelve axe scans](evidence/axe.txt) at 320 and 1366 px found no violations for the selected WCAG 2.0/2.1 A/AA rules. Unresolved contrast checks were recalculated from rendered colors with a 4.5 threshold. No physical phone, assistive technology or hotel field trials.

No runtime dependencies. Test-only packages are Playwright (Apache-2.0), greenlet (MIT and PSF), pyee (MIT), typing_extensions (PSF) and axe-core (MPL-2.0). No third-party packages, fonts, images or customer records are bundled.
