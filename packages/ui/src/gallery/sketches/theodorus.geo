# OpenGeo — construction file
# title: Spiral of Theodorus
# topic: Moving pictures
# about: Right triangles built on each other, all with an outer side of the same length. If that length is 1, the lines from the center are the square roots of 1, 2, 3 and so on.
# try: Drag A to turn and resize the spiral. The 16 triangles go almost exactly once around.
# format 2
O = Point(0, 0)
# hidden O
A = Point(1, 0)
# labelOffset A 15 -11
a0 = Segment(O, A)
# style a0 thick
B = Rotate(O, A, -90)
# hidden B
a1 = Segment(A, B)
# style a1 very-thick red
b1 = Segment(O, B)
# style b1 thin
C = Rotate(Homothety(O, B, 1 / sqrt(2)), B, -90)
# hidden C
a2 = Segment(B, C)
# style a2 very-thick orange
b2 = Segment(O, C)
# style b2 thin
D = Rotate(Homothety(O, C, 1 / sqrt(3)), C, -90)
# hidden D
a3 = Segment(C, D)
# style a3 very-thick green
b3 = Segment(O, D)
# style b3 thin
E = Rotate(Homothety(O, D, 1 / sqrt(4)), D, -90)
# hidden E
a4 = Segment(D, E)
# style a4 very-thick teal
b4 = Segment(O, E)
# style b4 thin
F = Rotate(Homothety(O, E, 1 / sqrt(5)), E, -90)
# hidden F
a5 = Segment(E, F)
# style a5 very-thick blue
b5 = Segment(O, F)
# style b5 thin
G = Rotate(Homothety(O, F, 1 / sqrt(6)), F, -90)
# hidden G
a6 = Segment(F, G)
# style a6 very-thick violet
b6 = Segment(O, G)
# style b6 thin
H = Rotate(Homothety(O, G, 1 / sqrt(7)), G, -90)
# hidden H
a7 = Segment(G, H)
# style a7 very-thick red
b7 = Segment(O, H)
# style b7 thin
J = Rotate(Homothety(O, H, 1 / sqrt(8)), H, -90)
# hidden J
a8 = Segment(H, J)
# style a8 very-thick orange
b8 = Segment(O, J)
# style b8 thin
K = Rotate(Homothety(O, J, 1 / sqrt(9)), J, -90)
# hidden K
a9 = Segment(J, K)
# style a9 very-thick green
b9 = Segment(O, K)
# style b9 thin
L = Rotate(Homothety(O, K, 1 / sqrt(10)), K, -90)
# hidden L
a10 = Segment(K, L)
# style a10 very-thick teal
b10 = Segment(O, L)
# style b10 thin
M = Rotate(Homothety(O, L, 1 / sqrt(11)), L, -90)
# hidden M
a11 = Segment(L, M)
# style a11 very-thick blue
b11 = Segment(O, M)
# style b11 thin
N = Rotate(Homothety(O, M, 1 / sqrt(12)), M, -90)
# hidden N
a12 = Segment(M, N)
# style a12 very-thick violet
b12 = Segment(O, N)
# style b12 thin
P = Rotate(Homothety(O, N, 1 / sqrt(13)), N, -90)
# hidden P
a13 = Segment(N, P)
# style a13 very-thick red
b13 = Segment(O, P)
# style b13 thin
Q = Rotate(Homothety(O, P, 1 / sqrt(14)), P, -90)
# hidden Q
a14 = Segment(P, Q)
# style a14 very-thick orange
b14 = Segment(O, Q)
# style b14 thin
R = Rotate(Homothety(O, Q, 1 / sqrt(15)), Q, -90)
# hidden R
a15 = Segment(Q, R)
# style a15 very-thick green
b15 = Segment(O, R)
# style b15 thin
S = Rotate(Homothety(O, R, 1 / sqrt(16)), R, -90)
# hidden S
a16 = Segment(R, S)
# style a16 very-thick teal
b16 = Segment(O, S)
# style b16 thick
