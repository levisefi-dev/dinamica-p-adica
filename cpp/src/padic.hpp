#pragma once

#include "thread_pool.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <functional>
#include <sstream>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace qp {

using u64 = std::uint64_t;
using i64 = std::int64_t;
using u128 = __uint128_t;
using i128 = __int128_t;

// ---------------------------------------------------------------------------
// Aritmética modular exacta de 64 bits con intermedios de 128 bits
// Garantía: mod = p^prec < 2^63, por lo que a + b nunca desborda uint64_t.
// ---------------------------------------------------------------------------

inline u64 add_mod(u64 a, u64 b, u64 mod) noexcept {
    u64 s = a + b;
    return s >= mod ? s - mod : s;
}

inline u64 sub_mod(u64 a, u64 b, u64 mod) noexcept {
    return a >= b ? a - b : a + mod - b;
}

inline u64 mul_mod(u64 a, u64 b, u64 mod) noexcept {
    return static_cast<u64>((static_cast<u128>(a) * static_cast<u128>(b)) % mod);
}

inline u64 norm_mod_i128(i128 v, u64 mod) noexcept {
    const i128 m = static_cast<i128>(mod);
    i128 r = v % m;
    if (r < 0) r += m;
    return static_cast<u64>(r);
}

inline u64 pow_mod(u64 base, u64 exp, u64 mod) noexcept {
    u64 res = 1;
    u64 b = base % mod;
    while (exp > 0) {
        if (exp & 1ULL) res = mul_mod(res, b, mod);
        exp >>= 1ULL;
        if (exp > 0) b = mul_mod(b, b, mod);
    }
    return res;
}

inline u64 mod_inv(u64 a, u64 mod) {
    i128 t = 0, new_t = 1;
    i128 r = static_cast<i128>(mod);
    i128 new_r = static_cast<i128>(a % mod);
    while (new_r != 0) {
        const i128 q = r / new_r;
        const i128 tmp_t = t - q * new_t;
        t = new_t;
        new_t = tmp_t;
        const i128 tmp_r = r - q * new_r;
        r = new_r;
        new_r = tmp_r;
    }
    if (r > 1) {
        throw std::runtime_error("Inverso modular no existe.");
    }
    if (t < 0) t += static_cast<i128>(mod);
    return static_cast<u64>(t);
}

inline int vp_u64(u64 n, u64 p, int max_prec) noexcept {
    if (n == 0) return max_prec + 1;
    int v = 0;
    while (v <= max_prec && (n % p) == 0) {
        n /= p;
        ++v;
    }
    return v;
}

inline void normalize_homogeneous(u64& x, u64& y, u64 p, u64 mod, int prec) noexcept {
    x %= mod;
    y %= mod;
    if (x == 0 && y == 0) {
        x = 0;
        y = 1;
        return;
    }
    int vx = 0;
    if (x == 0) {
        vx = prec + 1;
    } else {
        u64 tx = x;
        while (vx <= prec && (tx % p) == 0) {
            tx /= p;
            ++vx;
        }
    }
    int vy = 0;
    if (y == 0) {
        vy = prec + 1;
    } else {
        u64 ty = y;
        while (vy <= prec && (ty % p) == 0) {
            ty /= p;
            ++vy;
        }
    }
    const int vmin = vx < vy ? vx : vy;
    if (vmin > 0 && vmin <= prec) {
        u64 div = 1;
        for (int i = 0; i < vmin; ++i) div *= p;
        x /= div;
        y /= div;
    }
}

inline int find_primitive_root(int p) {
    const int phi = p - 1;
    std::vector<int> factors;
    int n = phi;
    for (int d = 2; d * d <= n; ++d) {
        if (n % d == 0) {
            factors.push_back(d);
            while (n % d == 0) n /= d;
        }
    }
    if (n > 1) factors.push_back(n);
    for (int g = 2; g < p; ++g) {
        bool ok = true;
        for (int q : factors) {
            if (pow_mod(static_cast<u64>(g), static_cast<u64>(phi / q), static_cast<u64>(p)) == 1) {
                ok = false;
                break;
            }
        }
        if (ok) return g;
    }
    throw std::runtime_error("No se encontró raíz primitiva.");
}

// ---------------------------------------------------------------------------
// Paletas RGB float [0,1] fieles a Q_p.py y webapp/padic.js
// ---------------------------------------------------------------------------

