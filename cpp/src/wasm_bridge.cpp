#include "eulerian.hpp"
#include "mandelbrot.hpp"
#include "padic.hpp"
#include "parser.hpp"
#include "presets.hpp"
#include "thread_pool.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <sstream>
#include <string>
#include <vector>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define QP_EXPORT extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define QP_EXPORT extern "C"
#endif

namespace {

using namespace qp;

struct WasmState {
    ThreadPool pool;
    PadicGeometry geom{5};
    ColorScheme scheme = ColorScheme::Sectors;
    int web_density = 1; // 0 = Media, 1 = Alta (defecto), 2 = Max

    BallInitData balls;
    OrbitData orbits;
    EulerianData euler;
    bool orbits_valid = false;
    bool euler_valid = false;

    std::vector<float> particle_buf; // 8 floats/pt: x0,y0,x1,y1,r,g,b,flags
    std::vector<float> backdrop_buf; // 6 floats/vert: x,y,r,g,b,a

    std::string status_str;
    std::string error_str;
    std::string orbit_str;
    int last_degree = 0;
    int last_used_mask = 0; // bit0=a, bit1=b, bit2=c
};

static WasmState g_st;

static int web_sample_depth(int p, int web_density) noexcept {
    if (web_density <= 0) {
        // Media (~2.5K - 5.6K pts): ultra instantanea
        if (p == 3) return 6;  // 3,645
        if (p == 5) return 4;  // 5,625
        if (p == 7) return 3;  // 4,459
        if (p == 11) return 2; // 2,541
        return 2;              // p=13 -> 4,225
    }
    if (web_density == 1) {
        return sample_depth_for(p, DensityTier::Fast); // ~28K - 55K pts
    }
    return sample_depth_for(p, DensityTier::High);     // ~140K - 307K pts
}

static BallInitData sample_web_balls(const PadicGeometry& geom, int web_density, ColorScheme scheme) {
    if (web_density == 1) {
        return sample_initial_balls_parallel(geom, DensityTier::Fast, scheme, g_st.pool);
    }
    if (web_density >= 2) {
        return sample_initial_balls_parallel(geom, DensityTier::High, scheme, g_st.pool);
    }

    const int p = geom.p;
    const int depth = web_sample_depth(p, web_density);
    std::size_t per_disk = 1;
    for (int i = 0; i < depth; ++i) per_disk *= static_cast<std::size_t>(p);

    const std::size_t total_disks = static_cast<std::size_t>(2 * p - 1);
    const std::size_t total = total_disks * per_disk;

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

    const u64 p_u64 = geom.p_u64;
    const u64 mod = geom.mod;

    for (std::size_t disk = 0; disk < total_disks; ++disk) {
        int region = 0;
        int sector = -1;
        u64 base_val = 0;
        int start_pow = 1;
        if (disk == 0) {
            region = 0; sector = -1; base_val = 0; start_pow = 1;
        } else if (disk < static_cast<std::size_t>(p)) {
            region = 1; sector = static_cast<int>(disk - 1);
            base_val = norm_mod_i128(geom.residue_order[sector], mod);
            start_pow = 1;
        } else {
            region = 2; sector = static_cast<int>(disk - static_cast<std::size_t>(p));
            base_val = norm_mod_i128(static_cast<i128>(geom.residue_order[sector]) * static_cast<i128>(p_u64), mod);
            start_pow = 2;
        }

        const std::size_t offset = disk * per_disk;
        for (std::size_t i = 0; i < per_disk; ++i) {
            std::size_t tmp = i;
            u64 val = base_val;
            float v_a = 0.0f, v_b = 1.0f;
            for (int lv = 0; lv < depth; ++lv) {
                const int branch = static_cast<int>(tmp % static_cast<std::size_t>(p));
                tmp /= static_cast<std::size_t>(p);
                const int d = geom.digits_all[branch];
                if (d != 0) {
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
        }
    }
    return out;
}

static void rebuild_backdrop_buf() {
    auto circles = generate_backdrop_circles(g_st.geom, g_st.scheme);
    constexpr int kSegs = 36;
    constexpr float kTwoPi = 6.28318530718f;
    g_st.backdrop_buf.clear();
    g_st.backdrop_buf.reserve(circles.size() * kSegs * 2 * 6);
    for (const auto& c : circles) {
        const float alpha = (c.layer == 2) ? 0.22f : 0.28f;
        float px = c.cx + c.r;
        float py = c.cy;
        for (int i = 1; i <= kSegs; ++i) {
            const float ang = kTwoPi * static_cast<float>(i) / static_cast<float>(kSegs);
            const float nx = c.cx + c.r * std::cos(ang);
            const float ny = c.cy + c.r * std::sin(ang);
            g_st.backdrop_buf.push_back(px);
            g_st.backdrop_buf.push_back(py);
            g_st.backdrop_buf.push_back(c.rgb.r);
            g_st.backdrop_buf.push_back(c.rgb.g);
            g_st.backdrop_buf.push_back(c.rgb.b);
            g_st.backdrop_buf.push_back(alpha);
            g_st.backdrop_buf.push_back(nx);
            g_st.backdrop_buf.push_back(ny);
            g_st.backdrop_buf.push_back(c.rgb.r);
            g_st.backdrop_buf.push_back(c.rgb.g);
            g_st.backdrop_buf.push_back(c.rgb.b);
            g_st.backdrop_buf.push_back(alpha);
            px = nx;
            py = ny;
        }
    }
}

static void pack_euler_particles() {
    const std::size_t n = g_st.balls.size();
    g_st.particle_buf.resize(n * 8);
    for (std::size_t i = 0; i < n; ++i) {
        float flags = 0.0f;
        if (g_st.balls.at_inf0[i]) flags += 3.0f;
        if (g_st.euler.is_hot[i]) flags += 4.0f;
        const std::size_t o = i * 8;
        g_st.particle_buf[o + 0] = g_st.balls.re0[i];
        g_st.particle_buf[o + 1] = g_st.balls.im0[i];
        g_st.particle_buf[o + 2] = static_cast<float>(g_st.euler.ret_depth[i]);
        g_st.particle_buf[o + 3] = static_cast<float>(g_st.euler.role[i]);
        g_st.particle_buf[o + 4] = g_st.euler.r[i];
        g_st.particle_buf[o + 5] = g_st.euler.g[i];
        g_st.particle_buf[o + 6] = g_st.euler.b[i];
        g_st.particle_buf[o + 7] = flags;
    }
}

static bool parse_mandel_c_mod(const char* raw, const PadicGeometry& geom, u64& out_x, u64& out_y, std::string& err) {
    if (!raw) {
        err = "Parametro c vacio.";
        return false;
    }
    std::string s(raw);
    // Quitar espacios extremos
    while (!s.empty() && (s.front() == ' ' || s.front() == '\t')) s.erase(s.begin());
    while (!s.empty() && (s.back() == ' ' || s.back() == '\t')) s.pop_back();
    if (s.empty()) {
        err = "Parametro c vacio.";
        return false;
    }

    if (s.find('/') != std::string::npos || s.find('p') != std::string::npos || s.find('^') != std::string::npos) {
        auto comp = compile_rational(s, geom, 0, 0, 0);
        if (!comp.ok) {
            err = comp.error;
            return false;
        }
        if (comp.degree != 0) {
            err = "El parametro c debe ser constante (ej. 1/p, -1/p^2).";
            return false;
        }
        u64 rx = 0, ry = 1;
        comp.eval_homog(0, 1, geom.mod, rx, ry);
        normalize_homogeneous(rx, ry, geom.p_u64, geom.mod, geom.prec);
        out_x = rx;
        out_y = ry;
        return true;
    }

    // Entero decimal arbitrariamente largo reducido digito a digito mod geom.mod
    bool neg = false;
    std::size_t idx = 0;
    if (s[0] == '-') { neg = true; idx = 1; }
    else if (s[0] == '+') { idx = 1; }
    if (idx >= s.size()) {
        err = "Entero c invalido.";
        return false;
    }
    u64 acc = 0;
    for (; idx < s.size(); ++idx) {
        const char ch = s[idx];
        if (ch < '0' || ch > '9') {
            err = "Caracter invalido en c: usa un entero o fraccion (ej. 1/p).";
            return false;
        }
        acc = static_cast<u64>((static_cast<u128>(acc) * 10ULL + static_cast<u64>(ch - '0')) % geom.mod);
    }
    if (neg && acc != 0) acc = geom.mod - acc;
    out_x = acc;
    out_y = 1;
    return true;
}

static void interp_cpu(float x0, float y0, float x1, float y1, float u, float& ox, float& oy) noexcept {
    const float a0 = std::hypot(x0, y0);
    const float a1 = std::hypot(x1, y1);
    if (a0 > 2.2f && a1 > 2.2f) {
        const float th0 = std::atan2(y0, x0);
        const float th1 = std::atan2(y1, x1);
        constexpr float kPi = 3.14159265359f;
        float dth = std::fmod(th1 - th0 + kPi, 2.0f * kPi);
        if (dth < 0.0f) dth += 2.0f * kPi;
        dth -= kPi;
        if (std::abs(std::abs(dth) - kPi) < 1e-3f) dth = -kPi;
        const float rr = std::exp((1.0f - u) * std::log(a0) + u * std::log(a1));
        const float th = th0 + u * dth;
        ox = rr * std::cos(th);
        oy = rr * std::sin(th);
        return;
    }
    const float dx = x1 - x0;
    const float dy = y1 - y0;
    if (std::hypot(dx, dy) >= 0.8f) {
        const float mx = 0.5f * (x0 + x1) - 0.14f * dy;
        const float my = 0.5f * (y0 + y1) + 0.14f * dx;
        const float om = 1.0f - u;
        ox = om * om * x0 + 2.0f * om * u * mx + u * u * x1;
        oy = om * om * y0 + 2.0f * om * u * my + u * u * y1;
        return;
    }
    ox = x0 + u * dx;
    oy = y0 + u * dy;
}

} // namespace

// ---------------------------------------------------------------------------
// API C exportada para JavaScript / WebAssembly
// ---------------------------------------------------------------------------

QP_EXPORT int qp_init(int p, int web_density, int color_scheme) {
    if (p < 3) return 0;
    g_st.geom = PadicGeometry(p);
    g_st.web_density = std::clamp(web_density, 0, 2);
    g_st.scheme = static_cast<ColorScheme>(std::clamp(color_scheme, 0, 3));
    g_st.balls = sample_web_balls(g_st.geom, g_st.web_density, g_st.scheme);
    g_st.orbits_valid = false;
    g_st.euler_valid = false;
    rebuild_backdrop_buf();
    return static_cast<int>(g_st.balls.size());
}

QP_EXPORT void qp_recolor(int color_scheme) {
    g_st.scheme = static_cast<ColorScheme>(std::clamp(color_scheme, 0, 3));
    recolor_balls_parallel(g_st.balls, g_st.geom, g_st.scheme, g_st.pool);
    rebuild_backdrop_buf();
}

QP_EXPORT void qp_get_geom_info(float* out5) {
    if (!out5) return;
    out5[0] = static_cast<float>(g_st.geom.r0);
    out5[1] = static_cast<float>(g_st.geom.scale);
    out5[2] = static_cast<float>(g_st.geom.limit);
    out5[3] = static_cast<float>(g_st.geom.prec);
    out5[4] = static_cast<float>(g_st.balls.size());
}

QP_EXPORT int qp_get_point_count() {
    return static_cast<int>(g_st.balls.size());
}

QP_EXPORT const float* qp_get_backdrop_ptr() {
    return g_st.backdrop_buf.empty() ? nullptr : g_st.backdrop_buf.data();
}

QP_EXPORT int qp_get_backdrop_vert_count() {
    return static_cast<int>(g_st.backdrop_buf.size() / 6);
}

QP_EXPORT int qp_compute_dynamics(const char* expr, int a, int b, int c, int view_mode, int iters) {
    g_st.error_str.clear();
    if (!expr) {
        g_st.error_str = "Expresion vacia.";
        return 0;
    }
    auto comp = compile_rational(std::string(expr), g_st.geom, a, b, c);
    if (!comp.ok) {
        g_st.error_str = comp.error;
        return 0;
    }
    g_st.status_str = comp.pretty_formula;
    g_st.last_degree = comp.degree;
    g_st.last_used_mask = (comp.uses_a ? 1 : 0) | (comp.uses_b ? 2 : 0) | (comp.uses_c ? 4 : 0);

    auto eval_fn = [&](u64 x, u64 y, u64 m, u64& nx, u64& ny) {
        comp.eval_homog(x, y, m, nx, ny);
    };

    const ViewMode vm = static_cast<ViewMode>(std::clamp(view_mode, 0, 2));
    if (vm == ViewMode::Lagrangian) {
        const int n_it = std::clamp(iters, 1, 256);
        g_st.orbits = compute_orbits_parallel(g_st.balls, g_st.geom, eval_fn, n_it, g_st.pool);
        g_st.orbits_valid = true;
        g_st.euler_valid = false;
    } else {
        const int n_it = std::clamp(iters, 8, kMaxEulerIters);
        g_st.euler = compute_eulerian_parallel(g_st.balls, g_st.geom, eval_fn, vm, n_it, g_st.pool);
        g_st.euler_valid = true;
        g_st.orbits_valid = false;
        pack_euler_particles();
    }
    return 1;
}

QP_EXPORT int qp_compute_mandel_dynamics(const char* c_str, int view_mode, int iters) {
    g_st.error_str.clear();
    u64 cx = 0, cy = 1;
    if (!parse_mandel_c_mod(c_str, g_st.geom, cx, cy, g_st.error_str)) {
        return 0;
    }
    g_st.status_str = "f(z) = z^2 + c";
    g_st.last_degree = 2;
    g_st.last_used_mask = 0;

    auto eval_fn = [cx, cy](u64 x, u64 y, u64 m, u64& nx, u64& ny) {
        const u64 y2 = mul_mod(y, y, m);
        nx = add_mod(mul_mod(mul_mod(x, x, m), cy, m), mul_mod(cx, y2, m), m);
        ny = mul_mod(y2, cy, m);
    };

    const ViewMode vm = static_cast<ViewMode>(std::clamp(view_mode, 0, 2));
    if (vm == ViewMode::Lagrangian) {
        const int n_it = std::clamp(iters, 1, 256);
        g_st.orbits = compute_orbits_parallel(g_st.balls, g_st.geom, eval_fn, n_it, g_st.pool);
        g_st.orbits_valid = true;
        g_st.euler_valid = false;
    } else {
        const int n_it = std::clamp(iters, 8, kMaxEulerIters);
        g_st.euler = compute_eulerian_parallel(g_st.balls, g_st.geom, eval_fn, vm, n_it, g_st.pool);
        g_st.euler_valid = true;
        g_st.orbits_valid = false;
        pack_euler_particles();
    }
    return 1;
}

QP_EXPORT int qp_extend_lagrangian_step(int is_mandel, const char* expr_or_c, int a, int b, int c) {
    if (!g_st.orbits_valid || g_st.orbits.n_pts != g_st.balls.size()) {
        return g_st.orbits_valid ? g_st.orbits.n_iters : 0;
    }
    const int max_lag = (g_st.balls.size() > 100000) ? 128 : 256;
    if (g_st.orbits.n_iters >= max_lag) return g_st.orbits.n_iters;

    if (is_mandel) {
        u64 cx = 0, cy = 1;
        if (!parse_mandel_c_mod(expr_or_c, g_st.geom, cx, cy, g_st.error_str)) {
            return g_st.orbits.n_iters;
        }
        extend_orbits_one_step_parallel(
            g_st.orbits, g_st.geom,
            [cx, cy](u64 x, u64 y, u64 m, u64& nx, u64& ny) {
                const u64 y2 = mul_mod(y, y, m);
                nx = add_mod(mul_mod(mul_mod(x, x, m), cy, m), mul_mod(cx, y2, m), m);
                ny = mul_mod(y2, cy, m);
            },
            g_st.pool
        );
    } else {
        if (!expr_or_c) return g_st.orbits.n_iters;
        auto comp = compile_rational(std::string(expr_or_c), g_st.geom, a, b, c);
        if (!comp.ok) {
            g_st.error_str = comp.error;
            return g_st.orbits.n_iters;
        }
        extend_orbits_one_step_parallel(
            g_st.orbits, g_st.geom,
            [&](u64 x, u64 y, u64 m, u64& nx, u64& ny) { comp.eval_homog(x, y, m, nx, ny); },
            g_st.pool
        );
    }
    return g_st.orbits.n_iters;
}

QP_EXPORT const float* qp_pack_lagrangian_step(int step_k) {
    if (!g_st.orbits_valid || g_st.orbits.n_pts == 0) return nullptr;
    const int k = std::clamp(step_k, 0, std::max(0, g_st.orbits.n_iters - 1));
    const std::size_t n = g_st.orbits.n_pts;
    const std::size_t off0 = static_cast<std::size_t>(k) * n;
    const std::size_t off1 = static_cast<std::size_t>(k + 1) * n;
    g_st.particle_buf.resize(n * 8);
    for (std::size_t i = 0; i < n; ++i) {
        float flags = 0.0f;
        if (g_st.orbits.at_inf[off0 + i]) flags += 1.0f;
        if (g_st.orbits.at_inf[off1 + i]) flags += 2.0f;
        const std::size_t o = i * 8;
        g_st.particle_buf[o + 0] = g_st.orbits.pos_re[off0 + i];
        g_st.particle_buf[o + 1] = g_st.orbits.pos_im[off0 + i];
        g_st.particle_buf[o + 2] = g_st.orbits.pos_re[off1 + i];
        g_st.particle_buf[o + 3] = g_st.orbits.pos_im[off1 + i];
        g_st.particle_buf[o + 4] = g_st.balls.r[i];
        g_st.particle_buf[o + 5] = g_st.balls.g[i];
        g_st.particle_buf[o + 6] = g_st.balls.b[i];
        g_st.particle_buf[o + 7] = flags;
    }
    return g_st.particle_buf.data();
}

QP_EXPORT const float* qp_get_particle_ptr() {
    return g_st.particle_buf.empty() ? nullptr : g_st.particle_buf.data();
}

QP_EXPORT const char* qp_get_status_str() { return g_st.status_str.c_str(); }
QP_EXPORT const char* qp_get_error_str() { return g_st.error_str.c_str(); }
QP_EXPORT int qp_get_degree() { return g_st.last_degree; }
QP_EXPORT int qp_get_used_params_mask() { return g_st.last_used_mask; }

QP_EXPORT void qp_get_euler_stats(double* out8) {
    if (!out8) return;
    const auto& st = g_st.euler.stats;
    out8[0] = static_cast<double>(st.total_pts);
    out8[1] = static_cast<double>(st.accum_pts);
    out8[2] = static_cast<double>(st.drain_pts);
    out8[3] = static_cast<double>(st.distinct_attr_basins);
    out8[4] = static_cast<double>(st.escaped_pts);
    out8[5] = static_cast<double>(st.bounded_pts);
    out8[6] = static_cast<double>(st.max_escape_step);
    out8[7] = static_cast<double>(st.attr_pts);
}

QP_EXPORT int qp_pick_ball(float wx, float wy, float max_dist, int step_k, float u_eased, int is_euler) {
    const std::size_t n = g_st.balls.size();
    if (n == 0) return -1;
    float best_d2 = max_dist * max_dist;
    int best = -1;

    if (is_euler || !g_st.orbits_valid) {
        for (std::size_t i = 0; i < n; ++i) {
            if (g_st.balls.at_inf0[i]) continue;
            const float dx = g_st.balls.re0[i] - wx;
            const float dy = g_st.balls.im0[i] - wy;
            const float d2 = dx * dx + dy * dy;
            if (d2 < best_d2) {
                best_d2 = d2;
                best = static_cast<int>(i);
            }
        }
        return best;
    }

    const int k = std::clamp(step_k, 0, std::max(0, g_st.orbits.n_iters - 1));
    const std::size_t off0 = static_cast<std::size_t>(k) * n;
    const std::size_t off1 = static_cast<std::size_t>(k + 1) * n;
    for (std::size_t i = 0; i < n; ++i) {
        if (g_st.orbits.at_inf[off0 + i] && g_st.orbits.at_inf[off1 + i]) continue;
        float px = g_st.orbits.pos_re[off0 + i];
        float py = g_st.orbits.pos_im[off0 + i];
        if (u_eased > 0.001f) {
            interp_cpu(px, py, g_st.orbits.pos_re[off1 + i], g_st.orbits.pos_im[off1 + i], u_eased, px, py);
        }
        const float dx = px - wx;
        const float dy = py - wy;
        const float d2 = dx * dx + dy * dy;
        if (d2 < best_d2) {
            best_d2 = d2;
            best = static_cast<int>(i);
        }
    }
    return best;
}

QP_EXPORT const char* qp_format_ball_orbit(int idx, int is_mandel, const char* expr_or_c, int a, int b, int c, int is_euler) {
    g_st.orbit_str.clear();
    if (idx < 0 || static_cast<std::size_t>(idx) >= g_st.balls.size()) return "";

    u64 cx = g_st.balls.x[idx];
    u64 cy = g_st.balls.y[idx];
    normalize_homogeneous(cx, cy, g_st.geom.p_u64, g_st.geom.mod, g_st.geom.prec);

    std::ostringstream oss;
    const int max_show = 7;

    if (is_mandel) {
        u64 mx = 0, my = 1;
        std::string err;
        if (!parse_mandel_c_mod(expr_or_c, g_st.geom, mx, my, err)) return "";
        for (int s = 0; s < max_show; ++s) {
            if (s > 0) oss << " -> ";
            oss << "x" << s << "=" << g_st.geom.format_padic(cx, cy, 4);
            const u64 y2 = mul_mod(cy, cy, g_st.geom.mod);
            u64 nx = add_mod(mul_mod(mul_mod(cx, cx, g_st.geom.mod), my, g_st.geom.mod), mul_mod(mx, y2, g_st.geom.mod), g_st.geom.mod);
            u64 ny = mul_mod(y2, my, g_st.geom.mod);
            normalize_homogeneous(nx, ny, g_st.geom.p_u64, g_st.geom.mod, g_st.geom.prec);
            cx = nx; cy = ny;
        }
    } else if (expr_or_c) {
        auto comp = compile_rational(std::string(expr_or_c), g_st.geom, a, b, c);
        if (!comp.ok) return "";
        for (int s = 0; s < max_show; ++s) {
            if (s > 0) oss << " -> ";
            oss << "x" << s << "=" << g_st.geom.format_padic(cx, cy, 4);
            u64 nx = 0, ny = 0;
            comp.eval_homog(cx, cy, g_st.geom.mod, nx, ny);
            normalize_homogeneous(nx, ny, g_st.geom.p_u64, g_st.geom.mod, g_st.geom.prec);
            cx = nx; cy = ny;
        }
    }

    if (is_euler && g_st.euler_valid && static_cast<std::size_t>(idx) < g_st.euler.fate.size()) {
        const auto f = g_st.euler.fate[idx];
        const int rd = static_cast<int>(g_st.euler.ret_depth[idx]);
        const int sm = static_cast<int>(g_st.euler.step_metric[idx]);
        oss << "  |  ";
        if (f == EulerFate::AttrCycle) oss << "Ciclo atractor (conv=" << sm << ", Dret=" << rd << ")";
        else if (f == EulerFate::InfAttr) oss << "Escapa a inf atr. (paso=" << sm << ")";
        else if (f == EulerFate::InfIndiff) oss << "Llega a inf indif. (paso=" << sm << ")";
        else if (f == EulerFate::IndiffZp) oss << (rd >= 1 ? "Acumulador indif." : "Drenante indif.") << " (mu_p=" << sm << ", Dret=" << rd << ")";
        else oss << "Acotado / Julia (tau=inf)";
    }

    g_st.orbit_str = oss.str();
    return g_st.orbit_str.c_str();
}
