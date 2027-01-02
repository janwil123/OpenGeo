# OpenGeo — construction file
# title: Cardioid from straight lines
# topic: Moving pictures
# about: Each of 60 points on a circle is joined to the point m times as far around. The chords outline a cardioid when m = 2.
# try: Move the slider m: 3 gives a nephroid, 4 and 5 give curves with more cusps.
# format 2
m = Slider(2, 1, 10, 0.05)
O = Point(0, 0)
# hidden O
A = Point(-4, 0)
# hidden A
c = Circle(O, A)
# style c black
s1 = Segment(Rotate(A, O, 6), Rotate(A, O, 6 * m))
# style s1 red
s2 = Segment(Rotate(A, O, 12), Rotate(A, O, 12 * m))
# style s2 red
s3 = Segment(Rotate(A, O, 18), Rotate(A, O, 18 * m))
# style s3 red
s4 = Segment(Rotate(A, O, 24), Rotate(A, O, 24 * m))
# style s4 red
s5 = Segment(Rotate(A, O, 30), Rotate(A, O, 30 * m))
# style s5 red
s6 = Segment(Rotate(A, O, 36), Rotate(A, O, 36 * m))
# style s6 red
s7 = Segment(Rotate(A, O, 42), Rotate(A, O, 42 * m))
# style s7 red
s8 = Segment(Rotate(A, O, 48), Rotate(A, O, 48 * m))
# style s8 red
s9 = Segment(Rotate(A, O, 54), Rotate(A, O, 54 * m))
# style s9 red
s10 = Segment(Rotate(A, O, 60), Rotate(A, O, 60 * m))
# style s10 orange
s11 = Segment(Rotate(A, O, 66), Rotate(A, O, 66 * m))
# style s11 orange
s12 = Segment(Rotate(A, O, 72), Rotate(A, O, 72 * m))
# style s12 orange
s13 = Segment(Rotate(A, O, 78), Rotate(A, O, 78 * m))
# style s13 orange
s14 = Segment(Rotate(A, O, 84), Rotate(A, O, 84 * m))
# style s14 orange
s15 = Segment(Rotate(A, O, 90), Rotate(A, O, 90 * m))
# style s15 orange
s16 = Segment(Rotate(A, O, 96), Rotate(A, O, 96 * m))
# style s16 orange
s17 = Segment(Rotate(A, O, 102), Rotate(A, O, 102 * m))
# style s17 orange
s18 = Segment(Rotate(A, O, 108), Rotate(A, O, 108 * m))
# style s18 orange
s19 = Segment(Rotate(A, O, 114), Rotate(A, O, 114 * m))
# style s19 orange
s20 = Segment(Rotate(A, O, 120), Rotate(A, O, 120 * m))
# style s20 green
s21 = Segment(Rotate(A, O, 126), Rotate(A, O, 126 * m))
# style s21 green
s22 = Segment(Rotate(A, O, 132), Rotate(A, O, 132 * m))
# style s22 green
s23 = Segment(Rotate(A, O, 138), Rotate(A, O, 138 * m))
# style s23 green
s24 = Segment(Rotate(A, O, 144), Rotate(A, O, 144 * m))
# style s24 green
s25 = Segment(Rotate(A, O, 150), Rotate(A, O, 150 * m))
# style s25 green
s26 = Segment(Rotate(A, O, 156), Rotate(A, O, 156 * m))
# style s26 green
s27 = Segment(Rotate(A, O, 162), Rotate(A, O, 162 * m))
# style s27 green
s28 = Segment(Rotate(A, O, 168), Rotate(A, O, 168 * m))
# style s28 green
s29 = Segment(Rotate(A, O, 174), Rotate(A, O, 174 * m))
# style s29 green
s30 = Segment(Rotate(A, O, 180), Rotate(A, O, 180 * m))
# style s30 teal
s31 = Segment(Rotate(A, O, 186), Rotate(A, O, 186 * m))
# style s31 teal
s32 = Segment(Rotate(A, O, 192), Rotate(A, O, 192 * m))
# style s32 teal
s33 = Segment(Rotate(A, O, 198), Rotate(A, O, 198 * m))
# style s33 teal
s34 = Segment(Rotate(A, O, 204), Rotate(A, O, 204 * m))
# style s34 teal
s35 = Segment(Rotate(A, O, 210), Rotate(A, O, 210 * m))
# style s35 teal
s36 = Segment(Rotate(A, O, 216), Rotate(A, O, 216 * m))
# style s36 teal
s37 = Segment(Rotate(A, O, 222), Rotate(A, O, 222 * m))
# style s37 teal
s38 = Segment(Rotate(A, O, 228), Rotate(A, O, 228 * m))
# style s38 teal
s39 = Segment(Rotate(A, O, 234), Rotate(A, O, 234 * m))
# style s39 teal
s40 = Segment(Rotate(A, O, 240), Rotate(A, O, 240 * m))
# style s40 blue
s41 = Segment(Rotate(A, O, 246), Rotate(A, O, 246 * m))
# style s41 blue
s42 = Segment(Rotate(A, O, 252), Rotate(A, O, 252 * m))
# style s42 blue
s43 = Segment(Rotate(A, O, 258), Rotate(A, O, 258 * m))
# style s43 blue
s44 = Segment(Rotate(A, O, 264), Rotate(A, O, 264 * m))
# style s44 blue
s45 = Segment(Rotate(A, O, 270), Rotate(A, O, 270 * m))
# style s45 blue
s46 = Segment(Rotate(A, O, 276), Rotate(A, O, 276 * m))
# style s46 blue
s47 = Segment(Rotate(A, O, 282), Rotate(A, O, 282 * m))
# style s47 blue
s48 = Segment(Rotate(A, O, 288), Rotate(A, O, 288 * m))
# style s48 blue
s49 = Segment(Rotate(A, O, 294), Rotate(A, O, 294 * m))
# style s49 blue
s50 = Segment(Rotate(A, O, 300), Rotate(A, O, 300 * m))
# style s50 violet
s51 = Segment(Rotate(A, O, 306), Rotate(A, O, 306 * m))
# style s51 violet
s52 = Segment(Rotate(A, O, 312), Rotate(A, O, 312 * m))
# style s52 violet
s53 = Segment(Rotate(A, O, 318), Rotate(A, O, 318 * m))
# style s53 violet
s54 = Segment(Rotate(A, O, 324), Rotate(A, O, 324 * m))
# style s54 violet
s55 = Segment(Rotate(A, O, 330), Rotate(A, O, 330 * m))
# style s55 violet
s56 = Segment(Rotate(A, O, 336), Rotate(A, O, 336 * m))
# style s56 violet
s57 = Segment(Rotate(A, O, 342), Rotate(A, O, 342 * m))
# style s57 violet
s58 = Segment(Rotate(A, O, 348), Rotate(A, O, 348 * m))
# style s58 violet
s59 = Segment(Rotate(A, O, 354), Rotate(A, O, 354 * m))
# style s59 violet
