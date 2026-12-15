"""Hero definitions: kitbash parts from the reference models, bind them to a biped or
quadruped bone set, and pose every animation frame.

Animation contract (10 fps, see docs/hero-design.md):
  idle 4 (loop) · move 6 (loop) · attack 4 · ultimate 8 (0-3 charge = 0.4 s, 4-7 release) · down 5
"""
import math, os
import numpy as np
from hero_rig import (Rig, box, cyl, ball, plate_arc, gear, helix, merge, piece, fit, load_parts)

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'Art', 'Models', 'ThaiDetective'))
if not os.path.isdir(ART):  # allow running from a copy of the tools folder
    ART = os.environ.get('BRASS_ART', ART)
BH = os.path.join(ART, '01_Brass_Hours'); AH = os.path.join(ART, '03_Afterhours')
SRC = {
    'cart': os.path.join(BH, '08_Transit', '079_Luggage_Cart.obj'),
    'boiler': os.path.join(BH, '06_Machinery', '052_Vertical_Boiler.obj'),
    'pillar': os.path.join(BH, '01_Timeworks', '003_Gear_Pillar.obj'),
    'lamp': os.path.join(AH, '01_Chronometry', '621_Inspectors_Desk_Restoration_Lamp.obj'),
}
ANIMS = {'idle': 4, 'move': 6, 'attack': 4, 'ultimate': 8, 'down': 5}
TAU = 2 * math.pi
S = math.sin; C = math.cos


def ease(t): return t * t * (3 - 2 * t)


# ================================================================ shared bone sets
def biped(r, hip_h, hip_w, thigh, shin, chest_h, sh_y, sh_w, uarm, farm):
    r.bone('root', None, (0, 0, 0))
    r.bone('pelvis', 'root', (0, hip_h, 0))
    r.bone('chest', 'pelvis', (0, 0.04, 0))
    r.bone('head', 'chest', (0.01, chest_h, 0))
    for side, z in (('R', sh_w), ('L', -sh_w)):
        r.bone('arm' + side, 'chest', (0, sh_y, z))
        r.bone('fore' + side, 'arm' + side, (0, -uarm, 0))
        r.bone('hand' + side, 'fore' + side, (0, -farm, 0))
    for side, z in (('R', hip_w), ('L', -hip_w)):
        r.bone('thigh' + side, 'pelvis', (0, 0, z))
        r.bone('shin' + side, 'thigh' + side, (0, -thigh, 0))
        r.bone('foot' + side, 'shin' + side, (0, -shin, 0))


def quad(r, body_h, half_len, half_w, upper, lower, neck=None, head=(0.06, 0.08, 0), jaw=(0.02, -0.05, 0), tail=None, leg_x=0.8):
    r.bone('root', None, (0, 0, 0))
    r.bone('body', 'root', (0, body_h, 0))
    r.bone('neck', 'body', neck or (half_len + 0.02, 0.06, 0))
    r.bone('head', 'neck', head)
    r.bone('jaw', 'head', jaw)
    r.bone('tail', 'body', tail or (-half_len - 0.02, 0.05, 0))
    for leg, x, z in (('FR', half_len * leg_x, half_w), ('FL', half_len * leg_x, -half_w),
                      ('BR', -half_len * leg_x, half_w), ('BL', -half_len * leg_x, -half_w)):
        r.bone('up' + leg, 'body', (x, -0.02, z))
        r.bone('lo' + leg, 'up' + leg, (0, -upper, 0))
        r.bone('paw' + leg, 'lo' + leg, (0, -lower, 0))


def limb(r, bone, length, rad, col='iron', r2=None):
    r.add(bone, cyl(rad, length, c=(0, -length / 2, 0), col=col, r2=r2 if r2 else rad))


def P(**kw):
    """Pose helper: P(thighR=(0,0,20), pelvis_t=(0,-0.02,0)) -> {'thighR': {'r': ...}, 'pelvis': {'t': ...}}"""
    out = {}
    for k, v in kw.items():
        if k.endswith('_t'): out.setdefault(k[:-2], {})['t'] = v
        elif k.endswith('_s'): out.setdefault(k[:-2], {})['s'] = v
        elif k.endswith('_glow'): out.setdefault(k[:-5], {})['glow'] = v
        else: out.setdefault(k, {})['r'] = v
    return out


