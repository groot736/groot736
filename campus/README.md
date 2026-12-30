# Campus Lab

This is the source for the shared [Seatline](https://campus-lab-groot736.auralbasin4.chatgpt.site/seatline/) and [UniLib](https://campus-lab-groot736.auralbasin4.chatgpt.site/unilib/) portfolio experiences. Both run as a single Worker with a SQLite-compatible D1 binding named DB. The [gallery](../showcase) also builds standalone browser editions for offline-style demonstrations.

Use Python 3, curl and Node 24. Run `npm test` here to fetch the pinned frontend assets, assemble worker/index.js and exercise the API against an in-memory SQLite store. Schema migrations live in drizzle/. Apply those to a dedicated empty database before serving the worker. The application never requests real student or payment data.

The seat API makes a conditional insert for all requested seats in a single statement. The library uses a transactional batch for expiry and stock checks. Only anonymous selections and random session identifiers are recorded. Holds and loans auto-expire so the next visitor can try the same flow.

The full [Python service](https://github.com/groot736/Seatline) uses Redis and PostgreSQL. The [React and Express application](https://github.com/groot736/smart-library-manager) adds named accounts, roles, queue review, fine calculations and longer loans.
