# 2.5D Parallax Depth Analysis & Layer Prompts (`20261213_153654`)

- **Source Clean Image**: `25d-tasks/20261213_153654/original_clean.png` (`941 × 1672`, `9:16`)
- **Dynamic Layer Count**: **4 layers** (architectural room/window background + far-midground Christmas tree + near-midground sofa with knit blanket + near-foreground coffee table with gift boxes and steaming mug)
- **Target Output**: `1080 × 1920` (`9:16`), `60 fps`, `8.0 s` seamless loop, `depth_intensity: medium`

---

## 1. Dynamic Visual Depth Breakdown & VFX Pitfall Strategy

| Layer | File | Z-Depth | Role | Included Elements | VFX / Parallax Notes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **L1** | `L1.png` | `2400` | Opaque Background Plate | Apartment ceiling & warm beige walls, left-edge wooden shelf with warm floor lamp & trailing pothos plant, full pleated beige curtain, large brown double-pane window with snowy winter night cityscape, continuous warm oak hardwood floor | Optical DOF `blur_sigma: 1.0`. Tree, sofa/blanket, and foreground coffee table/gifts/mug are completely removed and seamlessly inpainted down to the bottom floor edge. |
| **L2** | `L2.png` | `1480` | Far-Midground Subject (RGBA) | Lit evergreen Christmas tree with warm fairy string lights, glossy red & champagne-gold ornaments, and black 4-leg metal stand | Subtle treetop micro-sway (`rot_deg: 0.22`) pivoted at the stand base (`[0.21, 0.68]`) so the stand stays anchored to the floor without sliding. |
| **L3** | `L3.png` | `1020` | Near-Midground Subject (RGBA) | Beige upholstered fabric sofa (with black front leg) and chunky cream cable-knit fringed throw blanket draped over the left armrest and seat | Faint steam wisps from the foreground mug are cleaned off the sofa front, and the lower-right sofa skirt edge is completed cleanly so foreground parallax never reveals a cutout notch. |
| **L4** | `L4.png` | `620` | Near-Foreground Prop Plane (RGBA) | Close-up walnut wood coffee table spanning the bottom foreground, two red Christmas gift boxes with gold satin ribbons/bows on the left, and cream ceramic mug with soft rising steam wisps on the right | Grouping the gift boxes and steaming mug with the tabletop eliminates tabletop sliding artifacts while delivering strong foreground parallax sweep against L3/L2/L1. |

---

## 2. One-Shot Multi-Layer Web Prompt (For Gemini Web / AI Studio)

```text
Decompose the provided 9:16 vertical indoor Christmas living-room photograph into 4 pixel-locked 2.5D parallax depth layers (aspect ratio 9:16). Preserve exact original framing, perspective, lighting, photographic texture, and exact pixel coordinates across all 4 outputs—do not crop, zoom, pan, add borders, or shift any element.

1. L1 (Z=2400, Opaque Background Plate): Keep ONLY the architectural room shell and far background—the warm beige ceiling and walls, the left-edge wooden shelf with warm glowing floor lamp and trailing green pothos plant, the pleated beige curtain, the large brown double-pane window looking out onto the snowy winter night cityscape, and the warm oak hardwood floor. Completely remove the decorated Christmas tree and its stand, the beige fabric sofa and cream cable-knit throw blanket, and the entire foreground wooden coffee table with red gift boxes and steaming ceramic mug. Seamlessly inpaint the full vertical pleats of the beige curtain, the lower-left corner and bottom sill of the brown window frame, the warm beige lower wall and baseboard, and continuous warm oak hardwood floor planks extending cleanly all the way to the bottom edge. Output a full opaque 9:16 PNG.

2. L2 (Z=1480, Far-Midground RGBA Layer): Isolate ONLY the decorated evergreen Christmas tree on the left midground, including all pine needles, warm glowing fairy string lights, glossy red and champagne-gold ball ornaments, and its black four-legged metal stand at their exact original pixel coordinates. Remove the wall, lamp, plant, bookshelf, curtain, window, floor, sofa, and foreground coffee table/props. Output a 9:16 PNG with a 100% true transparent alpha background (RGBA PNG, no solid color fill, no white background, no black background, no checkerboard pattern).

3. L3 (Z=1020, Near-Midground RGBA Layer): Isolate ONLY the beige upholstered fabric sofa on the right midground (including its black front foot) and the chunky cream cable-knit fringed throw blanket draped over its left armrest and seat cushion at their exact original pixel coordinates. Remove all background walls, window, curtain, Christmas tree, floor, and the foreground wooden coffee table, gift boxes, ceramic mug, and faint mug steam wisps, cleanly completing the bottom-right upholstered skirt edge of the sofa. Output a 9:16 PNG with a 100% true transparent alpha background (RGBA PNG, no solid color fill, no white background, no black background, no checkerboard pattern).

4. L4 (Z=620, Near-Foreground RGBA Layer): Isolate ONLY the close-up foreground warm walnut wood coffee table spanning the bottom of the frame, together with the two glossy red Christmas gift boxes wrapped with golden satin ribbons and bows on the left and the cream ceramic mug with soft semi-transparent wisps of rising steam on the right, at their exact original pixel coordinates. Remove everything above and behind the table, gift boxes, mug, and rising steam. Output a 9:16 PNG with a 100% true transparent alpha background (RGBA PNG, no solid color fill, no white background, no black background, no checkerboard pattern).
```

