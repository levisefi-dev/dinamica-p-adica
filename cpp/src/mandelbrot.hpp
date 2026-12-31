#pragma once

#include "padic.hpp"
#include "thread_pool.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

namespace qp {

enum class MandelColorMode {
    PeriodModP = 0,  // Por período del ciclo (mod p)
    PeriodModP2 = 1, // Por período del ciclo (mod p²)
    PeriodModP3 = 2, // Por período del ciclo (mod p³)
    CycleType = 3    // Por tipo de ciclo (atractor / indiferente)
};

enum class MandelCategory : uint8_t {
    Escape = 0,
    Attr1 = 1,
    Attr2 = 2,
    Attr3 = 3,
    AttrK = 4,
    Indiff = 5,
    IndiffId = 6 // λ ≡ 1 mod p
};

struct MandelClass {
    MandelCategory category = MandelCategory::Escape;
    int preperiod = 0;
    int period = 0;
    int period_p2 = 0;
    int period_p3 = 0;
    int lambda_mod_p = -1;
    int mult_order = 0;
    int depth_val = 0;
    bool is_superattracting = false;
    Rgb type_rgb{0.3f, 0.35f, 0.45f};
    std::vector<std::pair<u64, u64>> crit_orbit;
};

inline float hue_for_period(int per) noexcept {
    switch (per) {
        case 1: return 42.0f / 360.0f;
        case 2: return 332.0f / 360.0f;
        case 3: return 145.0f / 360.0f;
        case 4: return 188.0f / 360.0f;
        case 5: return 24.0f / 360.0f;
        case 6: return 262.0f / 360.0f;
        case 7: return 300.0f / 360.0f;
        case 8: return 208.0f / 360.0f;
        case 9: return 84.0f / 360.0f;
        case 10: return 354.0f / 360.0f;
        case 12: return 168.0f / 360.0f;
        case 14: return 280.0f / 360.0f;
        case 15: return 196.0f / 360.0f;
        default: {
            float h = std::fmod(static_cast<float>(per) * 0.61803398875f + 0.17f, 1.0f);
            return h < 0.0f ? h + 1.0f : h;
        }
    }
}

inline Rgb color_for_mandel(const MandelClass& cls, MandelColorMode mode) noexcept {
    if (mode == MandelColorMode::CycleType || cls.category == MandelCategory::Escape) {
        return cls.type_rgb;
    }
    const float glow = std::clamp(static_cast<float>(cls.depth_val - 1) / 5.0f, 0.0f, 1.0f);
    const bool is_attr = (cls.preperiod == 0);
    if (mode == MandelColorMode::PeriodModP3) {
        const int per = cls.period_p3 > 0 ? cls.period_p3 : cls.period;
        return hsv_to_rgb(hue_for_period(per), is_attr ? (0.88f - 0.30f * glow) : (0.74f - 0.24f * glow),
                          is_attr ? (0.74f + 0.26f * glow) : (0.68f + 0.32f * glow));
    }
    if (mode == MandelColorMode::PeriodModP2) {
        const int per = cls.period_p2 > 0 ? cls.period_p2 : cls.period;
        return hsv_to_rgb(hue_for_period(per), is_attr ? (0.88f - 0.30f * glow) : (0.72f - 0.24f * glow),
                          is_attr ? (0.74f + 0.26f * glow) : (0.68f + 0.32f * glow));
    }
    return hsv_to_rgb(hue_for_period(cls.period), is_attr ? (0.90f - 0.32f * glow) : (0.58f - 0.22f * glow),
                      is_attr ? (0.72f + 0.28f * glow) : (0.68f + 0.30f * glow));
}

// Tablas thread_local para detección exacta de ciclo sin asignaciones y 100% thread-safe.
inline int exact_cycle_period_mod(int c_mod, int M) {
    thread_local std::vector<int32_t> stamp;
    thread_local std::vector<int32_t> step_arr;
    thread_local int32_t stamp_id = 1;
    if (static_cast<int>(stamp.size()) < M) {
        stamp.assign(static_cast<std::size_t>(M + 64), 0);
        step_arr.assign(static_cast<std::size_t>(M + 64), 0);
    }
    ++stamp_id;
    if (stamp_id > 0x70000000) {
        std::fill(stamp.begin(), stamp.end(), 0);
        stamp_id = 1;
    }
    const int32_t id = stamp_id;
    int z = 0;
    int st = 0;
    while (stamp[static_cast<std::size_t>(z)] != id) {
        stamp[static_cast<std::size_t>(z)] = id;
        step_arr[static_cast<std::size_t>(z)] = st;
        z = static_cast<int>((static_cast<std::int64_t>(z) * z + c_mod) % M);
        ++st;
    }
    return st - step_arr[static_cast<std::size_t>(z)];
}

inline int mult_order_mod_p(int lambda, int p) noexcept {
    if (lambda <= 0 || lambda % p == 0) return 0;
    int cur = lambda % p;
    int ord = 1;
    while (cur != 1 && ord < p) {
        cur = (cur * lambda) % p;
        ++ord;
    }
    return ord;
}

inline MandelClass classify_quad_param(u64 xc, u64 yc, const PadicGeometry& geom, bool include_orbit = true) {
    MandelClass out;
    const int p = geom.p;
    const u64 p_u64 = geom.p_u64;
    const u64 mod = geom.mod;
    const int prec = geom.prec;

    u64 nx = xc, ny = yc;
    normalize_homogeneous(nx, ny, p_u64, mod, prec);

    if (include_orbit) {
        out.crit_orbit.reserve(11);
        out.crit_orbit.emplace_back(0ULL, 1ULL);
        u64 ox = 0, oy = 1;
        for (int s = 0; s < 10; ++s) {
            const u64 y2 = mul_mod(oy, oy, mod);
            u64 rx = add_mod(mul_mod(mul_mod(ox, ox, mod), ny, mod), mul_mod(nx, y2, mod), mod);
            u64 ry = mul_mod(y2, ny, mod);
            normalize_homogeneous(rx, ry, p_u64, mod, prec);
            ox = rx; oy = ry;
            out.crit_orbit.emplace_back(ox, oy);
        }
    }

    if (geom.classify_region(nx, ny) == 2) {
        const u64 w = geom.inverse_value(nx, ny);
        const int vw = (w == 0) ? (prec + 1) : vp_u64(w, p_u64, prec);
        const float glow = std::min(1.0f, static_cast<float>(vw) / 4.0f);
        out.category = MandelCategory::Escape;
        out.depth_val = vw;
        out.type_rgb = hsv_to_rgb(212.0f / 360.0f, 0.42f - 0.14f * glow, 0.36f + 0.30f * glow);
        return out;
    }

    const u64 c_val = geom.affine_value(nx, ny);
    const int c_mod_p = static_cast<int>(c_val % p_u64);

    thread_local std::vector<int32_t> stamp_p;
    thread_local std::vector<int32_t> step_p;
    thread_local int32_t sid_p = 1;
    if (static_cast<int>(stamp_p.size()) < p) {
        stamp_p.assign(static_cast<std::size_t>(p + 8), 0);
        step_p.assign(static_cast<std::size_t>(p + 8), 0);
    }
    ++sid_p;
    if (sid_p > 0x70000000) { std::fill(stamp_p.begin(), stamp_p.end(), 0); sid_p = 1; }
    int red_orbit[32];
    int len = 0;
    int z = 0;
    while (stamp_p[z] != sid_p) {
        stamp_p[z] = sid_p;
        step_p[z] = len;
        red_orbit[len++] = z;
        z = (z * z + c_mod_p) % p;
    }
    const int mu = step_p[z];
    const int k = len - mu;
    int lambda = 1;
    for (int j = 0; j < k; ++j) {
        lambda = (lambda * ((2 * red_orbit[mu + j]) % p)) % p;
    }

    out.preperiod = mu;
    out.period = k;
    out.lambda_mod_p = lambda;

    if (mu == 0) {
        u64 fk0 = 0;
        for (int j = 0; j < k; ++j) fk0 = add_mod(mul_mod(fk0, fk0, mod), c_val, mod);
        const int dval = vp_u64(fk0, p_u64, prec);
        const float glow = std::clamp(static_cast<float>(dval - 1) / 5.0f, 0.0f, 1.0f);
        out.period_p2 = k;
        out.period_p3 = k;
        out.depth_val = dval;
        out.is_superattracting = (dval >= prec);
        float hue = 42.0f / 360.0f;
        if (k == 1) { out.category = MandelCategory::Attr1; hue = 42.0f / 360.0f; }
        else if (k == 2) { out.category = MandelCategory::Attr2; hue = 332.0f / 360.0f; }
        else if (k == 3) { out.category = MandelCategory::Attr3; hue = 148.0f / 360.0f; }
        else { out.category = MandelCategory::AttrK; hue = static_cast<float>(16 + ((k - 4) * 14) % 40) / 360.0f; }
        out.type_rgb = hsv_to_rgb(hue, 0.88f - 0.34f * glow, 0.66f + 0.34f * glow);
        return out;
    }

    const int p2 = p * p;
    const int p3 = p2 * p;
    out.period_p2 = exact_cycle_period_mod(static_cast<int>(c_val % static_cast<u64>(p2)), p2);
    out.period_p3 = exact_cycle_period_mod(static_cast<int>(c_val % static_cast<u64>(p3)), p3);

    u64 z_mu = 0, z_cur = 0;
    for (int j = 1; j <= mu + k; ++j) {
        z_cur = add_mod(mul_mod(z_cur, z_cur, mod), c_val, mod);
        if (j == mu) z_mu = z_cur;
    }
    const u64 diff = sub_mod(z_cur, z_mu, mod);
    const int dval = vp_u64(diff, p_u64, prec);
    const float glow = std::clamp(static_cast<float>(dval - 1) / 5.0f, 0.0f, 1.0f);
    const int ord = mult_order_mod_p(lambda, p);
    out.depth_val = dval;
    out.mult_order = ord;
    if (lambda == 1) {
        out.category = MandelCategory::IndiffId;
        out.type_rgb = hsv_to_rgb(188.0f / 360.0f, 0.82f - 0.36f * glow, 0.68f + 0.32f * glow);
    } else {
        out.category = MandelCategory::Indiff;
        const float hue = static_cast<float>(254 + ((ord - 2) * 12) % 36) / 360.0f;
        out.type_rgb = hsv_to_rgb(hue, 0.78f - 0.34f * glow, 0.64f + 0.36f * glow);
    }
    return out;
}

inline std::string format_mandel_label(const MandelClass& cls) {
    if (cls.category == MandelCategory::Escape) return "Escapa a inf (|c|_p > 1)";
    std::ostringstream oss;
    if (cls.preperiod == 0) {
        oss << (cls.is_superattracting ? "Centro superatractor" : "Ciclo atractor") << " - k = " << cls.period;
    } else if (cls.lambda_mod_p == 1) {
        oss << "Ciclo indiferente (lambda = 1 mod p) - k = " << cls.period;
    } else {
        oss << "Ciclo indiferente (ord " << cls.mult_order << ") - k = " << cls.period;
    }
    return oss.str();
}

// Levantamiento cuadrático de Newton-Hensel para c³ + 2c² + c + 1 = 0 (centro superatractor k = 3)
inline bool find_period3_center(const PadicGeometry& geom, u64& out_c) {
    const int p = geom.p;
    int root0 = -1;
    for (int c = 1; c < p; ++c) {
        const int h = (c * c * c + 2 * c * c + c + 1) % p;
        const int dh = (3 * c * c + 4 * c + 1) % p;
        if (h == 0 && dh != 0) { root0 = c; break; }
    }
    if (root0 < 0) return false;

    u64 x = static_cast<u64>(root0);
    u64 cur_mod = geom.p_u64;
    while (cur_mod < geom.mod) {
        const u128 next_128 = static_cast<u128>(cur_mod) * static_cast<u128>(cur_mod);
        const u64 next_mod = (next_128 > geom.mod) ? geom.mod : static_cast<u64>(next_128);
        const u64 x2 = mul_mod(x, x, next_mod);
        const u64 x3 = mul_mod(x2, x, next_mod);
        const u64 h = add_mod(add_mod(x3, mul_mod(2, x2, next_mod), next_mod), add_mod(x, 1 % next_mod, next_mod), next_mod);
        const u64 dh = add_mod(add_mod(mul_mod(3, x2, next_mod), mul_mod(4, x, next_mod), next_mod), 1 % next_mod, next_mod);
        x = sub_mod(x, mul_mod(h, mod_inv(dh, next_mod), next_mod), next_mod);
        cur_mod = next_mod;
    }
    out_c = x;
    return true;
}

struct MandelbrotData {
    std::vector<u64> x, y;
    std::vector<float> re, im;
    std::vector<uint8_t> is_hot;
    std::vector<MandelClass> cls;
    std::size_t size() const noexcept { return x.size(); }

