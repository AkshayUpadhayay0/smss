# Push plan (prepared, NOT run)

**Branch facts as of 2 Dec 2026 (read from the local repository; nothing was fetched, so the remote itself was not asked). The plan below is unchanged; it was written for the branch layout of 1 Dec.**
- `30_nov` no longer exists as a local branch. Its commits are on `main`: the reflog shows `merge 30_nov: Fast-forward`, so `main` is now `ac323e9` (the last 30_nov commit, "School toggle never touches the school login"). The plan below still speaks of `30_nov` (tip `3a42704`) and of `main` at `4441138`; both names of that layout are out of date.
- `main` and the local `origin/main` are the same commit (`ac323e9`): `main` is ahead of `origin/main` by 0 and behind by 0 (according to the local remote-tracking ref, which says `main` has been pushed there; whether GitHub still agrees was not checked).
- The local remote-tracking refs are `origin/main` and `origin/oct_21` (`a0df638`); `oct_21` is still listed.
- The current branch is `02_Dec` (tip `f0d326d`). It contains everything on `main` and two commits `main` lacks: `9a554be` (year-scoped masters design doc) and `f0d326d` (registration creates the current academic year, year-name rule, setup routes without a default year). `main` has nothing `02_Dec` lacks.
- The Stage S secret-removal commits are all on `main`, on `origin/main` (local ref) and on `02_Dec`: `d085d8a` (secrets out of committed config), `dbf6072` (DB password and JWT key removed from appsettings.json), `5a8ff65` (gitleaks config and pre-commit hook), `382fd63` (stricter scan, hook and ignore rules, CI workflow), `57b4534` (Stage S: secrets out of tracked config). Their hashes are the original ones, so the history rewrite described below has NOT been applied to this local repository.

**Updated 1 Dec 2026 for the new branch reality.** `30_nov` (tip `3a42704`) is the newest work and contains every other branch. `main` (`4441138`, equal to `origin/main`) already holds everything up to 28 Nov, including every commit of the old 10-PR split (all 24 hashes quoted in section 11 are ancestors of `main`). History: `24_nov` is an ancestor of `main` (`main` is `24_nov` plus 13 linear commits, no merges); `main` is an ancestor of `30_nov` (6 more commits); `24Nov` and `origin/oct_21` are ancestors of everything. **No branch holds a commit that `30_nov` lacks.** So: the rewrite must cover all refs in one run (section 1), and the PR plan collapses to one PR (section 11).

Do nothing in this file until the GitHub repository is **private** and every secret is **rotated**. Nothing here has been run against the real repository. The rewrite and the verification were proven only on scratch clones (27 Nov: 331 commits in, 316 out; **1 Dec, with `30_nov`: 353 in, 338 out, `RESULT: ALL CHECKS PASSED`**). Background: `Docs/security-runbook.md` (sections 0 to 3), `Docs/deploy-order.md` (database scripts in order).

## RUNBOOK: the exact order for the real repository (decided 1 Dec 2026)
**Decisions:** only `main` and `30_nov` survive on GitHub; `oct_21`, `24Nov`, `24_nov`, `28_Nov` are never pushed and are deleted on the remote; one PR `30_nov` into `main`, no split.
**GATE: do not start until section 0 is done and you have checked it (repository Private, every old secret rotated, new values in use, refresh tokens revoked).** As of this writing the rotation is NOT confirmed. Run each block in PowerShell; every step says what to check before the next one. `<date>` = today, for example `2026-12-02`. Folders under `E:\SecurityBackup` are outside the project and outside any synced folder.

