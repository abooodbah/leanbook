#!/usr/bin/env python3
"""Writes the EPUB 3 book shown in the Microsoft Store screenshots.

    python store/screenshots/make-sample-book.py OUT.epub

The story is written for this purpose and is released with the project
under the MIT License. The book has three chapters, a note reached from a
footnote link, a contents page and no pictures, so it is the same on every
machine.
"""

from __future__ import annotations

import sys
import zipfile
from html import escape
from pathlib import Path

TITLE = "The Harbour Light"
AUTHOR = "Iris Penrose"
IDENTIFIER = "urn:uuid:5f0a2c1e-6b7d-4c39-9d42-0b8e6a1f3c55"

CHAPTERS = [
    ("The Keeper's Notebook", [
        "The lamp at Gull Point had been lit every evening for one hundred and twelve years, and for the last nine of them it had been lit by Ada Marsh. She climbed the seventy-four steps at a quarter past four in winter and at nine in high summer, and she wrote the time in a green notebook that lived on the shelf beside the oil cans.",
        "The notebook was not required. The harbour board asked only for a monthly card with the hours of fog and the ships seen passing. But Ada liked to write down the small things as well: a seal asleep on the slipway, the colour of the water after a storm, the morning the swallows came back and argued for an hour about which nest belonged to whom.",
        "Her mother had kept the light before her, and her grandfather before that. Their notebooks sat in a crate in the store room, the oldest bound in cloth that had gone soft as felt. On long nights Ada read them in order, one page a night, and found that the sea in her grandfather's hand behaved very much as it did now.",
        "“The wind backs to the south-west before rain,” he had written in 1931, “and the gulls stand facing it on the harbour wall like a row of clerks.” Ada looked out of the window and saw the gulls on the wall, facing south-west, and wrote the same sentence in her own book with the date beside it.",
        "She did not think of the light as hers. It belonged to the boats that needed it, and to the people waiting for them on the quay. Her part was to keep the glass clean, the wick trimmed and the clockwork wound, and to write down what she saw, so that whoever came after her would know what the sea had been doing.",
    ]),
    ("Fog", [
        "The fog came in on a Tuesday in October, so thick that from the gallery Ada could not see the foot of the tower. She started the horn at ten past two in the afternoon and wrote the time in the notebook, and underneath it, because her hands wanted something to do, she drew the shape of the bay from memory.",
        "Fog changed the sound of everything. The horn seemed to come from all sides at once, and the waves on the rocks below were softer, as if someone had laid a blanket over them. Twice she heard an engine somewhere out in the grey, and twice it faded again as the boat found the channel and went safely by.",
        "At six the fishing boat Morning Star was due back from the far banks. Ada knew the skipper, Tom Price, who had been at school with her and who still could not tie a bowline without saying the rhyme out loud. She stood at the gallery rail with the spyglass, though there was nothing to see, and counted the seconds between blasts of the horn.",
        "At twenty past six she heard the Star's engine, the slight knock in it that Tom had been promising to fix since spring. It came closer, slowed, and then held steady while he listened for the horn and turned toward it. Ada let out a breath she had not known she was holding.",
        "She wrote in the notebook: “Morning Star in at 6.31, fog still thick, knock in engine not fixed.” Then, after a moment, she added a note about the gulls, which had spent the whole afternoon sitting on the roof of the store room, silent, waiting for the weather to lift.[1]",
    ]),
    ("The Letter", [
        "In the spring a letter came from the harbour board. The light was to be made automatic. A crew would come in June to fit a new lamp that switched itself on at dusk and a radio that told the office on the mainland when anything was wrong. The keeper's post would end on the thirtieth of September.",
        "Ada read the letter twice at the kitchen table and then went up the steps, although it was the middle of the morning and there was nothing to light. She stood in the lamp room among the brass and the glass and the smell of oil, and looked out at the bay, which was flat and bright and full of small boats going about their business.",
        "Over the summer the crew came and went. They were cheerful and careful and called her Mrs Marsh, and they asked her a great many questions about the tides and the wind, and wrote her answers on tablets. One of them, a young woman named Priya, asked to see the notebooks, and sat in the store room for a whole wet afternoon reading them.",
        "“You should give these to the museum in town,” Priya said when she came out. “Nobody has a record like this. A hundred years of one bay, day by day.” Ada said she would think about it. That night she read her grandfather's page for the date, and his mother's, and her own from nine years before.",
        "On the last evening of September she climbed the seventy-four steps at seven o'clock and watched the new lamp come on by itself, a little before the time she would have lit it. Then she took the green notebook from the shelf and wrote the time, and the weather, and the gulls on the harbour wall, facing south-west.",
    ]),
]

