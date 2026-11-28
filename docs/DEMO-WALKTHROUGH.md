# Demo walkthrough (about 90 seconds of edited video)

The 90 seconds describe the edited walkthrough, not task latency. Show the real elapsed time from the task header, and label every cut on screen ("cut: 40 s of checks"). Role output in the demo comes from the bundled fixture and is labeled **simulated** in the app; Git, the checks, the browser runs and Local staging are real.

## Before recording

- Fresh profile: delete `%APPDATA%\Specwing` or launch with `--user-data-dir=<new folder>`.
- Window at 1280 × 800 or larger. Close other apps that send notifications.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 | First launch: **Open repository** / **Try sample ticket** | "Specwing takes a ticket from assignment to a change someone can accept." |
| 0:06 | Click **Try sample ticket**. The brief is prefilled: *Customers can add sold-out sizes to their cart…*. Keep **Deliver to staging · Local staging**. Press **Assign**. | "Plain-language ticket. I choose what done means: delivered to a local staging target." |
| 0:15 | Task header changes: Reading → Defining acceptance. The amber question appears: *How should a sold-out size appear?* Choose **Show it disabled**, keep **Save as a repository rule**, **Answer and continue**. | "It asks one question that changes what ships, and saves my answer for next time." |
| 0:25 | Minimize. (Optional: close the window; it stays in the tray.) *Label cut.* | "I can go do something else." |
| 0:30 | OS notification or reopen. Acceptance record shows **AC-2 Failed** in red at revision A. Click **Jump to failed row**, then **browser check run** → Check result: *Expected [data-size="M"] to be enabled*. Open **failure screenshot**: White selected, M still struck through. | "The browser check caught a real regression at the first revision: switching to White leaves M disabled." |
| 0:50 | **Run history**: *Automatic repair 1 of 2: AC-2*, new revision B. **Diff** tab: one line, `b.disabled = !inStock`. | "The failing step, the criterion and the revision went back to the developer. One-line fix." |
| 1:05 | Record shows 4 of 4 **Passed** at revision B, each with its screenshot. **Checks** tab: browser failed at A, passed at B. | "Every row says what proved it, and at which revision." |
| 1:15 | **Preview** tab: Local staging serving revision B. Click through Black → White → M → Add to cart. **Open in browser**. | "It's running, serving exactly the approved revision, and the smoke check passed." |
| 1:25 | **Export patch** / **Report** tab → Copy GitHub Markdown. | "The same record goes into the pull request." |

## Offline vs GitHub

- Offline (default): delivery is a local branch, a patch verified against a fresh clone at the base SHA, and Local staging. The app never calls it a pull request.
- With GitHub: create a separate test repository, push the sample to it, run `gh auth login`, open that checkout with **Open repository**, and choose **Prepare pull request**.

## A second, unscripted ticket

[`sample-issues/low-stock-badge.md`](sample-issues/low-stock-badge.md) is not known to the fixture. Assign it with a worker that uses a live provider to show independent work. The fixture refuses it with an honest message.