**A. Offline backup of the UNREWRITTEN repository (read only)**
```
mkdir E:\SecurityBackup
cd E:\05_Smss\smss
git status --short                                   # must print nothing; commit or stash first
git fetch origin                                     # makes origin/main and origin/oct_21 current
git ls-remote origin > E:\SecurityBackup\remote-refs-before.txt
git bundle create E:\SecurityBackup\smss-unrewritten-<date>.bundle --all
git bundle verify E:\SecurityBackup\smss-unrewritten-<date>.bundle
```
Check: `verify` ends with `... is okay`, the file is non-empty, and `remote-refs-before.txt` lists the remote branches (you need those hashes for step F). **The bundle holds every old secret and the old database dumps. Keep it offline, never in a synced folder, never upload it, and delete it once you have verified that all rotated secrets work and nothing needs the old state (after step G).**

**B. Rewrite ALL refs in one run, then verify (scratch mirror; the real repository is only read)**
```
python scripts\rewrite-history.py E:\05_Smss\smss E:\SecurityBackup\rewrite-<date>
python scripts\verify-rewritten-history.py E:\SecurityBackup\rewrite-<date>\rewritten.git E:\SecurityBackup\rewrite-<date>\original.git
```
Needs `pip install git-filter-repo`. **Go only if** the last line is `RESULT: ALL CHECKS PASSED`, there is no `FAIL` line, `refs` lists exactly `24Nov 24_nov 28_Nov 30_nov main oct_21`, and the tips of `main`, `30_nov`, `24_nov`, `28_Nov` say `identical`. **STOP if:** any `FAIL`; no `RESULT` line; a missing branch; `main` or `30_nov` not `identical`; a tip lists a removed or changed file other than those named in section 1; `git fsck` fails; or the work folder was not empty. Do not edit the output to proceed; fix the cause and rerun in a new folder. (1 Dec scratch run: 353 commits before, 338 after.) Then: `git --git-dir=E:\SecurityBackup\rewrite-<date>\rewritten.git log --oneline main..30_nov` lists the same 6 subjects as `git log --oneline main..30_nov` in `E:\05_Smss\smss`. Optionally build from a clone (section 3).

**C. Force-push `main`, push `30_nov` (irreversible; only with your word)**
```
cd E:\SecurityBackup\rewrite-<date>\rewritten.git
git remote add origin https://github.com/AkshayUpadhayay0/smss.git
git push --force origin main
git push origin 30_nov
git ls-remote origin refs/heads/main refs/heads/30_nov     # each hash must equal: git rev-parse main / 30_nov in rewritten.git
```
If GitHub rejects the `main` push (`protected branch hook declined`, or "force pushes are not allowed"): Settings, Branches (or Rules, Rulesets), open the rule for `main`, **temporarily** allow force pushes (or add yourself to the bypass list for this one push); run the push again; then **restore the rule exactly** and confirm it is back on. Do not use `--mirror`, do not push `refs/pull/*`, and do not push any old branch.

**D. Delete the old remote branches (only those that exist there)**
```
git ls-remote --heads origin                         # lists what is on GitHub now
git push origin --delete oct_21                      # run one line per branch that the list above shows:
git push origin --delete 24Nov
git push origin --delete 24_nov
git push origin --delete 28_Nov
git ls-remote --heads origin                         # must show ONLY main and 30_nov
```
A name that is not in the list is skipped (the command would only say "remote ref does not exist"). Open pull requests from those branches close by themselves.

**E. The pull request (one PR, no split)**
```
gh pr create --repo AkshayUpadhayay0/smss --base main --head 30_nov --title "Student search and picker, form polish, late-fee settings page, manual purge-all-schools script" --body-file <file with the section 11 description>
```
Check: the PR shows exactly 6 commits and 54 files, CI runs, no secret-scan alert. Merge only after review. Re-enable secret scanning, push protection and CI as in section 8.

**F. GitHub Support request (purge old objects and cached views)**
Send the text of section 7. Put in it the old hashes from `E:\SecurityBackup\remote-refs-before.txt` (all of them, including the deleted branches), and add: "Branches oct_21, 24Nov, 24_nov, 28_Nov were deleted on <date>; please remove their cached views and `refs/pull/*` too." Check: you have a ticket number; repeat the search for a secret fragment and for `smss-db` on GitHub after they confirm. Tell them if a fork exists (a fork keeps the old objects and must be deleted).