struct Rgb {
    float r, g, b;
};

enum class ColorScheme {
    Sectors = 0,     // Regiones + lóbulos en ∞
    Regions = 1,     // 3 Regiones: |z|<1, =1, >1
    RainbowInf = 2,  // Arcoíris por clase en ∞
    Classic = 3      // Clásico Q_p.py (magma / hsv / ocean)
};

enum class DensityTier {
    Fast = 0,    // ~28K - 55K puntos
    High = 1,    // ~140K - 307K puntos (por defecto)
    Massive = 2  // ~700K - 1.5M puntos
};

struct ColorStop {
    float t;
    float r, g, b;
};

inline Rgb sample_stops(const ColorStop* stops, std::size_t count, float t) noexcept {
    const float u = std::clamp(t, 0.0f, 1.0f);
    for (std::size_t i = 0; i + 1 < count; ++i) {
        if (u >= stops[i].t && u <= stops[i + 1].t) {
            const float f = (u - stops[i].t) / (stops[i + 1].t - stops[i].t);
            return {
                stops[i].r + (stops[i + 1].r - stops[i].r) * f,
                stops[i].g + (stops[i + 1].g - stops[i].g) * f,
                stops[i].b + (stops[i + 1].b - stops[i].b) * f
            };
        }
    }
    const auto& last = stops[count - 1];
    return {last.r, last.g, last.b};
}

inline Rgb hsv_to_rgb(float h, float s, float v) noexcept {
    float hh = std::fmod(h, 1.0f);
    if (hh < 0.0f) hh += 1.0f;
    const int i = static_cast<int>(hh * 6.0f);
    const float f = hh * 6.0f - static_cast<float>(i);
    const float p = v * (1.0f - s);
    const float q = v * (1.0f - f * s);
    const float t = v * (1.0f - (1.0f - f) * s);
    switch (i % 6) {
        case 0: return {v, t, p};
        case 1: return {q, v, p};
        case 2: return {p, v, t};
        case 3: return {p, q, v};
        case 4: return {t, p, v};
        default: return {v, p, q};
    }
}

inline Rgb boost_rgb(Rgb c, float min_val) noexcept {
    const float mx = std::max({c.r, c.g, c.b});
    const float mn = std::min({c.r, c.g, c.b});
    const float d = mx - mn;
    float h = 0.0f;
    if (d > 1e-6f) {
        if (mx == c.r) h = std::fmod((c.g - c.b) / d, 6.0f);
        else if (mx == c.g) h = (c.b - c.r) / d + 2.0f;
        else h = (c.r - c.g) / d + 4.0f;
        h /= 6.0f;
        if (h < 0.0f) h += 1.0f;
    }
    const float s = (mx > 1e-6f) ? (d / mx) : 0.0f;
    return hsv_to_rgb(h, s, std::max(mx, min_val));
}

