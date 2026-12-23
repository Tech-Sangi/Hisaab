"""Payment screenshots: check, clean, encrypt.

An upload is accepted only if its first bytes say PNG, JPEG or WebP; anything else (SVG, PDF,
HEIC, HTML, a renamed file) is refused before an image library reads it. The picture is then
decoded with a pixel cap, turned upright, and written again as a new WebP with no metadata, so
GPS, camera and app details in the original never reach storage. What is stored is that clean
copy, encrypted; it is never written to a public folder or served from a guessable address.
"""

import io
import warnings

from fastapi import HTTPException
from PIL import Image, ImageOps

from . import billing

MAX_BYTES = 2_000_000
MAX_PIXELS = 30_000_000  # a 6000 x 5000 phone screenshot is fine; a decompression bomb is not
LONGEST_SIDE = 1600
PURPOSE = "payment-proof"


def kind_of(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if data.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP"
    return None


def fingerprint(image) -> str:
    """A difference hash of the picture: the same screenshot sent twice (even re-saved or resized) gives the
    same value, so a reviewer is warned when two companies send one payment."""
    small = image.convert("L").resize((9, 8))
    pixels = small.tobytes()
    bits = "".join("1" if pixels[r * 9 + c] > pixels[r * 9 + c + 1] else "0" for r in range(8) for c in range(8))
    return f"{int(bits, 2):016x}"


def clean(data: bytes) -> tuple[bytes, int, int]:
    """Return the re-encoded WebP and its size. Raises 413 or 415 with a message a person can act on."""
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "That image is over 2 MB. Send a screenshot rather than a photo of the screen.")
    if len(data) < 100:
        raise HTTPException(415, "That file is empty or not a picture. Send the screenshot from your banking app.")
    kind = kind_of(data)
    if not kind:
        raise HTTPException(415, "Send a PNG, JPEG or WebP screenshot. Other files can't be checked.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            Image.MAX_IMAGE_PIXELS = MAX_PIXELS
            with Image.open(io.BytesIO(data), formats=[kind]) as probe:
                if probe.width * probe.height > MAX_PIXELS:
                    raise HTTPException(413, "That image is too large to check.")
                if getattr(probe, "n_frames", 1) > 1:
                    raise HTTPException(415, "Send a still screenshot, not an animation.")
                probe.verify()
            with Image.open(io.BytesIO(data), formats=[kind]) as image:
                image.load()
                upright = ImageOps.exif_transpose(image).convert("RGB")
    except HTTPException:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(413, "That image is too large to check.") from None
    except Exception:
        raise HTTPException(415, "That picture couldn't be read. Take the screenshot again and send it.") from None
    upright.thumbnail((LONGEST_SIDE, LONGEST_SIDE))
    out = io.BytesIO()
    # A fresh image object carries no EXIF, ICC or XMP: only the pixels are written.
    fresh = Image.new("RGB", upright.size)
    fresh.paste(upright)
    fresh.save(out, "WEBP", quality=80, method=4)
    return out.getvalue(), fresh.width, fresh.height


def store(db, request_row, data: bytes):
    from . import models as m

    webp, width, height = clean(data)
    with Image.open(io.BytesIO(webp)) as image:
        digest = fingerprint(image)
    existing = db.get(m.PaymentProof, request_row.id)
    if existing:
        db.delete(existing)
        db.flush()
    db.add(
        m.PaymentProof(
            request_id=request_row.id,
            ciphertext=billing.encrypt(PURPOSE, webp),
            mime="image/webp",
            width=width,
            height=height,
            size=len(webp),
            sha256=digest,
        )
    )
    return digest


def read(proof) -> bytes:
    return billing.decrypt(PURPOSE, proof.ciphertext)
