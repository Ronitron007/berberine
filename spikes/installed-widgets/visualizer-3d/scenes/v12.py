"""A 60-degree V12 cutaway, written by hand. Run it to print the scene JSON for setScene.

The crankshaft lies along Z and turns about Z. Each bank leans 30 degrees from vertical. Each piston and rod follows the
crankshaft through a drive, and each valve opens through a cam drive at half the crank speed. The timeline turns the
crankshaft with spin actions, so the slider controls every moving part.
"""
import json, math

objs, drives = [], []
def part(id, shape, pos, size, color, material=None, parent=None, rotation=None, label=None, spin=None):
    objs.append(dict(id=id, shape=shape, position=[round(x, 4) for x in pos], size=size, rotation=rotation, pivot=None, parent=parent,
                     fill=None, color=color, material=material, label=label, spin=spin, motion=None, step=None))
def drive(part, kind, phase, ratio=1, by='crank', dir=None, about=None, rod=None):
    drives.append(dict(part=part, by=by, axis='z', kind=kind, ratio=ratio, phase=phase, dir=dir, about=about, rod=rod, amount=None))

STEEL, CHROME, IRON, ALU, BRASS, CORAL, CHAR, BLUE = '#9aa3ad', '#c0c4cc', '#5b6067', '#b8bcc2', '#d6a83c', '#b04838', '#3a3c40', '#7f9bb8'
CY, R, L = 0.8, 0.12, 0.42               # crank center height, crank radius, rod length
THROWS = [0, 120, 240, 240, 120, 0]      # crank pin angles of the six throws
ZS = [-0.75 + 0.3 * i for i in range(6)]
BANKS = {'L': 30, 'R': -30}              # the angle of each bank from vertical, about +Z

def along(deg, d):
    """The point d along the bank direction (Y turned by deg about Z), from the crank center."""
    a = math.radians(deg)
    return [-math.sin(a) * d, CY + math.cos(a) * d]

# Crankcase on the floor, crankshaft above it, flywheel and pulley on the shaft.
part('case', 'rounded box', [0, 0.29, 0], [0.9, 0.58, 2.0], IRON, 'iron', label='Crankcase')
part('crank', 'cylinder', [0, CY, 0], [0.1, 2.2, 0.1], STEEL, 'metal', rotation=[90, 0, 0], label='Crankshaft')
# The crankshaft frame: local (x, y, z) is world (x, -z, y) from its center, so local Y runs along world Z.
part('flywheel', 'cylinder', [0, 1.2, 0], [0.7, 0.06, 0.7], CHAR, 'iron', parent='crank', label='Flywheel')
part('pulley', 'cylinder', [0, -1.18, 0], [0.26, 0.06, 0.26], CHAR, 'iron', parent='crank')
for i, (a, z) in enumerate(zip(THROWS, ZS)):
    s, c = math.sin(math.radians(a)), math.cos(math.radians(a))
    part(f'pin{i+1}', 'cylinder', [-R * s, z, -R * c], [0.07, 0.18, 0.07], CHROME, 'metal', parent='crank')
    for side, dz in (('a', -0.11), ('b', 0.11)):
        part(f'web{i+1}{side}', 'box', [-R / 2 * s, z + dz, -R / 2 * c], [0.12, 0.03, 0.26], STEEL, 'metal', parent='crank', rotation=[0, a + 180, 0])

# Each bank: pistons, rods, a head with valves and spark plugs, and a camshaft on top.
for bank, deg in BANKS.items():
    dz = -0.06 if bank == 'L' else 0.06
    u = [-math.sin(math.radians(deg)), math.cos(math.radians(deg)), 0]
    hx, hy = along(deg, 0.74)
    head = f'head{bank}'
    part(head, 'box', [hx, hy, 0], [0.36, 0.12, 2.0], ALU, 'metal', rotation=[0, 0, deg], label='Cylinder head' if bank == 'L' else None)
    cx, cy = along(deg, 0.85)
    cam = f'cam{bank}'
    part(cam, 'cylinder', [cx, cy, 0], [0.07, 2.0, 0.07], BRASS, 'metal', rotation=[90, 0, 0], label='Camshaft' if bank == 'L' else None)
    drive(cam, 'turn', 0, ratio=0.5, about=[0, 0, 1])
    for i, (a, z) in enumerate(zip(THROWS, ZS)):
        n = f'{bank}{i+1}'
        phase = a - deg                      # the piston is at the top when the pin points along its bank
        px, py = along(deg, R + L)
        part(f'piston{n}', 'cylinder', [px, py, z + dz], [0.18, 0.14, 0.18], ALU, 'metal', rotation=[0, 0, deg], label='Piston' if n == 'L1' else None)
        drive(f'piston{n}', 'crank', phase, dir=[round(x * R, 4) for x in u], rod=L)
        rx, ry = along(deg, R + L / 2)
        part(f'rod{n}', 'box', [rx, ry, z + dz], [0.04, L, 0.04], CHROME, 'metal', rotation=[0, 0, deg], label='Connecting rod' if n == 'L1' else None)
        drive(f'rod{n}', 'rod', phase, dir=[round(x * R, 4) for x in u], about=[0, 0, 1], rod=L)
        # Intake opens as the piston leaves the top on its intake stroke: every other cylinder one crank turn later.
        intake = (0.5 * phase + (180 if (i + (bank == 'R')) % 2 else 0)) % 360
        for kind, x, col, ph in (('in', -0.07, BLUE, intake), ('ex', 0.07, CORAL, intake + 90)):
            v = f'valve{kind}{n}'
            part(v, 'cylinder', [x, -0.01, z + dz], [0.05, 0.1, 0.05], col, 'metal', parent=head,
                 label=('Intake valve' if kind == 'in' else 'Exhaust valve') if n == 'L1' else None)
            drive(v, 'cam', round(-ph, 3), ratio=0.5, dir=[0, -0.05, 0])
        part(f'plug{n}', 'cylinder', [0.13, 0.09, z + dz], [0.04, 0.06, 0.04], '#ead9be', 'ceramic', parent=head)

seq = [
    (0, 4, 'A 60-degree V12: two banks of six cylinders over one crankshaft with six throws.', None),
    (4, 10, 'The starter turns the crankshaft slowly. Each piston rides its throw, and each rod swings with it.', [0, 0, 40]),
    (10, 18, 'The four strokes: the blue intake valve opens as the piston goes down, then compression, power and the coral exhaust valve.', [0, 0, 40]),
    (18, 24, 'The camshafts turn at half the crank speed, so each valve opens once in two turns of the crank.', [0, 0, 60]),
    (24, 32, 'Full speed: twelve power strokes in every two turns, which makes a V12 run smooth.', [0, 0, 600]),
    (32, 40, 'The fuel stops, and the engine slows down to rest.', [0, 0, 0]),
]
timeline = [dict(t0=t0, t1=t1, caption=cap, precaution=None,
                 actions=[] if rate is None else [dict(part='crank', prop='spin', **{'from': None}, to=rate, ease='linear')]) for t0, t1, cap, rate in seq]

scene = dict(title='V12 engine', notes='A cutaway 60-degree V12. Drag the slider or use Back and Next to step through how it runs.',
             background=None, objects=objs, links=[], steps=None, precaution=None, timeline=timeline, drives=drives)
print(json.dumps(scene))
