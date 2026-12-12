// Independent Float32 expression probe for Pose::addVertex's retention cutoff.
// Not an OGRE renderer/parity harness; see ../ANIMATIONS.md.
#include <cassert>
#include <cmath>
#include <iomanip>
#include <iostream>

int main() {
    const float threshold = 1e-6f;
    const float nearest = 0.001f;
    const float below = std::nextafter(nearest, 0.0f);
    assert(below * below < threshold);
    assert(!(nearest * nearest < threshold));
    assert(0.0f * 0.0f < threshold);
    assert(-0.0f * -0.0f < threshold);
    assert(0.0005f * 0.0005f < threshold);
    assert(!(0.002f * 0.002f < threshold));
    std::cout << std::setprecision(17)
              << "threshold=" << threshold << " below=" << below
              << " nearest=" << nearest << " below-retained=false nearest-retained=true\n";
}
