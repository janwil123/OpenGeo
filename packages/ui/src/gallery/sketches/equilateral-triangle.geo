# OpenGeo — construction file
# title: Equilateral triangle
# topic: Constructions
# about: The first construction in Euclid's Elements: two circles through each other's centers. Their second intersection also gives the perpendicular bisector of AB.
# try: Drag A or B. To repeat the construction yourself, you only need the circle and segment tools.
# format 2
A = Point(-2, 0)
# labelOffset A -13 -19
B = Point(2, 0)
# labelOffset B 13 -4
c = Circle(A, B)
d = Circle(B, A)
C = Intersection(c, d)[2]
# labelOffset C 8 -24
D = Intersection(c, d)[1]
# labelOffset D 8 1
p = Segment(A, B)
# style p thick blue
q = Segment(B, C)
# style q thick blue
r = Segment(C, A)
# style r thick blue
m = Line(C, D)
# style m dashed red
M = Intersection(p, m)
# labelOffset M 13 2
μ = Angle(B, M, C)
# style μ red
