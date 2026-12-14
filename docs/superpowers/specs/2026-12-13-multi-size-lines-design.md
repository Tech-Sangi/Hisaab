# Several sizes on one bill line

## Why
Print shops sell flex, vinyl and similar jobs by area at one rate (e.g. flex with sticker, Rs 60 per sq ft).
One order often has several sizes, each with its own number of copies: 4×4 ft ×2, 8×3 ft ×1, 15×4 ft ×3.
Today a line holds one size, and the server allows each product only once per bill, so the counter has to
add the areas up by hand. The customer also can't see what each size cost.

## Goals
- On a sale or quotation line for a product priced by area, enter any number of sizes. Each size has
  width, height, unit (ft/in, or m/cm), copies and its own discount in rupees.
- The printed bill shows one row per size with its own area and amount, under the product name.
- The line's quantity is always the total area. The quantity box is replaced by read-only text
  ("Total 236 sq ft"), so the quantity and the sizes can never disagree.

## Non-goals
- Other kinds of bills (purchases, returns, stock moves) keep a plain quantity box.
- Products without area pricing are unchanged.
- No per-size VAT. VAT stays per bill, worked out on the bill total as now.

## Approaches considered
- **A. Sizes saved as part of the line (chosen).** The server works out each size's area and amount
  and sets the line's quantity and discount from them. Stock, VAT, returns and quotation-to-invoice
  still see one line per product.
- B. The same product on several lines, one size each. Rejected: it breaks the one-line-per-product
  rule that returns and quotation conversion rely on.
- C. Sizes and amounts written into the job details as text. Rejected: the amounts go stale when the
  price changes, and the 300-character limit cuts off long orders.

## Design
- **Data:** a line may carry `sizes`, a list of up to 50 rows, each `{width, height, dim, copies, discount}`.
  - The server checks each row: width and height above 0, copies a whole number of at least 1, and a
    discount from 0 up to the row's value.
  - `dim` must match the product's area unit: ft or in for sq ft, m or cm for sq m.
  - Sizes are refused on a product that isn't priced by area.
- **Server sums:**
  - Area of a row = width × height × copies, converted to the product's unit and rounded to 0.01.
  - Line quantity = sum of the row areas. Line discount = sum of the row discounts.
  - The server sets these itself, ignoring whatever quantity and discount the browser sent, so a bill
    always adds up to its rows.
  - Each saved row also keeps its area and amount (area × unit price − discount), for printing.
- **Form:**
  - The size box becomes a list of rows. "Add size" sits under the last row, and each row has a remove button.
  - The result shows each row's area and amount and the line total.
  - On these lines the quantity and the line discount boxes are hidden, replaced by "Total N sq ft".
  - The size no longer gets written into the job details. A line with no sizes yet shows its existing
    quantity as the total until the first size is added.
- **Quotation → invoice:** the sizes are copied across with the other line details.
- **PDF:** under the product name, one row per size: "4 × 4 ft × 2 copies = 32 sq ft", the rate, the
  discount (if any) and the amount. The draft preview prints the same rows.
- **Job ticket:** lists the sizes and copies, without prices, because production needs them.

## Left to the builder
- Exact styling of the size rows. They follow the existing line-calc fieldset, and on a phone each row
  stacks into two lines.
- My calls, not yours:
  - per-size discount in rupees only, with no % toggle;
  - the 50-row limit;
  - rounding each row's area to 0.01 before adding them up.
