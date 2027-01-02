# OpenGeo — construction file
# title: Pythagorean theorem
# topic: Triangles
# about: The squares on the legs of a right triangle together have the area of the square on the hypotenuse.
# try: Drag C along the circle, which keeps its angle right, and compare the areas.
# format 2
A = Point(-2.5, 0)
# labelOffset A -13 -4
B = Point(2.5, 0)
# labelOffset B 14 -8
O = Midpoint(A, B)
# hidden O
k = Circle(O, A)
# style k dotted
C = Foot(k, -0.7, 2.4)
# labelOffset C -5 -30
D = Rotate(B, A, -90)
# hidden D
F = Rotate(A, B, 90)
# hidden F
G = Rotate(C, B, -90)
# hidden G
H = Rotate(B, C, 90)
# hidden H
K = Rotate(A, C, -90)
# hidden K
L = Rotate(C, A, 90)
# hidden L
c = Segment(A, B)
# style c thick red
a = Segment(B, C)
# style a thick blue
b = Segment(C, A)
# style b thick green
c1 = Segment(A, D)
# style c1 red
c2 = Segment(D, F)
# style c2 red
c3 = Segment(F, B)
# style c3 red
a1 = Segment(B, G)
# style a1 blue
a2 = Segment(G, H)
# style a2 blue
a3 = Segment(H, C)
# style a3 blue
b1 = Segment(C, K)
# style b1 green
b2 = Segment(K, L)
# style b2 green
b3 = Segment(L, A)
# style b3 green
γ = Angle(A, C, B)
x = |BC|^2 + |CA|^2
# textAnchor x -3.1 -6.1
y = |AB|^2
# textAnchor y 2.6 -6.1
