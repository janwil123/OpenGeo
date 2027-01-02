# OpenGeo — construction file
# title: Tangents from a point
# topic: Circles
# about: The circle with diameter OP meets the given circle where the tangents from P touch it. By Thales's theorem, the radii there are perpendicular to the tangents.
# try: Drag P around the circle, or A to resize it. The two tangent segments always have equal lengths.
# format 2
O = Point(-3, 0)
# labelOffset O -14 -15
A = Point(-5.4, -1.2)
# labelOffset A 15 -11
c = Circle(O, A)
# style c thick black
P = Point(4, 0.6)
# labelOffset P 10 -28
n = Segment(O, P)
# style n dashed thin
M = Midpoint(O, P)
d = Circle(M, P)
# style d dashed
S = Intersection(c, d)[1]
T = Intersection(c, d)[2]
# labelOffset T -4 -26
s = Line(P, S)
# style s thick blue
t = Line(P, T)
# style t thick blue
u = Segment(O, S)
v = Segment(O, T)
σ = Angle(O, S, P)
# style σ red
τ = Angle(O, T, P)
# style τ red
