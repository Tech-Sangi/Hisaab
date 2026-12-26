"""Sizes on a line for products priced by area: width × height × copies in the product's square unit."""

from decimal import Decimal, ROUND_HALF_UP

# How long one of each measuring unit is, in the product's base length (feet for sq ft, metres for sq m).
FACTORS = {"ft": Decimal(1), "in": Decimal(1) / Decimal(12), "m": Decimal(1), "cm": Decimal("0.01")}
FAMILY = {"ft": "sqft", "in": "sqft", "m": "sqm", "cm": "sqm"}
UNIT_LABEL = {"sqft": "sq ft", "sqm": "sq m"}
CENT = Decimal("0.01")


def size_area(width, height, dim, copies):
    """Area of one size row, rounded to 0.01 of the square unit."""
    f = FACTORS[dim]
    return (Decimal(str(width)) * f * Decimal(str(height)) * f * Decimal(int(copies))).quantize(
        CENT, rounding=ROUND_HALF_UP
    )


def _plain(value):
    text = format(Decimal(str(value)).normalize(), "f")
    return text


def size_text(size, priced=True):
    """'4 × 4 ft × 2 copies = 32 sq ft'; without the area when priced is False."""
    copies = int(size["copies"])
    text = (
        (f"{size['label']}: " if size.get("label") else "")
        + f"{_plain(size['width'])} × {_plain(size['height'])} {size['dim']}"
        + (f" × {copies} copies" if copies != 1 else "")
    )
    if priced:
        text += f" = {_plain(size_area(size['width'], size['height'], size['dim'], copies))} {UNIT_LABEL[FAMILY[size['dim']]]}"
    return text
