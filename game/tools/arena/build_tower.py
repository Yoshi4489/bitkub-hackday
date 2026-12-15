"""Build the stall clocktower sprite from Brass Hours models (no AI images): the brass gear pillar
(003_Gear_Pillar) with the platform clock (080_Platform_Clock) on top, seen from the arena camera.

Run:  python game/tools/arena/build_tower.py
Out:  public/assets/arena-renders/clocktower.png (transparent, cropped)
"""
import numpy as np
from PIL import Image, ImageFilter
import objkit
from objkit import load, merge
from build_arenas import OUT, PITCH

SS = 3


def tower():
    pillar = load('01_Brass_Hours/01_Timeworks/003_Gear_Pillar.obj').place(0, 0)
    top = pillar.hi[1]
    clock = load('01_Brass_Hours/08_Transit/080_Platform_Clock.obj')
    clock = clock.place(0, 0, s=1.25, y=top - 0.05)
    return merge([pillar, clock])


def main():
    m = tower()
    px = 120  # pixels per metre before cropping
    size = 900
    img = Image.new('RGBA', (size * SS, size * SS), (0, 0, 0, 0))
    objkit.draw(img, [m], PITCH, px, (size / 2, size * 0.8), SS)
    a = img.split()[3]
    ol = Image.new('RGBA', img.size, (22, 20, 18, 0))
    ol.putalpha(a.filter(ImageFilter.MaxFilter(2 * SS + 1)))
    ol.alpha_composite(img)
    ol = ol.crop(ol.getbbox())
    ol = ol.resize((ol.width // SS, ol.height // SS), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    ol.save(OUT / 'clocktower.png', optimize=True)
    print(OUT / 'clocktower.png', ol.size)


if __name__ == '__main__':
    main()
