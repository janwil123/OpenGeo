# OpenGeo — construction file
# title: Power of a point
# topic: Circles
# about: For every line through P that meets the circle, the product of the distances from P to the two intersections is the same.
# try: Drag A and C along the circle, then drag P. The products stay equal even when P is outside.
# format 2
O = Point(0, 0)
c = Circle(O, 4)
P = Point(1.4, -0.2)
# labelOffset P 13 -19
A = Foot(c, -3.2, 2.4)
# labelOffset A -7 -24
C = Foot(c, 1, 3.9)
# labelOffset C 11 -22
g = Line(A, P)
# hidden g
h = Line(C, P)
# hidden h
M = Projection(O, g)
# hidden M
N = Projection(O, h)
# hidden N
B = Homothety(A, M, -1)
# labelOffset B 11 -1
D = Homothety(C, N, -1)
p = Segment(P, A)
# style p thick blue
q = Segment(P, B)
# style q thick blue
r = Segment(P, C)
# style r thick red
s = Segment(P, D)
# style s thick red
x = |PA| * |PB|
# textAnchor x -3.2 -5
y = |PC| * |PD|
# textAnchor y 3.2 -5
