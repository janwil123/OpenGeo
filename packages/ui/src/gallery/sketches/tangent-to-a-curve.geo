# OpenGeo — construction file
# title: Tangent and derivative
# topic: Moving pictures
# about: The slope of the tangent at P is the value of the derivative there. The dashed graph is the derivative, calculated by the app.
# try: Move the slider a, or change f in the list of objects. Where the tangent is horizontal, the derivative is zero. Graphs are not part of the LaTeX export.
# format 2
a = Slider(-1, -4, 4, 0.1)
f(x) = x^3 / 10 - x
# style f thick blue
g(x) = Derivative(f)
# style g dashed green
P = Point(a, f(a))
# labelOffset P 0 11
Q = Point(a + 1, f(a) + g(a))
# labelOffset Q 21 -17
R = Point(a + 1, f(a))
# labelOffset R 16 4
t = Line(P, Q)
# style t thick red
u = Segment(P, R)
# style u thin
v = Segment(R, Q)
# style v thick green
D = Point(a, g(a))
# labelOffset D 0 11
K = Point(-4, 0)
# hidden K
L = Point(4, 0)
# hidden L
n = Segment(K, L)
# style n thin
m = g(a)
# textAnchor m -1.6 -2.1
