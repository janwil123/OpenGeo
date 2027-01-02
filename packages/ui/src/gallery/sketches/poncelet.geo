# OpenGeo — construction file
# title: Poncelet's porism
# topic: Circles
# about: If one triangle fits between two circles, touching the inner one and with its vertices on the outer one, such a triangle can be drawn from every point of the outer circle.
# try: Drag A all the way around: the triangle always closes. Drag I and the inner circle adjusts its radius, by Euler's formula.
# format 2
O = Point(0, 0)
R = 4
c = Circle(O, R)
# style c thick black
I = Point(1.1, 0.5)
r = (R^2 - |OI|^2) / (2 * R)
d = Circle(I, r)
# style d thick red
A = Foot(c, -2.2, 3.4)
# labelOffset A -4 -26
t = asin(r / |AI|) * 180 / pi
U = Rotate(I, A, t)
# hidden U
V = Rotate(I, A, -t)
# hidden V
g = Line(A, U)
# hidden g
h = Line(A, V)
# hidden h
M = Projection(O, g)
# hidden M
N = Projection(O, h)
# hidden N
B = Homothety(A, N, -1)
C = Homothety(A, M, -1)
# labelOffset C 15 -11
p = Segment(A, B)
# style p thick blue
q = Segment(B, C)
# style q thick blue
s = Segment(C, A)
# style s thick blue
