// C++17 offline diffuse light bake for the three Canvas baseball views.
// Build/run instructions: tools/baseball/README.md. No external libraries.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>

namespace {
constexpr int samples = 32768;
constexpr double pi = 3.14159265358979323846;
struct V {
  double x, y, z;
  V operator+(V v) const { return {x+v.x,y+v.y,z+v.z}; }
  V operator*(V v) const { return {x*v.x,y*v.y,z*v.z}; }
  V operator*(double s) const { return {x*s,y*s,z*s}; }
};
double dot(V a, V b) { return a.x*b.x + a.y*b.y + a.z*b.z; }
V unit(V v) { return v * (1/std::sqrt(dot(v,v))); }
V cross(V a, V b) { return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x}; }
V mix(V a, V b, double t) { return a*(1-t)+b*t; }
constexpr V up{0,1,0}, clay{.108,.073,.045}, grass{.056,.081,.026};
constexpr V leather{.88,.88,.86}, fabric{.79,.82,.84};
struct Rng {
  uint32_t state = 5489;
  double next() {
    state ^= state << 13; state ^= state >> 17; state ^= state << 5;
    return (double(state)+.5)/4294967296.;
  }
};

// Coordinates in metres. Plate at zero, +Z to the outfield, Y up.
// Open school ground: dry soil, muted turf at the edge, tall narrow trees.
// Sparse crowns catch the sun without enclosing the field in stadium walls.
struct Hit { V p, n, albedo; };
struct Crown { V center, inverseRadius; };
constexpr Crown crowns[] = {
  {{-45,6,8}, {.52,.234,.60}}, {{-46,6.7,18}, {.47,.210,.48}},
  {{-44,6.3,25}, {.56,.230,.57}}, {{-46,6.9,32}, {.44,.190,.51}},
  {{-31,7.2,104}, {.48,.191,.50}}, {{-21,7.5,107}, {.43,.174,.47}},
  {{-12,6.9,106}, {.54,.204,.53}}, {{-4,7.6,110}, {.48,.182,.55}},
  {{5,7.1,104}, {.46,.199,.59}}, {{13,6.5,107}, {.53,.224,.44}},
  {{26,7.3,109}, {.46,.188,.53}}, {{33,6.6,104}, {.56,.219,.55}},
};
bool trace(V p, V d, Hit& hit) {
  double t = d.y < 0 ? -p.y/d.y : 1e10;
  const V land = p+d*t;
  V normal = up;
  V rho = land.z < 58 && std::abs(land.x) < 43 ? clay : grass;
  for (const auto& crown : crowns) {
    const V o = (p+crown.center*(-1))*crown.inverseRadius;
    const V r = d*crown.inverseRadius;
    const double a = dot(r,r), b = dot(o,r), c = dot(o,o)-1;
    if (b >= 0 || c <= 0) continue;
    const double disc = b*b-a*c;
    if (disc <= 0) continue;
    const double entry = c/(-b+std::sqrt(disc));
    if (entry < 1e-5 || entry >= t) continue;
    t = entry;
    normal = unit((o+r*t)*crown.inverseRadius);
    rho = {.051,.094,.030};
  }
  if (t >= 1e10) return false;
  hit = {p+d*t+normal*1e-5, normal, rho};
  return true;
}

// Sources in relative linear RGB. A clear, blue sky and a neutral solar key
// from the upper left (~43 degrees above the horizon).
const V sun = unit({-.72,.683,-.12});
const V sunlight{5.21,4.94,4.43};
V sky(V w) {
  const double horizon = std::pow(1-std::max(0.,w.y),5);
  const double circumsolar = std::pow(std::max(0.,dot(w,sun)),15);
  return mix({.126,.346,.780},{.45,.61,.84},horizon)+V{.54,.46,.32}*circumsolar;
}
V canopyShadow() {
  // Plant a check/probe under the shadow of the first crown rather than
  // deriving occlusion from a hand-authored colour.
  const V center = crowns[0].center;
  return center+sun*((.002-center.y)/sun.y);
}
V direct(V p, V n) {
  const double c = dot(n,sun);
  Hit hit;
  return c > 0 && !trace(p,sun,hit) ? sunlight*c : V{};
}

// Sample p(w) = cosine(theta)/pi; for Lambertian BRDF = rho/pi,
// the PDF cancels the angular terms, leaving rho as throughput per hit.
V hemisphere(V n, Rng& rng) {
  V s = unit(cross(n,std::abs(n.y) > .95 ? V{1,0,0} : up));
  V t = cross(n,s);
  const double u = rng.next(), phi = 2*pi*rng.next();
  return s*(std::sqrt(u)*std::cos(phi))+t*(std::sqrt(u)*std::sin(phi))+n*std::sqrt(1-u);
}
struct Light { V key, ambient, reflected; V sum() const { return key+ambient+reflected; } };
Light probe(V p, V n, int bounces = 2) {
  Rng rng;
  V ambient{}, indirect{};
  for (int i=0; i<samples; ++i) {
    V point=p, dir=hemisphere(n,rng), beta{1,1,1};
    for (int depth=0; ; ++depth) {
      Hit h;
      if (!trace(point,dir,h)) {
        V& skyTerm = depth ? indirect : ambient;
        skyTerm = skyTerm + beta*sky(dir);
        break;
      }
      if (depth == bounces) break;
      beta = beta*h.albedo;
      indirect = indirect + beta*direct(h.p,h.n);
      point = h.p;
      dir = hemisphere(h.n,rng);
    }
  }
  return {direct(p,n),ambient*(1./samples),indirect*(1./samples)};
}

