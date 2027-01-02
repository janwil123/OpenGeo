# OpenGeo — construction file
# title: Butterfly theorem
# topic: Circles
# about: Draw two chords AB and CD through the midpoint M of a chord PQ. Then AD and BC cut PQ at equal distances from M.
# try: Drag A and C along the circle, or move P and Q.
# format 2
O = Point(0, 0)
# hidden O
c = Circle(O, 4)
P = Foot(c, -3.8, -1)
# labelOffset P -14 -15
Q = Foot(c, 3.8, -1)
# labelOffset Q 11 -1
n = Segment(P, Q)
M = Midpoint(P, Q)
# labelOffset M 13 -19
A = Foot(c, -2.6, 3)
# labelOffset A -4 -26
C = Foot(c, 1.9, 3.5)
# labelOffset C 11 -22
g = Line(A, M)
# hidden g
h = Line(C, M)
# hidden h
U = Projection(O, g)
# hidden U
V = Projection(O, h)
# hidden V
B = Homothety(A, U, -1)
D = Homothety(C, V, -1)
a = Segment(A, B)
# style a blue
b = Segment(C, D)
# style b blue
d = Segment(A, D)
# style d thick violet
f = Segment(B, C)
# style f thick violet
X = Intersection(d, n)
# labelOffset X 13 -25
Y = Intersection(f, n)
# labelOffset Y 13 2
x = Segment(X, M)
# style x very-thick red
y = Segment(M, Y)
# style y very-thick red
p = |XM| / |MY|
# textAnchor p 0 -4.9
