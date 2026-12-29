# IT-ProjectApollo-CONF: why it doesn't behave as a controlled workspace

27 December 2026. CloudAventa UAT. Read-only investigation: nothing about the workspace, its group, its site or
any setting was changed.

## Root cause

**IT-ProjectApollo-CONF was never in the Controlled Ownership pilot list, so RENORYS provisioned it with standard
native ownership, as designed for every non-pilot workspace.**

- The UAT API has `RENORYS_OWNERSHIP_MODEL=business` and one technical ownership identity. The setting
  `RENORYS_OWNERSHIP_PILOT_WORKSPACES` names only these workspaces:
  - IT-ProjectOrion-INT;
  - IT-ProjectAtlas-CONF;
  - IT-ProjectHorizon-EXT.
- Controlled ownership applies to a new workspace only when its name is in that list. This is deliberate:
  `OwnershipPolicy.applies_to` and `ownership_service.secures_new_workspace` change no other workspace (Phase 2
  approval: "exclusively for" those three).
- The request was submitted at 21:31:50, approved by override at 21:33:22, and the workspace was created at
  21:34:14 (`req-dab2a5020670`, `ws-3f74960ad077`).

## Evidence: provisioning steps (UAT `request_steps`)

| Step | IT-ProjectOrion-INT (pilot) | IT-ProjectApollo-CONF |
|---|---|---|
| Create the Microsoft 365 group | "native ownership: 1 technical ownership identity; 2 Business Owner(s) to be added as members once the controls are confirmed" | "Created Microsoft 365 group" only: the Business Owners were made the group's owners at creation |
| Bind policies | Sharing: only people in the organisation (no guests, no Anyone links) | Same |
| Apply and confirm the controlled ownership settings (`secure_controlled_workspace`) | Succeeded: 4 settings applied and confirmed by reading them back; Business Owners added as members (Edit); the technical identity is the only native owner | **Not in the plan** |

## Answers to the questions

| Question | Answer | Source |
|---|---|---|
| In the pilot configuration before provisioning? | **No.** It isn't in the list now either | UAT container setting; plan without the secure step |
| Actual group owners, Team owners and site collection administrators | Created with the two nominated Business Owners as the group's owners. Team owners are the group owners. On a group-connected site, group owners are site collection administrators through the group-owners claim. The Polaris app has write access to the site. **Not read live:** Graph reads from this session are blocked by Conditional Access, and reading with the app credentials needs separate approval | `graph.py` group creation; provisioning steps |
| Business Owners: native members or owners? | **Native owners**, so they have Full Control on the site | As above |
| Mandatory sharing restrictions applied and verified? | Only the classification's sharing level (organisation only, no guests, no Anyone links). The four controlled-ownership controls were **not** applied: members can share, access requests, default link to existing access, no organisation-wide links. That is why the site shows "owners and members can share" and access requests on | Steps; `native_controls` |
| Can its Business Owners save membership or sharing changes? | **Yes.** As native owners and site collection administrators, Microsoft 365 lets them. This is the expected native behaviour for a workspace outside the pilot | Microsoft 365 permission model (design review §3, F1–F3) |
| Can native options be prevented from appearing? | Partly. See the next section | |

## Hiding versus blocking (what Microsoft 365 supports)

| Native option | Can it be hidden with a supported setting? | Is the operation blocked on a controlled workspace? |
|---|---|---|
| "Change how members can share" / site sharing panel | Members don't get the panel once they aren't owners. Owners always see it | Yes: members' sharing goes to owners (`MembersCanShare` off), and Business Owners aren't owners |
| "Add members" (site header, Teams, Outlook) | **No supported way to hide it.** Microsoft shows it, or a request form, to members of a private group | Yes: only group owners can save a membership change. A member's attempt is refused server-side (NPG9) |
| Access requests | Yes: access requests off (control) | Yes |
| Advanced permissions, Stop inheriting, `user.aspx` | Shown only to people with Manage Permissions | Yes: Edit has no Manage Permissions (NPG8) |
| Private channel creation | Yes: Team setting and tenant policy | Yes (NPG12) |

So, on a controlled workspace, where a button can't be hidden, the evidence that counts is the server refusing
the change, followed by a rescan and a Graph re-read showing nothing changed. That is how NPG8, NPG9 and NPG11
are written. RENORYS doesn't hide Microsoft buttons with CSS or JavaScript, and it can't (it doesn't run inside
Microsoft's pages).

## Options for IT-ProjectApollo-CONF (none taken; each needs approval)

1. **Leave it as a native workspace (recommended for now).** It's working as designed. Use IT-ProjectPhoenix-CONF
   (a Microsoft Team, Confidential) as the Team pilot instead. Provisioning secures it automatically.
2. Add it to the pilot list and run **Ownership reconciliation** on it. That would change an existing workspace:
   - make the technical identity the only owner;
   - make the Business Owners members;
   - apply the four controls (recorded for rollback).

   This is the "manual reconciliation" path the user wants to avoid for new pilots, and it needs its own approval.

## Limitations still open

- The live owners and site collection administrators haven't been read (see above).
- No Microsoft Team has yet been provisioned under controlled ownership in UAT. Orion is a SharePoint Site, and
  IT-ProjectAtlas-CONF was never created. Phoenix will be the first real test of:
  - the Team read retries;
  - the private-channel setting.
- NPG7: a "Specific people" link to someone who already has access may still be created. It is detected by a
  scan, not prevented.
