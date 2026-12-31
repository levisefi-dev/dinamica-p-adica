#pragma once

#include <string>
#include <vector>

namespace qp {

inline int find_singer_c(int p) {
    for (int c = 1; c < p; ++c) {
        int x = 1, y = 0;
        std::vector<int> seen(static_cast<std::size_t>(p + 2), 0);
        int count = 0;
        bool ok = true;
        for (int step = 0; step < p + 1; ++step) {
            const int key = (y == 0) ? p : x;
            if (seen[key]) { ok = false; break; }
            seen[key] = 1;
            ++count;
            const int nx = (x + c * y) % p;
            const int ny = x % p;
            if (nx == 0) {
                x = 0; y = 1;
            } else if (ny == 0) {
                x = 1; y = 0;
            } else {
                int inv = 1;
                while ((ny * inv) % p != 1) ++inv;
                x = (nx * inv) % p;
                y = 1;
            }
        }
        if (ok && count == p + 1 && x == 1 && y == 0) return c;
    }
    return 1;
}

struct Preset {
    std::string id;
    std::string name;
    std::string expr;
    int a = 1, b = 1, c = 0;
    int iters = 6;
    bool dynamic_singer = false;

    std::string resolve_expr(int p) const {
        if (dynamic_singer) {
            return "(z + " + std::to_string(find_singer_c(p)) + ") / z";
        }
        return expr;
    }
};

inline const std::vector<Preset>& get_presets() {
    static const std::vector<Preset> kPresets = {
        {"newton_param", "Newton parametrizado", "(z^2 + a) / (b*z + c)", 1, 2, 0, 6, false},
        {"newton_cubic", "Newton cubico (z^3 - a)", "(2*z^3 + a) / (3*z^2)", 1, 0, 0, 6, false},
        {"cayley_param", "Ciclo de Cayley (orden 4)", "(z - a) / (z + b)", 1, 1, 0, 8, false},
        {"quadratic_param", "Familia cuadratica", "z^2 + a*z + b", 0, -1, 0, 6, false},
        {"horseshoe_param", "Herradura de Smale", "(z^2 + a) / (p*z + b)", -1, 0, 0, 5, false},
        {"mobius_param", "Mobius general", "(a*z + b) / (c*z + 1)", 0, 1, -1, 6, false},
        {"singer_cycle", "Ciclo de Singer (p+1)", "(z + 3) / z", 3, 0, 0, 6, true},
        {"breathing_4cycle", "Pulso cosmico (orden 4)", "1 / (z^2 + a)", 1, 0, 0, 8, false},
        {"loxodromic", "Flujo dipolar loxodromico", "((p + 1)*z + (p - 1)) / ((p - 1)*z + (p + 1))", 1, 1, 0, 6, false},
        {"teichmuller_newton", "Newton de Teichmuller", "((p - 2)*z^(p - 1) + 1) / ((p - 1)*z^(p - 2))", 1, 1, 0, 6, false},
        {"inv_square", "Inversion cuadratica", "a / z^2", 1, 0, 0, 6, false},
        {"odometer", "Odometro (z + a)", "z + a", 1, 0, 0, 6, false},
        {"implosion_2cycle", "Implosion a ciclo 2", "(z^2 - a) / (z^2 + a)", 1, 0, 0, 6, false},
        {"lattes", "Mapa de Lattes", "(z^2 + 1)^2 / (4*z*(z^2 - 1))", 1, 1, 0, 6, false},
        {"julia_bad", "Mala reduccion", "(z^2 - a*z) / p", 1, 0, 0, 4, false},
    };
    return kPresets;
}

} // namespace qp
