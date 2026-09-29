# Storage overview: Microsoft Graph source (design, not implemented)

**Status:** Documentation for approval. **No permission has been added.**
`Reports.Read.All` needs its own approval before any of this is built.
· **Date:** 2026-09-29
**Used by:** the Home "Storage overview" panel, which today shows "Not
reported yet" (`components/dashboard/storage-overview.tsx`).

**Sources**, checked 2026-09-29:
- [getSharePointSiteUsageStorage](https://learn.microsoft.com/en-us/graph/api/reportroot-getsharepointsiteusagestorage?view=graph-rest-1.0)
  (updated 2026-06-19);
- [getSharePointSiteUsageDetail](https://learn.microsoft.com/en-us/graph/api/reportroot-getsharepointsiteusagedetail?view=graph-rest-1.0)
  (updated 2026-06-19);
- [Microsoft 365 usage reports overview](https://learn.microsoft.com/en-us/microsoft-365/admin/activity-reports/activity-reports?view=o365-worldwide)
  (updated 2026-09-01).

---

## 1. Endpoints

### 1.1 Tenant storage trend: the total

```
GET https://graph.microsoft.com/v1.0/reports/getSharePointSiteUsageStorage(period='D7')
```

- **`period`:** `D7`, `D30`, `D90` or `D180`. PolarisX uses `D7`, the
  smallest.
- **Response:**
  - `302 Found` with a `Location` header: a **pre-authenticated download
    URL, valid for a few minutes**, fetched without an `Authorization`
    header;
  - the download is **CSV**.
- **Columns:** `Report Refresh Date`, `Site Type`, `Storage Used (Byte)`,
  `Report Date`, `Report Period`. There is one row per day in the period.
- **Optional `If-None-Match`:** returns `304 Not Modified` when the report
  is unchanged.

### 1.2 Per-site detail: the breakdown and per-workspace storage

```
GET https://graph.microsoft.com/v1.0/reports/getSharePointSiteUsageDetail(period='D7')
GET https://graph.microsoft.com/v1.0/reports/getSharePointSiteUsageDetail(date=YYYY-MM-DD)   (last 30 days only)
```

- **Response:** the same `302` → CSV pattern.
- **Columns:** `Report Refresh Date`, `Site Id`, `Site URL`,
  `Owner Display Name`, `Is Deleted`, `Last Activity Date`, `File Count`,
  `Active File Count`, `Page View Count`, `Visited Page Count`,
  `Storage Used (Byte)`, `Storage Allocated (Byte)`, `Root Web Template`,
  `Owner Principal Name`, `Report Period`.

### 1.3 Availability

Both endpoints are available in the **global service only** (not US Gov
L4/L5 or 21Vianet).

## 2. Permission

| Permission type | Permission | Consent | Notes |
|---|---|---|---|
| **Application** (PolarisX daemon app) | **`Reports.Read.All`** | Admin consent | Microsoft documents no least-privileged alternative ("Higher privileged: not available"). |

- **App-only needs no Entra role.** The "limited administrator role"
  requirement in Microsoft's docs applies only to *delegated* use.
- **Scope of the grant (security review):** `Reports.Read.All` lets the app
  read **every** Microsoft 365 usage report: mail, Teams, OneDrive,
  SharePoint and Microsoft 365 apps. It is read-only and holds no content,
  but it is tenant-wide. The grant should be recorded, like the others, in
  `docs/decisions/`.

## 3. The privacy setting that affects the data

Reports **conceal user, group and site names by default**, and this applies
to Graph too. With it on, **`Site Id` and `Site URL` are anonymised** in the
site usage report.

| PolarisX figure | Works while names are concealed? |
|---|---|
| Tenant total storage (§1.1) | **Yes.** No names are involved. |
| Per-site / per-workspace storage (§1.2) | **No.** Rows can't be matched to workspaces without the real `Site Id` or `Site URL`. |

- **Who can change it:** a Global Administrator, in *Microsoft 365 admin
  center → Settings → Org settings → Services → Reports → "Conceal user,
  group, and site names in all reports"*, or through Graph
  `adminReportSettings`.
- **The change is audited** in Purview. It affects every report consumer,
  so it is the **customer's** privacy decision, not something PolarisX
  changes.

## 4. Data freshness

Reports "typically become available within 24 to 72 hours, but might
sometimes take several days". `Report Refresh Date` in the CSV says how
current the data is, and PolarisX shows it as "as of".

## 5. How PolarisX would use it

### Figures

| Home figure | Source | Available when |
|---|---|---|
| **Total storage (SharePoint)** | §1.1: `Storage Used (Byte)` on the latest `Report Date` | `Reports.Read.All` is granted |
| **Active** | Total − Archived | The archive backend reports Archived |
| **Archived** | **The Archive & Restore backend**: Microsoft 365 Archive (`ArchivedFileDiskUsed`, see `m365-archive-capability.md`) and the PolarisX Blob Archive catalogue | **Not implemented.** It stays "Not reported" until the archive backend provides real figures. |
| **Other** | **To be defined.** A proposal: storage in sites PolarisX doesn't govern, i.e. the total minus the governed workspaces (needs §1.2 and names unconcealed) | Decision needed |
| Per-workspace storage (optional, later) | §1.2, matched on `Site Id` | Names unconcealed |

**Until the Archived figure exists,** the panel shows only the Total, with
the breakdown labelled "Not reported". **Nothing is estimated.**

### Caching and flow

1. **A daily job** (a timer at 03:00 UTC under Functions, and a daily loop
   under uvicorn) calls §1.1, and §1.2 if enabled:
   - it sends `If-None-Match` with the last ETag;
   - it follows the `302` without the bearer token;
   - it parses the CSV as a stream.
   Pre-authenticated URLs are never logged.
2. **It stores a snapshot:**
   `storage_snapshots(tenant_id, report_refresh_date, report_date,
   total_used_bytes, etag, fetched_at)`, plus
   `storage_site_usage(tenant_id, report_date, site_id, used_bytes,
   allocated_bytes)` if §1.2 is enabled.
3. **A new `GET /api/v1/dashboard/storage`** serves the latest snapshot:
   `{ totalUsedBytes, asOf, archivedBytes: null, activeBytes: null,
   otherBytes: null }`. Nulls mean "not reported", never zero.
4. **Failure handling:** a failed or refused fetch keeps the previous
   snapshot. The panel then shows "as of <date>", or "Not reported yet"
   when no snapshot has ever been taken.
5. **Load:** one small request (plus one download) per tenant per day, so
   there are no throttling concerns.

## 6. Alternative without a new permission (partial)

```
GET https://graph.microsoft.com/v1.0/sites/{site-id}/drive?$select=quota
```

- It returns `quota.used`, `quota.total`, `quota.remaining` and
  `quota.state` for the site's **default document library** only.
- It is covered by the app's **existing** site permissions, so no new grant
  is needed.
- **Limits:**
  - it covers only the default library of **workspaces PolarisX manages**;
  - there is **no tenant total**;
  - it costs one call per site.
- It could show per-workspace storage without `Reports.Read.All`, but it
  can't fill "Total storage (SharePoint)".

## 7. Decisions needed

1. **Grant `Reports.Read.All`** (application, admin consent) to the
   PolarisX daemon app, first in the test tenant.
2. **Per-site data:** will customers be asked to turn off concealed names?
   Without that, only the tenant total is available.
3. **Definition of "Other"** (see §5).
4. **Whether per-workspace storage is wanted:** from §1.2 (names
   unconcealed) or §6 (no new permission, default library only).
