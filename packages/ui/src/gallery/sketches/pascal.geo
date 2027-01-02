# OpenGeo — construction file
# title: Pascal's theorem
# topic: Lines and points
# about: The opposite sides of a hexagon ABCDEF inscribed in a circle meet in three points of one line.
# try: Drag the vertices along the circle. Pascal found this when he was sixteen.
# format 2
O = Point(0, 0)
# hidden O
c = Circle(O, 4)
A = Foot(c, -3.3, 2.2)
# labelOffset A -7 -24
B = Foot(c, 0.4, -4)
C = Foot(c, 3.2, 2.4)
# labelOffset C 14 -15
D = Foot(c, -3, -2.6)
# labelOffset D -14 -8
E = Foot(c, -0.4, 4)
# labelOffset E 4 -26
F = Foot(c, 3.4, -2)
# labelOffset F 8 1
p = Segment(A, B)
# style p blue
q = Segment(B, C)
# style q violet
r = Segment(C, D)
# style r green
s = Segment(D, E)
# style s blue
t = Segment(E, F)
# style t violet
u = Segment(F, A)
# style u green
p1 = Line(A, B)
# hidden p1
q1 = Line(B, C)
# hidden q1
r1 = Line(C, D)
# hidden r1
s1 = Line(D, E)
# hidden s1
t1 = Line(E, F)
# hidden t1
u1 = Line(F, A)
# hidden u1
X = Intersection(p1, s1)
# labelOffset X 13 -19
Y = Intersection(q1, t1)
# labelOffset Y 13 -19
Z = Intersection(r1, u1)
l = Line(X, Y)
# style l thick red
