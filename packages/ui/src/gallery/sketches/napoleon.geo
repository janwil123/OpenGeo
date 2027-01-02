# OpenGeo — construction file
# title: Napoleon's theorem
# topic: Triangles
# about: The centers of equilateral triangles drawn on the sides of any triangle form an equilateral triangle themselves.
# try: Drag the vertices. The theorem also holds when you turn ABC inside out, so that the triangles point inwards.
# format 2
A = Point(-2.6, -1.2)
# labelOffset A -14 -15
B = Point(2.4, -1.6)
# labelOffset B 8 1
C = Point(1, 2)
# labelOffset C 8 -24
K = Rotate(C, B, -60)
# hidden K
L = Rotate(A, C, -60)
# hidden L
M = Rotate(B, A, -60)
# hidden M
a = Segment(B, C)
# style a thick
b = Segment(C, A)
# style b thick
c = Segment(A, B)
# style c thick
a1 = Segment(B, K)
# style a1 gray
a2 = Segment(K, C)
# style a2 gray
b1 = Segment(C, L)
# style b1 gray
b2 = Segment(L, A)
# style b2 gray
c1 = Segment(A, M)
# style c1 gray
c2 = Segment(M, B)
# style c2 gray
X = Circumcenter(B, C, K)
# labelOffset X 8 1
Y = Circumcenter(C, A, L)
# labelOffset Y 8 -24
Z = Circumcenter(A, B, M)
x = Segment(Y, Z)
# style x very-thick blue
y = Segment(Z, X)
# style y very-thick blue
z = Segment(X, Y)
# style z very-thick blue
