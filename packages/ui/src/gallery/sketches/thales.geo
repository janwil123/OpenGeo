# OpenGeo — construction file
# title: Thales's theorem
# topic: Circles
# about: An angle inscribed in a semicircle is a right angle.
# try: Drag C along the circle: the angle stays right. Drag A or B to change the circle.
# format 2
A = Point(-4, 0)
# labelOffset A -13 -19
B = Point(4, 0)
# labelOffset B 13 -4
O = Midpoint(A, B)
c = Circle(O, A)
C = Foot(c, -1.5, 3.7)
# labelOffset C 0 -26
d = Segment(A, B)
a = Segment(B, C)
# style a thick blue
b = Segment(A, C)
# style b thick blue
γ = Angle(A, C, B)
# style γ red