inline Rgb color_for_ball(ColorScheme scheme, int region, int sector_idx, int p, float v) noexcept {
    static constexpr ColorStop kMagma[] = {
        {0.00f, 0.000f, 0.000f, 0.016f}, {0.14f, 0.094f, 0.059f, 0.243f},
        {0.28f, 0.271f, 0.063f, 0.467f}, {0.42f, 0.447f, 0.122f, 0.506f},
        {0.56f, 0.714f, 0.212f, 0.475f}, {0.70f, 0.945f, 0.376f, 0.365f},
        {0.85f, 0.996f, 0.690f, 0.471f}, {1.00f, 0.988f, 0.992f, 0.749f}
    };
    static constexpr ColorStop kOcean[] = {
        {0.00f, 0.000f, 0.047f, 0.125f}, {0.20f, 0.000f, 0.149f, 0.361f},
        {0.40f, 0.000f, 0.322f, 0.451f}, {0.60f, 0.086f, 0.518f, 0.580f},
        {0.80f, 0.431f, 0.745f, 0.831f}, {1.00f, 0.933f, 0.973f, 1.000f}
    };

    const float denom = static_cast<float>(std::max(p - 2, 1));
    const float k_frac = sector_idx >= 0 ? static_cast<float>(sector_idx) / static_cast<float>(p - 1) : 0.0f;
    const float k_span = sector_idx >= 0 ? static_cast<float>(sector_idx) / denom : 0.5f;
    const float vv = std::clamp(v, 0.0f, 1.0f);

    if (scheme == ColorScheme::Regions) {
        if (region == 0) return hsv_to_rgb(0.105f, 0.90f, 0.72f + 0.28f * vv);
        if (region == 1) return hsv_to_rgb(0.915f, 0.80f, 0.72f + 0.28f * vv);
        return hsv_to_rgb(0.470f, 0.86f, 0.68f + 0.32f * vv);
    }
    if (scheme == ColorScheme::RainbowInf) {
        if (region == 0) return hsv_to_rgb(0.125f, 0.42f, 0.78f + 0.22f * vv);
        if (region == 1) return hsv_to_rgb(k_frac, 0.88f, 0.66f + 0.34f * vv);
        if (sector_idx < 0) return hsv_to_rgb(0.55f, 0.35f, 0.72f + 0.26f * vv);
        return hsv_to_rgb(k_frac, 0.62f, 0.78f + 0.22f * vv);
    }
    if (scheme == ColorScheme::Classic) {
        if (region == 0) return boost_rgb(sample_stops(kMagma, 8, 0.32f + 0.65f * vv), 0.62f);
        if (region == 1) return hsv_to_rgb(k_frac, 0.85f, 0.62f + 0.38f * vv);
        const float vc = std::min(0.98f, 0.55f * (0.28f + 0.68f * k_span) + 0.45f * (0.35f + 0.63f * vv));
        return boost_rgb(sample_stops(kOcean, 6, vc), 0.66f);
    }

    // ColorScheme::Sectors (por defecto)
    if (region == 0) return hsv_to_rgb(0.095f + 0.03f * vv, 0.88f, 0.76f + 0.24f * vv);
    if (region == 1) return hsv_to_rgb(k_frac, 0.90f, 0.68f + 0.32f * vv);
    if (sector_idx < 0) return hsv_to_rgb(0.56f, 0.55f, 0.68f + 0.28f * vv);
    const float inf_hue = (145.0f + 160.0f * k_span) / 360.0f;
    return hsv_to_rgb(inf_hue, 0.78f, 0.72f + 0.28f * vv);
}

// ---------------------------------------------------------------------------
// Geometría p-ádica de Teichmüller con dígitos balanceados
// ---------------------------------------------------------------------------

struct EmbedResult {
    float re = 0.0f;
    float im = 0.0f;
    float r = 0.0f;
    uint8_t at_inf = 0;
    uint8_t region = 0; // 0 = center, 1 = unit, 2 = inf
};

struct BackdropCircle {
    float cx, cy, r;
    Rgb rgb;
    int layer; // 0 = center, 1 = unit, 2 = inf
};

struct PadicGeometry {
    int p = 5;
    u64 p_u64 = 5;
    int half = 2;
    int prec = 27;
    u64 mod = 1;
    double factor = 2.0;
    double scale = 1.0 / 3.05;
    double r0 = 0.38;
    double limit = 9.05;
    int primitive_root = 2;
    int embed_depth = 12;

    std::vector<int> residue_order;      // k = 0..p-2 -> dígito balanceado
    std::vector<double> teich_re;        // indexado por residuo estándar 0..p-1
    std::vector<double> teich_im;
    std::vector<int> digits_all;         // [0, residue_order...]
    std::vector<u64> pow_p;              // pow_p[k] = p^k hasta prec

