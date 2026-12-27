# Home dashboard indicators: consistency investigation

Status: **root causes and proposed corrections, for review. Nothing changed.** Investigated 27 December 2026 from the
user's screenshots: Home shows "6 Policy violations" and "2 workspaces with violations"; the Policy Violations page
shows 0. This extends `unique-permissions-reliability.md` (Part 2).

**Signed-in UAT testing:** I can't sign in to UAT as a user from this session. Sign-in is the user's Microsoft
account, and the device-compliance policy refuses this machine. The findings below come from the code and from
read-only UAT data. Section 5 is the checklist for the signed-in test in all four themes.

## 1. Policy violations: 6 on Home, 0 on the page (root cause)

- Home's **Needs attention → Policy violations** shows `getViolations().length`: every row the API returns.
- That list includes **AI agent findings** (`category: "AI agent"`, rows with workspace id `agent:<id>`). They come
  from the live agent registry (Copilot Studio environment, `AI_GOVERNANCE_DEMO=false`), so they are not
  demonstration data.
- The **Policy Violations page excludes AI agent findings** by design; they have their own pages under Agents. The
  page therefore shows 0 workspace violations.
- The server's own counter (`/me/counters` → `m-violations`, used by the sidebar, the Classic Home and the Home
  metrics) **already excludes agent findings and applies the person's scope**. Only the Modern Home panels compute
  their own number in the browser.
- **Platform overview → "2 workspaces with violations"** counts distinct workspace ids in the same list. The "2" are
  **two AI agents**, not workspaces.
- **Conclusion:** the 6 are real, but they are AI agent findings, labelled and linked as workspace policy
  violations. The data isn't cached, hard-coded or demonstration data.

## 2. The other indicators

| Indicator (Modern Home) | Count today | Opens | Problem |
|---|---|---|---|
| Policy violations | All rows, agent findings included | Policy Violations (workspaces only) | **Mismatch** (section 1). Violations and workspaces aren't distinguished |
| Workspaces with unique permissions | Every stored scan row with a count above 0: failed scans with an old count, deleted and non-Managed workspaces included | My Tasks → Access Reviews, unfiltered | **Wrong destination and population** (unique permissions Part 2, R4) |
| Access review pending | `m-reviews`: reviews this person can do that are Due, plus guest renewals they sponsor | My Tasks → Access Reviews | Same source as the sidebar. **Shows 0 when the counter is missing** (`?? 0`), for example without Workspace entitlement or if the read fails. That is unknown shown as zero |
| Certifications expiring | `m-cert`: workspaces **the person owns or reviews** that need certification | Certifications page (administrators see **every** workspace) | **Population differs** for an administrator. The label says "expiring", the metric says "due in the next 30 days" |
| Approvals pending | `getApprovals().pending.length`: every pending request the API returns, including ones **waiting on someone else first** | My Tasks → Approvals (only items **this person can decide now**, `open_decisions`) | **Can disagree.** The server counter `m-approvals` is the right one |
| Managed workspaces (overview) | `listWorkspaces` length | not clickable | Label vs population: it includes non-deleted workspaces of every status. To be reconciled with Access Governance's "Managed" population |
| Active policies (overview) | "—" (no count) | not clickable | Its sub-line has the agent problem (section 1) |
| Active agents (overview) | RENORYS-managed agents with status Active (0) | not clickable | Agent findings come from the agent registry (organisation agents), so "0 active agents" sits beside agent violations. The definitions need aligning or labelling |

**Resolved violations:** violations are computed live on each request, and the server counters are cached for at
most 30 seconds (`page_cache`). A resolved violation leaves the counts within that window. No stale store was found.

**Classic Home:** it uses `getMetrics` (the same server counters) and the pending-actions endpoint, so it doesn't
show the 6-versus-0 mismatch. Modern, Signature Light and Signature Dark share the Modern Home panels, so all three
are affected identically.

## 3. Root causes, in short

1. **Two calculation paths.** The Modern Home panels count raw API lists in the browser. Everything else uses the
   server's counters, which already hold the agreed rules (scope, agent findings excluded, decidable approvals only).
2. **Destinations without filters.** Each arrow opens a fixed page, not the filtered set behind the number.
3. **Mixed populations.** Personal scope on one side and estate scope on the other (certifications); every scan row
   vs Managed workspaces (unique permissions); AI agents counted as workspaces.
4. **Unknown shown as zero** where a counter is missing.

## 4. Proposed corrections (for approval; no enforcement logic changes)

1. **One source for every Home number:** the server's counters, extended with `m-unique` and `m-unique-unknown`
   (rule: unique permissions Part 2, correction 3) and `m-violation-workspaces`. Home, the sidebar, Classic and the
   destination pages use the same rule and the same scope.
2. **Violations and workspaces shown separately:** "6 violations in 2 workspaces" uses workspace rows only.
   **AI agent findings get their own line**, "AI agent findings: n", which opens Agents → Agent Findings. The
   overview's sub-line counts workspaces only.
3. **Every arrow opens the filtered results:**

   | Indicator | Opens |
   |---|---|
   | Policy violations | Policy Violations, workspace rows |
   | AI agent findings | Agent Findings |
   | Unique permissions | Access Governance → Unique permissions, filtered to the counted workspaces |
   | Access reviews | My Tasks → Access Reviews, Due |
   | Certifications | Certifications, filtered to the person's workspaces due in 30 days, with the same label on both |
   | Approvals | My Tasks → Approvals |

   Each destination shows the same total as the Home number.
4. **Never zero for unknown:** a missing or failed counter shows "—" with "Couldn't be read". Unknown unique-
   permission results show "Unknown: n".
5. **Reconciliation tests:**
   - an API test asserting each counter equals the length of its destination's list for the same person
     (administrator, owner, member);
   - a browser test clicking each Home indicator, in Modern and Classic, asserting the destination's total matches.

## 5. Signed-in UAT checklist (each theme: Classic, Modern, Signature Light, Signature Dark)

Signed in as CloudAventa (administrator) and as a Business Owner. For each indicator, record the Home number, where
the click lands, the destination's total, and whether they match.

| # | Check |
|---|---|
| H1 | Policy violations: Home number = Policy Violations "All". Agent findings shown separately and opening Agent Findings |
| H2 | "n workspaces with violations" = Policy Violations "Workspaces affected" |
| H3 | Unique permissions: the number = the filtered Access Governance list. Unknown shown separately |
| H4 | Access reviews: the number = My Tasks → Access Reviews Due |
| H5 | Certifications: the number = the filtered Certifications list. Labels match |
| H6 | Approvals: the number = My Tasks → Approvals |
| H7 | Resolve one violation, wait 30 seconds and refresh: both numbers fall by one |
| H8 | Simulate an unreadable counter (for example a person without Workspace entitlement): "—", never 0 |
