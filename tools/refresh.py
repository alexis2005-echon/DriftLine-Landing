"""Rebuild the website's data, map pictures, car models and pictures from the game's files.

    python tools/refresh.py

The game is expected in the folder named DriftLine beside this website's folder.
Needs Pillow and NumPy. It only reads the game and only writes inside the website's folder.
Run it again after changing cars, liveries, maps, the story or the game version.
"""
import json
import random
import re
import shutil
from html import escape
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SITE = Path(__file__).resolve().parents[1]
GAME = SITE.parent / "DriftLine"
if not (GAME / "project.godot").exists():
    raise SystemExit(f"Game not found at {GAME}. Put the DriftLine folder beside {SITE.name}, or change GAME in tools/refresh.py.")
PACK = GAME / "data" / "maps" / "driftline_map_pack"

FULL_SIDE, FAR_SIDE = 96, 36      # height grid, longest side: chosen map / maps seen on the table
FAR_TREES, FAR_HOUSES = 90, 90    # per map on the table
MAX_TREES = 260
ATLAS_CELL, ATLAS_COLS = (256, 512), 4
TOY_CAR_ID = 10                   # the small car that drives the chosen map

# Page copy taken from the approved sample. A new map, mode or part falls back to plain text.
MAP_LINES = {
    "coastal": "Beach bends and green hills by the sea", "maple_switchbacks": "Hairpin stacks down one road and up another",
    "ironhook_port": "Container stacks, sharp corners and a ferry", "mountain_pass": "Pine valley, cliff edges and a pale summit",
    "midnight_bayline": "Night expressway with a lit suspension bridge", "city": "Tight blocks on both sides of the river",
    "suburban": "Quiet streets where the story starts", "dirt_rally": "Red clay and loose corners",
    "pinewood_ring": "A long forest ring with a banked bowl", "patchwork_ridge": "Half tarmac, half dirt, full of potholes",
    "prairie_junction": "Farm roads and a small main street", "closed_circuit": "Orin Kade's locked race track",
}
MODES = [
    ("circuit", "Circuit", "Laps against {rivals} rivals."), ("sprint", "Sprint", "One run, start to finish line."),
    ("pursuit", "Police Pursuit", "You drive the police car. Take the suspect down."),
    ("touge", "Touge Duel", "Two runs, one rival. Lead once, chase once."),
    ("highway", "Highway Run", "Thread through traffic and reach the next gate in time."),
    ("tandem", "Tandem", "Stay close to the lead car and slide with it."),
]
PART_LINES = {
    "engine": "Quicker out of corners", "transmission": "Higher top speed, faster shifts", "suspension": "Sharper steering",
    "brakes": "Shorter stops", "turbo": "A little extra push", "nitrous": "Short bursts of speed",
}
# Story lines, chosen by hand so nothing gives away the ending: (bubble, caption lines).
# A line is used only while it still exists in that chapter's opening or before-the-King scene.
PICKS = [
    ("Cute car! My aunt had one. Want a head start?",
     ["Every King started on roads like these.", "Hold a clean line first. Then learn to drift."]),
    ("You want my plate? Work first. Race later.",
     ["Dirt lies to you. It says you have grip. You do not.", "So swing it early."]),
    ("I raced Orin here once. The tide was out. So was my luck.",
     ["The old man keeps the lighthouse. And the record.", "One road, one try. Link every corner."]),
    ("Clean race. By the book.", ["You worked for her. Now you race her.", "Night driving. Trust your headlights."]),
    ("The road is narrow here. The drop is not.", ["No room for mistakes. So make none."]),
    ("You kept me waiting. Ten years.", ["This is it. The one he never lost."]),
]
WORDS = ("Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen "
         "Seventeen Eighteen Nineteen").split()
TENS = "Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split()


def word(n):
    if n < 20:
        return WORDS[n]
    if n < 100:
        return TENS[n // 10 - 2] + ("-" + WORDS[n % 10].lower() if n % 10 else "")
    return str(n)


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="\n")


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def game_version():
    found = re.search(r'^version/name="([^"]+)"', (GAME / "export_presets.cfg").read_text(encoding="utf-8"), re.M)
    return found.group(1) if found else ""


