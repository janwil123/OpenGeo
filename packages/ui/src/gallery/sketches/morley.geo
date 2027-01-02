# OpenGeo — construction file
# title: Morley's theorem
# topic: Triangles
# about: The lines that divide the angles of any triangle into three equal parts meet in the vertices of an equilateral triangle.
# try: Drag the vertices. This was only discovered in 1899. Most angles cannot be trisected with compass and straightedge.
# format 2
A = Point(-4.2, -2.5)
B = Point(4.6, -2.5)
C = Point(1.4, 4.2)
# labelOffset C 15 -11
a = Segment(B, C)
# style a thick
b = Segment(C, A)
# style b thick
c = Segment(A, B)
# style c thick
s = sign((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x))
p = s * Angle(B, A, C) / 3
q = s * Angle(C, B, A) / 3
r = s * Angle(A, C, B) / 3
K = Rotate(B, A, p)
# hidden K
L = Rotate(C, A, -p)
# hidden L
M = Rotate(C, B, q)
# hidden M
N = Rotate(A, B, -q)
# hidden N
P = Rotate(A, C, r)
# hidden P
Q = Rotate(B, C, -r)
# hidden Q
k = Line(A, K)
# hidden k
l = Line(A, L)
# hidden l
m = Line(B, M)
# hidden m
n = Line(B, N)
# hidden n
u = Line(C, P)
# hidden u
v = Line(C, Q)
# hidden v
X = Intersection(m, v)
# labelOffset X 13 -19
Y = Intersection(u, l)
# labelOffset Y -11 -22
Z = Intersection(k, n)
a1 = Segment(B, X)
# style a1 thin blue
a2 = Segment(C, X)
# style a2 thin violet
b1 = Segment(C, Y)
# style b1 thin violet
b2 = Segment(A, Y)
# style b2 thin green
c1 = Segment(A, Z)
# style c1 thin green
c2 = Segment(B, Z)
# style c2 thin blue
x = Segment(Y, Z)
# style x very-thick red
y = Segment(Z, X)
# style y very-thick red
z = Segment(X, Y)
# style z very-thick red
