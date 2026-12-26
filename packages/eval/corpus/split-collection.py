"""Cut one piece out of a MusicXML file that holds a whole collection.

Usage: python -I split-collection.py in.mxl out.musicxml FIRST LAST
FIRST and LAST are one-based positions of the written measures. Only parts with fret numbers are kept.
"""
import copy
import sys
import xml.etree.ElementTree as ET
import zipfile

source, target, first, last = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
with zipfile.ZipFile(source) as archive:
    name = next(n for n in archive.namelist() if n.endswith((".xml", ".musicxml")) and "META" not in n)
    if archive.getinfo(name).file_size > 60 << 20:
        sys.exit("too large")
    data = archive.read(name)
if b"<!ENTITY" in data:
    sys.exit("entities are not allowed")
root = ET.fromstring(data)
for credit in root.findall("credit"):
    root.remove(credit)
for part in root.findall("part"):
    if part.find(".//fret") is None:
        root.remove(part)
        for entry in root.findall("part-list/score-part"):
            if entry.get("id") == part.get("id"):
                root.find("part-list").remove(entry)
        continue
    state = {}  # latest value of every attribute before the cut
    for index, measure in enumerate(part.findall("measure"), 1):
        if index <= first:
            for attributes in measure.findall("attributes"):
                for child in attributes:
                    state[child.tag] = child
        if index == first:
            for attributes in measure.findall("attributes"):
                measure.remove(attributes)
            merged = ET.Element("attributes")
            order = ["divisions", "key", "time", "staves", "clef", "staff-details", "transpose"]
            merged.extend(copy.deepcopy(state[tag]) for tag in order if tag in state)
            measure.insert(0, merged)
        if not first <= index <= last:
            part.remove(measure)
ET.ElementTree(root).write(target, encoding="UTF-8", xml_declaration=True)
