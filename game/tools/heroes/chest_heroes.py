"""Chest heroes. Rigid parts, right-facing, Y up, with independent articulated props."""
from pathlib import Path
import numpy as np
from hero_rig import Rig, box, cyl, ball, plate_arc, gear, merge, fit, piece
from heroes import (ART, ANIMS, TAU, S, C, P, mix, biped, quad, limb,
                    biped_idle, biped_walk, biped_down, quad_idle, quad_trot, quad_down)


def prop(number, indices, size, pos=(0, 0, 0), rot=(0, 0, 0)):
    path, = Path(ART).glob(f'*/*/{number:03}_*.obj')
    mesh = fit(piece(str(path), indices))
    return mesh.xf(s=size / np.ptp(mesh.V, axis=0), rot=rot, t=pos)


def beast(length, leg, width, radius):
    r = Rig()
    quad(r, leg * 2 + .065, length, width, leg, leg)
    r.add('body', box(2 * length, .17, 1.8 * width, col='iron_dk'))
    r.add('neck', ball(.115, col='brass'))
    for side in ('FR', 'FL', 'BR', 'BL'):
        upper, lower = 'up' + side, 'lo' + side
        r.add(upper, cyl(radius * 1.35, radius * 2.3, axis='z', col='brass'))
        limb(r, upper, leg, radius)
        limb(r, lower, leg, radius * .77, 'brass')
        r.add('paw' + side, box(radius * 2.6, .09, radius * 2, (.025, 0, 0), 'ink'))
    return r


def worker(width=.2, leg=.23, arm=.2, radius=.065):
    r = Rig()
    biped(r, .06 + leg * 2, width * .55, leg, leg, .39, .30, width + .045, arm, arm)
    r.add('pelvis', cyl(width * .84, .12, col='brass'))
    r.add('chest', cyl(width * .7, .34, (0, .17, 0), r2=width))
    r.add('chest', cyl(width, .04, (0, .32, 0), col='brass'))
    for side in 'RL':
        limb(r, 'thigh' + side, leg, radius, 'iron_dk')
        limb(r, 'shin' + side, leg, radius * 1.22)
        r.add('shin' + side, cyl(radius * 1.25, .05, axis='y', col='brass'))
        r.add('foot' + side, box(radius * 3.3, .12, radius * 2.4, (.04, 0, 0), 'ink'))
        r.add('arm' + side, ball(radius * 1.5, col='brass'))
        limb(r, 'arm' + side, arm, radius)
        limb(r, 'fore' + side, arm, radius * 1.15, 'brass', radius * .85)
        r.add('hand' + side, ball(radius * 1.15, col='iron_dk'))
    return r


def visor(r, length=.25, width=.26, y=.09):
    r.add('head', box(length, .2, width, (0, y, 0), 'iron_dk'))
    r.add('head', box(.065, .047, width + .012, (length / 2, y, 0), 'amber'))
    r.add('head', box(length + .04, .04, width + .03, (.01, y + .06, 0), 'brass'))


def motion(detail, animal=False, **walk):
    """Shared walk cycle. Detail functions add a local action using continuous weights."""
    def pose(anim, i):
        n = ANIMS[anim]
        if anim == 'down':
            return (quad_down if animal else biped_down)(i, n)
        base = {}
        if anim == 'move':
            base = (quad_trot if animal else biped_walk)(i, n, **walk)
        if anim == 'idle':
            base = (quad_idle if animal else biped_idle)(i, n)
        phase = TAU * i / n if anim in ('idle', 'move') else 0
        hit = (-.25, .45, 1, .24)[i] if anim == 'attack' else 0
        charge = (i + 1) / 4 if anim == 'ultimate' and i < 4 else 0
        release = (1, .87, .55, .16)[i - 4] if anim == 'ultimate' and i >= 4 else 0
        return mix(base, detail(phase, hit, charge, release, i))
    return pose


