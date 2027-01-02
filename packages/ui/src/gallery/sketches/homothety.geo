# OpenGeo — construction file
# title: Homothety
# topic: Moving pictures
# about: A homothety scales a figure from a center O by a ratio k. Lengths are multiplied by |k|, areas by k².
# try: Move the slider k, also below zero, where the image is upside down.
# format 2
k = Slider(2, -2, 2, 0.1)
O = Point(-1, -0.5)
A = Point(0.6, -0.3)
B = Point(2, 0.4)
C = Point(0.4, 1.4)
# labelOffset C -7 -24
D = Homothety(A, O, k)
x1 = Segment(O, D)
# style x1 thin gray
E = Homothety(B, O, k)
y1 = Segment(O, E)
# style y1 thin gray
F = Homothety(C, O, k)
# labelOffset F 13 -19
z1 = Segment(O, F)
# style z1 thin gray
u = Segment(O, A)
# style u thin gray
v = Segment(O, B)
# style v thin gray
w = Segment(O, C)
# style w thin gray
a = Segment(B, C)
# style a thick blue
b = Segment(C, A)
# style b thick blue
c = Segment(A, B)
# style c thick blue
d = Segment(E, F)
# style d thick red
e = Segment(F, D)
# style e thick red
f = Segment(D, E)
# style f thick red
x = Area(D, E, F) / Area(A, B, C)
# textAnchor x 2.2 -1.7