// Soft shoulder, then one linear -> sRGB transfer. Never clip linear HDR
// samples before the average. Canvas consumes SDR colours, not HDR video.
int display(double v) {
  const double x = std::max(0.,v);
  const double y = x / (x+.50);
  const double srgb = y <= .0031308 ? 12.92*y : 1.055*std::pow(y,1/2.4)-.055;
  return int(std::round(255*srgb));
}
std::string hex(V v) {
  std::ostringstream s;
  s << "'#" << std::hex << std::setfill('0');
  for (double x : {v.x,v.y,v.z}) s << std::setw(2) << display(x);
  return s.str()+"'";
}
template<size_t N> std::string stops(const std::array<V,N>& v) {
  std::string s = "[";
  for (size_t i=0; i<N; ++i) s += (i ? ", " : "")+hex(v[i]);
  return s+"]";
}

struct View { const char* name; double z; int keyX; };
const View views[] = {{"batting",0,-1}, {"pitching",18.44,1}, {"fielding",78,-1}};

void bake(View view) {
  V p{0,1.25,view.z};
  const Light zenith = probe(p,up), bottom = probe(p,{0,-1,0});
  const V facing{0,0,double(view.keyX)};
  // A few normal samples along a broad cylindrical cloth fold and a sphere.
  // Map the sampled lighting onto existing animated geometry, not the reverse.
  const V axis=unit({sun.x,sun.y,0});
  const std::array<double,5> angles{.99,.61,.23,-.30,-.87};
  const std::array<double,5> folds{1.,1.,.93,.83,.39};
  const std::array<double,5> meter{2.30,1.97,1.93,1.88,1.28};
  std::array<V,5> uniform{}, ball{};
  for (size_t i=0; i<angles.size(); ++i) {
    const double a=angles[i];
    const V n = facing*std::sqrt(1-a*a)+axis*a;
    const Light incident=probe(p,n);
    const V lit = incident.sum();
    // Recesses in folded cloth see less ground and more of the cool sky.
    const V crease = mix(lit,zenith.ambient,i==4 ? .78 : i==3 ? .36 : 0.);
    uniform[i] = fabric*crease*folds[i];
    // Small fast balls need more headroom than cloth at the same exposure.
    // The glint models the small clear-coat lobe on worn white leather.
    const double specular = std::pow(std::max(0.,dot(n,unit(sun+facing))),18.);
    ball[i] = (leather*lit+sunlight*(specular*.32))*meter[i];
  }

  // Terrain blends daylight with a little tree shadow toward the camera.
  // The far wash approximates bright open air, not a ground light source.
  auto field = [&](V albedo, double z) {
    V patch = probe({0,.001,z},up).sum()*albedo;
    V shaded = probe(canopyShadow(),up).sum()*albedo;
    return stops<3>({mix(patch,zenith.ambient,.045),patch,mix(patch,shaded,.37)});
  };
  std::cout << "  " << view.name << ": {\n"
            << "    keyX: " << view.keyX << ",\n"
            << "    ball: " << stops(ball) << ",\n"
            << "    cloth: " << stops(uniform) << ",\n"
            << "    sky: " << hex(sky(up)*1.15) << ", bounce: " << hex(bottom.reflected)
            << ", rim: " << hex(zenith.key) << ", shade: " << hex(zenith.ambient*.15) << ",\n"
            << "    turf: " << field(grass,78) << ",\n"
            << "    clay: " << field(clay,18.44) << ",\n"
            << "  },\n";
}

void check(bool value, const char* why) { if (!value) throw std::runtime_error(why); }
void test() {
  const V home{0,1.25,0}, away{0,1.25,78}, down{0,-1,0};
  V open = direct(home,up), shade = direct(canopyShadow(),up);
  check(open.x > 3 && shade.x == 0, "HDR sun or tree occlusion");
  const Light shaded = probe(canopyShadow(),up);
  check(shaded.ambient.z > shaded.ambient.x * 1.6, "sky-lit tree shadow stays blue");
  check(shaded.sum().z > .3 && shaded.sum().x < open.x*.4, "open air shadow rather than black");
  check(display(10) > display(2) && display(2) > display(1) && display(0)==0, "tone curve");
  V noLight=probe(home,down,0).sum(), first=probe(home,down,1).sum();
  V dirt=probe(home,down,2).sum(), turf=probe(away,down,2).sum();
  check(noLight.x == 0 && first.x > .05, "a down-facing patch needs bounced light");
  check(dirt.x > first.x && dirt.y > first.y, "second diffuse bounce");
  check(dirt.x > dirt.y && turf.y > turf.x, "soil vs turf colour bleed");
  Rng rng;
  for (int i=0; i<1024; ++i) {
    V d=hemisphere(sun,rng);
    check(dot(d,sun)>=0 && std::abs(dot(d,d)-1)<1e-10, "hemisphere orientation");
  }
  std::cerr << "PASS: linear red with 0/1/2 bounces over dirt: " << noLight.x
            << "/" << first.x << "/" << dirt.x << "; red/green over grass: "
            << turf.x << "/" << turf.y << "; sun red " << open.x << ", shade " << shade.x << "\n";
}
} // namespace

int main(int argc, char** argv) {
  if (argc==2 && std::string(argv[1])=="--test") { test(); return 0; }
  if (argc!=1) return 2;
  std::cout << "// Generated by tools/baseball/bake-light.cpp. Do not edit by hand.\n"
            << "// ball / cloth: light to shade. turf / clay: distance to foreground.\n"
            << "export const BALLPARK_LIGHT = {\n";
  for (const auto& view : views) bake(view);
  std::cout << "} as const;\n";
}