def apk_megabytes(version):
    apk = GAME / "apk" / f"DRIFTLINE-{version}.apk"
    return round(apk.stat().st_size / 1e6) if apk.exists() else 0


def car_file(car):
    return GAME / "assets" / "cars" / f"Tier_{car['tier']}" / f"{car['id']:02d}_{car['name']}.glb"


def boss(tier, roster, pick):
    """Same rule as PrRules.boss in scripts/logic/pr_rules.gd, with no player car."""
    cars = [c for c in roster if c["tier"] == tier]
    for c in cars:
        if c["id"] == pick:
            return c
    best = None
    for c in cars:
        if best is None or (c["performance_rating"], c["price_drift_dollars"]) > (best["performance_rating"], best["price_drift_dollars"]):
            best = c
    return best


def story_lines(number, king, scenes, picks):
    opening = scenes.get(f"ch{number}_open", [])
    before = scenes.get(f"{number}-K_before", [])
    allowed = [text for _, text in opening + before]

    def present(line):
        return any(line in text for text in allowed)

    quote, caption = picks
    if not (quote and present(quote)):
        quote = next((t for who, t in opening + before if who == king), "")
    caption = [line for line in caption if present(line)]
    if not caption:
        caption = [t for who, t in opening if who == "nita"][:2] or [t for who, t in before if who == "nita"][:2]
    return quote, " ".join(caption)


# ---------------------------------------------------------------- maps
def heights(map_id, j):
    a = np.asarray(Image.open(PACK / f"{map_id}_height.png").convert("RGB")).astype(float)
    lo, hi = j["height_range_m"]
    return lo + (a[..., 0] * 256 + a[..., 1]) / 65535 * (hi - lo)


def grid(h, lo, hi, side):
    scale = side / max(h.shape)
    gw, gh = max(2, round(h.shape[1] * scale)), max(2, round(h.shape[0] * scale))
    g = np.asarray(Image.fromarray(h.astype("float32")).resize((gw, gh), Image.BOX))
    q = ((g - lo) / max(hi - lo, 1e-6) * 255).round().clip(0, 255).astype("uint8")
    import base64
    return gw, gh, base64.b64encode(q.tobytes()).decode()


