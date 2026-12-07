# CI Evidence Bridge (Budget)

Status: prepared; external write/read round trip must pass before integration.

One-time setup:
1. Create a private repository Galogen4eg/CI-Evidence, initialized with README and a default branch. Do not connect any deployment or CI integration to this repository.
2. Grant the existing ChatGPT GitHub connection read access to that repository.
3. Create a fine-grained GitHub PAT restricted to CI-Evidence only, Contents: Read and write (Metadata read is automatic). Do not grant access to Budget or MONTA. Store the PAT directly as CI_EVIDENCE_TOKEN in Budget CircleCI Project Settings > Environment Variables. Never paste the value into chat, Git, logs, or files.
4. Trigger one evidence-probe job from the prepared source, by creating a uniquely named ci/run/evidence-probe-... branch pointing to a non-skip-ci commit. No application installation or build is needed.
5. Check CircleCI success and independently fetch the new evidence/budget/<source SHA>/<workflow ID>/<build number> branch manifest.json and payload chunks from CI-Evidence. Decode, verify length and SHA-256, inspect the synthetic PNG. Status success alone is not delivery proof.
6. Only after a verified round trip, integrate the bridge with the Overview PR and run a focused overview job once to obtain screenshots and geometry. Existing artifacts from older jobs are not retroactively exported.

Security: only an explicit filename allowlist of local-demo screenshots, matching-revision geometry JSON and numeric TAP totals. No full logs, production screenshots, financial exports or secrets. Full logs remain in CircleCI. The destination must be private and exactly Galogen4eg/CI-Evidence. A new per-job ref is created; default branch is not changed. No force pushes, overwrites, automatic deployment or extra paid service. A missing token is an explicit skipped export in overview and a failure in the probe. Delete/rotate the credential through provider settings if needed.
