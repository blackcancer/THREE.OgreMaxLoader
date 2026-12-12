// Independent ordered-retention / Float32 expression probe, not an OGRE renderer.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <iostream>
#include <limits>
#include <numeric>
#include <vector>

struct Entry { unsigned bone; float weight; };

std::vector<Entry> retain(std::vector<Entry> input) {
    std::vector<unsigned> order(input.size());
    std::iota(order.begin(), order.end(), 0);
    std::stable_sort(order.begin(), order.end(), [&](unsigned a, unsigned b) {
        return input[a].weight < input[b].weight;
    });
    std::vector<Entry> result;
    const auto excess = input.size() > 4 ? input.size() - 4 : 0;
    for (unsigned i = 0; i < input.size(); ++i) {
        if (std::find(order.begin(), order.begin() + excess, i) == order.begin() + excess)
            result.push_back(input[i]);
    }
    float total = 0;
    for (const auto& entry : result) total += entry.weight;
    assert(total > 0 && std::isfinite(total));
    if (std::abs(1.0f - total) > std::numeric_limits<float>::epsilon())
        for (auto& entry : result) entry.weight /= total;
    return result;
}

int main() {
    const auto repeated = retain({{0, 1}, {0, 1}, {1, 2}});
    assert(repeated[0].bone == 0 && repeated[1].bone == 0);
    assert(repeated[0].weight == .25f && repeated[2].weight == .5f);
    const auto ties = retain({{0, 1}, {1, 1}, {2, 1}, {3, 1}, {4, 1}});
    for (unsigned i = 0; i < 4; ++i) assert(ties[i].bone == i + 1 && ties[i].weight == .25f);
    const auto ordered = retain({{0, 2}, {1, 5}, {2, 1}, {3, 4}, {4, 3}});
    assert(ordered[0].bone == 0 && ordered[1].bone == 1 && ordered[2].bone == 3 && ordered[3].bone == 4);
    const float epsilon = std::numeric_limits<float>::epsilon();
    const auto decimal = retain({{0, .1f}, {1, .1f}, {2, .1f}});
    assert(decimal[0].weight == 0.3333333134651184f);
    assert(retain({{0, 1 + epsilon}})[0].weight == 1 + epsilon);
    assert(retain({{0, 1 + 2 * epsilon}})[0].weight == 1);
    std::cout << "repeated=0,0,1 ties=1,2,3,4 retained-order=0,1,3,4 epsilon-preserved=true\n";
}
