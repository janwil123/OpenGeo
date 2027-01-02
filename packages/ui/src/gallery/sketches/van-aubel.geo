# OpenGeo — construction file
# title: Van Aubel's theorem
# topic: Quadrilaterals
# about: Draw squares on the sides of a quadrilateral. The segments that join the centers of opposite squares are equally long and perpendicular.
# try: Drag A, B, C and D into any quadrilateral you like.
# format 2
A = Point(-2.2, -1.4)
# labelOffset A -13 -4
B = Point(1.6, -2)
# labelOffset B 16 -21
C = Point(2.4, 1)
# labelOffset C 10 5
D = Point(-1, 1.8)
# labelOffset D 10 5
a = Segment(A, B)
# style a thick
b = Segment(B, C)
# style b thick
c = Segment(C, D)
# style c thick
d = Segment(D, A)
# style d thick
a1 = Rotate(B, A, -90)
# hidden a1
a2 = Rotate(A, B, 90)
# hidden a2
b1 = Rotate(C, B, -90)
# hidden b1
b2 = Rotate(B, C, 90)
# hidden b2
c1 = Rotate(D, C, -90)
# hidden c1
c2 = Rotate(C, D, 90)
# hidden c2
d1 = Rotate(A, D, -90)
# hidden d1
d2 = Rotate(D, A, 90)
# hidden d2
k1 = Segment(A, a1)
# style k1 gray
k2 = Segment(a1, a2)
# style k2 gray
k3 = Segment(a2, B)
# style k3 gray
l1 = Segment(B, b1)
# style l1 gray
l2 = Segment(b1, b2)
# style l2 gray
l3 = Segment(b2, C)
# style l3 gray
m1 = Segment(C, c1)
# style m1 gray
m2 = Segment(c1, c2)
# style m2 gray
m3 = Segment(c2, D)
# style m3 gray
n1 = Segment(D, d1)
# style n1 gray
n2 = Segment(d1, d2)
# style n2 gray
n3 = Segment(d2, A)
# style n3 gray
K = Midpoint(A, a2)
L = Midpoint(B, b2)
M = Midpoint(C, c2)
# labelOffset M 13 -4
N = Midpoint(D, d2)
p = Segment(K, M)
# style p very-thick blue
q = Segment(L, N)
# style q very-thick red
X = Intersection(p, q)
# labelOffset X 10 5
φ = Angle(M, X, N)
x = |KM| / |LN|
# textAnchor x 0 -6.8
