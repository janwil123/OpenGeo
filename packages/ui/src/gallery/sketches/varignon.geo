# OpenGeo — construction file
# title: Varignon's theorem
# topic: Quadrilaterals
# about: The midpoints of the sides of any quadrilateral form a parallelogram with half of its area.
# try: Drag the vertices. Does it also work when the quadrilateral is not convex?
# format 2
A = Point(-4, -2.4)
B = Point(3.6, -3)
C = Point(4.4, 1.6)
# labelOffset C 13 -4
D = Point(-1.4, 3.6)
# labelOffset D 11 -22
a = Segment(A, B)
# style a thick
b = Segment(B, C)
# style b thick
c = Segment(C, D)
# style c thick
d = Segment(D, A)
# style d thick
p = Segment(A, C)
# style p dashed gray
q = Segment(B, D)
# style q dashed gray
K = Midpoint(A, B)
L = Midpoint(B, C)
# labelOffset L 13 -4
M = Midpoint(C, D)
# labelOffset M 11 -22
N = Midpoint(D, A)
# labelOffset N -11 -22
k = Segment(K, L)
# style k thick red
l = Segment(L, M)
# style l thick red
m = Segment(M, N)
# style m thick red
n = Segment(N, K)
# style n thick red
x = Area(K, L, M, N) / Area(A, B, C, D)
# textAnchor x 0 -4.6