def resample(points, count):
    p = np.asarray(points, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    n = max(3, min(count, int(d[-1] / 12)))
    t = np.linspace(0, d[-1], n)
    return np.c_[np.interp(t, d, p[:, 0]), np.interp(t, d, p[:, 1])]


def scatter_trees(map_id, j, width, height, mpp):
    water = np.asarray(Image.open(PACK / f"{map_id}_water.png").convert("L"))
    rnd = random.Random(map_id)
    trees = j.get("trees") or {}
    want = min(MAX_TREES, int(trees.get("density_per_km2", 0) * width * height * mpp * mpp / 1e6 * .6))
    road = np.vstack([np.asarray(r, float) for r in j["roads_px"]])
    buildings = j.get("buildings_px", [])
    out, tries = [], 0
    while len(out) < want and tries < want * 12:
        tries += 1
        x, y = rnd.uniform(8, width - 8), rnd.uniform(8, height - 8)
        if water[min(water.shape[0] - 1, int(y / height * water.shape[0])), min(water.shape[1] - 1, int(x / width * water.shape[1]))] > 99:
            continue
        if np.min(np.hypot(road[:, 0] - x, road[:, 1] - y)) * mpp < 15:
            continue
        if any(b[0] - 4 < x < b[0] + b[2] + 4 and b[1] - 4 < y < b[1] + b[3] + 4 for b in buildings):
            continue
        out.append([round(x / width, 4), round(y / height, 4)])
    return out


def build_map(map_id):
    j = read(PACK / f"{map_id}.json")
    h = heights(map_id, j)
    width, height = j["image_px"]
    mpp = j["metres_per_pixel"]
    lo, hi = float(h.min()), float(h.max())
    trees = scatter_trees(map_id, j, width, height, mpp)
    yaw = j.get("building_yaw", [])
    houses = [[round(b[0] / width, 4), round(b[1] / height, 4), round(b[2] * mpp, 1), round(b[3] * mpp, 1), b[4],
               round(yaw[i]) if i < len(yaw) else 0] for i, b in enumerate(j.get("buildings_px", []))]
    points = [[round(x / width, 4), round(y / height, 4)] for x, y in resample(j["routes"][0]["points_px"], 260)]

    gw, gh, z = grid(h, lo, hi, FULL_SIDE)
    write_json(SITE / "data" / "maps" / f"{map_id}.json", {"gw": gw, "gh": gh, "z": z, "trees": trees, "b": houses, "pts": points})

    step = max(1, -(-len(trees) // FAR_TREES))
    big = sorted(range(len(houses)), key=lambda i: -houses[i][2] * houses[i][3])[:FAR_HOUSES]
    gw, gh, z = grid(h, lo, hi, FAR_SIDE)

    picture = Image.open(PACK / f"{map_id}_minimap.png").convert("RGB")
    picture.thumbnail((620, 860), Image.LANCZOS)
    picture.save(SITE / "assets" / "maps" / f"{map_id}.jpg", quality=84)

    return {
        "id": map_id, "name": re.sub(r" (Track|\(.*)", "", j["name"]),
        "line": MAP_LINES.get(map_id, "Dirt roads" if j.get("surface") == "dirt" else "Tarmac roads"),
        "routes": len(j["routes"]), "biome": (j.get("trees") or {}).get("biome"),
        "w": round(width * mpp), "h": round(height * mpp), "lo": round(lo, 1), "hi": round(hi, 1), "wl": j.get("water_level_m", 0),
        "gw": gw, "gh": gh, "z": z, "trees": trees[::step], "b": [houses[i] for i in sorted(big)], "pts": points[::4],
    }


def atlas(maps):
    """One picture holding every map, so the table is drawn in one go."""
    cw, ch = ATLAS_CELL
    rows = -(-len(maps) // ATLAS_COLS)
    sheet = Image.new("RGB", (cw * ATLAS_COLS, ch * rows), "white")
    for i, m in enumerate(maps):
        picture = Image.open(PACK / f"{m['id']}_minimap.png").convert("RGB").resize(ATLAS_CELL, Image.LANCZOS)
        sheet.paste(picture, (i % ATLAS_COLS * cw, i // ATLAS_COLS * ch))
    sheet.save(SITE / "assets" / "atlas.jpg", quality=82)
    return {"cols": ATLAS_COLS, "rows": rows}


# ---------------------------------------------------------------- pictures
def brand():
    logo = Image.open(GAME / "assets" / "ui" / "brand" / "logo_wordmark.png")
    logo = logo.crop(logo.getchannel("A").getbbox())  # drop the empty margin around the wordmark
    logo.thumbnail((420, 420), Image.LANCZOS)
    logo.save(SITE / "assets" / "logo.png", optimize=True)
    for size, name in ((192, "icon.png"), (180, "icon-180.png")):
        icon = Image.open(GAME / "assets" / "ui" / "brand" / "icon_store_512.png")
        icon.thumbnail((size, size), Image.LANCZOS)
        icon.save(SITE / "assets" / name, optimize=True)


def font(size, weight=900):
    f = ImageFont.truetype(str(GAME / "assets" / "fonts" / "Overpass-Variable.ttf"), size)
    f.set_variation_by_axes([weight])
    return f


def still(title, maps, chapters):
    """The share picture, also shown when 3D cannot run: the yellow table, drawn flat."""
    W, H, ink = 1200, 630, "#0b0b0c"
    img = Image.new("RGB", (W, H), "#ffc60b")
    d = ImageDraw.Draw(img)
    size = 150
    while d.textlength(title, font=font(size)) > W - 80:
        size -= 4
    d.text((W / 2, 118), title, font=font(size), fill=ink, anchor="mm")

    def card(map_id, x, y, w, h):
        picture = Image.open(PACK / f"{map_id}_minimap.png").convert("RGB").resize((w, h), Image.LANCZOS)
        d.rectangle((x + 4, y + 8, x + w + 16, y + h + 20), fill=ink)
        d.rectangle((x - 8, y - 8, x + w + 8, y + h + 8), fill="white", outline=ink, width=5)
        img.paste(picture, (x, y))

    kings = [c["map"] for c in chapters]
    rows = [[m["id"] for m in maps if m["id"] not in kings], kings]
    for row, (ids, y, h) in enumerate(zip(rows, (228, 408), (130, 150))):
        if not ids:
            continue
        step = (W - 80) / len(ids)
        w = int(min(step - 36, h * .8))
        for i, map_id in enumerate(ids):
            x = int(40 + step * i + (step - w) / 2)
            card(map_id, x, y, w, h)
            if row:
                c = chapters[i]
                pw = int(min(step - 14, 172))
                px, py = int(40 + step * i + (step - pw) / 2), y + h - 24
                d.rounded_rectangle((px + 6, py + 8, px + pw + 6, py + 72), 10, fill=ink)
                d.rounded_rectangle((px, py, px + pw, py + 64), 10, fill=c["color"], outline=ink, width=5)
                d.text((px + pw / 2, py + 34), c["nav"], font=font(30), fill=ink, anchor="mm")
    img.save(SITE / "assets" / "share.jpg", quality=86)


# ---------------------------------------------------------------- the page's generated text
def inject(marks):
    page = SITE / "index.html"
    if not page.exists():
        return
    text = page.read_text(encoding="utf-8")
    for key, value in marks.items():
        if key.startswith("meta:"):
            text = re.sub(rf'(<meta (?:name|property)="{re.escape(key[5:])}" content=")[^"]*(")',
                          lambda m: m.group(1) + escape(value) + m.group(2), text)
        else:
            text = re.sub(rf"(<!--gen:{key}-->).*?(<!--/gen-->)", lambda m: m.group(1) + value + m.group(2), text, flags=re.S)
    page.write_text(text, encoding="utf-8", newline="\n")


def credits_html():
    lines = (GAME / "docs" / "MAP_CREDITS.md").read_text(encoding="utf-8").splitlines()
    out = []
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or line.startswith("The game shows"):
            continue
        line = line.lstrip("- ").replace("A release that contains them must show these credits:", "").strip()
        # the note to developers about Patchwork Ridge, said for visitors
        line = re.sub(r"needs the OpenStreetMap.*no GSI Maps data is in it\.", "uses no GSI Maps data.", line)
        line = escape(line, quote=False).replace(
            "(openstreetmap.org/copyright)", '(<a href="https://www.openstreetmap.org/copyright">openstreetmap.org/copyright</a>)')
        out.append(f"<p>{line}</p>")
    return "".join(out)


def main():
    for folder in ("assets/maps", "assets/cars", "data/maps"):
        shutil.rmtree(SITE / folder, ignore_errors=True)
        (SITE / folder).mkdir(parents=True)

    cars = read(GAME / "data" / "cars.json")
    roster = cars["cars"]
    campaign = read(GAME / "data" / "campaign.json")
    story = read(GAME / "data" / "story.json")
    kits = read(GAME / "data" / "kits.json")["kits"]
    decals = read(GAME / "data" / "decals.json")["decals"]
    parts = read(GAME / "data" / "parts.json")
    modes = read(GAME / "data" / "modes.json")
    weather = read(GAME / "data" / "weather.json")["kinds"]
    seasons = read(GAME / "data" / "seasons.json")["cycle"]

    ids = sorted(p.stem for p in PACK.glob("*.json") if not p.stem.endswith("_roads"))
    maps = [build_map(i) for i in ids]

    sections = [("Cars", "cars"), ("Modes", "modes"), ("Maps", "maps"), ("Trailer", "trailer"), ("Install", "install"),
                ("Feedback", "feedback")]
    colors = {"F": "#ff9a4d", "D": "#d99a52", "C": "#3fb0c0", "B": "#8b9bff", "A": "#b9c7da", "S": "#f2c21f"}
    chapters, used_cars = [], {}
    for n, (chapter, (nav, section)) in enumerate(zip(campaign["chapters"], sections), 1):
        king_event = next(e for e in chapter["events"] if e.get("king"))
        car = boss(chapter["tier"], roster, chapter.get("king_car", -1))
        used_cars[car["name"]] = car
        quote, caption = story_lines(n, chapter["king"], story["scenes"], PICKS[n - 1] if n <= len(PICKS) else ("", []))
        chapters.append({
            "tier": chapter["tier"], "name": chapter["name"], "who": story["speakers"][chapter["king"]]["name"],
            "color": colors.get(chapter["tier"], chapter["color"]), "car": car["name"], "map": king_event["route"].split(":")[0],
            "quote": quote, "caption": caption, "no": chapter["plate"].split()[-1], "slug": slug(chapter["name"]),
            "nav": nav, "section": section,
        })

    toy = next(c for c in roster if c["id"] == TOY_CAR_ID)
    used_cars[toy["name"]] = toy
    for name, car in used_cars.items():
        shutil.copyfile(car_file(car), SITE / "assets" / "cars" / f"{name.lower()}.glb")

    version = game_version()
    kit_count = {}
    for k in kits:
        kit_count[k["car"]] = kit_count.get(k["car"], 0) + 1
    pct = lambda x: f"{round(x * 100)}%"
    rain = weather["rain"]["grip"]
    fog = weather["fog"]["view"]
    rain_line = "Rain halves your grip." if rain == .5 else f"Rain leaves you {pct(rain)} of your grip."
    fog_line = ("In fog you see a quarter of the usual distance." if fog == .25
                else f"In fog you see {pct(fog)} of the usual distance.")
    title = f"{word(len(maps))} roads"
    table_atlas = atlas(maps)

    write_json(SITE / "data" / "table.json", {"atlas": table_atlas, "maps": maps})
    brand()
    still(title, maps, chapters)

    def size(path):
        return (SITE / path).stat().st_size

    heavy = ["vendor/three/three.module.min.js", "vendor/three/addons/loaders/GLTFLoader.js",
             "vendor/three/addons/utils/BufferGeometryUtils.js", "data/table.json", "assets/atlas.jpg"]
    write_json(SITE / "data" / "game.json", {
        "version": version, "apkMB": apk_megabytes(version), "title": title,
        "mapsWord": word(len(maps)), "chaptersWord": word(len(chapters)), "seasonsWord": word(len(seasons)).lower(),
        "toyCar": toy["name"].lower(),
        "mapList": [{"id": m["id"], "name": m["name"], "line": m["line"], "routes": m["routes"]} for m in maps],
        "chapters": chapters,
        "cars": {"count": len(roster), "tiers": word(len(cars["tiers"]["order"])).lower(),
                 "kits": min(kit_count.get(c["id"], 0) for c in roster), "decals": len(decals)},
        "parts": [[parts["slot_info"][s]["name"], PART_LINES.get(s, parts["slot_info"][s]["label"])] for s in parts["slots"]],
        "modes": [[name, text.format(rivals=word(modes[key].get("ai_count", 5)).lower()) if "{" in text else text]
                  for key, name, text in MODES if key in modes],
        "seasons": [s.capitalize() for s in seasons],
        "rainLine": rain_line, "fogLine": fog_line,
        "mechanic": story["speakers"]["nita"]["name"].split()[0],
        "load": [[p, size(p)] for p in heavy],
    })

    kings = word(len(chapters))
    desc = (f"DriftLine is a 3D drift racer for Android. {title}, {kings.lower()} Kings, "
            f"{kings.lower()} licence plates to take.")
    inject({
        "title": title,
        "strap": f"A 3D drift racer for Android. {kings} Kings hold {kings.lower()} plates. Tap one to open it.",
        "credits": credits_html(),
        "meta:description": desc, "meta:og:description": desc,
    })
    # the canvas label is an attribute, so it cannot hold comment markers
    page = SITE / "index.html"
    if page.exists():
        label = (f"{word(len(maps))} game maps as models on a table. {kings} carry a plate that opens a page. "
                 "Use the menu, or click a plate or a model.")
        text = re.sub(r'(<canvas id="c" role="img" aria-label=")[^"]*(")', lambda m: m.group(1) + label + m.group(2),
                      page.read_text(encoding="utf-8"))
        page.write_text(text, encoding="utf-8", newline="\n")

    print(f"version {version}, {len(maps)} maps, {len(roster)} cars, {len(used_cars)} car models")
    for c in chapters:
        print(f"  {c['nav']:9} {c['who']:13} tier {c['tier']} {c['car']:9} {c['map']}")


if __name__ == "__main__":
    main()