**G. Everyone re-clones; nobody pulls**
Every other copy must be **re-cloned, never pulled, fetched-and-merged or rebased**, otherwise the old history (with the secrets) flows back and the next push re-publishes it:
* other developer machines: commit or `git format-patch` local work, then `git clone https://github.com/AkshayUpadhayay0/smss.git smss-new`, re-apply the patches with `git am`, delete the old clone (section 9);
* CI and any build or deploy service connected to the repository: delete its workspace and cache, remove any stored checkout, let it do a fresh clone (or disconnect and reconnect the repository); check that its first build runs `30_nov` or `main` from the NEW history;
* your own folders (Visual Studio, Angular, mobile): section 10, which now checks out `30_nov`;
* hosting or Dependabot style integrations that keep their own copy: reconnect or refresh them the same way.
Check: `git log --oneline -1 main` in each new clone equals the hash in `git ls-remote origin refs/heads/main`. When all of that works, delete `E:\SecurityBackup\smss-unrewritten-<date>.bundle`, `original.git` and `remote-check` (sections 8 and 6).

Sections 0 to 10 below give the detail behind each block.

## 0. Before anything (you, not scripts)
1. Repository set to **Private** on GitHub (Settings, Danger zone). Pause branch protection only if it blocks the force push (step 5); switch it back on in step 8.
2. Rotate every secret that was ever in the history (runbook sections 0 to 2): the database password, `Jwt:Key`, the Gmail app password, the super admin setup key, any WhatsApp/Meta tokens. Put the NEW values in user-secrets / environment variables only. Restart the API. Revoke all refresh tokens (everyone signs in again), as in the runbook.
3. Make sure `smss-api` is **not running from the folder** you are about to replace, and close the Visual Studio solution.
4. Save the remote state first: `git ls-remote origin > E:\SecurityBackup\remote-refs-before.txt`.

## 1. Rewrite on a scratch mirror (does not touch the real repository). ONE run, ALL refs
The script rewrites every branch and tag in a single pass (`main`, `30_nov`, `24_nov`, `24Nov`, `28_Nov`, and `origin/oct_21` turned into a branch), so the new hashes of a shared ancestor are identical on every branch and the branches stay consistent with each other. Never rewrite one branch separately, and never push a branch from a different rewrite run than `main`. (`28_Nov` is a local branch at the same commit as `main`; delete it locally first if you do not want it published.)
```
cd E:\05_Smss\smss
git fetch origin
python scripts/rewrite-history.py E:\05_Smss\smss E:\SecurityBackup\rewrite-<date>
python scripts/verify-rewritten-history.py E:\SecurityBackup\rewrite-<date>\rewritten.git E:\SecurityBackup\rewrite-<date>\original.git
```
Needs `pip install git-filter-repo`. The first script only clones FROM the working copy. It removes `Docs/demo-credentials.txt`, `Docs/smss-db*`, `Docs/~$*`, `smss-api/smss-api/uploads`, `uploads-private`, every `.vs` folder, and replaces every secret value that any tracked appsettings file ever held (read from the history itself; never printed) with `REDACTED-SECRET` (a connection-string password only after `Password=`). Remote-only branches (`oct_21`) become branches; remote refs and the origin link are dropped. If a secret was never committed in a tracked config file but must go, put it on one line in a text file and add `--extra-secrets-file <file>`.

**Stop unless the verify script prints `RESULT: ALL CHECKS PASSED`** (banned paths, old secret values in files and commit messages, key/token patterns, same branches, tip-tree differences listed per branch, `git fsck`). Expected tip differences (1 Dec run): `main`, `30_nov`, `24_nov`, `28_Nov` identical; `24Nov` differs only in `appsettings.json`; `oct_21` loses the 7 dump/upload files; commits 353 before, 338 after (15 commits that only added removed files disappear). Optional second opinion: `gitleaks git <rewritten.git> --no-banner`.

