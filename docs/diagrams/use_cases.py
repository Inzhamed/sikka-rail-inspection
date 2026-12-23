"""Draws use-cases.svg, the UML use case diagram of the whole system. Needs nothing but Python: python use_cases.py

Who may do what comes from backend/app/security.py, visibility.py and the routers. Change both together.
"""

import base64
import math
from html import escape
from pathlib import Path

HERE = Path(__file__).parent
FONT = HERE.parents[1] / "frontend/src/assets/fonts/dinish.woff2"

INK, SLATE, LINE, PLATE, TINT, GROUND, PAPER = "#14212B #4C5B66 #A9B4BA #12408F #DCE6F6 #EDF0F1 #FFFFFF".split()
WIDTH, HEIGHT = 1880, 2204
COLUMNS = {1: (640, 145), 2: (1075, 148), 3: (1478, 130)}  # centre, horizontal radius
RY, PITCH = 31, 77

shapes: list[str] = []
lines: list[str] = []
labels: list[str] = []
cases: dict[str, tuple[float, float, float]] = {}


def text(x, y, content, size=18, color=INK, weight=400, anchor="middle", extra=""):
    return (
        f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{weight}" '
        f'text-anchor="{anchor}" {extra}>{escape(content)}</text>'
    )


def group(title, top, rows, left=478, right=1622, extra=0):
    """A named part of the system. Returns the y of each row and the bottom."""
    bottom = top + 62 + (rows - 1) * PITCH + 46 + extra
    shapes.append(
        f'<rect x="{left}" y="{top}" width="{right - left}" height="{bottom - top}" rx="6" fill="{GROUND}"/>'
        + text(left + 16, top + 26, title, 17, SLATE, 700, "start")
    )
    return [top + 66 + row * PITCH for row in range(rows)], bottom


def case(key, column, y, *words, desktop=False):
    x, rx = COLUMNS[column]
    cases[key] = (x, y, rx)
    shapes.append(
        f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{RY}" fill="{TINT if desktop else PAPER}" stroke="{INK}" stroke-width="1.6"/>'
    )
    for number, word in enumerate(words):
        shapes.append(text(x, y + 6 + (number - (len(words) - 1) / 2) * 20, word, 17.5, weight=500))


def edge(key, x, y):
    """Where the line from (x, y) to the middle of a use case meets its outline."""
    cx, cy, rx = cases[key]
    dx, dy = x - cx, y - cy
    scale = 1 / math.hypot(dx / rx, dy / RY)
    return cx + dx * scale, cy + dy * scale


def associate(x, y, *keys):
    """Ends at the tip nearest to the actor, so that no line can pass behind another use case."""
    for key in keys:
        cx, ey, rx = cases[key]
        ex = cx - rx if x < cx else cx + rx
        lines.append(f'<path d="M{x:.1f} {y:.1f}L{ex:.1f} {ey:.1f}" stroke="{INK}" stroke-width="1.5"/>')


def depend(start, end, kind):
    """A dashed arrow. «include» points to the part that always runs, «extend» to the use case it can add to."""
    x1, y1 = edge(start, *cases[end][:2])
    x2, y2 = edge(end, *cases[start][:2])
    lines.append(
        f'<path d="M{x1:.1f} {y1:.1f}L{x2:.1f} {y2:.1f}" stroke="{SLATE}" stroke-width="1.5" '
        'stroke-dasharray="7 5" marker-end="url(#open)"/>'
    )
    mx, my = (x1 + x2) / 2, (y1 + y2) / 2
    labels.append(f'<rect x="{mx - 37:.1f}" y="{my - 11:.1f}" width="74" height="22" fill="{GROUND}"/>')
    labels.append(text(round(mx, 1), round(my + 5, 1), f"«{kind}»", 15.5, SLATE))


def actor(x, y, name, *small, abstract=False):
    """(x, y) is the middle of the body."""
    slant = 'font-style="italic"' if abstract else ""
    shapes.append(
        f'<g fill="{PAPER}" stroke="{PLATE}" stroke-width="2.6" stroke-linecap="round">'
        f'<circle cx="{x}" cy="{y - 40}" r="14"/><path fill="none" d="M{x} {y - 26}V{y + 12}M{x - 24} {y - 11}H{x + 24}'
        f'M{x - 20} {y + 42}L{x} {y + 12}L{x + 20} {y + 42}"/></g>' + text(x, y + 68, name, 19, INK, 700, extra=slant)
    )
    for number, line in enumerate(small):
        shapes.append(text(x, y + 89 + number * 19, line, 15.5, SLATE))