def mix(*poses):
    out = {}
    for p in poses:
        for b, d in p.items():
            o = out.setdefault(b, {})
            for k, v in d.items():
                if k == 'r' and 'r' in o: o['r'] = tuple(a + c for a, c in zip(o['r'], v))
                elif k == 't' and 't' in o: o['t'] = tuple(a + c for a, c in zip(o['t'], v))
                else: o[k] = v
    return out


def biped_walk(i, n, swing=24, knee=34, arm=18, bob=0.02, lean=-6, heavy=False):
    ph = TAU * i / n
    s = S(ph)
    kneeR = -knee * max(0, C(ph)); kneeL = -knee * max(0, -C(ph))
    drop = -bob * (abs(C(ph)) if not heavy else abs(S(ph)) ** 0.5)
    return P(pelvis_t=(0, drop, 0), chest=(0, 4 * s, lean), thighR=(0, 0, swing * s), thighL=(0, 0, -swing * s),
             shinR=(0, 0, kneeR), shinL=(0, 0, kneeL), footR=(0, 0, -swing * s * 0.4 - kneeR * 0.5),
             footL=(0, 0, swing * s * 0.4 - kneeL * 0.5),
             armR=(0, 0, -arm * s), armL=(0, 0, arm * s), foreR=(0, 0, 12), foreL=(0, 0, 12))


def biped_idle(i, n, breath=0.012, arm=4):
    ph = TAU * i / n
    return P(pelvis_t=(0, -breath * (1 - C(ph)) / 2, 0), chest=(0, 0, 1.5 * S(ph)), head=(0, 0, -2 * S(ph)),
             armR=(0, 0, arm * S(ph)), armL=(0, 0, -arm * S(ph)), foreR=(0, 0, 8), foreL=(0, 0, 8),
             shinR=(0, 0, -6 * (1 - C(ph)) / 2), shinL=(0, 0, -6 * (1 - C(ph)) / 2),
             thighR=(0, 0, 3 * (1 - C(ph)) / 2), thighL=(0, 0, 3 * (1 - C(ph)) / 2))


def biped_down(i, n, side=1):
    """Collapse over 5 frames: knees buckle, drop to the knees, topple forward onto the chest."""
    t = ease(i / (n - 1)); k = min(1, t * 1.6); f = max(0, (t - 0.4) / 0.6)
    return P(pelvis_t=(0.02 * t, -0.3 * k, 0), pelvis=(6 * t * side, 0, -55 * f),
             chest=(0, 0, -15 * f), head=(0, 0, 20 * f), thighR=(0, 0, 80 * k + 30 * f), thighL=(0, 0, 70 * k + 30 * f),
             shinR=(0, 0, -100 * k), shinL=(0, 0, -95 * k), footR=(0, 0, 30 * k), footL=(0, 0, 30 * k),
             armR=(0, 0, 50 * f - 10 * k), armL=(-15 * t, 0, 70 * f), foreR=(0, 0, 30 * f), foreL=(0, 0, 20 * t))


def quad_trot(i, n, swing=28, knee=30, bob=0.025, tail=12):
    ph = TAU * i / n
    a = S(ph); b = -a
    kA = -knee * max(0, C(ph)); kB = -knee * max(0, -C(ph))
    return P(body_t=(0, -bob * abs(C(ph)), 0), body=(0, 0, 3 * S(2 * ph)), neck=(0, 0, -4 * S(2 * ph)),
             upFR=(0, 0, swing * a), upBL=(0, 0, swing * a), upFL=(0, 0, swing * b), upBR=(0, 0, swing * b),
             loFR=(0, 0, -kA), loBL=(0, 0, kA), loFL=(0, 0, -kB), loBR=(0, 0, kB),
             tail=(tail * S(ph), 0, 6 * C(ph)))