`original.git` still holds every secret. Keep it offline (not in a synced folder), delete it only after step 9.

## 2. Where `30_nov` and the older branches go
All branches are rewritten in the same pass, so `30_nov` (and `24_nov`) already exist in `rewritten.git` with the same content and the same order; **only the hashes change** (every hash below is the OLD hash). Find a boundary in the new history by subject, never by old hash:
```
git --git-dir=<rewritten.git> log --oneline --grep="<first words of the subject>" 24_nov
```
Nothing needs to be re-created by hand. Re-run `git log --oneline main..30_nov` in the rewritten mirror and check it lists the same 6 subjects as `git log --oneline main..30_nov` in the real repository.

## 3. Check the rewritten mirror really builds (scratch)
```
git clone E:\SecurityBackup\rewrite-<date>\rewritten.git E:\SecurityBackup\verify-clone
cd E:\SecurityBackup\verify-clone; git checkout 30_nov
```
Run the usual scratch builds and tests from this clone (`dotnet build`, `npm ci && ng test`, `npm ci && npm test` in smss-mobile). `TrackedConfigHasNoSecrets` must pass. It will not have the ignored files (uploads, user-secrets), which is expected.

## 4. Add the remote to the rewritten mirror
```
cd E:\SecurityBackup\rewrite-<date>\rewritten.git
git remote add origin https://github.com/AkshayUpadhayay0/smss.git
```

## 5. Force push (this is the irreversible step; only with your word)
Order matters; `main` first, since the PRs are opened against it.
```
git push --force origin main
git push origin 30_nov                # new branch: the PR source of section 11
# Old branches (oct_21, 24Nov, 24_nov, 28_Nov): decided 1 Dec, NOT pushed; deleted on the remote in runbook block D.
```
Then the PR branches of step 7 (plain pushes, new names). Do **not** use `--mirror`; do not push `refs/pull/*`. Afterwards `git ls-remote origin` must list only the branches you meant to publish. Rollback is possible only while the repo is private and nobody has fetched: push the old refs again from `original.git` using the saved `remote-refs-before.txt`.

## 6. Verify the remote
```
git clone https://github.com/AkshayUpadhayay0/smss.git E:\SecurityBackup\remote-check
python scripts/verify-rewritten-history.py E:\SecurityBackup\remote-check\.git E:\SecurityBackup\rewrite-<date>\original.git
```
(For a normal clone the script reads `refs/remotes/origin/*` as extra refs; if it complains, run it on `git clone --mirror`.) Also search the repo on GitHub for a secret fragment and for `smss-db`: expect nothing.

## 7. GitHub Support purge request
GitHub keeps old commits reachable by hash and by `refs/pull/*`, and caches views of them. Open a request at support.github.com (Contact, "Sensitive data removal"), text:

> Repository: AkshayUpadhayay0/smss (private). I removed sensitive data (credentials, a database dump and uploaded files) from the full history with git-filter-repo and force-pushed on <date>. All credentials in it have been rotated. Please (1) run garbage collection on the repository so unreachable objects are deleted, (2) remove cached views of the old commits and any references to them, including `refs/pull/*/head` and `refs/pull/*/merge` of closed pull requests, and (3) confirm when done. Old commit SHAs that must no longer resolve: <paste the hashes from `remote-refs-before.txt` and, for any pull request that existed, its head SHA>. The repository has no forks, and I have not shared it with anyone outside the team.

Tell me if a fork exists; a fork keeps the old objects and must be deleted.

## 8. After the push
Re-enable branch protection, turn on secret scanning and push protection (Settings, Code security), confirm CI runs on `main`. Delete `E:\SecurityBackup\...\original.git` and `remote-check` when you are satisfied (the backup of the old state is useful only until then).

## 9. What collaborators must do
Do **not** `git pull` or merge: that would bring the old history back. Everyone: commit or `git format-patch` local work, then
```
git clone https://github.com/AkshayUpadhayay0/smss.git smss-new
```
Re-apply the saved work in the new clone: `git am` the patches, or `git cherry-pick` (the old and new histories are unrelated, so rebase and merge do not work across them). Delete the old clone afterwards. Nobody pushes from an old clone.

