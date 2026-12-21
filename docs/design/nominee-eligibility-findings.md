# Who can be a Business Owner or Guest Sponsor: findings and recommendation

21 December 2026. **Approved and built the same day** (steps 1–4 of section 5, and the four other pickers): see `services/nominee_service.py` and the development log. No permission was added.

## 1. Why John Smith was missing

Not because of eligibility, his account, or the workspace type.

- The picker loaded one page of 25 of the tenant's 38 people, in no fixed order, and then searched only
  within that page.
- Microsoft Graph returned a different 25 at different times. In 60 identical read-only calls from UAT,
  42 included John Smith and Cloud Aventa and 18 left out both. That is why they appeared for one
  SharePoint request and not for a Teams request.
- The picker also hid whoever was already chosen as the other owner, without saying so.

**Corrected in this release:** typing searches the whole directory by first name, surname, full name, email
and sign-in name. The opening list is in name order. Someone who can't be chosen is shown with the reason.
No eligibility rule was relaxed.

The same first-page weakness remains in four pickers that were not part of the request: the owner field when
enrolling an existing workspace, Create Environment, the agents' person field, and the DMS people fields.

## 2. Which checks exist

| Where a person is nominated | Exists | Not a guest | Account enabled | Not a technical ownership identity | Two different people |
|---|---|---|---|---|---|
| Workspace creation | **No** | Yes (new) | **No** | **No** | Yes |
| Enrolling an existing workspace | **No** | Yes (new) | **No** | **No** | Yes |
| Business Owner added or replaced | Yes | Yes | Yes | Yes | Yes |
| Guest Sponsor (creation, replacement) | Yes | Yes | Yes | No | Yes |

Guests can no longer be a Business Owner or Guest Sponsor anywhere; the server refuses them as well as
the pickers.

## 3. What can be told apart reliably

| Kind | Reliable? | How |
|---|---|---|
| Groups | Yes | A separate object type; the people search never returns them |
| External guests | Yes | Entra user type, and `#EXT#` in the sign-in name |
| Applications and managed identities | Yes | Not user accounts; never returned |
| Disabled accounts | Yes | `accountEnabled`. This also covers a shared mailbox whose sign-in is blocked, which is Microsoft's recommended state |
| Shared or room mailbox with sign-in enabled | Not today | Exchange mailbox purpose, which needs `MailboxSettings.Read`. We don't hold it |
| Service, automation and generic support accounts | **No** | Entra has no such marker. They are ordinary enabled users |

Attributes checked in the tenant: `employeeType` and `employeeId` are empty for all 38 accounts, and only 4
accounts are licensed. Some real people have no first name or surname recorded, so a missing name proves nothing.
Display name, email naming, job title and a missing licence are not used, as instructed.

## 4. Are current attributes and permissions enough?

- **Enough** (`User.Read.All`, already held) for: exists, guest, enabled, group.
- **Not enough** for service, automation and support accounts, whatever permission is added. Someone has to
  say which accounts they are.

## 5. Recommendation

1. **The same objective checks everywhere:** the person exists, is a member, is enabled, and is not a technical
   ownership identity. This adds the missing checks to creation and enrolment, and the last one to sponsors.
2. **An exclusion list managed by Service Administrators** for what Entra can't tell us. Each entry holds
   the account's Entra object ID (so a rename doesn't escape it) and a reason; changes are audited. It applies
   to nominations only: workspace membership and group-based access are untouched.
3. **Allow an account that can't be determined.** Blocking would stop real people. The nominee still has to
   sign in and approve, which an unattended account normally won't do, so the request simply waits.
4. **Existing owners and sponsors are not removed.** An excluded or disabled one is flagged at renewal for
   replacement.
5. **Later, if wanted:** maintain `employeeType` in Entra and read it, or approve `MailboxSettings.Read`. Neither
   is needed for steps 1 to 4.

All of these would use one shared check, so creation, replacement and renewal give the same answer.

## 6. Decisions needed

- Approve step 1 (no new permission or setting)?
- Approve step 2 (one new Service Administrator setting)?
- Should the four other pickers in section 1 get the same search?
