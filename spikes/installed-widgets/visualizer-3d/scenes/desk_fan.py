"""A desk fan, written by hand. Run it to print the scene JSON for setScene."""
import json, math

objs, links = [], []
def part(id, shape, pos, size, color, material=None, parent=None, rotation=None, label=None, spin=None):
    objs.append(dict(id=id, shape=shape, position=pos, size=size, rotation=rotation, pivot=None, parent=parent,
                     fill=None, color=color, material=material, label=label, spin=spin, motion=None, step=None))

INK, STEEL, CHROME, CREAM, CORAL, BRASS, BLADE = '#3a3c40', '#9aa3ad', '#c0c4cc', '#ead9be', '#b04838', '#d6a83c', '#8fa3b8'

# Base on four rubber feet. The base top is at y = 0.29.
for k, (x, z) in enumerate([(0.85, 0.85), (-0.85, 0.85), (0.85, -0.85), (-0.85, -0.85)]):
    part(f'foot{k+1}', 'cylinder', [x * 0.8, 0.02, z * 0.8], [0.25, 0.04, 0.25], '#2a2b2e', 'rubber')
part('base', 'cylinder', [0, 0.165, 0], [2.4, 0.25, 2.4], INK, 'matte', label='Base')
for k, (x, c) in enumerate([(-0.35, CREAM), (0, CREAM), (0.35, CORAL)]):
    part(f'button{k+1}', 'cylinder', [x, 0.165, 0.75], [0.22, 0.08, 0.22], c, 'plastic', parent='base', label='Speed buttons' if k == 2 else None)
part('collar', 'cylinder', [0, 0.165, 0], [0.42, 0.08, 0.42], STEEL, 'metal', parent='base')

# Stand: collar, pole, tilt joint. Each part sits on the top of its parent.
part('pole', 'cylinder', [0, 0.84, 0], [0.16, 1.6, 0.16], CHROME, 'metal', parent='collar', label='Stand')
part('joint', 'rounded box', [0, 0.92, 0], [0.3, 0.24, 0.3], INK, 'matte', parent='pole')
part('tiltknob', 'cylinder', [0.19, 0, 0], [0.16, 0.08, 0.16], BRASS, 'metal', parent='joint', rotation=[0, 0, 90], label='Tilt knob')

# Motor housing on the joint, with vents at the back and an oscillation knob on top. World center y = 2.56.
part('housing', 'rounded box', [0, 0.47, -0.05], [0.75, 0.7, 0.9], CREAM, 'plastic', parent='joint', label='Motor housing')
for k in range(4):
    part(f'vent{k+1}', 'box', [0, -0.15 + 0.1 * k, -0.46], [0.5, 0.035, 0.02], INK, 'matte', parent='housing')
part('oscknob', 'cylinder', [0, 0.425, -0.25], [0.12, 0.15, 0.12], INK, 'matte', parent='housing')

# Hub on the front of the housing. Its axis is world +Z, so in its frame the blades lie in the X-Z plane.
part('shaft', 'cylinder', [0, 0, 0.52], [0.08, 0.14, 0.08], CHROME, 'metal', parent='housing', rotation=[90, 0, 0])
part('hub', 'cylinder', [0, 0, 0.66], [0.34, 0.14, 0.34], BRASS, 'metal', parent='housing', rotation=[90, 0, 0], spin=[0, 240, 0], label='Hub')
part('cap', 'sphere', [0, 0.12, 0], [0.2, 0.1, 0.2], BRASS, 'metal', parent='hub')
for k in range(4):
    a = k * 90
    r = math.radians(a)
    part(f'blade{k+1}', 'sphere', [round(-0.6 * math.sin(r), 4), 0, round(-0.6 * math.cos(r), 4)], [0.55, 0.03, 0.8], BLADE, 'plastic',
         parent='hub', rotation=[0, a, 15], label='Blades' if k == 0 else None)

# The guard: wire rings and spokes as rods, so they wrap the blades without a solid box around them.
cy, front, back, R, n = 2.56, 0.86, 0.3, 1.2, 36
ring = lambda z, rad: [[round(rad * math.cos(2 * math.pi * i / n), 4), round(cy + rad * math.sin(2 * math.pi * i / n), 4), z] for i in range(n)]
def rod(a, b, label=None, w=0.025):
    links.append(dict(**{'from': a}, to=b, color=STEEL, arrow=False, width=w, label=label))
for z, rad in [(front, R), (back, R), (front, 0.7)]:
    pts = ring(z, rad)
    for i in range(n):
        rod(pts[i], pts[(i + 1) % n], 'Guard' if (z, rad, i) == (front, R, 0) else None)
fr, bk = ring(front, R), ring(back, R)
for i in range(0, n, 3):
    rod(bk[i], fr[i])
for i in range(0, n, 4):
    rod([fr[i][0] * 0.14, cy + (fr[i][1] - cy) * 0.14, front], fr[i])
part('badge', 'cylinder', [0, cy, front], [0.32, 0.04, 0.32], BRASS, 'metal', rotation=[90, 0, 0])
rod([0, 0.1, -1.2], [0.3, 0.02, -2.4], w=0.04)

scene = dict(title='Desk fan', notes='A desk fan with a weighted base, a chrome stand, a tilt joint, a motor housing, a spinning four-blade rotor and a wire guard.',
             background=None, objects=objs, links=links, steps=None, precaution=None, timeline=None)
print(json.dumps(scene))