def quad_idle(i, n):
    ph = TAU * i / n
    return P(body_t=(0, -0.01 * (1 - C(ph)) / 2, 0), neck=(0, 3 * S(ph), 2 * S(ph)), tail=(14 * S(ph), 0, 0),
             earR=(0, 0, 8 * S(ph)), earL=(0, 0, 8 * S(ph + 1)))


def quad_down(i, n):
    t = ease(i / (n - 1))
    return P(body_t=(0, -0.2 * t, 0), body=(28 * t, 0, -6 * t), neck=(10 * t, 0, -30 * t), jaw=(0, 0, -25 * t),
             upFR=(0, 0, 70 * t), loFR=(0, 0, -90 * t), upFL=(0, 0, 60 * t), loFL=(0, 0, -80 * t),
             upBR=(0, 0, -60 * t), loBR=(0, 0, 80 * t), upBL=(0, 0, -50 * t), loBL=(0, 0, 70 * t),
             tail=(0, 0, -40 * t), earR=(0, 0, -40 * t), earL=(0, 0, -40 * t))


# ================================================================ 0 · Cog Hound (หมาเฟืองลาดตระเวน)
def cog_hound():
    r = Rig()
    quad(r, body_h=0.36, half_len=0.25, half_w=0.12, upper=0.16, lower=0.15)
    cart = SRC['cart']
    # back plate = the luggage cart deck, rails and slats
    deck = fit(piece(cart, [12, 13, 14] + list(range(18, 25))), center_bottom=True).xf(s=(0.56, 0.9, 0.5), t=(0, 0.04, 0))
    r.add('body', deck)
    r.add('body', box(0.5, 0.12, 0.2, c=(0, -0.02, 0), col='iron'))
    r.add('body', box(0.1, 0.1, 0.16, c=(0.24, 0.02, 0), col='iron_dk'))
    # wheel hubs of the cart become shoulder and hip joints
    wheel = fit(piece(cart, [0, 1]))
    for leg in ('FR', 'FL', 'BR', 'BL'):
        side = 1 if leg[1] == 'R' else -1
        r.add('up' + leg, wheel.xf(s=0.62, t=(0, 0, side * 0.03)))
        limb(r, 'up' + leg, 0.16, 0.032, 'iron')
        r.add('lo' + leg, ball(0.03, col='brass'))
        limb(r, 'lo' + leg, 0.15, 0.026, 'iron', r2=0.022)
        r.add('paw' + leg, box(0.08, 0.035, 0.06, c=(0.02, 0.0, 0), col='brass'))
    # head: iron muzzle, brass jaw, metal-plate ears, amber eyes
    r.add('neck', cyl(0.045, 0.12, c=(0.02, 0.03, 0), col='iron_dk').xf(rot=(0, 0, -35)))
    r.add('head', box(0.17, 0.12, 0.15, c=(0.02, 0.01, 0), col='iron'))
    r.add('head', box(0.12, 0.06, 0.1, c=(0.13, -0.01, 0), col='iron'))
    r.add('head', box(0.03, 0.03, 0.04, c=(0.2, 0.0, 0), col='ink'))
    for z in (0.076, -0.076):
        r.add('head', box(0.04, 0.03, 0.012, c=(0.07, 0.03, z), col='amber'))
    r.add('jaw', box(0.15, 0.035, 0.09, c=(0.09, -0.005, 0), col='brass'))
    r.add('jaw', gear(0.03, 0.02, teeth=8, c=(0.0, 0.0, 0.05), col='brass_hi'))
    for side, z in (('R', 0.06), ('L', -0.06)):
        r.bone('ear' + side, 'head', (-0.03, 0.06, z))
        r.add('ear' + side, box(0.05, 0.12, 0.012, c=(-0.01, 0.05, 0), col='brass').xf(rot=(z * 150, 0, 18)))
    # spring tail
    r.add('tail', helix(0.03, 0.2, 5, 0.014, c=(0, 0.09, 0), col='brass').xf(rot=(0, 0, 40)))
    r.add('tail', ball(0.03, c=(-0.13, 0.17, 0), col='brass_hi'))

    def pose(anim, i):
        return mix(_pose(anim, i), P(root_s=1.2))  # the scout reads too small at 64 px without this

    def _pose(anim, i):
        n = ANIMS[anim]
        if anim == 'idle': return quad_idle(i, n)
        if anim == 'move': return mix(quad_trot(i, n), P(earR=(0, 0, -14), earL=(0, 0, -14)))
        if anim == 'attack':  # short bite, flick head back
            k = [0.0, 1.0, 0.6, 0.15][i]; o = [0.0, 0.0, 1.0, 0.3][i]
            return P(body=(0, 0, -6 * k), body_t=(0.06 * k, -0.02 * k, 0), neck=(0, 0, -16 * k + 18 * o * (1 - k)),
                     jaw=(0, 0, -34 * (1 - abs(2 * k - 1)) if k < 1 else 0), upFR=(0, 0, 20 * k), upFL=(0, 0, 14 * k),
                     upBR=(0, 0, -14 * k), upBL=(0, 0, -10 * k), earR=(0, 0, -20 * k), earL=(0, 0, -20 * k))
        if anim == 'ultimate':
            if i < 4:  # crouch, compress the spring, fold the ears
                t = ease((i + 1) / 4); jit = 2 * S(i * 2.5) * (i == 3)
                return P(body_t=(-0.04 * t, -0.11 * t, 0), body=(jit, 0, 6 * t), neck=(0, 0, -14 * t), jaw=(0, 0, -10 * t),
                         upFR=(0, 0, 30 * t), loFR=(0, 0, -60 * t), upFL=(0, 0, 30 * t), loFL=(0, 0, -60 * t),
                         upBR=(0, 0, -30 * t), loBR=(0, 0, 70 * t), upBL=(0, 0, -30 * t), loBL=(0, 0, 70 * t),
                         earR=(0, 0, -55 * t), earL=(0, 0, -55 * t), tail_s=(1, 1 - 0.45 * t, 1), tail=(0, 0, 30 * t))
            # pounce and snap
            k = i - 4
            x = [0.16, 0.24, 0.18, 0.06][k]; y = [0.12, 0.05, 0.0, 0.0][k]; open_ = [40, 0, 0, 0][k]
            ext = [1, 0.6, 0.2, 0][k]
            return P(body_t=(x, y, 0), body=(0, 0, -10 * ext), neck=(0, 0, -20 * ext + 8 * (k == 2)), jaw=(0, 0, -open_),
                     upFR=(0, 0, 70 * ext), loFR=(0, 0, -10 * ext), upFL=(0, 0, 60 * ext), loFL=(0, 0, -10 * ext),
                     upBR=(0, 0, -60 * ext), loBR=(0, 0, 20 * ext), upBL=(0, 0, -55 * ext), loBL=(0, 0, 20 * ext),
                     earR=(0, 0, -50 * ext), earL=(0, 0, -50 * ext), tail_s=(1, 1 + 0.3 * ext, 1), tail=(0, 0, -20 * ext),
                     head_glow=(k in (0, 1)))
        if anim == 'down': return quad_down(i, n)
    return r, pose


