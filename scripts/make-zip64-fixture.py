"""Writes src/import/apkg/fixtures/zip64.zip, the zip reader's zip64 test file (19.1a).

Python's zipfile is an independent writer, so a reader and a test writer sharing one mistake can't
both pass. Its limits are lowered so three small made-up entries need every zip64 structure.
Run from anywhere: python3 scripts/make-zip64-fixture.py
"""

import io
import struct
import zipfile
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src/import/apkg/fixtures/zip64.zip"
END_SIGNATURE = b"PK\x05\x06"
FIXED_TIME = (2026, 12, 26, 0, 0, 0)  # so the file is the same on every run

zipfile.ZIP_FILECOUNT_LIMIT = 2  # more entries than this: a zip64 end record and locator
zipfile.ZIP64_LIMIT = 10  # sizes and offsets past this: zip64 extra fields


def entry(name, comment=b""):
    info = zipfile.ZipInfo(name, date_time=FIXED_TIME)
    info.comment = comment
    return info


buffer = io.BytesIO()
with zipfile.ZipFile(buffer, "w") as archive:
    one = entry("one.txt", b"a file comment")
    archive.writestr(one, "one: stored, with a file comment\n", zipfile.ZIP_STORED)
    two = "two: deflated two two two two two two two two two\n"
    archive.writestr(entry("two.txt"), two, zipfile.ZIP_DEFLATED)
    archive.writestr(entry("three.txt"), "three\n", zipfile.ZIP_STORED)
data = bytearray(buffer.getvalue())
end = data.rfind(END_SIGNATURE)
# As a writer past the limits does: the old end record holds only "see the zip64 record".
struct.pack_into("<HHII", data, end + 8, 0xFFFF, 0xFFFF, 0xFFFFFFFF, 0xFFFFFFFF)
OUT.write_bytes(data)