    explicit PadicGeometry(int prime) : p(prime), p_u64(static_cast<u64>(prime)), half(prime / 2) {
        if (p < 3) throw std::runtime_error("Se requiere un primo impar p >= 3.");
        // Elegir el máximo prec tal que p^prec < 2^63 (sin desbordamiento en add_mod)
        prec = 0;
        u64 cur = 1;
        const u64 max_safe = (1ULL << 62); // margen amplio para a+b
        while (cur <= max_safe / p_u64) {
            cur *= p_u64;
            ++prec;
        }
        mod = cur;
        pow_p.resize(static_cast<std::size_t>(prec + 1));
        pow_p[0] = 1;
        for (int i = 1; i <= prec; ++i) pow_p[i] = pow_p[i - 1] * p_u64;

        constexpr double kPi = 3.14159265358979323846;
        const double sin_val = std::sin(kPi / static_cast<double>(p - 1));
        factor = (sin_val < 0.5) ? (1.0 / sin_val) : 2.0;
        scale = 1.0 / (factor + 1.05);

        if (p == 3) {
            r0 = 0.25;
            limit = 8.2;
        } else if (p == 5) {
            r0 = 0.38;
            limit = 9.05;
        } else {
            r0 = 0.25;
            limit = 8.2;
        }

        primitive_root = find_primitive_root(p);
        teich_re.assign(static_cast<std::size_t>(p), 0.0);
        teich_im.assign(static_cast<std::size_t>(p), 0.0);
        residue_order.reserve(static_cast<std::size_t>(p - 1));
        digits_all.reserve(static_cast<std::size_t>(p));
        digits_all.push_back(0);

        for (int k = 0; k < p - 1; ++k) {
            const int r = static_cast<int>(pow_mod(static_cast<u64>(primitive_root), static_cast<u64>(k), p_u64));
            const int d_bal = (r > half) ? (r - p) : r;
            const double angle = (2.0 * kPi * static_cast<double>(k)) / static_cast<double>(p - 1);
            teich_re[r] = std::cos(angle);
            teich_im[r] = std::sin(angle);
            residue_order.push_back(d_bal);
            digits_all.push_back(d_bal);
        }
    }

    int classify_region(u64 x, u64 y) const noexcept {
        const bool x_div = (x % p_u64) == 0;
        const bool y_div = (y % p_u64) == 0;
        if (x_div && !y_div) return 0; // center
        if (!x_div && !y_div) return 1; // unit
        return 2; // inf
    }

    u64 affine_value(u64 x, u64 y) const {
        return mul_mod(x, mod_inv(y, mod), mod);
    }

    u64 inverse_value(u64 x, u64 y) const {
        return mul_mod(y, mod_inv(x, mod), mod);
    }

    double teich_re_bal(int d_bal) const noexcept {
        const int r = (d_bal < 0) ? (d_bal + p) : d_bal;
        return teich_re[r];
    }

    double teich_im_bal(int d_bal) const noexcept {
        const int r = (d_bal < 0) ? (d_bal + p) : d_bal;
        return teich_im[r];
    }

    EmbedResult embed_point(u64 x, u64 y, int depth_override = -1) const {
        const int depth = (depth_override > 0) ? depth_override : embed_depth;
        const int region = classify_region(x, y);
        const double anchor_r = 220.0 * limit;

        if (region == 0 || region == 1) {
            u64 cur = affine_value(x, y);
            const u64 r0_mod = cur % p_u64;
            const int d0 = (static_cast<int>(r0_mod) > half) ? (static_cast<int>(r0_mod) - p) : static_cast<int>(r0_mod);
            cur = (d0 >= 0) ? ((cur - static_cast<u64>(d0)) / p_u64) : ((cur + static_cast<u64>(-d0)) / p_u64);

            double re = (region == 1) ? teich_re_bal(d0) : 0.0;
            double im = (region == 1) ? teich_im_bal(d0) : 0.0;
            double r = r0;
            for (int i = 1; i <= depth; ++i) {
                const double r_sub = r * scale;
                const double rho = r_sub * factor;
                const int rem = static_cast<int>(cur % p_u64);
                const int d = (rem > half) ? (rem - p) : rem;
                cur = (d >= 0) ? ((cur - static_cast<u64>(d)) / p_u64) : ((cur + static_cast<u64>(-d)) / p_u64);
                if (d != 0) {
                    re += rho * teich_re[rem];
                    im += rho * teich_im[rem];
                }
                r = r_sub;
            }
            return {static_cast<float>(re), static_cast<float>(im), static_cast<float>(r), 0, static_cast<uint8_t>(region)};
        }

        // region == 2 (bosque ∞)
        const u64 w = inverse_value(x, y);
        if (w == 0) {
            return {static_cast<float>(anchor_r), 0.0f, 0.0f, 1, 2};
        }
        u64 cur = w / p_u64; // primer dígito es 0 porque p | w
        double zw_re = 0.0;
        double zw_im = 0.0;
        double rw = r0;
        for (int i = 1; i <= depth; ++i) {
            const double r_sub = rw * scale;
            const double rho = r_sub * factor;
            const int rem = static_cast<int>(cur % p_u64);
            const int d = (rem > half) ? (rem - p) : rem;
            cur = (d >= 0) ? ((cur - static_cast<u64>(d)) / p_u64) : ((cur + static_cast<u64>(-d)) / p_u64);
            if (d != 0) {
                zw_re += rho * teich_re[rem];
                zw_im += rho * teich_im[rem];
            }
            rw = r_sub;
        }
        const double n2 = zw_re * zw_re + zw_im * zw_im;
        if (n2 < 1e-18) {
            return {static_cast<float>(anchor_r), 0.0f, 0.0f, 1, 2};
        }
        const double inv_re = zw_re / n2;
        const double inv_im = -zw_im / n2;
        const double r_inv = rw / n2;
        const double abs_inv = std::hypot(inv_re, inv_im);
        if (abs_inv > 250.0 * limit) {
            const double s = anchor_r / abs_inv;
            return {static_cast<float>(inv_re * s), static_cast<float>(inv_im * s), 0.0f, 1, 2};
        }
        return {static_cast<float>(inv_re), static_cast<float>(inv_im), static_cast<float>(r_inv), 0, 2};
    }

