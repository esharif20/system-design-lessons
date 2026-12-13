# Open questions

None open.

## Answered

- **stadium-requests: does its top reference really hold?** (Raised and answered 13 Dec 2026, lane c.) Yes. Its
  queue fills at 150% and its database is full during the test, yet every check passes, and that is right: the
  whole crowd asks within the 10 seconds the test runs, and the check allows a wait of 60 seconds. At about
  4,000 rides a second the backlog is some 10 seconds of work once the crowd has asked. The model, the checks
  and the reference stay as they are. Run for real was wrong to call it falling behind; it now judges a backlog
  by the wait the test allows.