# ================================================================ 1 · Boiler Guardian (ผู้พิทักษ์หม้อต้ม)
def boiler_guard():
    r = Rig()
    biped(r, hip_h=0.5, hip_w=0.13, thigh=0.24, shin=0.23, chest_h=0.66, sh_y=0.56, sh_w=0.27, uarm=0.2, farm=0.2)
    b = SRC['boiler']
    drum = fit(piece(b, list(range(3, 32)) + list(range(33, 54))), center_bottom=True).xf(s=0.6, rot=(0, 90, 0))
    r.add('chest', drum)
    stack = fit(piece(b, [32])).xf(s=0.55, rot=(0, 90, 0), t=(-0.12, 0.66, 0.0))
    r.add('chest', stack)
    r.add('pelvis', box(0.26, 0.12, 0.34, c=(0, 0.02, 0), col='iron_dk'))
    r.add('pelvis', box(0.28, 0.03, 0.36, c=(0, 0.08, 0), col='brass'))
    # head: low iron dome sunk into the boiler, amber visor slit
    r.add('head', ball(0.11, c=(0, 0.02, 0), col='iron', sy=0.75))
    r.add('head', box(0.06, 0.025, 0.14, c=(0.09, 0.03, 0), col='amber'))
    r.add('head', cyl(0.12, 0.02, c=(0, -0.02, 0), col='brass'))
    for side, sgn in (('R', 1), ('L', -1)):
        r.add('arm' + side, ball(0.09, col='brass'))
        limb(r, 'arm' + side, 0.2, 0.06, 'iron')
        # piston elbow
        r.add('fore' + side, cyl(0.03, 0.12, c=(0, -0.02, 0), col='brass_hi'))
        r.add('fore' + side, ball(0.055, col='iron_dk'))
        limb(r, 'fore' + side, 0.2, 0.07, 'iron', r2=0.075)
        # curved armour plate on the outside of the forearm
        a0, a1 = (-40, 130) if sgn > 0 else (-130, 40)
        r.add('fore' + side, plate_arc(0.1, 0.26, a0, a1, thick=0.025, c=(0, -0.12, 0), col='iron'))
        r.add('fore' + side, plate_arc(0.126, 0.03, a0, a1, thick=0.012, c=(0, -0.01, 0), col='brass'))
        r.add('fore' + side, plate_arc(0.126, 0.03, a0, a1, thick=0.012, c=(0, -0.24, 0), col='brass'))
        r.add('hand' + side, box(0.11, 0.1, 0.11, c=(0.01, -0.03, 0), col='iron_dk'))
        r.add('hand' + side, box(0.115, 0.025, 0.115, c=(0.01, 0.01, 0), col='brass'))
        limb(r, 'thigh' + side, 0.24, 0.075, 'iron')
        r.add('shin' + side, ball(0.065, col='brass'))
        limb(r, 'shin' + side, 0.23, 0.085, 'iron', r2=0.095)
        r.add('foot' + side, box(0.25, 0.07, 0.15, c=(0.05, 0.02, 0), col='iron_dk'))
        r.add('foot' + side, box(0.08, 0.072, 0.152, c=(-0.05, 0.02, 0), col='brass'))

    def pose(anim, i):
        n = ANIMS[anim]
        if anim == 'idle': return biped_idle(i, n, breath=0.015, arm=3)
        if anim == 'move':  # heel-heavy stomp
            return mix(biped_walk(i, n, swing=20, knee=26, arm=10, bob=0.03, lean=-4, heavy=True),
                       P(armR=(-8, 0, 0), armL=(8, 0, 0)))
        if anim == 'attack':  # straight piston punch with the right arm, then pull back
            k = [0.35, 1.0, 0.7, 0.2][i]; wind = [1, 0, 0, 0][i]
            return P(chest=(0, -8 * k + 6 * wind, -6 * k), pelvis_t=(0.03 * k, 0, 0),
                     armR=(0, 0, 80 * k - 20 * wind), foreR=(0, 0, 10 + 40 * wind - 0 * k), handR=(0, 0, 0),
                     armL=(0, 0, -15 * k), foreL=(0, 0, 30), thighR=(0, 0, 10 * k), thighL=(0, 0, -12 * k), shinL=(0, 0, -8 * k))
        if anim == 'ultimate':
            if i < 4:  # plant heels, gauge pressure rises
                t = ease((i + 1) / 4); shake = (i == 3) * 1.5
                return P(pelvis_t=(0, -0.06 * t, 0), chest=(shake, 0, 6 * t), thighR=(0, 0, 18 * t), thighL=(0, 0, -6 * t),
                         shinR=(0, 0, -30 * t), shinL=(0, 0, -16 * t), armR=(0, 0, -30 * t), armL=(0, 0, -30 * t),
                         foreR=(0, 0, 40 * t), foreL=(0, 0, 40 * t), chest_glow=(i >= 2), head_glow=True)
            # slam both armour plates together in front as a shield
            k = i - 4; t = [0.75, 1.0, 1.0, 1.0][k]; sc = [1.2, 1.4, 1.35, 1.3][k]
            return P(pelvis_t=(0, -0.06, 0), chest=(0, 0, -6 * t), thighR=(0, 0, 18), thighL=(0, 0, -6),
                     shinR=(0, 0, -30), shinL=(0, 0, -16),
                     armR=(22 * t, 0, 55 * t), armL=(-22 * t, 0, 55 * t), foreR=(0, 0, 105 * t), foreL=(0, 0, 105 * t),
                     foreR_s=sc, foreL_s=sc, chest_glow=(k < 2))
        if anim == 'down': return biped_down(i, n)
    return r, pose


