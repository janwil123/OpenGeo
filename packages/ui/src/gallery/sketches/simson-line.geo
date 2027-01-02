# OpenGeo — construction file
# title: Simson line
# topic: Triangles
# about: The feet of the perpendiculars from a point of the circumcircle to the sides of a triangle lie on one line.
# try: Drag P along the circle and watch the red line turn.
# format 2
A = Point(-3.6, -1.8)
# labelOffset A 16 -21
B = Point(3.4, -2.2)
C = Point(-1, 3.8)
# labelOffset C -18 -16
k = Circle(A, B, C)
P = Foot(k, 3.4, 2.4)
# labelOffset P 14 -15
a = Line(B, C)
b = Line(C, A)
c = Line(A, B)
K = Projection(P, a)
# labelOffset K -14 -8
L = Projection(P, b)
# labelOffset L 18 -16
M = Projection(P, c)
# labelOffset M -11 -1
p = Segment(P, K)
# style p dashed blue
q = Segment(P, L)
# style q dashed blue
r = Segment(P, M)
# style r dashed blue
s = Line(L, M)
# style s thick red
