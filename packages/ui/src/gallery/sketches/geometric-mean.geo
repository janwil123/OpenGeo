# OpenGeo — construction file
# title: Square root by construction
# topic: Constructions
# about: The altitude of a right triangle is the geometric mean of the parts of its hypotenuse. With HB = 1, this constructs the square root of AH.
# try: Drag H along AB and compare the two values: the square of the altitude equals the product of the parts.
# format 2
A = Point(-4, 0)
# labelOffset A -13 -19
B = Point(4, 0)
# labelOffset B 13 -4
c = Segment(A, B)
# style c thick
O = Midpoint(A, B)
k = Circle(O, A)
# style k dashed
H = Foot(c, 1.6, 0)
h = Perpendicular(c, H)
# hidden h
C = Intersection(h, k)[2]
# labelOffset C 11 -22
p = Segment(C, H)
# style p very-thick red
a = Segment(B, C)
# style a blue
b = Segment(C, A)
# style b blue
γ = Angle(A, C, B)
η = Angle(C, H, B)
x = |CH|^2
# textAnchor x -2.8 -5
y = |AH| * |HB|
# textAnchor y 2.6 -5