NOTE = "The gulls on the store room roof appear in the notebooks of three keepers, in 1931, 1968 and the year of this story, always on the day of a long fog."

CONTAINER = """<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
"""

STYLE = """body { margin: 0 5%; line-height: 1.6; }
h1 { font-size: 1.6em; margin: 1.2em 0 1em; }
p { margin: 0; text-indent: 1.4em; }
h1 + p { text-indent: 0; }
a.noteref { font-size: 0.75em; vertical-align: super; text-decoration: none; }
.title { text-align: center; margin-top: 30%; }
.title h1 { font-size: 2.2em; margin-bottom: 0.3em; }
.title p { text-indent: 0; font-style: italic; }
"""


def page(title: str, body: str) -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><title>{escape(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
{body}
</body>
</html>
"""


def paragraph(text: str) -> str:
    text = escape(text, quote=False)
    return "<p>" + text.replace("[1]", '<a class="noteref" epub:type="noteref" href="notes.xhtml#n1" id="r1">1</a>') + "</p>"


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    out = Path(sys.argv[1])
    files: list[tuple[str, str]] = []
    files.append(("OEBPS/title.xhtml", page(TITLE, f'<section class="title"><h1>{escape(TITLE)}</h1><p>{escape(AUTHOR)}</p></section>')))
    for number, (heading, paragraphs) in enumerate(CHAPTERS, start=1):
        body = f"<section><h1>{number}. {escape(heading)}</h1>\n" + "\n".join(paragraph(p) for p in paragraphs) + "\n</section>"
        files.append((f"OEBPS/chapter{number}.xhtml", page(heading, body)))
    files.append(("OEBPS/notes.xhtml", page("Notes", f'<section><h1>Notes</h1><aside epub:type="footnote" id="n1"><p><a href="chapter2.xhtml#r1">1.</a> {escape(NOTE)}</p></aside></section>')))
    nav_items = "\n".join(
        f'      <li><a href="chapter{n}.xhtml">{n}. {escape(h)}</a></li>' for n, (h, _) in enumerate(CHAPTERS, start=1)
    )
    files.append(("OEBPS/nav.xhtml", page("Contents", f'<nav epub:type="toc" id="toc"><h1>Contents</h1>\n    <ol>\n{nav_items}\n      <li><a href="notes.xhtml">Notes</a></li>\n    </ol>\n  </nav>')))
    files.append(("OEBPS/style.css", STYLE))
    manifest = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
                '<item id="css" href="style.css" media-type="text/css"/>',
                '<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>']
    spine = ['<itemref idref="title"/>']
    for n in range(1, len(CHAPTERS) + 1):
        manifest.append(f'<item id="c{n}" href="chapter{n}.xhtml" media-type="application/xhtml+xml"/>')
        spine.append(f'<itemref idref="c{n}"/>')
    manifest.append('<item id="notes" href="notes.xhtml" media-type="application/xhtml+xml"/>')
    spine.append('<itemref idref="notes" linear="no"/>')
    opf = f"""<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">{IDENTIFIER}</dc:identifier>
    <dc:title>{escape(TITLE)}</dc:title>
    <dc:creator>{escape(AUTHOR)}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">2026-12-16T00:00:00Z</meta>
  </metadata>
  <manifest>
    {chr(10).join('    ' + m for m in manifest).strip()}
  </manifest>
  <spine>
    {chr(10).join('    ' + s for s in spine).strip()}
  </spine>
</package>
"""
    files.append(("OEBPS/content.opf", opf))
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w") as book:
        info = zipfile.ZipInfo("mimetype", date_time=(2026, 12, 16, 0, 0, 0))
        book.writestr(info, "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        container = zipfile.ZipInfo("META-INF/container.xml", date_time=(2026, 12, 16, 0, 0, 0))
        book.writestr(container, CONTAINER, compress_type=zipfile.ZIP_DEFLATED)
        for name, text in files:
            item = zipfile.ZipInfo(name, date_time=(2026, 12, 16, 0, 0, 0))
            book.writestr(item, text, compress_type=zipfile.ZIP_DEFLATED)
    print(out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
