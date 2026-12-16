# BitPads code review — 2026-12-10

The original review findings and their fixes. The web build was deployed to Vercel and reviewed again.

## Findings and resolution

1. **[P2] Deleted folders could return after sync — fixed.** Folder deletes now persist local tombstones, sync them through `folder_deletions`, and filter deleted folders from remote merges.
2. **[P2] IPC IDs could escape storage directories — fixed.** Electron note and folder paths now reject IDs outside the generated ID character set and confirm the resolved file stays in its storage directory.
3. **[P2] Workspace reset could restore synced copies — fixed.** Reset now tombstones every in-memory and persisted note and folder before deleting local records, so sync removes cloud copies too.
4. **[P2] A late note load could overwrite another note's strokes — fixed.** Async loads now check both a request sequence and the active note before applying data.

## Post-deploy review

Static review of the fix diff found no additional confirmed defects. `npm run build` passed. The production Vercel deployment reached READY; the production page and updated JavaScript asset returned HTTP 200, and the live asset contains the folder tombstone logic. The Supabase table was verified with RLS enabled and the owner-scoped policy present. Vercel reported no runtime error clusters in the last hour. The repository builds Electron installers locally, but has no configured publisher or update channel; the IPC path validation fix is in the source/build and was not published as a new desktop installer.

## Sync data-loss incident review — 2026-12-10

The user reported notes reverting or clearing during sync and unexpected conflict copies. Review traced two confirmed data-loss paths:

1. **[P1] Cloud conflict resolution replaced the device's original note — fixed.** In `frontend/src/lib/supabase.ts`, when no trustworthy sync baseline existed, and when both local and remote versions changed, sync selected the cloud version under the original note ID and copied the local version to a new conflict ID. The original therefore appeared to revert. Conflict resolution now keeps the device version under its existing ID and saves the remote version as the conflict copy. A failed conditional write now rereads and preserves the latest remote version as the copy.
2. **[P1] Applying a sync snapshot could discard edits made during the request — fixed.** In `frontend/App.tsx`, the sync effect persisted and installed a merge built from a pre-request snapshot, even if the user edited a note while cloud operations were pending. Sync now compares live note and folder versions to the snapshot, persists any in-flight edits after the merge writes, and reconciles Zustand state without replacing newer values.

The post-deploy review rechecked these conflict and async-apply paths. Vercel production deployment `dpl_J6X3TWwbewkcTYSa8Rh8iJnNaTTy` reached READY on `bitpad-six.vercel.app`; the production page and updated JavaScript asset returned HTTP 200, and the bundle includes the conflict-copy preservation logic. Vercel reported no runtime errors in the selected one-hour window. The existing browser tab must reload to receive this bundle; deployment does not replace JavaScript already loaded in an open tab. This review did not inspect or modify user note contents, and existing conflict copies were left intact for recovery.

## Repeated notes follow-up review — 2026-12-10

The screenshots show repeated note cards, but do not establish that each is empty: “0 strokes” only counts ink, and imported page backgrounds can still contain content. The black previews also cannot confirm note contents without inspecting the user's local records, which this review did not do.

1. **[P2] Multiple tabs could create repeated conflict copies — fixed.** The in-flight sync guard was scoped to one React app instance, while browser tabs share IndexedDB. Two tabs could therefore observe the same conflict and each insert a new randomly-ID'd copy. Sync now uses the browser Web Locks API to serialize tabs, and the conflict copy ID is deterministic for the source note's remote revision and content hash. Existing copies remain untouched.

Post-deploy review confirmed the production alias serves deployment `dpl_Haj63jQoMS46H2vFPvmo5jULkMa7`; the page and updated JavaScript returned HTTP 200. The live bundle contains the cross-tab lock and deterministic conflict-copy path. `npm run build` and `git diff --check` passed, and Vercel reported no runtime errors in the selected one-hour window. An already-open tab still runs its old bundle and must be closed or refreshed to stop using the pre-fix sync code.
