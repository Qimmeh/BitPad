---
name: codebase-review
description: Review the BitPads codebase for concrete correctness, data-loss, security, and reliability defects. Use for requested code reviews of this repository; do not use for routine feature implementation.
---

# BitPads code review

Review changes or the requested codebase scope for demonstrable defects. Report only actionable findings, ordered by severity, with file and line references and a short failure scenario. If no defects are supported by evidence, say so. Do not edit product code as part of a review.

## Project context

BitPads is a local-first Electron desktop and browser app. The Electron main process persists notes and folders as JSON, the preload exposes a narrow IPC bridge, the renderer uses IndexedDB in browsers, and Supabase sync runs in the renderer with user-scoped data. React state is managed in Zustand. Imports include Notability and course/document files.

## Review approach

- Read repository instructions and inspect the relevant call paths, not just changed lines. For a broad review, cover Electron IPC and window security, local/browser persistence and migration, Supabase auth/RLS/sync and deletion behavior, import parsing, and note/canvas state updates.
- Trace inputs across trust boundaries. Check IPC argument validation and path construction, renderer exposure, imported archive handling, and user/session ownership of remote records.
- Follow async persistence and sync operations for races, partial failure, stale state, and data loss. Check whether timestamps and merge rules agree across local and remote storage.
- Verify each suspected issue against callers and types. Avoid speculative hardening suggestions, style comments, and findings that depend on unsupported assumptions.
- Do not change code or run tests unless the user separately asks for fixes or verification. Reading files and static inspection are sufficient for a review.

## Finding format

For each finding include severity, a concise title, the affected file and line, the concrete trigger, and the user-visible or security impact. Keep each finding to one underlying issue. If scope or environment prevents validating a concern, label it as a limitation instead of presenting it as a confirmed bug.
