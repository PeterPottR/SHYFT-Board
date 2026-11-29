"""Rebuilds src/integrations/textures/catalog.ts (run from the repo root: python3 design/textures/build-catalog.py).

Sources: the owner's Pinterest board "TEXTURE" (pin image paths in pinterest-texture-board.txt, collected from the
public board page) and Poly Haven (CC0, api.polyhaven.com), picked per category by popularity. Only URLs are emitted.
"""
import json, re, urllib.request

UA = {"User-Agent": "SHYFT-Board-texture-index"}
get = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))
tex, hdri = get("https://api.polyhaven.com/assets?t=textures"), get("https://api.polyhaven.com/assets?t=hdris")
DROP = {"fireplace", "cayley_interior", "christmas_photo_studio_01", "christmas_photo_studio_04", "cobblestone_street_night", "asphalt_02"}
used = set()

def pick(src, pred, n):
    out, stems = [], set()
    for k, a in sorted(src.items(), key=lambda kv: -kv[1].get("download_count", 0)):
        stem = re.sub(r"_?\d+$", "", k)
        if k in used or k in DROP or stem in stems or not pred(k, a):
            continue
        stems.add(stem); used.add(k); out.append(k)
        if len(out) >= n:
            break
    return out

cat = lambda *cs: (lambda k, a: any(c in a["categories"] for c in cs))
name = lambda *ws: (lambda k, a: any(w in k for w in ws))
sel = {
    "sport": pick(tex, name("running_track", "rubberized_track", "asphalt_track", "pit_lane", "climbing_wall", "rubber_tiles", "anti_skid", "jogging", "leafy_grass", "grass_ground", "park_sand", "hexagonal_concrete"), 14)
    + pick(hdri, name("boxing", "arena", "stadium", "gym", "court", "pool", "skate", "sports", "tennis", "football", "circus_maximus", "track"), 10),
    "materials": pick(tex, cat("fabric", "metal", "leather", "denim", "wool", "cotton", "plaster", "raw wood", "wood", "concrete"), 40),
    "architecture": pick(tex, cat("brick", "cobblestone", "roofing", "tiles", "plaster-concrete", "wall"), 22)
    + pick(hdri, lambda k, a: "urban" in a["categories"] and ("sunrise-sunset" in a["categories"] or "night" in a["categories"]), 14),
    "nature": pick(tex, cat("rock", "sand", "snow", "bark", "terrain", "gravel", "sandstone"), 22)
    + pick(hdri, lambda k, a: "nature" in a["categories"] and ("sunrise-sunset" in a["categories"] or "overcast" in a["categories"]), 18),
    "abstract": pick(hdri, lambda k, a: "pure skies" in a["categories"] or "night" in a["categories"], 18)
    + pick(tex, lambda k, a: k.startswith("aerial") or "collection: moon" in a["categories"], 12),
}
items = []
for i, p in enumerate(open("design/textures/pinterest-texture-board.txt").read().split()):
    items.append(dict(id=f"pin-{p.split('/')[-1][:10]}", category="my-textures", label=f"Texture {i + 1:02d}",
                      thumbUrl=f"https://i.pinimg.com/236x/{p}", fullUrl=f"https://i.pinimg.com/736x/{p}"))
for c in ["nature", "architecture", "sport", "abstract", "materials"]:
    for k in sel[c]:
        a = tex.get(k) or hdri.get(k)
        full = (f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{k}/{k}_diff_2k.jpg" if k in tex
                else f"https://cdn.polyhaven.com/asset_img/primary/{k}.png?width=1920&format=jpg")
        items.append(dict(id=f"ph-{k}", category=c, label=re.sub(r"\s+\d+$", "", a["name"]).strip(),
                          thumbUrl=f"https://cdn.polyhaven.com/asset_img/primary/{k}.png?width=320&format=jpg", fullUrl=full))
head = ['// Generated from the owner\'s Pinterest board "TEXTURE" (pinterest.com/fpetio2001/texture) and Poly Haven (CC0,',
        "// polyhaven.com). Only URLs live here; images are fetched through /api/image-proxy when a texture is chosen.",
        'import type { TextureItem } from "./library";', "", "export const REMOTE_TEXTURES: TextureItem[] = ["]
open("src/integrations/textures/catalog.ts", "w").write("\n".join(head + ["  " + json.dumps(i, ensure_ascii=False) + "," for i in items] + ["];"]) + "\n")
print(len(items), "textures")