    std::string format_padic(u64 x, u64 y, int n_digits = 5) const {
        const int region = classify_region(x, y);
        const std::string sep = (p >= 10) ? "," : "";
        auto fmt_u = [&](u64 val) {
            std::vector<int> digs;
            digs.reserve(static_cast<std::size_t>(n_digits));
            u64 cur = val;
            for (int i = 0; i < n_digits; ++i) {
                digs.push_back(static_cast<int>(cur % p_u64));
                cur /= p_u64;
            }
            std::ostringstream oss;
            oss << "...";
            for (int i = n_digits - 1; i >= 0; --i) {
                oss << digs[i];
                if (i > 0 && !sep.empty()) oss << sep;
            }
            oss << "_" << p;
            return oss.str();
        };
        if (region == 2) {
            const u64 w = inverse_value(x, y);
            if (w == 0) return "inf";
            return "1/(" + fmt_u(w) + ")";
        }
        return fmt_u(affine_value(x, y));
    }
};

// ---------------------------------------------------------------------------
// Muestreo masivo paralelo de bolas p-ádicas y cálculo paralelo de órbitas
// ---------------------------------------------------------------------------

struct BallInitData {
    std::vector<u64> x;
    std::vector<u64> y;
    std::vector<float> re0;
    std::vector<float> im0;
    std::vector<uint8_t> at_inf0;
    std::vector<float> r;
    std::vector<float> g;
    std::vector<float> b;
    std::vector<uint8_t> region0;
    std::vector<int8_t> sector_idx;
    std::vector<float> color_v;
    std::vector<uint8_t> lod_level;
    std::size_t size() const noexcept { return x.size(); }
};

struct OrbitData {
    std::size_t n_pts = 0;
    int n_iters = 0;
    int steps = 0;
    // Layout [step * n_pts + idx]
    std::vector<float> pos_re;
    std::vector<float> pos_im;
    std::vector<uint8_t> at_inf;
    // Estado homogéneo normalizado exacto en el último paso (n_iters) para extensión incremental
    std::vector<u64> last_x;
    std::vector<u64> last_y;
};

inline int sample_depth_for(int p, DensityTier tier) noexcept {
    if (tier == DensityTier::Fast) {
        if (p == 3) return 8;   // 32,805
        if (p == 5) return 5;   // 28,125
        if (p == 7) return 4;   // 31,213
        if (p == 11) return 3;  // 27,951
        return 3;               // p=13 -> 54,925
    }
    if (tier == DensityTier::Massive) {
        if (p == 3) return 11;  // 885,735
        if (p == 5) return 7;   // 703,125
        if (p == 7) return 6;   // 1,529,437
        if (p == 11) return 4;  // 307,461
        return 4;               // p=13 -> 714,025
    }
    // DensityTier::High (por defecto)
    if (p == 3) return 10;      // 295,245
    if (p == 5) return 6;       // 140,625
    if (p == 7) return 5;       // 218,491
    if (p == 11) return 4;      // 307,461
    return 3;                   // p=13 -> 54,925
}