## 10. Your own folders (Visual Studio and Angular)
1. Close Visual Studio, VS Code, `ng serve`, Metro, the API.
2. Rename the old folder: `E:\05_Smss\smss` to `E:\05_Smss\smss-old`.
3. `git clone https://github.com/AkshayUpadhayay0/smss.git E:\05_Smss\smss` and `git checkout 30_nov`.
4. Copy back what git never had (from `smss-old`): `smss-api\smss-api\uploads`, `smss-api\smss-api\uploads-private`, `scripts\demo-seed\state_*.json`, your untracked `Docs\*.md` files (admission-docs-latefee-registration-design, guardian-portal-design, stage-2/4/5-6/7-8 build logs, student-year-promotion-design), `smss-mobile\.env`, `smss-mobile\android` (or run prebuild again), any local `appsettings.Development.json` overrides.
5. `git config core.hooksPath .githooks` (the secrets pre-commit hook).
6. `npm ci` in `smss-web` and `smss-mobile`. Delete `.angular`, `dist`, `bin`, `obj` and any `.vs` folder, then reopen the solution (Visual Studio rebuilds `.vs`).
7. User-secrets live in your Windows profile and are keyed by project, so they survive; set the NEW rotated values (`dotnet user-secrets set ...`). `appsettings.json` now holds no secrets.
8. Run the API and the web app once, sign in, open a school logo; then delete `smss-old` (it holds the old history) after copying anything missing.

## 11. Pull request plan (recomputed 1 Dec 2026)

### What is left to merge
After the force push, `main` holds everything up to `4441138` (rewritten hashes). `30_nov` has 6 commits `main` does not (old hashes): `a611fff` late fee settings page, `74f818d` UI polish (promotion, leaving, section change, transfer certificates), `7bee09e` student search endpoint and shared picker, `fb7c099` picker overlay and ranked results, `18e82eb` purge-all-schools script, `3a42704` purge bypass allow-list and trigger tests. 54 files, no migration, no new configuration key (two `.sql` files: the destructive manual script and a test helper; `Docs/deploy-order.md` section 6 says the script is never part of a deploy).

### ONE pull request, `30_nov` into `main` (decided 1 Dec, no split)
**Title:** Student search and picker, form polish, late-fee settings page, manual purge-all-schools script
**Description:** adds `GET api/Student/search` (three scopes, school-scoped, School Admin and Principal) and the shared student picker (real overlay, ranked results) replacing the typed student-id boxes; moves Promotion, Student leaving, Change section and Transfer certificates to the shared form controls; rebuilds the late-fee settings page; adds `scripts/purge-all-schools.py` and its SQL (DESTRUCTIVE, manual, never run by a deploy; dry run by default; see `Docs/purge-all-schools.md`). **Migration:** none. **Config:** none. **Tests:** backend purge tests (9, scratch DB), student search tests, web specs. **Rollback:** revert the PR; no data change.
Optional split if you want a smaller review: PR A = the first four commits (product changes), PR B = the two purge commits (a standalone tool). I would not split: it is small and the two parts are independent.

### Does the old 10-PR split still apply?
**No, to nothing.** All commits it names are already on `main`, and `main` has no merge commits, so those changes arrived by direct push, not by PRs. The material below is kept only as the written record of what each stage deployed (migrations, config, rollback), which `Docs/deploy-order.md` already summarises. Do not cut `pr-1` .. `pr-10` branches.

### Old branches `oct_21`, `24Nov`, `24_nov` (and the local `28_Nov`): DECIDED 1 Dec: not pushed, deleted on the remote (runbook D). The comparison below is kept as the reason
All are fully contained in `30_nov` (0 commits unique to any of them), so deleting one loses no work.