# ================================================================ 2 · Gear Gunner (พลยิงเฟือง)
def gear_gunner():
    r = Rig()
    biped(r, hip_h=0.5, hip_w=0.08, thigh=0.25, shin=0.25, chest_h=0.5, sh_y=0.44, sh_w=0.15, uarm=0.2, farm=0.2)
    p = SRC['pillar']
    column = fit(piece(p, [11, 40, 5]), center_bottom=True).xf(s=(0.34, 0.25, 0.42), rot=(0, 90, 0))
    r.add('chest', column)
    r.add('chest', box(0.17, 0.08, 0.24, c=(0, 0.47, 0), col='brass'))
    r.add('pelvis', box(0.14, 0.1, 0.2, c=(0, 0.02, 0), col='iron_dk'))
    # head: pillar cap as a flat brass hat, amber eye strip
    cap = fit(piece(p, [12, 17])).xf(s=(0.26, 0.6, 0.3), rot=(0, 90, 0))
    r.add('head', box(0.12, 0.13, 0.12, c=(0, 0.06, 0), col='iron'))
    r.add('head', cap.xf(t=(0, 0.14, 0)))
    r.add('head', box(0.02, 0.03, 0.1, c=(0.062, 0.07, 0), col='amber'))
    # spinning gear roll on the right shoulder (the side nearest the camera)
    g1 = fit(piece(p, [8])); g2 = fit(piece(p, [9]))
    r.bone('gearA', 'chest', (-0.03, 0.47, 0.2)); r.bone('gearB', 'chest', (0.06, 0.38, 0.22))
    r.add('gearA', g1.xf(s=0.42)); r.add('gearB', g2.xf(s=0.42))
    r.add('chest', cyl(0.03, 0.08, c=(-0.03, 0.47, 0.17), axis='z', col='iron_dk'))
    rail = fit(piece(p, [15])).xf(s=(0.9, 0.32, 0.9))
    for side, sgn in (('R', 1), ('L', -1)):
        r.add('arm' + side, ball(0.05, col='brass'))
        limb(r, 'arm' + side, 0.2, 0.035, 'iron')
        r.add('fore' + side, ball(0.035, col='brass'))
        limb(r, 'thigh' + side, 0.25, 0.04, 'iron')
        r.add('shin' + side, ball(0.04, col='brass'))
        limb(r, 'shin' + side, 0.25, 0.035, 'iron', r2=0.045)
        r.add('foot' + side, box(0.15, 0.045, 0.08, c=(0.035, 0.01, 0), col='iron_dk'))
    # right forearm = launcher rail; left = plain arm
    r.add('foreR', rail.xf(t=(0, -0.2, 0)))
    r.add('foreR', box(0.08, 0.3, 0.07, c=(0, -0.2, 0), col='iron'))
    r.add('foreR', gear(0.04, 0.02, teeth=8, c=(0, -0.36, 0.04), col='brass_hi'))
    limb(r, 'foreL', 0.2, 0.03, 'iron')
    r.add('handL', box(0.06, 0.06, 0.06, c=(0, -0.02, 0), col='brass'))
    aim = dict(armR=(0, 0, 72), foreR=(0, 0, 14))

    def spin(i, speed): return P(gearA=(0, 0, -speed * i), gearB=(0, 0, speed * i * 1.2))

    def pose(anim, i):
        n = ANIMS[anim]
        if anim == 'idle': return mix(biped_idle(i, n), spin(i, 8))
        if anim == 'move':
            return mix(biped_walk(i, n, swing=18, knee=30, arm=6, bob=0.015, lean=-3), P(armR=(0, 0, 50), foreR=(0, 0, 20)), spin(i, 15))
        if anim == 'attack':  # aim rail, fire one gear, shoulder kicks back
            kick = [0, 1, 0.5, 0.1][i]
            return mix(P(armR=(0, 0, 76 - 16 * kick), foreR=(0, 0, 14 + 10 * kick), chest=(0, 0, 4 * kick), head=(0, 0, -2),
                         armL=(0, 0, -10), foreL=(0, 0, 20), thighR=(0, 0, 8), thighL=(0, 0, -8)), spin(i, 20))
        if anim == 'ultimate':
            if i < 4:  # widen the stance, gear roll spins up
                t = ease((i + 1) / 4)
                return mix(P(pelvis_t=(0, -0.05 * t, 0), thighR=(14 * t, 0, 22 * t), thighL=(-14 * t, 0, -18 * t),
                             shinR=(0, 0, -20 * t), shinL=(0, 0, -10 * t), armR=(0, 0, 76), foreR=(0, 0, 14),
                             armL=(30 * t, 0, 35 * t), foreL=(0, 0, 55 * t), chest=(0, 0, -4 * t), chest_glow=(i == 3)),
                           spin(i * (i + 1), 22), P(gearA_s=1 + 0.15 * t, gearB_s=1 + 0.15 * t))
            k = i - 4; kick = [1, 0.7, 0.35, 0.1][k]
            return mix(P(pelvis_t=(-0.03 * kick, -0.05, 0), thighR=(14, 0, 22), thighL=(-14, 0, -18), shinR=(0, 0, -20), shinL=(0, 0, -10),
                         armR=(0, 0, 76 - 22 * kick), foreR=(0, 0, 14 + 14 * kick), armL=(30, 0, 35), foreL=(0, 0, 55),
                         chest=(0, 0, 8 * kick), head=(0, 0, 4 * kick), foreR_glow=(k == 0)), spin(40 + k * 7, 30))
        if anim == 'down': return mix(biped_down(i, n), spin(i, 3))
    return r, pose


