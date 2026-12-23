# Spec: 1:1 Basket Binding, Clear Conflict Diagnostics, and Review / Product Naming UX

> **Triage label:** `ready-for-agent`  
> **Date:** 2026-12-23  
> **Status:** Draft saved locally (`docs/agents/issue-tracker.md` is not configured — run `/setup-matt-pocock-skills` to publish directly to a remote issue tracker).

---

## Problem Statement

1. **Multi-basket binding causes silent breakage and confusion.** When a new or edited Shopee listing ships the same physical product as an existing listing (e.g., `อุอิอ่า` shipping the same `Hoya 5 ห่อ` as `อุอิอุอิ`), the Review modal prominently steers team members to search for the existing listing and attach the new PDF text onto it as a manual alias. Team members do not realize this binds 2+ baskets onto a single registry row. One accidental wrong binding (e.g., `สีชมพู 10 ห่อ` attached to `เด้งม่วง10` in the `03-12` backup) causes `legacy_name_conflict`, and adding a manual alias onto an existing row activates strict checking that can unexpectedly block truncated (`...`) labels of the original basket.
2. **Legacy Shopee text shapes vs. column-separated parsing.** Early December exports parsed Shopee `ชื่อสินค้า` and `ตัวเลือกสินค้า` together into one string (90 legacy entries in the `03-12` backup: 63 manual aliases + 27 local products). After column separation was fixed, re-imported labels such as `2ห่อแถม1 ออริจินอล` fail to match those saved entries and show up as `ยังไม่ตั้งชื่อ`.
3. **Ambiguous review warnings.** `⚠️ ตรวจสอบ SKU` hides three very different root causes behind a single generic badge: (a) duplicate or conflicting names saved under the same product (`registry_name_conflict_or_stale`), (b) the same PDF label bound to two different packing names (`legacy_name_conflict`), and (c) printed title vs. variant contradicting each other (`label_name_conflict`, e.g., title `1 ลิตร` vs. variant `ALC 95% 5L`). Operators cannot tell what broke or how to fix it.
4. **Product naming screen (`ชื่อสินค้า`) lacks visibility, editing, and change history.** The `ชื่อที่ผูกไว้ (185)` tab renders a placeholder summary card with no management table; the `46` custom local products are hidden in a collapsed read-only details block; and there is no audit log showing what the team added, renamed, replaced, unbound, or imported over time.
5. **Review screen (`ตรวจและพิมพ์`) flow friction.** Operators cannot easily see how to add more PDF files into the current batch, a redundant bottom action dock duplicates controls already in the header, pagination defaults to `12 / 24 / 48` instead of increments of `50`, and switching pages leaves the viewport scrolled down instead of returning to the top.

---

## Solution

1. **Enforce 1:1 binding (1 basket / variant = 1 independent entry).** Team members can reuse the same destination packing name (e.g., `Hoya 5 ห่อ`) across as many listings as needed, but each basket/variant text is stored as its own independent record. Adding a second alias onto an already-bound registry row is blocked; updating a listing's text requires explicitly replacing the existing binding or creating a separate entry.
2. **Make Review fast and safe.** In the Review modal, the primary action is picking an existing packing name (or typing a new one) and saving the current PDF item as an independent 1:1 entry in one click. Every existing binding affecting the item is shown with an unbind/remove button.
3. **Replace generic `⚠️ ตรวจสอบ SKU` with plain-language reasons and inline resolution.** Show the exact conflict reason and the competing names/specs directly on the card, table row, and Review modal, with one-click actions to pick the winner or remove the wrong binding.
4. **Redesign `ชื่อสินค้า` into 3 clear tabs.**
   - `ทะเบียน Marketplace`: shows active bindings inline under each product row, highlights any legacy multi-basket row (`ผูกซ้อน X ตะกร้า`), and provides unbind/split actions.
   - `ตะกร้าที่ตั้งชื่อเอง`: promotes all team-created 1:1 local entries into a searchable, filterable table where packing names can be edited or deleted directly.
   - `ประวัติการแก้ไขและอัปเดต`: records every add, rename, replace, unbind, and file import with timestamp and details, alongside the name/registry import-export controls.
5. **Streamline `ตรวจและพิมพ์` flow.** Add a visible `+ เพิ่มไฟล์ PDF` button in the top header beside `Save PDF ▾`, remove the redundant bottom action dock, change pagination options to `50 / 100 / 150 / 200` (default `50`), and automatically scroll back to the top when changing pages or views.
6. **Preserve compatibility with legacy `03-12` Shopee entries.** Ensure column-separated Shopee PDF labels can still match existing single-string entries saved before column ordering when the reordered text represents the exact same row content and has no name/spec conflict (resolving cases like `2ห่อแถม1 ออริจินอล` → `ถุงมือ 3ห่อ`).

