# OpenGeo — construction file
# title: Incircle and excircles
# topic: Triangles
# about: Four circles touch all three lines of a triangle. Their centers are where the bisectors of its angles meet.
# try: Drag the vertices. A, B and C are always the feet of the altitudes of the triangle JKL.
# format 2
A = Point(-1.5, -1)
# labelOffset A -13 -4
B = Point(2, -1)
# labelOffset B 13 -4
C = Point(0.6, 1.9)
# labelOffset C 0 -26
a = Line(B, C)
b = Line(C, A)
c = Line(A, B)
I = Incenter(A, B, C)
# labelOffset I 8 1
u = Line(A, I)
# hidden u
v = Line(B, I)
# hidden v
w = Line(C, I)
# hidden w
p = Perpendicular(u, A)
# hidden p
q = Perpendicular(v, B)
# hidden q
J = Intersection(u, q)
# labelOffset J 8 1
K = Intersection(v, p)
# labelOffset K 8 -24
L = Intersection(w, p)
T = Projection(I, c)
# hidden T
X = Projection(J, a)
# hidden X
Y = Projection(K, b)
# hidden Y
Z = Projection(L, c)
# hidden Z
i1 = Circle(I, T)
# style i1 thick red
j1 = Circle(J, X)
# style j1 thick blue
k1 = Circle(K, Y)
# style k1 thick blue
l1 = Circle(L, Z)
# style l1 thick blue
x = Segment(J, K)
# style x dashed thin gray
y = Segment(K, L)
# style y dashed thin gray
z = Segment(L, J)
# style z dashed thin gray
d = Segment(A, J)
# style d dashed thin gray
f = Segment(B, K)
# style f dashed thin gray
g = Segment(C, L)
# style g dashed thin gray
