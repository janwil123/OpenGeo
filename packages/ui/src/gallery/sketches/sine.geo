# OpenGeo — construction file
# title: From the circle to the sine
# topic: Moving pictures
# about: The height of a point on the unit circle, drawn over the length of its arc, is the graph of the sine function.
# try: Move the slider t, the angle in degrees. Graphs of functions are not part of the LaTeX export.
# format 2
t = Slider(60, 0, 360, 1)
B = Point(0, 0)
# hidden B
O = Point(B.x - 2, B.y)
# labelOffset O 0 11
A = Point(B.x - 1, B.y)
# labelOffset A 11 8
c = Circle(O, A)
x = Segment(O, A)
# style x thin
C = Point(6.28318530718, 0)
# hidden C
y = Segment(B, C)
# style y thin
f(x) = sin(x)
# style f thick blue
P = Rotate(A, O, t)
# labelOffset P 16 -27
r = Segment(O, P)
# style r thick
H = Point(P.x, 0)
# hidden H
p = Segment(P, H)
# style p thick red
S = Point(t * pi / 180, P.y)
# labelOffset S 16 4
T = Point(t * pi / 180, 0)
# hidden T
q = Segment(S, T)
# style q thick red
s = Segment(P, S)
# style s dashed gray
