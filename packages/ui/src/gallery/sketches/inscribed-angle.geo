# OpenGeo — construction file
# title: Inscribed angle theorem
# topic: Circles
# about: Inscribed angles over the same arc are equal, and half of the central angle.
# try: Drag C and D along the circle, then move A or B to change the arc.
# format 2
O = Point(0, 0)
# labelOffset O 13 -19
A = Point(-3.2, -2.4)
# labelOffset A -14 -8
c = Circle(O, A)
B = Foot(c, 3.2, -2.4)
# labelOffset B 8 1
C = Foot(c, -1.9, 3.5)
# labelOffset C 0 -26
D = Foot(c, 2.3, 3.3)
# labelOffset D 13 -19
p = Segment(A, C)
# style p blue
q = Segment(B, C)
# style q blue
r = Segment(A, D)
# style r green
s = Segment(B, D)
# style s green
u = Segment(O, A)
# style u thick red
v = Segment(O, B)
# style v thick red
γ = Angle(A, C, B)
# style γ blue
# angleStyle γ value arc 40
δ = Angle(A, D, B)
# style δ green
# angleStyle δ value arc 40
ω = Angle(A, O, B)
# style ω red
# angleStyle ω value double-arc 30