inline BallInitData sample_initial_balls_depth(
    const PadicGeometry& geom,
    int depth,
    ColorScheme scheme,
    ThreadPool& pool
) {
    const int p = geom.p;
    const int d1 = std::max(1, depth);
    const int d2 = std::max(1, depth - 1);
    const int d3 = std::max(1, depth - 2);
    auto pow_sz = [&](int e) {
        std::size_t r = 1;
        for (int i = 0; i < e; ++i) r *= static_cast<std::size_t>(p);
        return r;
    };
    const std::size_t per_d1 = pow_sz(d1);
    const std::size_t per_d2 = pow_sz(d2);
    const std::size_t per_d3 = pow_sz(d3);

    // Discos: p en Z_p (centro + unidades) + (p-1) en capa 1, 2 y 3 del bosque inf
    const std::size_t n_zp = static_cast<std::size_t>(p);
    const std::size_t n_inf = static_cast<std::size_t>(p - 1);
    const std::size_t total_disks = n_zp + 3 * n_inf;

    std::vector<std::size_t> offsets(total_disks, 0);
    std::vector<std::size_t> counts(total_disks, 0);
    std::vector<int> depths(total_disks, d1);
    std::size_t total = 0;
    for (std::size_t disk = 0; disk < total_disks; ++disk) {
        offsets[disk] = total;
        if (disk < n_zp + n_inf) {
            counts[disk] = per_d1;
            depths[disk] = d1;
        } else if (disk < n_zp + 2 * n_inf) {
            counts[disk] = per_d2;
            depths[disk] = d2;
        } else {
            counts[disk] = per_d3;
            depths[disk] = d3;
        }
        total += counts[disk];
    }

    BallInitData out;
    out.x.resize(total);
    out.y.resize(total);
    out.re0.resize(total);
    out.im0.resize(total);
    out.at_inf0.resize(total);
    out.r.resize(total);
    out.g.resize(total);
    out.b.resize(total);
    out.region0.resize(total);
    out.sector_idx.resize(total);
    out.color_v.resize(total);
    out.lod_level.resize(total);

    pool.parallel_for_range(total_disks, [&](std::size_t d_begin, std::size_t d_end) {
        const u64 mod = geom.mod;
        for (std::size_t disk = d_begin; disk < d_end; ++disk) {
            int region = 0;
            int sector = -1;
            u64 base_val = 0;
            int start_pow = 1;
            if (disk == 0) {
                region = 0;
                sector = -1;
                base_val = 0;
                start_pow = 1;
            } else if (disk < n_zp) {
                region = 1;
                sector = static_cast<int>(disk - 1);
                base_val = norm_mod_i128(geom.residue_order[sector], mod);
                start_pow = 1;
            } else {
                region = 2;
                const std::size_t rel = disk - n_zp;
                const int inf_layer = static_cast<int>(rel / n_inf) + 1; // 1, 2 o 3
                sector = static_cast<int>(rel % n_inf);
                start_pow = inf_layer + 1;
                const u64 p_layer = geom.pow_p[std::min(inf_layer, geom.prec)];
                base_val = mul_mod(norm_mod_i128(geom.residue_order[sector], mod), p_layer, mod);
            }

            const std::size_t offset = offsets[disk];
            const std::size_t per_disk = counts[disk];
            const int d_lim = depths[disk];
            for (std::size_t i = 0; i < per_disk; ++i) {
                std::size_t tmp = i;
                u64 val = base_val;
                float v_a = 0.0f;
                float v_b = 1.0f;
                uint8_t lod = 0;
                for (int lv = 0; lv < d_lim; ++lv) {
                    const int branch = static_cast<int>(tmp % static_cast<std::size_t>(p));
                    tmp /= static_cast<std::size_t>(p);
                    if (branch != 0) lod = static_cast<uint8_t>(lv + 1);
                    const int d = geom.digits_all[branch];
                    if (d != 0 && start_pow + lv <= geom.prec) {
                        const u64 step_p = geom.pow_p[start_pow + lv];
                        val = d > 0 ? add_mod(val, mul_mod(static_cast<u64>(d), step_p, mod), mod)
                                    : sub_mod(val, mul_mod(static_cast<u64>(-d), step_p, mod), mod);
                    }
                    const float mid = 0.5f * (v_a + v_b);
                    if (branch == 0) {
                        v_b = mid;
                    } else {
                        const float sub_step = (v_b - mid) / static_cast<float>(p - 1);
                        v_a = mid + static_cast<float>(branch - 1) * sub_step;
                        v_b = v_a + sub_step;
                    }
                }
                const float v_col = 0.5f * (v_a + v_b);
                const Rgb c = color_for_ball(scheme, region, sector, p, v_col);
                const std::size_t idx = offset + i;
                if (region == 2) {
                    out.x[idx] = 1;
                    out.y[idx] = val;
                } else {
                    out.x[idx] = val;
                    out.y[idx] = 1;
                }
                const EmbedResult e0 = geom.embed_point(out.x[idx], out.y[idx]);
                out.re0[idx] = e0.re;
                out.im0[idx] = e0.im;
                out.at_inf0[idx] = e0.at_inf;
                out.r[idx] = c.r;
                out.g[idx] = c.g;
                out.b[idx] = c.b;
                out.region0[idx] = static_cast<uint8_t>(region);
                out.sector_idx[idx] = static_cast<int8_t>(sector);
                out.color_v[idx] = v_col;
                out.lod_level[idx] = lod;
            }
        }
    });

    return out;
}