def pendulum_tortoise():
    r = beast(.26, .11, .19, .083)
    visor(r, .25, .24, 0)
    r.add('body', ball(.38, (-.04, .055, 0), 'iron', sy=.78))
    r.add('body', cyl(.39, .05, (-.04, .03, 0), col='brass'))
    r.add('body', prop(5, [11, 12, 13], (.32, .32, .05), (-.04, .155, .32)))
    r.add('body', box(.32, .04, .06, (-.38, .23, 0), 'brass'))
    r.bone('bob', 'body', (-.52, .23, 0))
    limb(r, 'bob', .32, .021, 'brass')
    r.add('bob', prop(5, [7], (.19, .19, .065), (0, -.32, 0)).recolor('brass'))
    def act(p, a, c, u, i):
        return P(body=(8*S(p), 0, -6*a), head_t=(.14*a-.19*(c+u), -.04*c, 0),
                 bob=(0, 0, 21*S(p)-32*c-61*u), body_glow=bool(c or u), bob_glow=bool(u))
    return r, motion(act, True, swing=17, knee=17)


def forge_toad():
    r = beast(.19, .105, .21, .085)
    r.add('body', ball(.3, (0, .04, 0), 'wine'))
    r.add('body', prop(60, [3], (.42, .4, .46), (-.04, .10, 0), (0, 90, 0)))
    for z in (-.16, .16):
        r.add('body', prop(60, [11, 12], (.12, .3, .12), (-.18, .31, z)))
        r.add('head', ball(.09, (.04, .115, z), 'brass'))
        r.add('head', cyl(.043, .035, (.12, .12, z), 'x', 'amber'))
    r.add('head', box(.23, .115, .49, (.04, .04, 0)))
    r.add('head', box(.05, .145, .39, (.055, -.068, 0), 'amber'))
    r.add('jaw', prop(60, [4, 5], (.47, .16, .06), (.125, -.034, 0), (0, 90, 0)))
    def act(p, a, c, u, i):
        return P(body=(0, 0, 7*C(2*p)+13*u), body_t=(0, -.07*c+.08*u, 0),
                 jaw=(0, 0, -36*a-69*c-47*u), head_glow=bool(c or u), body_glow=bool(u))
    return r, motion(act, True, swing=21, bob=.043)


def bell_goat():
    r = beast(.23, .21, .104, .049)
    r.add('body', cyl(.16, .44, axis='x', col='wine'))
    r.add('neck', cyl(.098, .29, (0, .105, 0)))
    r.bones['head'] = ('neck', np.array([.055, .23, 0]))
    visor(r, .24, .2, 0)
    for side in (-1, 1):
        r.add('head', plate_arc(.145, .078, -28, 217, .046, col='brass_hi', seg=16)
              .xf(rot=(90, side*19, 0), t=(-.124, .04, side*.163)))
    r.bone('bell', 'neck', (.11, .09, 0))
    limb(r, 'bell', .12, .02, 'brass')
    r.add('bell', cyl(.11, .14, (0, -.165, 0), col='brass_hi', r2=.046))
    r.add('bell', prop(719, [4], (.18, .18, .045), (0, -.225, 0), (90, 0, 0)))
    r.add('bell', ball(.045, (0, -.254, 0), 'amber'))
    def act(p, a, c, u, i):
        return P(neck=(0, -46*(c+u), 10*c-23*(a+u)), bell=(0, 0, 17*S(p)-39*c+65*(a+u)),
                 upFR=(0, 0, 52*c), loFR=(0, 0, -82*c), pawFR=(0, 0, 17*C(p)), bell_glow=bool(u))
    return r, motion(act, True, knee=42)


def pressure_bull():
    r = beast(.29, .16, .158, .08)
    visor(r, .3, .35, -.045)
    r.add('head', box(.17, .13, .29, (.15, -.124, 0), 'wine'))
    for side in (-1, 1):
        r.add('head', cyl(.067, .234, col='brass_hi', r2=.007)
              .xf(rot=(side*34, 0, -42), t=(.10, .081, side*.222)))
    r.add('body', cyl(.207, .56, axis='x', col='wine'))
    for x in (-.21, -.07, .07, .21):
        r.add('body', cyl(.216, .04, (x, 0, 0), 'x', 'iron'))
    r.add('body', cyl(.116, .43, (0, .24, 0), 'x', 'brass'))
    r.add('body', prop(39, [0, 1], (.175, .175, .06), (.126, .04, .212)))
    limb(r, 'tail', .29, .024, 'brass')
    def act(p, a, c, u, i):
        return P(neck=(0, 0, -22-18*c+16*a), head_t=(.125*a+.08*u, -.055*c, 0),
                 upFR=(0, 0, (39 if i%2 else -25)*c+58*u), upFL=(0, 0, 45*u),
                 upBR=(0, 0, -56*u), upBL=(0, 0, -46*u), body_t=(0, .04*u, 0),
                 body_glow=bool(c or u), tail=(0, 0, -37-48*u))
    return r, motion(act, True, swing=37, bob=.04)


