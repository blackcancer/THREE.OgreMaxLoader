// Independent Float32 expression probe for Animation::_getTimeIndex wrapping.
// Not a native renderer/parity harness; see ../ANIMATIONS.md.
#include <cassert>
#include <cmath>
#include <iostream>

float sourceTime(float time, float duration) {
    return time > duration && duration > 0.0f ? std::fmod(time, duration) : time;
}

int main() {
    assert(sourceTime(1.0f, 1.0f) == 1.0f);
    assert(sourceTime(1.5f, 1.0f) == 0.5f);
    assert(sourceTime(2.0f, 1.0f) == 0.0f);
    assert(sourceTime(2.25f, 1.0f) == 0.25f);
    assert(sourceTime(-1.0f, 1.0f) == -1.0f);
    assert(sourceTime(20.0f, 0.0f) == 20.0f);
    assert(sourceTime(static_cast<float>(16777216.25), 1.0f) == 0.0f);
    assert(sourceTime(0.3f, 0.3f) == 0.3f);
    std::cout << "equality=endpoint beyond=modulo negative=unchanged zero-duration=no-modulo float32-large-remainder=0\n";
}
