# TraceStock — Product Overview

**Status:** MVP build in progress. See `KNOWN_LIMITATIONS.md` and `phases/` for what is implemented and verified.

## Problem

Small and medium businesses often cannot answer simple questions reliably:

- How much of each product do we have, and where is it?
- Who received, issued or moved stock, and when?
- Why did a count change, and who approved the change?
- Which products are about to run out?

Spreadsheets lose history when rows are overwritten, and shared logins hide who did what.

## Audience

Small and medium-sized businesses with one or more stock locations (a warehouse, a shop floor, a store room) and a small team with mixed responsibilities.

## Core value

**Inventory visibility, traceability and accountability.**

- Current stock per product and location, calculated from recorded movements.
- An append-only movement history: every change records the product, location, quantity, balance after the change, reason or reference, who recorded it and when.
- Corrections are new entries that point at the original. Nothing is silently edited or deleted.
- Role-based permissions decide who can receive or issue stock, who can adjust or correct it, and who can manage the team.
- Low-stock alerts based on reorder thresholds, using stored data only.

## MVP scope (implemented in this build)

| Area | Included |
| --- | --- |
| Accounts | Register (creates an organization and makes you its owner), sign in, sign out, change password, session expiry |
| Organizations | Create additional organizations, rename (owners and administrators), switch between organizations |
| Team | Add members (new accounts get a temporary password), change roles, remove members; owner protections |
| Catalogue | Categories, products (SKU, name, description, unit, barcode, reorder threshold, active/archived), locations (active/inactive) |
| Stock operations | Opening balance (once per product and location), receipt, issue, adjustment with mandatory reason, transfer between locations, correction of a movement |
| History | Movement history with filters (product, location, type, dates, reference, person) and CSV export |
| Reporting | Dashboard metrics from the database, low-stock list, stock-levels CSV, movement CSV |
| Accountability | Audit log for catalogue, team and organization changes |

## Explicitly out of scope for this MVP

- Batches, expiry dates, serial numbers and regulated traceability (for example food or medical recall workflows). These need a defined workflow first.
- Stock counts with reconciliation sessions. Physical counts are recorded as adjustments.
- Inventory valuation (no cost data).
- Email invitations and password reset emails (no email service is connected).
- Purchasing, sales orders, invoicing, payments, and third-party integrations.
- Multi-factor authentication (planned; see `SECURITY.md`).

## Assumptions

1. A general-business workflow is sufficient for the first release. No industry-specific compliance is claimed.
2. A small team (typically under 50 people per organization) with mostly manual data entry.
3. One currency-free stock quantity per product, expressed in its unit of measure.
4. Each organization is independent; there is no platform-wide administrator role in this MVP.