inline BallInitData sample_initial_balls_parallel(
    const PadicGeometry& geom,
    DensityTier tier,
    ColorScheme scheme,
    ThreadPool& pool
) {
    return sample_initial_balls_depth(geom, sample_depth_for(geom.p, tier), scheme, pool);
}

inline void recolor_balls_parallel(BallInitData& balls, const PadicGeometry& geom, ColorScheme scheme, ThreadPool& pool) {
    const std::size_t n = balls.size();
    const int p = geom.p;
    pool.parallel_for_range(n, [&](std::size_t b, std::size_t e) {
        for (std::size_t i = b; i < e; ++i) {
            const Rgb c = color_for_ball(scheme, balls.region0[i], balls.sector_idx[i], p, balls.color_v[i]);
            balls.r[i] = c.r;
            balls.g[i] = c.g;
            balls.b[i] = c.b;
        }
    });
}

template <typename EvalHomogFn>
inline OrbitData compute_orbits_parallel(
    const BallInitData& balls,
    const PadicGeometry& geom,
    EvalHomogFn&& eval_homog,
    int n_iters,
    ThreadPool& pool
) {
    OrbitData out;
    out.n_pts = balls.size();
    out.n_iters = n_iters;
    out.steps = n_iters + 1;
    const std::size_t total = out.n_pts * static_cast<std::size_t>(out.steps);
    out.pos_re.resize(total);
    out.pos_im.resize(total);
    out.at_inf.resize(total);
    out.last_x.resize(out.n_pts);
    out.last_y.resize(out.n_pts);

    const u64 p_u64 = geom.p_u64;
    const u64 mod = geom.mod;
    const int prec = geom.prec;
    const std::size_t n_pts = out.n_pts;

    // Cada hilo avanza la órbita completa de su bloque de bolas (100% en registros/L1 cache)
    pool.parallel_for_range(n_pts, [&](std::size_t b, std::size_t e) {
        for (std::size_t i = b; i < e; ++i) {
            u64 cx = balls.x[i];
            u64 cy = balls.y[i];
            normalize_homogeneous(cx, cy, p_u64, mod, prec);
            for (int s = 0; s <= n_iters; ++s) {
                const std::size_t slot = static_cast<std::size_t>(s) * n_pts + i;
                if (s == 0) {
                    out.pos_re[slot] = balls.re0[i];
                    out.pos_im[slot] = balls.im0[i];
                    out.at_inf[slot] = balls.at_inf0[i];
                } else {
                    const EmbedResult emb = geom.embed_point(cx, cy);
                    out.pos_re[slot] = emb.re;
                    out.pos_im[slot] = emb.im;
                    out.at_inf[slot] = emb.at_inf;
                }
                if (s < n_iters) {
                    u64 nx = 0, ny = 0;
                    eval_homog(cx, cy, mod, nx, ny);
                    normalize_homogeneous(nx, ny, p_u64, mod, prec);
                    cx = nx;
                    cy = ny;
                }
            }
            out.last_x[i] = cx;
            out.last_y[i] = cy;
        }
    });

    return out;
}