| Branch | Tip | Notes |
|---|---|---|
| `oct_21` | `a0df638` 24 Oct "DB Backup", 51 commits, **exists only as `origin/oct_21`** | its history holds DB dumps and uploaded photos; the rewrite strips 7 such files from it |
| `24Nov` | `0dfe4f8` 23 Nov, 283 commits | its tip carries an old `appsettings.json` (the only other tip the rewrite changes) |
| `24_nov` | `ce73c14` 27 Nov, 334 commits | never pushed (the plan called it a new push); an exact ancestor of `main` |
| `28_Nov` | `4441138`, same commit as `main` | local only, a duplicate pointer |

| Option | Pros | Cons |
|---|---|---|
| **Rewrite and push them** (from the same `rewritten.git`) | every old line of history stays reachable by name; hashes consistent with `main`; nothing to explain later | more refs for GitHub Support to purge; `oct_21` and `24Nov` are the oldest, so likeliest to hold leftovers (the verify script covers them and passed); more refs that collaborators see; adds no information, each is an ancestor of `main` |
| **Delete them** (on the remote if present; keep `original.git` offline as the archive) | smallest published surface; `oct_21` (dumps, photos) never reaches GitHub again; branch list is just `main` + the PR branch; fewer refs to purge | the names disappear (the commits do not: they stay inside `main` and `30_nov`); anyone using `oct_21` or `24Nov` as a restore point loses that handle (a tag on the matching rewritten commit can replace it: `git tag oct21-archive <hash>` in the rewritten mirror) |

Neither option changes the rewrite itself: it runs on all refs either way. The choice only decides which refs are pushed (section 5) or deleted on the remote.

### Archived: the old split (not used)
Merge **in this order**; each PR is opened against `main` (stacked: PR n+1 is based on PR n and retargeted to `main` after PR n merges). Cut the branches in the rewritten mirror by subject (step 2): `git branch pr-1 <new hash of the PR's last commit>` and so on. Scripts live in `Docs/`; run each on the target database with the usual gate (pg_dump to `E:\SmssBackups` first, violators query, run twice, second run prints ALREADY MIGRATED) **before** deploying the code that needs it (code that maps a table fails at start without it).

| # | Commits (old hashes) | Scripts it needs |
|---|---|---|
| 1 | `57b4534` | none |
| 2 | `2075f71` .. `8d9ab16` (Stage 1) | smss-yc-1a, then smss-yc-1b (1a needs the S1 and S2 scripts, already on main) |
| 3 | `6e9272a` .. `fa93fab` (Stage 2) | smss-st-2a, 2b, 2c, 2d (in this order) |
| 4 | `bbe16d5` .. `470fc0d` (Stage 3) | smss-st-3a, then 3d (3d stops without 3a); read-only helper smss-st-3-dryrun.sql |
| 5 | `47892fc` .. `44e8495` (Stages 4a, 4b) | smss-st-4b1, then 4b4 (4b1 needs the enrolment keys of yc-1a); read-only helper smss-st-4a-dryrun.sql |
| 6 | `2f81870` .. `3d5fa85` (Stage 5) | smss-st-5a1 (needs the tax-types script, already on main) |
| 7 | `a444df6` .. `74a5c9c` (Stages 6, 7a) | smss-st-6a (needs the guardians table of 3a) |
| 8 | `0882263`, `0b06ae2` (Stage 7b mobile, deploy docs) | none |
| 9 | `d8c86c6`, `1649be8`, `9ea0176`, `6e58140`, `1ddcb9f` (Stage 8) | smss-st-8a, 8b, 8b2, 8c |
| 10 | `49bf361`, `f21ccae`, `c633624`, `6e4ff35`, this plan | none |

Scripts 1 to 14 of `Docs/deploy-order.md` (fee tax, concession, effective-from, removal log, inventory, push notifications, partner schools, S1 to S7) are already on `main`; the 16 scripts above are numbers 15 to 30 in that file, in the same order as the PRs (checked against `git diff main..24_nov -- Docs/*.sql`: exactly these 16 plus the two read-only dry-run helpers). ( The full ordered list of the 30 scripts is `Docs/deploy-order.md`.) The old hashes help only to find the subjects; in the rewritten history use `git log --grep`.