def sluice_crocodile():
    r = beast(.31, .091, .15, .066)
    for k in range(6):
        r.add('body', box(.07, .17, .29, col='brass' if k%2 else 'iron')
              .xf(rot=(0, 0, 25), t=(.23-.097*k, .116, 0)))
    r.add('body', prop(215, range(4, 11), (.283, .283, .064), (-.08, .04, .175)))
    r.add('tail', cyl(.018, .47, (-.21, 0, 0), 'x', 'iron', r2=.122))
    r.add('head', box(.47, .108, .244, (.15, -.022, 0)))
    r.add('jaw', box(.44, .073, .24, (.137, -.068, 0), 'brass'))
    for side in (-1, 1):
        r.add('head', ball(.053, (.015, .046, .107*side), 'amber'))
        for j in range(4):
            r.add('head', cyl(.004, .077, (.092+j*.086, -.099, .118*side), col='ivory', r2=.039))
    def act(p, a, c, u, i):
        opened = (13, 37, 0, 4)[i] if a else 5 + 56*c + 48*u
        return P(body=(0, 9*S(p), 0), tail=(0, 29*S(p), 0), neck=(0, 0, opened*.56),
                 jaw=(0, 0, -opened), head_t=(.072*a, 0, 0), body_glow=bool(c or u))
    return r, motion(act, True, swing=20)


def siren_elephant():
    r = beast(.245, .175, .172, .093)
    r.add('body', ball(.285))
    r.add('head', ball(.235, col='iron_dk'))
    for side in (-1, 1):
        r.add('head', cyl(.203, .06, (-.02, .04, side*.245), 'x', 'brass'))
        r.add('head', ball(.041, (.184, .032, side*.13), 'amber'))
        r.add('head', cyl(.043, .23, (.225, -.127, side*.116), 'x', 'ivory', r2=.005))
    r.bone('pipes', 'body', (-.11, .18, 0))
    r.add('pipes', prop(727, range(13), (.45, .48, .32), (0, .21, 0), (0, 45, 0)))
    for j in range(3):
        bone = 'tube'+str(j)
        r.bone(bone, 'tube'+str(j-1) if j else 'head', (0, -.139, 0) if j else (.206, -.05, 0))
        limb(r, bone, .14, .079-.009*j)
        r.add(bone, cyl(.084-.009*j, .043, (0, -.117, 0), col='brass'))
    def act(p, a, c, u, i):
        return P(tube0=(0, 0, 9+10*S(p)+52*a+65*c+86*u), tube1=(0, 0, 12+22*(a+c+u)),
                 tube2=(0, 0, 24+18*u), pipes=(0, 0, 27*(1-c-u)), pipes_glow=bool(c or u),
                 head=(0, 0, 13*(c+u)), tube2_glow=bool(u))
    return r, motion(act, True, swing=19, knee=23)


def signal_inspector():
    r = worker(.141, .289, .214, .052)
    visor(r, .19, .21)
    r.add('head', cyl(.193, .032, (0, .18, 0), col='brass'))
    r.add('head', cyl(.118, .15, (0, .26, 0), col='ink', r2=.084))
    r.bone('shutter', 'head', (.135, .157, 0))
    r.add('shutter', box(.026, .068, .224, (0, -.028, 0), 'wine'))
    r.bone('staff', 'handR', (0, 0, 0))
    r.add('staff', cyl(.026, .835, col='brass'))
    r.add('staff', prop(47, range(11), (.196, .31, .191), (0, .461, 0), (0, 90, 0)))
    r.add('staff', cyl(.066, .043, (.1, .453, 0), 'x', 'amber'))
    def act(p, a, c, u, i):
        lift = 34 + 28*a + 39*(c+u)
        return P(armR=(0, 0, 12+lift/2), foreR=(0, 0, lift/2),
                 staff=(0, 0, -12-lift-9*a), shutter=(0, 0, 103*u),
                 armL=(-25*(c+u), 0, lift), foreL=(-23*(c+u), 0, 20),
                 staff_glow=bool(c or u), head_glow=bool(u))
    return r, motion(act, lean=0, arm=3, swing=21)


