// Independent expression probe for the pinned OGRE key insertion/search rules.
// Not copied from OGRE. Its MIT source attribution is in this directory's LICENSE.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <iostream>
#include <vector>

struct Key { float time; float value; };

std::vector<Key> insert(const std::vector<Key>& xml) {
    std::vector<Key> keys;
    for (const auto& key : xml) {
        const auto next = std::upper_bound(keys.begin(), keys.end(), key.time,
            [](float time, const Key& other) { return time < other.time; });
        keys.insert(next, key);
    }
    return keys;
}

// Sample an already bounded controller time, without duration wrapping.
float sample(const std::vector<Key>& keys, float time) {
    auto right = std::lower_bound(keys.begin(), keys.end() - 1, time,
        [](const Key& key, float requested) { return key.time < requested; });
    auto left = right;
    if (right != keys.begin() && time < right->time) --left;
    if (left->time == right->time) return left->value;
    return left->value + (right->value - left->value)
        * ((time - left->time) / (right->time - left->time));
}

int main() {
    const auto keys = insert({{1, 4}, {-1, -4}, {.5f, 2}, {0, 0}, {.5f, 6}, {2, 8}});
    assert(keys[2].value == 2 && keys[3].value == 6);
    for (const auto& expected : std::vector<Key>{{-2, -4}, {-.5f, -2}, {0, 0},
            {.25f, 1}, {.5f, 2}, {.75f, 5}, {1, 4}, {2, 8}, {3, 8}}) {
        const float value = sample(keys, expected.time);
        assert(value == expected.value);
        std::cout << expected.time << ':' << value << '\n';
    }
    const auto repeated = insert({{0, 1}, {0, 2}});
    assert(sample(repeated, -1) == 1);
    assert(sample(repeated, 0) == 1);
    assert(sample(repeated, 1) == 2);
    const auto rounded = insert({{1.0f + 0x1p-25f, 2}, {1, 1}});
    assert(rounded[0].time == rounded[1].time);
    assert(sample(rounded, 1) == 2);
    assert(sample(insert({{1, 1}, {1.0f + 0x1p-25f, 2}}), 1) == 1);
    assert(static_cast<float>(16777217) == 16777216);
    assert(static_cast<float>(0.3) > 0.3);
    assert(static_cast<float>(1e-100) == 0);
    assert(!std::signbit(static_cast<float>(1e-100)));
    assert(std::signbit(static_cast<float>(-1e-100)));
}
