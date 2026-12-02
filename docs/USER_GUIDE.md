# TraceStock user guide

Written for: the people who run stock day to day, and the owner who sets things up. No programming knowledge is needed.

## Opening the app

Start it locally (see `DEPLOYMENT.md`), then open **http://127.0.0.1:5173**. You will see the sign-in page.

- **Demo owner:** `demo.owner@example.com`. The password is the one printed when the demo data was created (`pnpm db:seed`). If you lost it, reset the demo data (see `OWNER_OPERATIONS_GUIDE.md`).
- **Your own account:** click **Create an account** on the sign-in page. You become the owner of the organization you name.

## Organizations

After signing in you see **Your organizations**. Each organization has its own products, stock and team. Click **Open** to work in one. To switch later, click **Switch organization** at the bottom of the left menu (on a phone, open **Menu** first).

## Navigation

The left menu (on a phone, the **Menu** button at the top) has these sections. You only see the ones your role allows.

| Menu item | Address | What it is for |
| --- | --- | --- |
| Dashboard | `/o/…/dashboard` | Totals, products needing reorder, latest movements. Each figure links to its page. |
| Products | `/o/…/products` | Search, filter (active, archived, category, low stock), add or open products. |
| Stock levels | `/o/…/stock` | Quantity of each product at each location. Filter by location. |
| Movement history | `/o/…/movements` | Every stock change. Filter, export, and correct mistakes. |
| Low stock | `/o/…/low-stock` | Products below their reorder threshold. |
| Reports | `/o/…/reports` | Movement CSV (choose dates), stock-levels CSV. |
| Locations | `/o/…/locations` | Places stock is kept. Deactivate a location only when it is empty. |
| Categories | `/o/…/categories` | Groups for products. |
| Team & roles | `/o/…/members` | Add people, change roles, remove people. |
| Audit log | `/o/…/audit` | Changes to products, locations, categories, team and settings. |
| Settings | `/o/…/settings` | Your name and email, change password, organization name, sign out. |

## Set up an organization (first time)

1. **Locations:** Locations → add each place stock is kept (for example "Ring Road warehouse", code `RRW`).
2. **Categories (optional):** Categories → add groups such as "Office & stationery".
3. **Products:** Products → **Add product**. Give each product a unique SKU. Set **Reorder threshold** to the quantity at which you want an alert (0 turns the alert off).
4. **Opening balances:** Record → **Opening balance** for each product at each location where stock already exists. This can be done once per product and location.
5. **Team:** Team & roles → add people with the role they need (see the roles table below).

## Recording stock

Open **Record** from the Dashboard buttons, or go to a product and use its **Receive** or **Issue** button. Operation types appear as tabs at the top of the page.

| Action | When to use it | Required |
| --- | --- | --- |
| Receive | Stock arrives from a supplier or a return | Product, location, quantity |
| Issue | Stock leaves for an order, job or internal use | Product, location, quantity. You cannot issue more than is available; the page shows how much is available. |
| Adjust | A count is different from the system, damage, loss | Product, location, change (use a minus sign to reduce), **reason** |
| Opening balance | Starting quantity for a product at a location | Product, location, quantity (once per product and location) |
| Transfer | Moving stock from one location to another | Product, from, to, quantity. The total does not change. |

Every save shows a confirmation with the new balance. The reference field is optional, but a purchase order or order number makes searching easier later.

## Checking history

**Movement history** lists every change with the date and time, the person who recorded it, the location, the change, and the balance after the change. Filter by product, location, type, dates, reference or person. Use **Export CSV** to take the filtered list into a spreadsheet.

Entries cannot be edited or deleted. If something was recorded wrongly, click **Correct** on that row, give a reason, and TraceStock adds a new entry that reverses it. The original stays visible. Each entry can be corrected once.

## Low stock and reports

- **Low stock** lists products whose total quantity across all locations is below the threshold, with the largest shortfall first.
- **Dashboard** shows the same list and totals.
- **Reports** provides CSV downloads you can open in a spreadsheet application.

## Team and roles

| Role | Can do | Cannot do |
| --- | --- | --- |
| Owner | Everything, including owners and organization settings | — |
| Administrator | Everything except changing or removing owners | Create or promote owners |
| Inventory manager | Products, locations, categories, all stock actions (receive, issue, adjust, opening balance, transfer, correction), reports, see team | Manage team, see audit log, change organization name |
| Staff member | View products, stock and history; record receipts and issues; reports | Adjust, transfer, correct, change products or locations, see team or audit log |

To add someone: Team & roles → fill name, email, role. For a brand-new email, also set a temporary password, and give it to them in person or through a secure channel. They must change it on first sign-in. TraceStock does not send emails.

To change a role, pick a new role in the table. You cannot change your own role.

## Your account

Settings → **Change password**. Changing your password signs you out on other devices.

## Signing out

Click **Sign out** at the bottom of the left menu (or in Settings). Sessions also end automatically after the set time (8 hours by default).

## Things TraceStock does not do yet

Batches and expiry dates, serial numbers, stock count sessions, valuation and costs, purchasing and sales, invoices, email notifications, password reset by email. See `KNOWN_LIMITATIONS.md`.