def is_a(x1, y1, x2, y2):
    lines.append(f'<path d="M{x1} {y1}L{x2} {y2}" stroke="{PLATE}" stroke-width="1.8" marker-end="url(#hollow)"/>')


# The system, from top to bottom.
rows, bottom = group("Access", 100, 4, right=824)
case("about", 1, rows[0], "See the project", "and its results")
case("demo", 1, rows[1], "Open the demo", desktop=True)
case("signin", 1, rows[2], "Sign in", desktop=True)
case("signout", 1, rows[3], "Sign out")

auto, _ = group("Automatic", 100, 2, left=1310)
case("renew", 3, auto[0], "Renew the sample", "records every day")
case("expire", 3, auto[1], "Delete expired", "demo data")

rows, bottom = group("Inspection", bottom + 18, 4)
case("inspect", 1, rows[1], "Inspect a rail photo", desktop=True)
case("detect", 2, rows[0], "Find the rail and", "mark what is on it", desktop=True)
case("crop", 2, rows[1], "Choose the rail crop", desktop=True)
case("save", 2, rows[2], "Save the finding", desktop=True)
case("place", 3, rows[2], "Give its place", desktop=True)
case("missed", 2, rows[3], "Report damage", "the model missed", desktop=True)
depend("inspect", "detect", "include")
depend("crop", "inspect", "extend")
depend("save", "inspect", "extend")
depend("save", "place", "include")
depend("missed", "inspect", "extend")
depend("missed", "place", "include")

rows, bottom = group("Monitoring", bottom + 18, 4)
case("map", 1, rows[0], "See defects on the map")
case("search", 1, rows[1], "Search and filter defects")
case("view", 1, rows[2], "View a defect", "and its history", desktop=True)
case("urgent", 1, rows[3], "See this week's", "urgent defects")
case("export", 2, rows[1], "Export the list (CSV)")
depend("export", "search", "extend")
case("move", 2, rows[2], "Correct the place", desktop=True)
case("alarm", 2, rows[3], "Mark as false alarm", desktop=True)
depend("move", "view", "extend")
depend("alarm", "view", "extend")
map_y = rows[0]

rows, bottom = group("Repairs", bottom + 18, 6)
case("follow", 1, rows[1], "Follow a repair")
case("schedule", 2, rows[0], "Set the date", "and the team")
case("status", 2, rows[1], "Change the status")
case("note", 2, rows[2], "Add a note")
case("report", 1, rows[3], "File a repair report")
case("resolve", 2, rows[3], "Mark as resolved")
case("read", 1, rows[4], "Read reports")
case("print", 2, rows[4], "Print a report")
case("correct", 2, rows[5], "Correct a report")
for extension, base in [
    ("schedule", "follow"), ("status", "follow"), ("note", "follow"), ("resolve", "report"), ("print", "read"),
    ("correct", "read"),
]:  # fmt: skip
    depend(extension, base, "extend")

# A UML note, for the rule that no arrow can show.
left, top, right, low, fold = 1330, rows[0] + 6, 1604, rows[2] + 4, 18
shapes.append(
    f'<path d="M{left} {top}H{right - fold}L{right} {top + fold}V{low}H{left}Z M{right - fold} {top}V{top + fold}H{right}" '
    f'fill="{PAPER}" stroke="{SLATE}" stroke-width="1.3"/>'
)
for number, line in enumerate(
    ["Demo visitors see the sample", "records and their own, and", "change or delete only their own.", "", "Nobody can change a sample."]
):
    shapes.append(text(left + 16, top + 34 + number * 22, line, 16, INK, anchor="start"))

rows, bottom = group("Own account", bottom + 18, 2)
case("profile", 1, rows[0], "Edit own profile")
case("password", 1, rows[1], "Change own password")
own_y = (rows[0] + rows[1]) / 2

rows, bottom = group("Administration", bottom + 18, 2)
case("users", 1, rows[0], "Manage accounts:", "add, edit, delete")
case("delete", 1, rows[1], "Delete a defect")
admin_y = (rows[0] + rows[1]) / 2