def flywheel_giant():
    r = worker(.26, .238, .236, .09)
    visor(r, .24, .29)
    r.add('armR', ball(.19, col='iron'))
    r.add('foreR', cyl(.141, .28, (0, -.108, 0), col='wine'))
    r.add('handR', box(.3, .285, .288, col='iron_dk'))
    r.bone('wheel', 'foreR', (0, -.086, .164))
    r.add('wheel', prop(51, range(7, 14), (.43, .43, .074)).recolor('brass'))
    r.add('wheel', box(.035, .2, .022, (0, .092, .043), 'ivory'))
    def act(p, a, c, u, i):
        return P(chest=(0, 37*c-49*u, -8*a), pelvis_t=(0, -.046*c, .04*S(p)),
                 armR=(0, 0, 8+58*a-32*c+77*u), foreR=(0, 0, 9+49*a+28*c+8*u),
                 wheel=(0, 0, 90*S(p)+290*c-370*u+120*a), wheel_glow=bool(c or u))
    return r, motion(act, heavy=True, arm=12, bob=.036)


def winch_master():
    r = worker(.178, .225)
    visor(r)
    r.add('head', ball(.152, (0, .153, 0), 'wine', sy=.7))
    r.bone('drum', 'chest', (-.241, .211, 0))
    r.add('drum', prop(54, [4, 6, 7, 9], (.39, .34, .34), rot=(0, 90, 0)))
    r.add('drum', gear(.158, .04, c=(0, 0, .206)))
    r.bone('lid', 'chest', (-.164, .37, 0))
    r.add('lid', box(.29, .036, .42, (-.108, 0, 0), 'wine'))
    r.add('handR', plate_arc(.101, .072, -162, 96, .044, col='brass_hi', seg=14)
          .xf(rot=(90, 0, 0), t=(0, -.132, 0)))
    def act(p, a, c, u, i):
        return P(chest=(0, 0, -12+18*c-8*u), armR=(0, 0, 27+47*a-32*c+66*u),
                 foreR=(0, 0, 20+49*c), drum=(0, 0, 32*S(p)+145*a+120*c-264*u),
                 lid=(0, 0, -64*c-23*u), thighR=(0, 0, 27*c), handR_glow=bool(c or u))
    return r, motion(act, lean=-2, swing=27)


def code_projector():
    r = worker(.151, .233, .211, .053)
    r.add('head', box(.43, .224, .237, (0, .11, 0), 'ink'))
    r.add('head', prop(89, [18, 19], (.205, .205, .132), (.257, .111, 0), (0, 90, 0)))
    r.add('head', cyl(.078, .035, (.321, .111, 0), 'x', 'amber'))
    for x in (-.13, .061):
        r.add('head', prop(89, [4], (.16, .16, .037), (x, .108, .13)).recolor('brass'))
    r.bone('card', 'handR', (0, 0, 0))
    r.add('card', box(.193, .148, .02, col='ivory'))
    for x in (-.055, 0, .055):
        r.add('card', box(.02, .083, .023, (x, 0, 0), 'ink'))
    def act(p, a, c, u, i):
        lift = c + u
        return P(head=(11*S(p), -16*a, 6*C(p)-7*a), head_glow=bool(a>0 or u),
                 armR=(-16*lift, 0, 12+50*lift), foreR=(0, 0, 27+108*lift),
                 card=(0, 0, -40-158*lift), card_glow=bool(c))
    return r, motion(act, lean=-5)