# ================================================================ 3 · Amber Mechanic (ช่างซ่อมอำพัน)
def amber_mechanic():
    r = Rig()
    biped(r, hip_h=0.46, hip_w=0.09, thigh=0.23, shin=0.22, chest_h=0.38, sh_y=0.34, sh_w=0.17, uarm=0.19, farm=0.18)
    lamp = SRC['lamp']
    r.add('pelvis', box(0.16, 0.1, 0.22, c=(0, 0.02, 0), col='iron_dk'))
    r.add('chest', cyl(0.13, 0.36, c=(0, 0.18, 0), col='iron', r2=0.15))
    r.add('chest', cyl(0.155, 0.03, c=(0, 0.3, 0), col='brass'))
    r.add('chest', cyl(0.135, 0.03, c=(0, 0.05, 0), col='brass'))
    r.add('chest', box(0.03, 0.1, 0.1, c=(0.14, 0.2, 0), col='wine'))
    # tool tank on the back
    r.add('chest', cyl(0.07, 0.26, c=(-0.17, 0.2, 0), col='brass'))
    r.add('chest', fit(piece(lamp, [0, 1])).xf(s=(1.0, 2, 1.0), t=(-0.17, 0.34, 0)))
    r.add('chest', box(0.04, 0.12, 0.05, c=(-0.17, 0.12, 0.08), col='iron_dk'))
    # lantern hat (lamp shade, glass and amber core), small iron face under it
    r.add('head', box(0.13, 0.1, 0.13, c=(0.01, 0.03, 0), col='iron'))
    r.add('head', box(0.02, 0.025, 0.09, c=(0.075, 0.04, 0), col='amber'))
    shade = fit(piece(lamp, list(range(3, 15))), center_bottom=True).xf(s=2.15)
    r.add('head', shade.xf(t=(0, 0.075, 0)))
    for side in ('R', 'L'):
        r.add('arm' + side, ball(0.05, col='brass'))
        limb(r, 'arm' + side, 0.19, 0.035, 'iron')
        r.add('fore' + side, ball(0.04, col='iron_dk'))
        limb(r, 'thigh' + side, 0.23, 0.045, 'iron')
        r.add('shin' + side, ball(0.042, col='brass'))
        limb(r, 'shin' + side, 0.22, 0.04, 'iron', r2=0.05)
        r.add('foot' + side, box(0.15, 0.05, 0.09, c=(0.03, 0.01, 0), col='iron_dk'))
    limb(r, 'foreL', 0.18, 0.033, 'iron')
    r.add('handL', box(0.05, 0.08, 0.04, c=(0, -0.03, 0), col='brass'))
    # lens tube on the right forearm with four iris petals
    col = fit(piece(lamp, [2])).xf(s=(2.4, 3.4, 2.4))
    r.add('foreR', col.xf(t=(0, -0.1, 0)))
    r.add('foreR', cyl(0.06, 0.05, c=(0, -0.2, 0), col='brass'))
    r.add('handR', cyl(0.045, 0.02, c=(0, -0.0, 0), col='amber'))
    for k in range(4):
        b = r.bone('petal%d' % k, 'handR', (0, 0, 0))
        r.add(b, box(0.05, 0.012, 0.035, c=(0.035, -0.0, 0), col='brass_hi'))

    def petals(open_):
        return {('petal%d' % k): {'r': (0, 90 * k, -10 - 60 * open_)} for k in range(4)}

    def pose(anim, i):
        n = ANIMS[anim]
        hunch = P(chest=(0, 0, -10), head=(0, 0, 8))
        if anim == 'idle': return mix(biped_idle(i, n), hunch, P(armR=(0, 0, 30), foreR=(0, 0, 30)), petals(0))
        if anim == 'move': return mix(biped_walk(i, n, swing=20, knee=30, arm=10, bob=0.02, lean=-4), hunch,
                                      P(armR=(0, 0, 30), foreR=(0, 0, 30)), petals(0))
        if anim == 'attack':  # lift the lens and fire a short beam
            k = [0.5, 1, 0.8, 0.3][i]
            return mix(hunch, P(armR=(0, 0, 40 + 45 * k), foreR=(0, 0, 30 - 10 * k), head=(0, 0, 6 * k),
                                armL=(0, 0, -10), foreL=(0, 0, 20), handR_glow=(i in (1, 2))), petals(0.5 * k))
        if anim == 'ultimate':
            if i < 4:  # open the lens petals and drop the shoulders
                t = ease((i + 1) / 4)
                return mix(P(chest=(0, 0, -10 - 8 * t), head=(0, 0, 8), pelvis_t=(0, -0.04 * t, 0), shinR=(0, 0, -16 * t), shinL=(0, 0, -16 * t),
                             thighR=(0, 0, 8 * t), thighL=(0, 0, 8 * t), armR=(0, 0, 60 + 20 * t), foreR=(0, 0, 25),
                             armL=(0, 0, 40 * t), foreL=(0, 0, 50 * t), head_glow=(i >= 2), handR_glow=(i == 3)), petals(t))
            k = i - 4; pulse = [1, 0.8, 0.6, 0.3][k]
            return mix(P(chest=(0, 0, -16 + 6 * pulse), head=(0, 0, 8), pelvis_t=(0, -0.04, 0), shinR=(0, 0, -16), shinL=(0, 0, -16),
                         thighR=(0, 0, 8), thighL=(0, 0, 8), armR=(0, 0, 84), foreR=(0, 0, 18 + 6 * pulse), armL=(0, 0, 40), foreL=(0, 0, 50),
                         handR_glow=True, head_glow=(k < 3), handR_s=1 + 0.25 * pulse), petals(1))
        if anim == 'down': return mix(biped_down(i, n), petals(0))
    return r, pose


HEROES = [
    # id, key, builder, reference model
    (0, 'cog_hound', cog_hound, '079_Luggage_Cart'),
    (1, 'boiler_guard', boiler_guard, '052_Vertical_Boiler'),
    (2, 'gear_gunner', gear_gunner, '003_Gear_Pillar'),
    (3, 'amber_mechanic', amber_mechanic, '621_Inspectors_Desk_Restoration_Lamp'),
]
