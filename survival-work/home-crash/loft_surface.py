"""Smooth longitudinal sections for the airframe and its surface-mounted glazing."""
from mathutils import Vector


# Clockwise from the port edge of the roof. A tall door belt sits between
# rounded shoulders and a tucked belly; the indices also locate panel tooling.
PROFILE = tuple(map(Vector, [(-.52, .95), (.52, .95), (.83, .78), (.985, .54),
    (.985, -.52), (.78, -.79), (.44, -.94), (-.44, -.94), (-.78, -.79),
    (-.985, -.52), (-.985, .54), (-.83, .78)]))


def hermite(a, b, ma, mb, t):
    return a + t * (ma + t * (3*(b-a)-2*ma-mb + t*(2*(a-b)+ma+mb)))


class LoftSurface:
    def __init__(self, stations, offset_y):
        self.stations = stations
        self.offset_y = offset_y
        # Different station spacings (especially at the chin) need slopes per
        # unit of length, not per ring. Limit each channel at local extrema.
        values = [Vector(s[1:]) for s in stations]
        secants = [(b-a)/(q[0]-p[0]) for a,b,p,q in zip(values, values[1:], stations, stations[1:])]
        self.slopes = [secants[0], *(Vector([2*x*y/(x+y) if x*y > 0 else 0 for x,y in zip(a,b)])
                                    for a,b in zip(secants,secants[1:])), secants[-1]]

    def point(self, span, face, u, v):
        p, q = self.stations[span:span+2]
        dx = q[0]-p[0]
        z, h, w = hermite(Vector(p[1:]), Vector(q[1:]), self.slopes[span]*dx, self.slopes[span+1]*dx, u)
        # Periodic cross section: tangent continuous even at the roof seam.
        a,b,c,d = (PROFILE[i % len(PROFILE)] for i in range(face-1, face+3))
        y, up = hermite(b,c,(c-a)*.5,(d-b)*.5,v)
        return Vector((p[0]+u*dx, self.offset_y+w*y, z+h*up))

    def patch(self, span, face):
        def project(u, v, lift):
            at = lambda a,b: self.point(span, face, a,b)
            tangent = at(u+.001,v)-at(u-.001,v)
            across = at(u,v+.001)-at(u,v-.001)
            return at(u,v) + tangent.cross(across).normalized()*lift
        return project
