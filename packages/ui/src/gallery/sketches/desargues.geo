# OpenGeo — construction file
# title: Desargues's theorem
# topic: Lines and points
# about: When the lines through corresponding vertices of two triangles meet in one point P, their corresponding sides meet in three points of one line.
# try: Slide D, E and F along their lines through P, or drag P. The drawing looks like a pyramid cut by two planes, and that is one way to prove the theorem.
# format 2
P = Point(-1.2, -3.6)
A = Point(0.6, -1.2)
# labelOffset A 14 -8
B = Point(-1.2, 0.7)
# labelOffset B 14 -15
C = Point(0.6, -3.6)
u = Line(P, A)
# hidden u
v = Line(P, B)
# hidden v
w = Line(P, C)
# hidden w
D = Foot(u, 2.1, 0.8)
# labelOffset D 15 -11
E = Foot(v, -1.2, 2.5)
# labelOffset E 11 -22
F = Foot(w, 4.2, -3.6)
a1 = Line(B, C)
# hidden a1
b1 = Line(C, A)
# hidden b1
c1 = Line(A, B)
# hidden c1
d1 = Line(E, F)
# hidden d1
e1 = Line(F, D)
# hidden e1
f1 = Line(D, E)
# hidden f1
p1 = Segment(P, A)
# style p1 thin gray
p2 = Segment(P, D)
# style p2 thin gray
q1 = Segment(P, B)
# style q1 thin gray
q2 = Segment(P, E)
# style q2 thin gray
r1 = Segment(P, C)
# style r1 thin gray
r2 = Segment(P, F)
# style r2 thin gray
X = Intersection(a1, d1)
# labelOffset X 8 -24
Y = Intersection(b1, e1)
# labelOffset Y 8 -24
Z = Intersection(c1, f1)
# labelOffset Z 8 -24
s1 = Segment(X, B)
# style s1 thin gray
s2 = Segment(X, C)
# style s2 thin gray
s3 = Segment(X, E)
# style s3 thin gray
s4 = Segment(X, F)
# style s4 thin gray
s5 = Segment(Y, C)
# style s5 thin gray
s6 = Segment(Y, A)
# style s6 thin gray
s7 = Segment(Y, F)
# style s7 thin gray
s8 = Segment(Y, D)
# style s8 thin gray
s9 = Segment(Z, A)
# style s9 thin gray
s10 = Segment(Z, B)
# style s10 thin gray
s11 = Segment(Z, D)
# style s11 thin gray
s12 = Segment(Z, E)
# style s12 thin gray
a = Segment(B, C)
# style a very-thick blue
b = Segment(C, A)
# style b very-thick blue
c = Segment(A, B)
# style c very-thick blue
d = Segment(E, F)
# style d very-thick green
e = Segment(F, D)
# style e very-thick green
f = Segment(D, E)
# style f very-thick green
l = Line(Y, Z)
# style l thick red
