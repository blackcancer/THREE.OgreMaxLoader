// Independently authored arithmetic witness for the pinned RTShader spot ratio.
#include <algorithm>
#include <cmath>
#include <iostream>
int main() {
    const float pi = std::acos(-1.0f);
    const float inner = std::cos(40.0f * pi / 360.0f);
    const float outer = std::cos(30.0f * pi / 360.0f);
    for (float rho : {1.0f, (inner + outer) * 0.5f, std::cos(0.4f)}) {
        const float t = std::clamp((rho - outer) / (inner - outer), 0.0f, 1.0f);
        std::cout << t << ' ' << std::pow(t, 1.0f) << '\n';
    }
}
