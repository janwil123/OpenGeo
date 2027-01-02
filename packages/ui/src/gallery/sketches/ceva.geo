# OpenGeo — construction file
# title: Ceva's theorem
# topic: Triangles
# about: When lines from the vertices of a triangle meet in one point, the product of the ratios in which they divide the sides is 1.
# try: Drag P. The ratios change, their product does not.
# format 2
A = Point(-4, -2.5)
B = Point(4, -2.5)
C = Point(-0.8, 4)
# labelOffset C 14 -15
P = Point(-0.6, -0.5)
# labelOffset P 8 -24
a = Segment(B, C)
# style a thick
b = Segment(C, A)
# style b thick
c = Segment(A, B)
# style c thick
u = Line(A, P)
# hidden u
v = Line(B, P)
# hidden v
w = Line(C, P)
# hidden w
K = Intersection(a, u)
# labelOffset K 14 -15
L = Intersection(b, v)
# labelOffset L -11 -22
M = Intersection(c, w)
p = Segment(A, K)
# style p blue
q = Segment(B, L)
# style q blue
r = Segment(C, M)
# style r blue
x = (|AM| / |MB|) * (|BK| / |KC|) * (|CL| / |LA|)
# textAnchor x 0 -3.9
