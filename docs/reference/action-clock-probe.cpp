// Independent default-Real expressions; not copied from OGRE source.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <iomanip>
#include <iostream>

float advance(float previous, float step, float length, bool loop) {
    const float sum = previous + step;
    if (sum == previous) return previous;
    if (!loop) return std::clamp(sum, 0.0f, length);
    float result = std::fmod(sum, length);
    if (result < 0) result += length;
    return result;
}

int main() {
    float looping = 0, once = 0;
    for (int i = 0; i < 10; ++i) {
        looping = advance(looping, .1f, 1, true);
        once = advance(once, .1f, 1, false);
    }
    assert(looping == 0x1p-23f && once == 1);
    assert(advance(0, -.1f, 1, true) == 1.0f - .1f);
    assert(advance(1, 1e-10f, 1, true) == 1);
    assert(std::isfinite(advance(0, 3e38f, .3f, true)));
    std::cout << std::setprecision(17) << "ten-ticks-loop=" << looping
              << " once=" << once << " reverse=" << advance(0, -.1f, 1, true)
              << " large-remainder=" << advance(0, 3e38f, .3f, true) << '\n';
}
