# OpenGeo — construction file
# title: Radical center
# topic: Circles
# about: When three circles intersect each other, their three common chords lie on lines through one point.
# try: Move the centers A, B and C, or resize the circles with K, L and M.
# format 2
A = Point(-2.2, -1)
# labelOffset A 13 -19
K = Point(-4.6, -2.6)
# labelOffset K 8 -24
a = Circle(A, K)
# style a blue
B = Point(2.3, -1.2)
# labelOffset B 13 -4
L = Point(4.4, -3)
# labelOffset L 14 -8
b = Circle(B, L)
# style b green
C = Point(0.3, 2.2)
# labelOffset C 13 -4
M = Point(0.9, 4.6)
c = Circle(C, M)
# style c violet
P = Intersection(a, b)[1]
# hidden P
Q = Intersection(a, b)[2]
# hidden Q
R = Intersection(b, c)[1]
# hidden R
S = Intersection(b, c)[2]
# hidden S
T = Intersection(c, a)[1]
# hidden T
U = Intersection(c, a)[2]
# hidden U
p = Line(P, Q)
# style p red
q = Line(R, S)
# style q red
r = Line(T, U)
# style r red
X = Intersection(p, q)
# labelOffset X 26 -11