    int pick_nearest(float wx, float wy, float max_dist) const noexcept {
        float best_d2 = max_dist * max_dist;
        int best = -1;
        for (std::size_t i = 0; i < re.size(); ++i) {
            const float dx = re[i] - wx;
            const float dy = im[i] - wy;
            const float d2 = dx * dx + dy * dy;
            if (d2 < best_d2) {
                best_d2 = d2;
                best = static_cast<int>(i);
            }
        }
        return best;
    }
};

inline int mandel_depth_for(int p, DensityTier tier) noexcept {
    if (tier == DensityTier::Fast) {
        if (p == 3) return 7;   // 6,561 en Z_3
        if (p == 5) return 4;   // 3,125 en Z_5
        if (p == 7) return 3;   // 2,401 en Z_7
        return 2;               // p=11 -> 1,331; p=13 -> 2,197
    }
    if (tier == DensityTier::Massive) {
        if (p == 3) return 10;  // 177,147 en Z_3
        if (p == 5) return 6;   // 78,125 en Z_5
        if (p == 7) return 5;   // 117,649 en Z_7
        return 3;               // p=11 -> 14,641; p=13 -> 28,561
    }
    // High
    if (p == 3) return 8;       // 19,683 en Z_3
    if (p == 5) return 5;       // 15,625 en Z_5
    if (p == 7) return 4;       // 16,807 en Z_7
    return 3;                   // p=11 -> 14,641; p=13 -> 28,561
}

inline MandelbrotData sample_mandelbrot_parallel(const PadicGeometry& geom, DensityTier tier, ThreadPool& pool) {
    const int p = geom.p;
    const int zp_depth = mandel_depth_for(p, tier);
    const int inf_depth = std::max(1, zp_depth - 1);

    std::size_t per_zp = 1;
    for (int i = 0; i < zp_depth; ++i) per_zp *= static_cast<std::size_t>(p);
    std::size_t per_inf = 1;
    for (int i = 0; i < inf_depth; ++i) per_inf *= static_cast<std::size_t>(p);

    const std::size_t zp_count = static_cast<std::size_t>(p) * per_zp;
    const std::size_t inf_count = static_cast<std::size_t>(p - 1) * per_inf;
    const std::size_t total = zp_count + inf_count;

    MandelbrotData out;
    out.x.resize(total);
    out.y.resize(total);
    out.re.resize(total);
    out.im.resize(total);
    out.is_hot.resize(total);
    out.cls.resize(total);

    const std::size_t total_disks = static_cast<std::size_t>(2 * p - 1);
    pool.parallel_for_range(total_disks, [&](std::size_t d_begin, std::size_t d_end) {
        const u64 p_u64 = geom.p_u64;
        const u64 mod = geom.mod;
        for (std::size_t disk = d_begin; disk < d_end; ++disk) {
            const bool is_inf = (disk >= static_cast<std::size_t>(p));
            const std::size_t per_d = is_inf ? per_inf : per_zp;
            const int d_lim = is_inf ? inf_depth : zp_depth;
            const int start_pow = is_inf ? 2 : 1;
            std::size_t offset = 0;
            u64 base_val = 0;

            if (disk == 0) {
                offset = 0;
                base_val = 0;
            } else if (!is_inf) {
                offset = disk * per_zp;
                base_val = norm_mod_i128(geom.residue_order[disk - 1], mod);
            } else {
                const std::size_t k = disk - static_cast<std::size_t>(p);
                offset = zp_count + k * per_inf;
                base_val = norm_mod_i128(static_cast<i128>(geom.residue_order[k]) * static_cast<i128>(p_u64), mod);
            }

            for (std::size_t i = 0; i < per_d; ++i) {
                std::size_t tmp = i;
                u64 val = base_val;
                for (int lv = 0; lv < d_lim; ++lv) {
                    const int branch = static_cast<int>(tmp % static_cast<std::size_t>(p));
                    tmp /= static_cast<std::size_t>(p);
                    const int d = geom.digits_all[branch];
                    if (d != 0) {
                        const u64 sp = geom.pow_p[start_pow + lv];
                        val = d > 0 ? add_mod(val, mul_mod(static_cast<u64>(d), sp, mod), mod)
                                    : sub_mod(val, mul_mod(static_cast<u64>(-d), sp, mod), mod);
                    }
                }
                const u64 X = is_inf ? 1ULL : val;
                const u64 Y = is_inf ? val : 1ULL;
                const EmbedResult emb = geom.embed_point(X, Y);
                const MandelClass c = classify_quad_param(X, Y, geom, false);
                const std::size_t idx = offset + i;
                out.x[idx] = X;
                out.y[idx] = Y;
                out.re[idx] = emb.re;
                out.im[idx] = emb.im;
                out.is_hot[idx] = (!is_inf && c.depth_val >= 3) ? 1 : 0;
                out.cls[idx] = c;
            }
        }
    });

    return out;
}

} // namespace qp