template <typename EvalHomogFn>
inline void extend_orbits_one_step_parallel(
    OrbitData& orbits,
    const PadicGeometry& geom,
    EvalHomogFn&& eval_homog,
    ThreadPool& pool
) {
    if (orbits.n_pts == 0 || orbits.last_x.size() != orbits.n_pts || orbits.last_y.size() != orbits.n_pts) {
        return;
    }
    const std::size_t n_pts = orbits.n_pts;
    orbits.n_iters += 1;
    orbits.steps = orbits.n_iters + 1;
    const std::size_t new_off = static_cast<std::size_t>(orbits.n_iters) * n_pts;
    orbits.pos_re.resize(new_off + n_pts);
    orbits.pos_im.resize(new_off + n_pts);
    orbits.at_inf.resize(new_off + n_pts);

    const u64 p_u64 = geom.p_u64;
    const u64 mod = geom.mod;
    const int prec = geom.prec;

    pool.parallel_for_range(n_pts, [&](std::size_t b, std::size_t e) {
        for (std::size_t i = b; i < e; ++i) {
            u64 nx = 0, ny = 0;
            eval_homog(orbits.last_x[i], orbits.last_y[i], mod, nx, ny);
            normalize_homogeneous(nx, ny, p_u64, mod, prec);
            orbits.last_x[i] = nx;
            orbits.last_y[i] = ny;
            const EmbedResult emb = geom.embed_point(nx, ny);
            orbits.pos_re[new_off + i] = emb.re;
            orbits.pos_im[new_off + i] = emb.im;
            orbits.at_inf[new_off + i] = emb.at_inf;
        }
    });
}

inline std::vector<BackdropCircle> generate_backdrop_circles(
    const PadicGeometry& geom,
    ColorScheme scheme,
    int bg_depth_override = -1
) {
    const int base_depth = (bg_depth_override > 0)
        ? bg_depth_override
        : (geom.p == 3 ? 6 : geom.p == 5 ? 4 : geom.p == 7 ? 3 : 2);
    const int inf_cap = geom.p == 3 ? 7 : geom.p == 5 ? 5 : geom.p == 7 ? 4 : 3;
    const int inf_depth = std::min(inf_cap, base_depth + 1);
    const double max_r = 18.0 * geom.limit;
    std::vector<BackdropCircle> out;

    auto rec = [&](auto&& self, int curr, double cx, double cy, double r, float va, float vb,
                   int layer, int lobe, int lv, bool invert, bool track_lobe) -> void {
        if (curr == 0) return;
        const double r_sub = r * geom.scale;
        const double rho = r_sub * geom.factor;
        const float mid = 0.5f * (va + vb);
        const Rgb rgb = color_for_ball(scheme, layer, lobe, geom.p, 0.35f + 0.65f * mid);

        if (!invert) {
            out.push_back({static_cast<float>(cx), static_cast<float>(cy), static_cast<float>(r_sub), rgb, layer});
        } else {
            const double d2 = cx * cx + cy * cy;
            const double denom = d2 - r_sub * r_sub;
            if (std::abs(denom) > 1e-6) {
                const double icx = cx / denom;
                const double icy = -cy / denom;
                const double ir = std::abs(r_sub / denom);
                if (ir < 250.0 && std::abs(std::hypot(icx, icy) - ir) < max_r) {
                    out.push_back({static_cast<float>(icx), static_cast<float>(icy), static_cast<float>(ir), rgb, layer});
                }
            }
        }
        self(self, curr - 1, cx, cy, r_sub, va, mid, layer, lobe, lv + 1, invert, track_lobe);
        const float sub_step = (vb - mid) / static_cast<float>(geom.p - 1);
        for (int k = 0; k < geom.p - 1; ++k) {
            const int d_bal = geom.residue_order[k];
            const double ncx = cx + rho * geom.teich_re_bal(d_bal);
            const double ncy = cy + rho * geom.teich_im_bal(d_bal);
            const int next_lobe = (track_lobe && lv == 0) ? k : lobe;
            self(self, curr - 1, ncx, ncy, r_sub, mid + k * sub_step, mid + (k + 1) * sub_step,
                 layer, next_lobe, lv + 1, invert, track_lobe);
        }
    };

    rec(rec, base_depth, 0.0, 0.0, geom.r0, 0.0f, 1.0f, 0, -1, 0, false, false);
    for (int k = 0; k < geom.p - 1; ++k) {
        const int d_bal = geom.residue_order[k];
        rec(rec, base_depth, geom.teich_re_bal(d_bal), geom.teich_im_bal(d_bal), geom.r0, 0.0f, 1.0f, 1, k, 0, false, false);
    }
    rec(rec, inf_depth, 0.0, 0.0, geom.r0, 0.0f, 1.0f, 2, -1, 0, true, true);
    return out;
}

} // namespace qp
