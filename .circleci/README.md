# Budget CI — controlled runs

Normal branches: CircleCI default `off`; no CircleCI jobs.
To request a package run without a CircleCI API token, create a dedicated branch from the exact candidate and push one intentional commit.
- `ci/run/checks-<id>`: existing critical financial/CI tests.
- `ci/run/overview-<id>`: overview targeted tests, Vite preview, populated local-demo screenshots at 390 and 1440 in light/dark.
- `ci/run/full-code-<id>`: TypeScript, four-timezone date tests, full existing code regression and build. Only explicitly before release.
Manual pipeline parameters `checks`, `overview`, `full-code` still work; explicit non-off mode takes precedence over branch routing.

Keep run branches out of pull requests. Existing GitHub Actions trigger for main / PR to main; leave mandatory release and Firebase gates intact until equivalent replacements are actually verified. A CircleCI job success is not a full release gate or visual approval. Check exact commit status through GitHub; view logs and artifacts in CircleCI. No production access or credentials are required for the local demo browser. Do not retry failed jobs without evidence or corrections. Free plan credits are shared; verify actual account usage separately.