---

## User Stories

1. As a packing operator, I want to assign an existing packing name (such as `Hoya 5 ห่อ`) to a newly encountered Shopee basket/variant in one click without searching for or modifying another basket's row, so that I never accidentally break an existing listing.
2. As a packing operator, I want the system to block binding more than one basket/variant text onto the same registry row, so that one listing cannot silently carry multiple tangled aliases.
3. As a packing operator, when a listing's title or variant wording changes slightly on Shopee, I want to choose between **keeping the old entry alongside a new independent 1:1 entry** (while old orders are still pending) or **replacing the old text on that entry** (once old orders are cleared), so that both transition days and clean updates are handled safely.
4. As a packing operator, I want to see what a row is currently bound to right inside the Review modal, so that I immediately know if an existing binding is wrong.
5. As a packing operator, I want a button to unbind/remove a wrong binding directly from the Review modal or the Registry table, so that I can fix mistakes like `สีชมพู 10 ห่อ` under `เด้งม่วง10` without guessing or leaving stale conflicts behind.
6. As a packing operator, I want `⚠️ ตรวจสอบ SKU` badges to state the real reason in plain Thai (for example: conflicting names `เด้งชม10` vs `เด้งม่วง10`, stale SKU vs catalog name `ALC 95% 1L =1` vs `ALC95% 1L`, or printed spec contradiction `หัวข้อเขียน 1 ลิตร แต่ตัวเลือก 5L`), so that I can resolve exceptions without guessing.
7. As a packing operator, when two conflicting names exist for the same item, I want to pick which name is correct directly in the Review modal and have the system clean up the conflicting entry, so that the order becomes ready immediately.
8. As a packing operator, I want legacy single-string Shopee entries saved before column separation (such as `2ห่อแถม1 ออริจินอล` → `ถุงมือ 3ห่อ`) to still match when the new column-separated PDF text has identical row content and no conflict, so that previously named items do not regress to `ยังไม่ตั้งชื่อ`.
9. As a packing operator, I want to know clearly whether Shopee matched by `ตัวเลือกสินค้า` (variant) or by `ชื่อสินค้า` (when `ตัวเลือกสินค้า` is blank, just like TikTok's `Seller SKU`), so that I understand why a renamed variant triggers review.
10. As a team lead, I want the `ทะเบียน Marketplace` tab to display each row's bound PDF text inline and flag any legacy rows that still have more than one alias attached (`ผูกซ้อน X ตะกร้า`), so that I can audit and clean up old tangled data.
11. As a team lead, I want a dedicated `ตะกร้าที่ตั้งชื่อเอง` tab showing all 1:1 local entries with search, platform filter (`Shopee` / `TikTok`), inline packing-name editing, and delete actions, so that I can manage team-created baskets directly instead of hunting inside a collapsed read-only panel.
12. As a team lead, I want a `ประวัติการแก้ไขและอัปเดต` tab that automatically logs every basket addition, packing-name edit, text replacement, unbind/delete, and name/registry import with timestamp and before/after values, so that the team always knows what changed and when.
13. As a team lead, I want the import/export controls for product names and registries accessible alongside the update history, so that settings and change tracking live in one predictable place.
14. As a packing operator, I want a clearly visible `+ เพิ่มไฟล์ PDF` button in the top header of `ตรวจและพิมพ์`, so that I can add more PDFs into the current batch without guessing to click step `2 อัปโหลด PDF`.
15. As a packing operator, I want the redundant bottom action dock removed from `ตรวจและพิมพ์`, so that the screen is cleaner and has a single source of truth for print/export actions.
16. As a packing operator, I want the Review pagination selector to default to `50` items per page with options `50 / 100 / 150 / 200`, so that I can scan larger batches in fewer page clicks.
17. As a packing operator, I want the page to automatically scroll back to the top whenever I click next/previous pagination controls or switch views, so that I do not land at the bottom of the next page.
18. As a warehouse manager, I want importing a product-names file or workspace backup to leave no ambiguity about whether the current batch is locked to an older snapshot or pre-column-fix parse, so that operators know immediately if they need to upload PDFs into a new batch.
19. As a packing operator, I want safety checks for contradictory printed specs (color, scent, volume, pack count) to remain active even under 1:1 binding, so that picking errors like `1 ลิตร` vs `5L` are still stopped before printing.
20. As a packing operator, I want truncated (`...`) labels of an existing basket to keep matching reliably after another basket is given the same destination packing name, so that adding new baskets never causes regressions on older ones.

---

## Implementation Decisions

### 1. 1:1 Binding Model & Legacy Compatibility
- **Disallow adding a second alias onto an already-bound registry row.** In the registry matcher mutation API, when saving a manual PDF binding onto a target registry row that already has a different binding:
  - Refuse silent appending.
  - Require an explicit user choice: either **replace** the existing binding on that row, or **save as an independent local product** (1:1 entry keyed by `platform + productText + variantText + sellerSku`).
- **Make independent 1:1 local entry creation the primary save path in Review.** Selecting a destination packing name from existing names (autocomplete/quick-pick) creates a standalone 1:1 entry for the current PDF item without mutating any other basket's registry row.
- **Unbind / delete APIs.** Add explicit functions to:
  - Remove a specific manual alias from a registry assignment entry (cleaning up empty alias metadata cleanly).
  - Update the packing name or delete an individual local product entry.
  - Split a legacy multi-alias row into separate 1:1 entries (keeping the same destination packing name without losing any valid binding).
- **Preserve strict legacy matching safety while recovering pre-column-split pairs.** Extend legacy row recovery so that column-separated Shopee items (`catalogPair`) match pre-column-split saved `localProducts` and `manualSkuAliases` when character content is identical (`sameRowContent`), and ensure `manual_alias_catalog_pair_mismatch` does not break truncated labels of the original basket solely because another basket was previously added to the same row.
- **Keep `contradictsLabel` safety checks active** (color, scent, fragrance flag, volume in litres, pack count) for all matched Shopee items.

### 2. Structured Conflict Diagnostics (Plain-Language Reasons)
- Extend matcher results (without breaking existing `status` / `reason` contract) to carry human-readable conflict details (`conflictDetail`):
  - `registry_name_conflict_or_stale`: competing names found on the same product/variant (e.g., `["ALC 95% 1L =1", "ALC95% 1L"]`).
  - `legacy_name_conflict`: competing bindings matching the same printed label (e.g., `["เด้งชม10", "เด้งม่วง10"]` with source info for each).
  - `label_name_conflict`: exact printed mismatch detected (e.g., title `1 ลิตร` vs variant `5L`, or printed pack count vs packing name).
  - `duplicate_seller_sku` / `duplicate_catalog_text`: duplicate registry candidates count.
- Surface a single helper that maps matcher output into plain-Thai messages used consistently across:
  - Review grid cards and table rows
  - Exception banner / list
  - Review modal (with one-click resolution buttons: choose winning name, unbind wrong entry, or edit name)

### 3. Change History Log (Settings / Audit Trail)
- Add a lightweight local-only history store (persisted in `localStorage`, bounded to a safe cap such as the latest 500 entries, isolated per store profile on Desktop) with schema:
  ```ts
  type NameChangeEvent = {
    id: string;
    at: string; // ISO timestamp
    action: 'add_local' | 'edit_local' | 'delete_local' | 'replace_binding' | 'unbind_alias' | 'resolve_conflict' | 'split_aliases' | 'import_names' | 'import_registry';
    platform?: 'SHOPEE' | 'TIKTOK' | null;
    summary: string;       // Plain-Thai one-line description
    before?: string | null;
    after?: string | null;
  };
  ```
- Append a log entry whenever a user adds, edits, deletes, replaces, unbinds, splits, resolves a conflict, or imports a names/registry file. Never fail the primary save if writing the optional history log hits storage limits (warn gently via toast).
- Keep the history local and non-destructive; do not alter existing workspace backup/restore schemas unnecessarily (if absent, start empty).

### 4. `ชื่อสินค้า` UI Redesign (3 Tabs)
- Maintain the existing Aurora Glass visual system and 4-item sidebar navigation (`งานแพ็ก`, `ตรวจและพิมพ์`, `ชื่อสินค้า`, `เครื่องมือ`).
- Reorganize `ชื่อสินค้า` into 3 tabs:
  1. **`ทะเบียน Marketplace`**: keeps existing platform switcher, brand filter, status filter (`ทั้งหมด`, `ยังไม่ตั้งชื่อ`, `ขัดกัน`), and search; adds inline display of bound PDF text under each product row, a warning pill `ผูกซ้อน X ตะกร้า` for legacy multi-alias rows, and buttons to `แยกเป็น 1:1` or `ปลดการผูก`.
  2. **`ตะกร้าที่ตั้งชื่อเอง`**: replaces the empty `ชื่อที่ผูกไว้` summary card with an editable table of all `localProducts` (filterable by `Shopee / TikTok` and searchable by PDF text or packing name). Each row supports inline editing of the packing name and a delete button with in-app confirmation.
  3. **`ประวัติการแก้ไขและอัปเดต`**: displays the chronological change log with action filter chips (`ทั้งหมด`, `เพิ่ม/แก้ชื่อ`, `แทนที่/ปลด`, `นำเข้าไฟล์`) and houses the `ย้ายชื่อสินค้าระหว่างเครื่อง` (Export / Import names) panel plus last-updated metadata for Shopee and TikTok registries.

### 5. `ตรวจและพิมพ์` Flow Polish
- Add a secondary `+ เพิ่มไฟล์ PDF` button in the Review header card next to `Save PDF ▾` that navigates straight to the upload view for the currently active batch.
- Remove the redundant bottom action dock (`data-pm-review-action-dock`) from the Review screen. Keep all print/export actions in the top header card.
- Update Review pagination defaults and options from `12 / 24 / 48` to `50 / 100 / 150 / 200` (default `50`).
- Automatically scroll to the top of the main scroll container / window whenever the user changes the Review page number, Registry page number, or switches top-level navigation views.

---

## Testing Decisions

A good test exercises **external behavior** (matching outcomes, saved storage state, rendered UI text/buttons, and user interactions), not internal helper structure.

### Proposed Testing Seams
1. **Matcher & Registry module seam** (existing Node test runner `node --test tests/*.test.mjs`):
   - Verify 1:1 binding enforcement: attempting to bind a second basket onto an already-bound row is refused unless `replace` is explicitly requested; saving as an independent local product succeeds and never alters the existing basket (both full-text and truncated `...`).
   - Verify unbind and split operations cleanly remove a conflicting binding (reproducing `สีชมพู 10 ห่อ` under `เด้งม่วง10` from the `03-12` fixture) and resolve `legacy_name_conflict`.
   - Verify legacy pre-column-split matching recovers `2ห่อแถม1 ออริจินอล` → `ถุงมือ 3ห่อ` while still rejecting genuine contradictions (`1 ลิตร` vs `5L`).
   - Verify conflict diagnostics return plain-Thai reasons containing the competing names/specs.
2. **UI & interaction seam** (existing DOM/source assertions + headless browser smoke checks):
   - Verify Review modal shows primary 1:1 quick-pick save, conflict reason text, unbind button, and conflict resolution choice.
   - Verify `ชื่อสินค้า` renders all 3 tabs (`ทะเบียน Marketplace`, `ตะกร้าที่ตั้งชื่อเอง`, `ประวัติการแก้ไขและอัปเดต`), supports editing/deleting local products, flags `ผูกซ้อน X ตะกร้า`, and records change-history events.
   - Verify `ตรวจและพิมพ์` shows `+ เพิ่มไฟล์ PDF` in the header, omits the bottom action dock, defaults pagination to `50` with options `50 / 100 / 150 / 200`, and triggers scroll-to-top on page/view changes.
3. **Prior art:** follow existing regression tests in `tests/shopee-legacy.test.mjs`, `tests/ego-label.test.mjs`, `tests/product-name-transfer.test.mjs`, `tests/packmaster-review-quick-mapping.test.mjs`, `tests/packmaster-marketplace-registry-ui.test.mjs`, and `tests/packmaster-layout-v4.test.mjs`.

---

## Out of Scope

- Cloud D1 schema migration or syncing the local change history log across devices automatically.
- Updating/scraping a brand-new Shopee Seller Center product catalog snapshot automatically (boss can import a fresh catalog JSON separately if desired).
- Removing existing `contradictsLabel` safety checks for color, scent, volume, or pack count.
- Re-parsing already-printed historical batches (`historicalSnapshot` remains locked to preserve reprint accuracy).
- Changing mobile-only layout behavior outside shared functional updates.

---

## Further Notes

- Existing backup `PackMaster_Backup_NoImages_2026-12-22-03-12.json` already contains valid data (`185` assignments, `46` local products) that should load cleanly with zero data loss; legacy multi-alias rows will simply surface a `ผูกซ้อน X ตะกร้า` badge so the team can split or clean them up safely.
- When verifying the `03-12` backup against `sp22-12-1..3.pdf`, always test in a **fresh batch** (re-uploading the PDFs), not inside a batch imported before column-separation parsing was updated.
- Once the user confirms the testing seams above, implementation can begin directly on `codex/shopee-legacy-labels` and be verified with `npm run desktop:prepare`, `node --test tests/*.test.mjs`, and headless Chrome screenshots before pushing to `origin/main`.
