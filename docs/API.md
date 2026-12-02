# API reference

Base path: `/api`. All bodies are JSON (`Content-Type: application/json`, maximum 100 KB). Responses are JSON unless noted (CSV endpoints).

Authentication: the browser holds an HttpOnly session cookie `ts_session`. Scripts calling the API must send the same cookie after signing in.

## Error format

```json
{ "error": { "code": "INSUFFICIENT_STOCK", "message": "There is not enough stock at this location.", "details": { "available": 5, "requested": 9 } } }
```

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST` | Invalid input. `details.fields` lists each problem. |
| 401 | `UNAUTHORIZED`, `INVALID_CREDENTIALS` | Not signed in, or wrong email/password. |
| 403 | `FORBIDDEN` | Signed in, but the role does not allow the action. |
| 404 | `NOT_FOUND` | Missing, or not visible to you. Other organizations' records always look like this. |
| 409 | `CONFLICT`, `INSUFFICIENT_STOCK` | Business rule refused the change (for example, would go negative). |
| 429 | `RATE_LIMITED` | Too many requests. |
| 500 | `INTERNAL_ERROR` | Unexpected failure. Details are logged on the server only. |

## Health

- `GET /api/health` → `{ "status": "ok", "database": "ok", "time": "…" }`, or 503 if the database cannot be reached. Public; reveals no secrets.

## Accounts

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register` | `{ name, email, password, organizationName }`. Creates the user, an organization, and an owner membership. Starts a session. Rate limited. |
| POST | `/api/auth/login` | `{ email, password }`. Starts a session. Rate limited (30 attempts per 15 minutes per address). |
| POST | `/api/auth/logout` | Ends the current session. 204. |
| GET | `/api/auth/me` | Current user and their organizations with role. |
| POST | `/api/auth/change-password` | `{ currentPassword, newPassword }`. Signs out all other sessions for that user. |
| POST | `/api/orgs` | `{ name }`. Creates an organization; the caller becomes owner. |

## Organization-scoped routes

All paths below are under `/api/orgs/:orgId`. The caller must be a member, and the role must include the listed permission.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/` | member | Organization name. |
| PATCH | `/` | `org:update` | `{ name }`. |
| GET | `/members` | `member:read` | Members and available roles. |
| POST | `/members` | `member:manage` | `{ name, email, role, temporaryPassword? }`. Temporary password required for new emails. |
| PATCH | `/members/:membershipId` | `member:manage` | `{ role }`. Owners only may grant or change OWNER. Cannot change own role. Last owner protected. |
| DELETE | `/members/:membershipId` | `member:manage` | Cannot remove yourself or the last owner. Past movements remain. |
| GET | `/audit` | `audit:read` | Paged audit events. |
| GET | `/dashboard` | `stock:read` | Live metrics, low-stock list, recent movements. |
| GET | `/categories` | `catalog:read` | |
| POST | `/categories` | `catalog:write` | `{ name }`. |
| PATCH | `/categories/:categoryId` | `catalog:write` | |
| DELETE | `/categories/:categoryId` | `catalog:write` | Refused while products use it. |
| GET | `/products` | `catalog:read` | Query: `q`, `status` (ACTIVE/ARCHIVED/ALL), `categoryId`, `lowStock=true`, `page`, `pageSize` (max 100). Includes `onHand` and `isLowStock`. |
| POST | `/products` | `catalog:write` | `{ sku, name, unitOfMeasure, reorderThreshold, description?, barcode?, categoryId? }`. SKU stored upper-case, unique. |
| GET | `/products/:productId` | `catalog:read` | Product, stock by location, last 25 movements. |
| PATCH | `/products/:productId` | `catalog:write` | Partial update. `status` may be `ARCHIVED` or `ACTIVE`. |
| GET | `/locations` | `catalog:read` | |
| POST | `/locations` | `catalog:write` | `{ name, code }`. |
| PATCH | `/locations/:locationId` | `catalog:write` | `{ name?, active? }`. Cannot deactivate while stock remains. |
| GET | `/levels` | `stock:read` | Optional `productId`, `locationId`. |
| POST | `/operations/receive` | `stock:receive_issue` | `{ productId, locationId, quantity, reference?, reason? }`. |
| POST | `/operations/issue` | `stock:receive_issue` | Same body. Refused with `INSUFFICIENT_STOCK` if not enough. |
| POST | `/operations/adjust` | `stock:adjust` | `{ productId, locationId, quantityDelta (non-zero integer), reason (required), reference? }`. |
| POST | `/operations/opening-balance` | `stock:adjust` | `{ productId, locationId, quantity, reason? }`. Once per product and location. |
| POST | `/operations/transfer` | `stock:adjust` | `{ productId, fromLocationId, toLocationId, quantity, reason?, reference? }`. Creates two linked movements. |
| POST | `/movements/:movementId/correct` | `stock:adjust` | `{ reason }`. Adds a compensating movement. Each movement can be corrected once; corrections and transfer legs cannot be corrected individually. |
| GET | `/movements` | `stock:read` | Filters: `productId`, `locationId`, `type`, `from`, `to` (YYYY-MM-DD, UTC), `q` (reference, reason, SKU), `recordedById`. Paged. |
| GET | `/reports/stock-levels` | `report:read` | JSON rows. |
| GET | `/reports/stock-levels.csv` | `report:read` | CSV download. |
| GET | `/reports/low-stock` | `report:read` | Products below threshold, largest shortfall first. |
| GET | `/reports/movements.csv` | `report:read` | CSV of movements; same filters as `/movements`; up to 50,000 rows. |

Successful stock operations return `201` with the saved movement (`balanceAfter` shows the balance immediately after). A transfer returns `transferId` and both legs.

## CSV safety

Exported cells that begin with `=`, `+`, `-`, `@` or a tab are prefixed with an apostrophe so spreadsheet applications do not run them as formulas. Every field is quoted. The file starts with a byte-order mark so Excel reads UTF-8 correctly.
