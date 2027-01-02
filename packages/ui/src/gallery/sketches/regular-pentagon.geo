# OpenGeo — construction file
# title: Regular pentagon
# topic: Constructions
# about: A construction with compass and straightedge: M halves the radius OK, the circle around M through A gives N, and AN is the side of the pentagon.
# try: Drag K to turn and resize the pentagon. Show or hide the steps with the eye buttons in the list of objects.
# format 2
O = Point(0, 0)
# labelOffset O 13 -25
K = Point(4, 0)
# labelOffset K 13 2
c = Circle(O, K)
# style c black
g = Line(O, K)
# style g thin gray
h = Perpendicular(g, O)
# style h thin gray
A = Intersection(h, c)[2]
# labelOffset A -13 -25
M = Midpoint(O, K)
# labelOffset M 4 -26
d = Circle(M, A)
# style d dashed blue
N = Intersection(g, d)[1]
# labelOffset N -11 -1
n = Segment(A, N)
# style n thick blue
f = Circle(A, N)
# style f dashed green
B = Intersection(f, c)[1]
# labelOffset B -14 -8
E = Intersection(f, c)[2]
# labelOffset E 14 -8
b = Circle(B, A)
# hidden b
C = Intersection(b, c)[1]
# labelOffset C -13 -4
e = Circle(E, A)
# hidden e
D = Intersection(e, c)[2]
# labelOffset D 4 3
p = Segment(A, B)
# style p very-thick red
q = Segment(B, C)
# style q very-thick red
r = Segment(C, D)
# style r very-thick red
s = Segment(D, E)
# style s very-thick red
t = Segment(E, A)
# style t very-thick red