def brass_stationmaster():
    r = worker(.221, .255, .21, .07)
    visor(r)
    r.add('head', cyl(.181, .039, (.05, .182, 0), col='ink'))
    r.add('head', cyl(.139, .087, (0, .237, 0), col='wine', r2=.172))
    r.add('head', cyl(.043, .023, (.16, .237, 0), 'x', 'brass_hi'))
    r.add('chest', box(.305, .108, .739, (0, .36, 0), 'brass'))
    r.add('chest', box(.102, .208, .478, (.192, .206, 0), 'ink'))
    for j in range(3):
        lamp = r.bone('lamp'+str(j), 'chest', (.25, .206, .14*(j-1)))
        r.add(lamp, prop(707, [2+3*j], (.102, .148, .101)).recolor('glass'))
    r.bone('lever', 'foreR', (0, -.107, .062))
    r.add('lever', cyl(.02, .213, (.105, 0, 0), 'x', 'brass_hi'))
    r.add('lever', ball(.059, (.211, 0, 0), 'wine'))
    def act(p, a, c, u, i):
        return P(chest=(0, 0, 6*c), armR=(0, 0, 20+29*a+58*c+28*u), foreR=(0, 0, 28),
                 lever=(0, 0, -24+25*a+47*c-49*u), lamp0_glow=bool(c or u),
                 lamp1_glow=bool(c>=.5 or u), lamp2_glow=bool(c>=.75 or u))
    return r, motion(act, lean=3, knee=38)


def vesper():
    r = worker(.26, .269, .264, .105)
    visor(r, .261, .32, .103)
    r.add('head', box(.08, .109, .094, (.15, .202, 0), 'amber'))
    r.add('chest', box(.439, .26, .563, (0, .21, 0), 'iron_dk'))
    for side in 'RL':
        for j in range(3):
            r.add('shin'+side, box(.302, .064, .286, (.03, -.058-.085*j, 0), 'ink'))
            r.add('shin'+side, box(.032, .047, .26, (.181, -.058-.085*j, 0), 'brass'))
        r.add('arm'+side, cyl(.236, .238, col='iron', seg=8, r2=.178))
        r.add('arm'+side, cyl(.24, .048, (0, -.09, 0), col='brass', seg=8))
        r.add('fore'+side, cyl(.151, .247, (0, -.13, 0), col='iron_dk', seg=8))
        r.add('hand'+side, box(.32, .31, .32))
        r.add('hand'+side, box(.33, .065, .333, col='brass'))
    def act(p, a, c, u, i):
        knees = 46*c+62*u
        return P(pelvis_t=(0, -.131*c-.247*u, 0), thighR=(0, 0, knees), thighL=(0, 0, knees),
                 shinR=(0, 0, -2*knees), shinL=(0, 0, -2*knees), footR=(0, 0, knees), footL=(0, 0, knees),
                 chest=(0, 0, 11*c-58*u-12*a), armR=(0, 0, 8+82*a+142*c+45*u),
                 armL=(0, 0, 8-17*a+142*c+45*u), foreR=(0, 0, 12), foreL=(0, 0, 12),
                 handR_glow=bool(u), handL_glow=bool(u), head_glow=bool(c))
    return r, motion(act, swing=33, knee=39, arm=15, heavy=True, bob=.048)


CHEST = [
    (4, 'pendulum_tortoise', pendulum_tortoise, '005_Pendulum_Regulator'),
    (5, 'forge_toad', forge_toad, '060_Smelting_Furnace'),
    (6, 'signal_inspector', signal_inspector, '047_Signal_Lantern'),
    (7, 'bell_goat', bell_goat, '719_Pendulum_Gong_Relay_Bell'),
    (8, 'flywheel_giant', flywheel_giant, '051_Flywheel_Engine'),
    (9, 'pressure_bull', pressure_bull, '039_Archive_Trolley'),
    (10, 'winch_master', winch_master, '054_Cable_Winch'),
    (11, 'code_projector', code_projector, '089_Code_Projector'),
    (12, 'sluice_crocodile', sluice_crocodile, '215_Sectioned_Sluice_Wheel'),
    (13, 'brass_stationmaster', brass_stationmaster, '707_Numbered_Lamps_Annunciator'),
    (14, 'siren_elephant', siren_elephant, '727_Chime_Pipes_Steam_Siren'),
    (15, 'vesper', vesper, 'Vesper/Tank'),
]
