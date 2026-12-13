# Open questions

- **stadium-requests: does its top reference really hold?** (13 Dec 2026, lane c.) On the base size's first
  case ("The final whistle", 16,000 requests a second), one event run (seed 1, 50,000 requests) passed every
  check while showing the queue 150% busy and "Rides and drivers" 100% busy. The steady model has that
  database at 201%. Run for real now says "Doesn't hold" for this reference, with 8,000 rides a second
  arriving and about 3,950 finished, so a learner can see that beside checks that all pass. To find out:
  whether the run is too short for the backlog to show, and whether the checks should catch it.
