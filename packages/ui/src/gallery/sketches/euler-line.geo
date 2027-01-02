# OpenGeo — construction file
# title: Euler line
# topic: Triangles
# about: The circumcenter O, the centroid G and the orthocenter H of a triangle lie on one line, and GH is twice as long as OG.
# try: Drag the vertices. What happens in a right, an isosceles or an equilateral triangle?
# format 2
A = Point(-4, -2)
# labelOffset A -15 -11
B = Point(4, -2)
# labelOffset B 11 -1
C = Point(1.8, 4)
# labelOffset C 11 -22
a = Segment(B, C)
# style a thick
b = Segment(C, A)
# style b thick
c = Segment(A, B)
# style c thick
k = Circle(A, B, C)
# style k dotted
M = Midpoint(B, C)
# hidden M
N = Midpoint(C, A)
# hidden N
L = Midpoint(A, B)
# hidden L
p = Segment(A, M)
# style p thin green
q = Segment(B, N)
# style q thin green
r = Segment(C, L)
# style r thin green
u = Perpendicular(a, A)
# hidden u
v = Perpendicular(b, B)
# hidden v
H = Intersection(u, v)
# labelOffset H -4 3
x = Segment(A, H)
# style x dashed blue
y = Segment(B, H)
# style y dashed blue
z = Segment(C, H)
# style z dashed blue
G = Intersection(p, q)
# labelOffset G -5 -30
O = Circumcenter(A, B, C)
# labelOffset O -11 -22
l = Line(O, H)
# style l thick red
f = |GH| / |OG|
# textAnchor f 0 -6.3
