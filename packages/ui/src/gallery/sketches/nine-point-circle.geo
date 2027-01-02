# OpenGeo — construction file
# title: Nine-point circle
# topic: Triangles
# about: The midpoints of the sides (K, L, M), the feet of the altitudes (P, Q, R) and the midpoints between the vertices and the orthocenter (U, V, W) lie on one circle.
# try: Drag the vertices and watch the nine points, also when the triangle becomes obtuse.
# format 2
A = Point(-4.5, -2.5)
B = Point(4.5, -2.5)
C = Point(1.6, 4.5)
# labelOffset C 15 -11
a = Segment(B, C)
# style a thick
b = Segment(C, A)
# style b thick
c = Segment(A, B)
# style c thick
K = Midpoint(B, C)
# labelOffset K 15 -11
L = Midpoint(C, A)
# labelOffset L 11 -1
M = Midpoint(A, B)
P = Projection(A, a)
# labelOffset P 14 -8
Q = Projection(B, b)
# labelOffset Q -7 -24
R = Projection(C, c)
u = Line(A, P)
# hidden u
v = Line(B, Q)
# hidden v
H = Intersection(u, v)
# labelOffset H 8 -24
p = Segment(A, P)
# style p dashed blue
q = Segment(B, Q)
# style q dashed blue
r = Segment(C, R)
# style r dashed blue
U = Midpoint(A, H)
# labelOffset U -5 7
V = Midpoint(B, H)
# labelOffset V 14 -15
W = Midpoint(C, H)
# labelOffset W 13 -19
n = Circle(K, L, M)
# style n thick red
