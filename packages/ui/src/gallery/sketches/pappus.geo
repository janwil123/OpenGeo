# OpenGeo — construction file
# title: Pappus's hexagon theorem
# topic: Lines and points
# about: Take three points on each of two lines and join them crosswise. The three crossing points lie on one line.
# try: Slide B and E along their lines, or move the lines with A, C, D and F.
# format 2
A = Point(-4.5, 2)
# labelOffset A 4 -26
C = Point(4.5, 4)
# labelOffset C 4 -26
g = Line(A, C)
B = Foot(g, -0.5, 2.9)
# labelOffset B 4 -26
D = Point(-4, -2.2)
F = Point(4.6, -2.9)
h = Line(D, F)
E = Foot(h, 0.8, -2.6)
a1 = Segment(A, E)
# style a1 blue
b1 = Segment(B, D)
# style b1 blue
a2 = Segment(A, F)
# style a2 green
c1 = Segment(C, D)
# style c1 green
b2 = Segment(B, F)
# style b2 violet
c2 = Segment(C, E)
# style c2 violet
X = Intersection(a1, b1)
# labelOffset X 0 8
Y = Intersection(a2, c1)
Z = Intersection(b2, c2)
p = Line(X, Z)
# style p thick red