system = (
    f'<rect x="456" y="40" width="1188" height="{bottom + 22 - 40}" rx="8" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>'
    + text(478, 78, "Sikka", 26, PLATE, 700, "start")
    + text(552, 78, "rail inspection system", 19, SLATE, 400, "start")
)

# The people on the left, the outside world on the right.
visitor_y, user_y = cases["demo"][1], (cases["signout"][1] + cases["read"][1]) / 2
actor(290, visitor_y, "Visitor", "not signed in")
actor(290, user_y, "User", "what all", "roles share", abstract=True)
actor(95, user_y, "Demo visitor", "for 24 hours,", "no account")
actor(290, own_y, "Technician")
actor(290, admin_y, "Administrator")
actor(1762, (auto[0] + auto[1]) / 2, "Time")
actor(1762, map_y, "OpenStreetMap", "street map images")

associate(322, visitor_y - 6, "about", "demo", "signin")
associate(322, user_y - 6, "signout", "inspect", "map", "search", "view", "urgent", "follow", "report", "read")
associate(322, own_y - 6, "profile", "password")
associate(322, admin_y - 6, "users", "delete")
# From the demo visitor around the outside, so that it does not cross the lines of the others.
delete_x, delete_y, delete_rx = cases["delete"]
lines.append(
    f'<path d="M95 {user_y + 120:.1f}V{admin_y + 92:.1f}H428L{delete_x - delete_rx:.1f} {delete_y:.1f}" fill="none" '
    f'stroke="{INK}" stroke-width="1.5"/>'
)
associate(1730, (auto[0] + auto[1]) / 2 - 6, "renew", "expire")
associate(1730, map_y, "map", "place")
is_a(125, user_y - 6, 258, user_y - 6)
is_a(290, own_y - 60, 290, user_y + 120)
is_a(290, admin_y - 60, 290, own_y + 80)

# How to read it.
y = bottom + 66
legend = [
    f'<ellipse cx="496" cy="{y}" rx="30" ry="14" fill="{TINT}" stroke="{INK}" stroke-width="1.6"/>',
    text(538, y + 6, "Website and desktop tool", 16.5, anchor="start"),
    f'<ellipse cx="786" cy="{y}" rx="30" ry="14" fill="{PAPER}" stroke="{INK}" stroke-width="1.6"/>',
    text(828, y + 6, "Website only", 16.5, anchor="start"),
    f'<path d="M972 {y}H1036" stroke="{PLATE}" stroke-width="1.8" marker-end="url(#hollow)"/>',
    text(1050, y + 6, "Can do everything the other can", 16.5, anchor="start"),
    text(466, y + 42, "«include»", 16.5, SLATE, anchor="start"),
    text(546, y + 42, "always happens as part of it", 16.5, anchor="start"),
    text(786, y + 42, "«extend»", 16.5, SLATE, anchor="start"),
    text(860, y + 42, "can be added to it", 16.5, anchor="start"),
]

font = base64.b64encode(FONT.read_bytes()).decode()
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}" width="{WIDTH}" height="{HEIGHT}" role="img" aria-labelledby="t">
<title id="t">Use case diagram of Sikka: what visitors, demo visitors, technicians and administrators can do</title>
<style>@font-face{{font-family:DINish;src:url(data:font/woff2;base64,{font}) format("woff2");font-weight:400 700}}text{{font-family:DINish,"DIN Alternate",Arial,sans-serif}}</style>
<defs>
<marker id="open" markerWidth="14" markerHeight="12" refX="12" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 1L12 6L1 11" fill="none" stroke="{SLATE}" stroke-width="1.6"/></marker>
<marker id="hollow" markerWidth="20" markerHeight="18" refX="18" refY="9" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 1L18 9L1 17Z" fill="{PAPER}" stroke="{PLATE}" stroke-width="1.8"/></marker>
</defs>
<rect width="{WIDTH}" height="{HEIGHT}" fill="{PAPER}"/>
{system}
{chr(10).join(shapes[i] for i in range(len(shapes)) if shapes[i].startswith("<rect"))}
{chr(10).join(lines)}
{chr(10).join(shape for shape in shapes if not shape.startswith("<rect"))}
{chr(10).join(labels)}
{chr(10).join(legend)}
</svg>
"""
(HERE / "use-cases.svg").write_text(svg, encoding="utf-8", newline="\n")
print(f"use-cases.svg, content ends at {y + 60}")
