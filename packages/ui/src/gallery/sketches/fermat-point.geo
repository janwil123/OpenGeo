# OpenGeo — construction file
# title: Fermat point
# topic: Triangles
# about: Equilateral triangles on the sides of ABC lead to the point F, from which the sides are all seen at 120°. No other point has a smaller sum of distances to A, B and C.
# try: Drag the vertices, keeping all angles below 120°. AK, BL and CM also have the same length.
# format 2
A = Point(-2.4, -1.4)
# labelOffset A -15 -11
B = Point(2.6, -1.4)
# labelOffset B 11 -1
C = Point(0.6, 2.4)
# labelOffset C 8 -24
K = Rotate(C, B, -60)
# labelOffset K 8 1
L = Rotate(A, C, -60)
# labelOffset L 8 -24
M = Rotate(B, A, -60)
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
u = Segment(A, K)
# style u red
v = Segment(B, L)
# style v red
w = Segment(C, M)
# style w red
F = Intersection(u, v)
# labelOffset F 13 11
α = Angle(A, F, B)
# style α red
# angleStyle α none arc 14
β = Angle(B, F, C)
# style β red
# angleStyle β none arc 14
γ = Angle(C, F, A)
# style γ red
# angleStyle γ none arc 14
s = |FA| + |FB| + |FC|
# textAnchor s 0 -7
