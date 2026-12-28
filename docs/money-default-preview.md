# Money 4.1: default-on preview only

This trial does not change the default production interface.

- Vercel Preview of `design/money-4-1-i01` opens Money by default. Set `VITE_MONEY_PILOT=0` to disable this branch override. Other branches retain their existing defaults.
- Standard development and build keep the opt-in rule: Money is available in dev or with `VITE_MONEY_PILOT=1`, and starts only with `?money=1`.
- To preview the default-on behavior locally, build using `VITE_MONEY_PILOT=1 npx vite build --mode money-preview --outDir dist-money` and serve that directory with Vite preview. A Vercel Preview may use the same build command; the mode does not turn the default on when `VERCEL_ENV=production`.
- Without a query the trial starts in Money. «Старый интерфейс» sets `?money=0` in the current URL. Refreshing that URL keeps the old interface. Re-entering sets `?money=1`. Existing query parameters and the fragment are preserved. No financial preference, ledger, or account data is written.
- Visiting a fresh URL without `money`, including a new PWA launch, follows the build default. The fallback is a URL choice, not a preference synced across devices.
- The demo notification browser check covers matching and missing event links and disabled Plans navigation. It does not claim delivery by any live integration.
