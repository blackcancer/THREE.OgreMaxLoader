// Independent C++ expression probe for the pinned OGRE terrain limit rules.
// See ../TERRAIN.md; this is not a native-renderer parity harness.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <iostream>
#include <limits>

int main() {
    const float infinity = std::numeric_limits<float>::infinity();
    const float zeroErrorFactor = 1.0f / (2.0f * 0.0f / 40.0f);
    assert(std::isinf(zeroErrorFactor) && zeroErrorFactor > 0);
    assert(std::isnan(0.0f * zeroErrorFactor));
    const float sourceMorph = 1.0f - ((infinity - 9.0f) / (infinity * 0.25f));
    assert(std::isnan(sourceMorph));
    assert(std::max(0.0f, std::min(1.0f, sourceMorph)) == 1.0f);
    assert(!(std::abs(infinity - infinity) <= std::numeric_limits<float>::epsilon()));
    const float negativeErrorFactor = 1.0f / (2.0f * -2.0f / 40.0f);
    assert(negativeErrorFactor == -10.0f);
    assert(!(9.0f < 1.0f * negativeErrorFactor));
    std::cout << "zero-factor=+Infinity zero-delta=NaN morph-clamp=1 infinity-cache-reuse=false negative-factor=-10\n";
}