### Test baselines (backend passed / web / mobile)
After PR 6: backend 2551+; PR 7 (6b, 6c, 7a): 2648, web 1748; PR 8: mobile 235; PR 9: backend 2697 (21 old failures, fixed in PR 10), web 1772; PR 10 final: **0 failed / 2726 passed / 19 skipped**, web 1773, mobile 236. Backend tests need the scratch Postgres template, never the real database.

### PR 1: Secrets out of tracked configuration
**Title:** Move all secrets out of tracked config (config keys required)
**Description:** `appsettings*.json` no longer hold any secret; the API reads them from user-secrets / environment variables. New required keys: `ConnectionStrings__DefaultConnection`, `Jwt__Key`, `Email__SenderAppPassword`; `Bootstrap__SuperAdminSetupKey` is empty by default and `Bootstrap__Enabled` is false; `Cors__AllowedOrigins__0..n` (API refuses to start outside Development without it), `ForwardedHeaders__KnownProxies__0..n`, `FileStorage` paths. Test `TrackedConfigHasNoSecrets` fails the build if a secret returns; `.githooks/pre-commit` blocks one locally. **Migration:** none. **Deploy:** set the keys first, then deploy. **Rollback:** redeploy the previous build with the same keys (they are only read, never written).

### PR 2: Stage 1 (year-end, class promotion foundations)
**Title:** Stage 1: year-end foundations
**Description:** tables and APIs of Stage 1. **Migrations:** `smss-yc-1a-RUN-ME.sql`, `smss-yc-1b-RUN-ME.sql`, before deploy. **Config:** none. **Tests:** the Stage 1 test files in `smss-api-tests`; web specs for the screens. **Rollback:** the scripts only add; old code ignores the new tables and columns, so redeploying the previous build is safe; do not drop.

### PR 3: Stage 2 (student and guardian details, two-step admission, documents)
**Title:** Stage 2: optional last name, guardian and school WhatsApp, two-step admission, student documents
**Description:** 2a makes the last name optional (only the first name is mandatory) and sweeps every place a student's name is built, with tests; 2b adds guardian WhatsApp and email and the school's WhatsApp number and location; 2c splits admission into two steps (Application added, then Confirmed); 2d adds student documents (`required_from` on document types). **Migrations, in order, before deploy:** `smss-st-2a-RUN-ME.sql`, `smss-st-2b-RUN-ME.sql`, `smss-st-2c-RUN-ME.sql`, `smss-st-2d-RUN-ME.sql`. **Config:** none new. **Tests:** the Stage 2 DB tests run on the scratch template plus the web specs of the admission and document screens. **Rollback:** additive scripts; the previous build keeps working against the migrated database, so redeploy it if needed; do not drop the new columns.

### PR 4: Stage 3 (guardians)
**Title:** Stage 3: guardians (shared parents, sibling pick, duplicate merge, school WhatsApp sender status)
**Description:** 3a guardian schema foundation; 3b guardian edit, "Complete parent details", bulk WhatsApp and dashboard tiles; 3c sibling pick and guardian reuse; 3d duplicate-parent report and merge, with an audit trail; 3e school WhatsApp sender status. **Migrations, in order, before deploy:** `smss-st-3a-RUN-ME.sql`, then `smss-st-3d-RUN-ME.sql` (it stops with a message if 3a is missing). Optional read-only check beforehand: `smss-st-3-dryrun.sql` (changes nothing). **Config:** none new. **Tests:** Stage 3 DB tests (scratch template) and web specs. **Rollback:** additive; the previous build ignores the new tables. A merge of duplicate parents is recorded in the audit table, so it can be undone by hand from there; take the pg_dump first.

