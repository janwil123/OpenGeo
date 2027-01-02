# OpenGeo — construction file
# title: Ptolemy's theorem
# topic: Circles
# about: In a quadrilateral inscribed in a circle, the product of the diagonals equals the sum of the products of opposite sides.
# try: Drag the vertices along the circle, keeping their order, and compare the two values.
# format 2
O = Point(0, 0)
# hidden O
c = Circle(O, 4)
A = Foot(c, -3.6, -1.8)
# labelOffset A -15 -11
B = Foot(c, 2.9, -2.8)
# labelOffset B 8 1
C = Foot(c, 3.2, 2.4)
# labelOffset C 14 -15
D = Foot(c, -1.6, 3.7)
# labelOffset D 0 -26
a = Segment(A, B)
# style a thick blue
b = Segment(B, C)
# style b thick green
d = Segment(C, D)
# style d thick blue
f = Segment(D, A)
# style f thick green
p = Segment(A, C)
# style p thick red
q = Segment(B, D)
# style q thick red
x = |AC| * |BD|
# textAnchor x -3.4 -5
y = |AB| * |CD| + |BC| * |DA|
# textAnchor y 2.6 -5