---

## 3. Per-Layer Individual Prompts (`image-generator` / Nano Banana 3)

### Layer `L1` — Opaque Background Plate (`Z = 2400`)
```text
Using the provided 9:16 reference photograph, generate Layer L1 (far opaque background plate, aspect ratio 9:16). Preserve exact original framing, perspective, lighting, brushwork, photographic grain, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element. Keep ONLY the architectural apartment room background: the warm beige ceiling and walls, the far-left wooden bookcase edge with the warm glowing cream floor lamp and white pot with trailing green pothos leaves, the beige pleated curtain, the large brown double-pane window overlooking the snowy winter night cityscape (illuminated apartment buildings and snow-covered rooftop), and the warm oak hardwood floor. Completely remove ALL midground and foreground subjects: (1) remove the entire decorated Christmas tree, lights, ornaments, and black metal stand; (2) remove the entire beige fabric sofa and cream cable-knit throw blanket; (3) remove the entire foreground walnut wooden coffee table, the two red gift boxes with gold ribbons, and the cream ceramic mug with rising steam. Seamlessly inpaint the hidden areas with continuous vertical pleats of the beige curtain, the lower-left brown window frame corner and horizontal window sill, the warm beige lower wall and wooden baseboard, and continuous warm oak hardwood floor planks extending cleanly all the way down to the bottom edge of the frame. Output a clean, full-bleed opaque 9:16 PNG.
```

### Layer `L2` — Lit Decorated Christmas Tree (`Z = 1480`, Native RGBA)
```text
Using the provided 9:16 reference photograph, extract Layer L2 (far-midground hero element, aspect ratio 9:16). Preserve exact original framing, perspective, lighting, brushwork, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element. Keep ONLY the decorated evergreen Christmas tree standing in the left midground, including all pine branches and needles, warm glowing fairy string lights, glossy red ornaments, champagne-gold baubles, and its black four-legged metal stand at their exact original size and pixel position. Completely remove everything else: remove the far-left floor lamp, white planter pot, trailing pothos vine, wooden bookshelf, warm beige walls and ceiling, pleated beige curtain, brown window and snowy night city view, hardwood floor, beige sofa with knit blanket, and the foreground coffee table with red gift boxes and mug. Output a PNG with a 100% true transparent alpha background (no solid color fill, no white background, no black background, no checkerboard pattern), preserving natural fine alpha edges around the pine needles.
```

### Layer `L3` — Beige Fabric Sofa & Cable-Knit Throw Blanket (`Z = 1020`, Native RGBA)
```text
Using the provided 9:16 reference photograph, extract Layer L3 (near-midground furniture plane, aspect ratio 9:16). Preserve exact original framing, perspective, lighting, brushwork, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element. Keep ONLY the cozy beige upholstered fabric sofa on the right midground (including its black front leg) and the chunky cream cable-knit fringed throw blanket draped over its left armrest and seat cushion, at their exact original size and pixel position. Completely remove everything else: remove the ceiling, walls, curtain, brown window and snowy cityscape, Christmas tree, hardwood floor, and the foreground wooden coffee table, red gift boxes, and cream ceramic mug. Cleanly remove the faint rising white mug steam wisps overlapping the front of the sofa seat cushion, and cleanly complete the straight lower-right upholstered skirt edge of the sofa where the back edge of the wooden coffee table slightly overlapped. Output a PNG with a 100% true transparent alpha background (no solid color fill, no white background, no black background, no checkerboard pattern).
```

### Layer `L4` — Foreground Walnut Coffee Table, Gift Boxes & Steaming Mug (`Z = 620`, Native RGBA)
```text
Using the provided 9:16 reference photograph, extract Layer L4 (near-foreground tabletop plane, aspect ratio 9:16). Preserve exact original framing, perspective, lighting, brushwork, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element. Keep ONLY the close-up foreground warm walnut wooden coffee table spanning the bottom of the frame, together with the two glossy red Christmas gift boxes tied with golden satin ribbons and bows sitting on the left side of the tabletop, and the cream ceramic mug on the right side of the tabletop including its soft wisps of rising warm steam, at their exact original size and pixel position. Completely remove everything above and behind the coffee table, gift boxes, ceramic mug, and rising steam (remove the hardwood floor, beige sofa and knit blanket, Christmas tree, left bookshelf/lamp/plant, curtain, brown window and snowy cityscape, walls, and ceiling). Output a PNG with a 100% true transparent alpha background (no solid color fill, no white background, no black background, no checkerboard pattern), preserving soft semi-transparent alpha on the rising steam wisps above the mug.
```
