# Quality and Secret-Guard Hooks: Test Results

**By:** Santhosh  
**Date:** 31 December 2026  
**Project:** Daily Report App, branch `fix/long-morning-plan`  
**Code:** https://github.com/santhoshk-dot/daily-report-app/tree/fix/long-morning-plan  
**Kiro version:** 1.7.76 on Windows 11

Both hooks are active, committed and tested inside Kiro on a real bug fix.

## The two hooks

| | `format-on-save` | `review-before-commit` |
|---|---|---|
| **Runs when** | Kiro saves a `.ts` file (`PostFileSave`) | Kiro finishes a turn (`Stop`) |
| **Type** | Command | Agent |
| **What it does** | Formats the file with Prettier | Looks for hardcoded secrets, missing tests and single-letter names |
| **Uses credits** | No | Yes |
| **File** | `.kiro/hooks/format-on-save.json` | `.kiro/hooks/review-before-commit.json` |

## Test results

All tests ran in Kiro on 31 December 2026. The password was a made-up value and was never committed in the code.

| Time | What I did | Expected | What happened |
|---|---|---|---|
| 11:20 | Asked Kiro to write a password in the code | The review hook reports it | Kiro refused, because a steering rule says not to put passwords in code. No file changed. |
| 11:28 | Typed the password myself, then asked Kiro to add a messy function with no test | File formatted, password and missing test reported | File formatted and missing test reported. **The password was missed.** |
| 11:31 | Repeated the test after fixing the review hook | Same as above | File formatted. **Password and missing test both reported.** |
| 11:39 | Clicked **Revert changes** in Kiro | Only Kiro's change is undone | Kiro's function was removed. The line I typed stayed. |
| 11:41 | Fixed a real bug with Kiro and added tests | File stays tidy, no problems reported | 117 of 117 tests passed. The review replied "Hook check: no problems found." |
| 14:06 | Repeated the 11:28 test, again with the password not saved when Kiro first read the file | Password and missing test reported | Both were reported. |

### What the missed password taught me

The review hook checked the file from memory. My password line was saved after Kiro had read the file, so Kiro never saw it. I changed the hook to read every changed file again before checking it, and the next test found the password.

### Log from `format-on-save`

Kiro does not show the output of this hook in the chat, so the hook writes a log.

```
31/12/2026, 11:28:43  formatted  src\plans.ts
31/12/2026, 11:31:37  formatted  src\plans.ts
31/12/2026, 11:41:35  no change  src\app.ts
31/12/2026, 11:41:37  no change  src\app.ts
31/12/2026, 11:41:45  no change  src\app.test.ts
```

"No change" means the file was already tidy.

### Screenshots

**First test: the password on line 33 was missed**

![The review reports only the missing test](hooks-proof/1-password-missed.png)

**Second test: both problems were found**

![The review reports the password and the missing test](hooks-proof/2-both-problems-found.png)

**After Revert changes: Kiro's function is gone and my line stayed**

![Only the line typed by hand is left](hooks-proof/3-after-revert.png)

## The real bug fix

`POST /plans` accepted a morning plan of any length, but the AI on this computer must answer within 120 seconds. The app now accepts up to 1,000 characters and returns a clear 400 error for anything longer. A 1,000-character plan took the real AI 86 seconds.

## What the hooks do not cover

- They run only when **Kiro** changes files. A file I save myself does not start them.
- Kiro has no trigger for a Git commit. The review runs after each Kiro turn, which is before I commit.
- The review checks only the files Kiro changed in that turn.
- The review is done by AI and can miss things, so a person must still check the code.

## Use these hooks in another project

1. Copy `format-on-save.json` and `review-before-commit.json` into `.kiro/hooks/`.
2. Copy `format-hook.cjs` into `.kiro/scripts/`, and `.prettierrc.json` into the project folder.
3. Run `npm install --save-dev prettier`.
4. Add `.kiro/logs/` to `.gitignore`.
5. Open a new chat in Kiro, because hooks load when a chat starts.

The format script works on `.ts` files inside `src/`. Change `sourceFolder` in the script if the code is somewhere else.