### PR 5: Stages 4a and 4b (promotion)
**Title:** Stage 4: student promotion and year change
**Description:** **Migrations:** `smss-st-4b1`, `smss-st-4b4`. 4b4 changes data rules for enrolments: take the backup and read the violators output before running. **Config:** none. **Tests:** promotion tests (the source-scan test lists the code paths allowed to write enrolments). **Rollback:** restore from the pre-migration dump if a promotion was run; otherwise additive.

### PR 6: Stage 5 (late fee)
**Title:** Stage 5: late fee (rule, calculation, recorded at payment, reporting)
**Description:** 5a-1 late-fee schema, rule and fee-type flag screen (nothing is charged yet); 5a-2 late-fee arithmetic and a read-only preview on the payment screen; 5b records the late fee at payment; 5c late-fee reporting (API and web). **Migration, before deploy:** `smss-st-5a1-RUN-ME.sql` (needs the tax-types script, already on `main`). **Config:** none new. **Tests:** late-fee arithmetic and payment tests (scratch template) and web specs. **Rollback:** the script is additive and a fee type only charges late fees when its flag is switched on, so turning the flags off stops all late fees; late fees already recorded on payments stay (they are part of the receipts). Redeploying the previous build is safe.

### PR 7: Stages 6 and 7a (fees, parent accounts, WhatsApp)
**Title:** Stages 6 and 7a: <fee reminders, parent accounts, WhatsApp>
**Description:** **Migration:** `smss-st-6a`. **Config keys:** `WhatsApp__*` (access token, app secret, webhook verify token, phone number id; secrets only in user-secrets / env), `ParentAccounts__*`, `RateLimiting__*` new policies. **External setup:** Meta app and webhook URL registered before enabling; leave `WhatsApp` disabled until then (the feature fails closed). **Tests:** backend 2648, web 1748. **Rollback:** disable the WhatsApp flag; previous build ignores the new tables.

### PR 8: Stage 7b mobile and deploy docs
**Title:** Stage 7b: mobile app screens and deploy docs
**Description:** Expo app changes and `Docs/deploy-order.md`. **Migration:** none. **Config:** `smss-mobile/.env` API URL (not committed). **Tests:** mobile 235. **Rollback:** revert the PR; no server impact. No app version, package or store changes.

### PR 9: Stage 8 (leaving, transfer certificates, section change)
**Title:** Stage 8: student leaving, transfer certificates, mid-year section change
**Description:** 8a records leaving (one shared live-enrolment rule; `tb_students.status_id` is never changed by leaving; leavers cannot sign in), 8b issues numbered transfer certificates (`<school code>/TC/<year>/<4 digits>`, immutable snapshot, PDF), 8c changes a student's section mid-year with history, capacity and roll checks, 8d web screens. **Migrations, in order:** `smss-st-8a-RUN-ME.sql`, `smss-st-8b-RUN-ME.sql`, `smss-st-8b2-RUN-ME.sql` (school affiliation / UDISE / board code), `smss-st-8c-RUN-ME.sql`; all before deploy. **Config:** none. **Tests:** backend 2697 passed (21 old failures, fixed in PR 10), web 1772, mobile 236. **Rollback:** the code needs the scripts but the scripts are additive; to roll back code redeploy the previous build; leaving records and certificates stay in their tables (do not drop; certificates are legal records).

### PR 10: Hardening
**Title:** Hardening: endpoint authorization guards, attendance for moved students, test fixes
**Description:** automated guard that every endpoint has an explicit authorization (plus a golden role matrix), the monthly attendance report and the report-card term attendance now count a moved student's days from the attendance rows' own section, Document Types shows "Required from", 21 old failing tests fixed (all test or environment problems), `Docs/push-plan.md`, history-rewrite scripts. **Migration:** none. **Config:** none. **Tests:** backend 0 failed / 2726 passed / 19 skipped, web 1773, mobile 236. **Rollback:** revert; no data change.

Each PR description ends with the usual generated-by line if the PR was opened from Claude Code.
