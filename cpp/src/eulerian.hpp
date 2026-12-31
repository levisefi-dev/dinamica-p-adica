#pragma once

#include "padic.hpp"
#include "thread_pool.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <vector>

namespace qp {

inline constexpr int kMaxEulerIters = 512;

enum class ViewMode {
    Lagrangian = 0,  // Movimiento animado (órbitas Lagrangianas)
    EulerBasins = 1, // Cuencas de atracción / componentes de Fatou
    EulerEscape = 2  // Tiempos de escape / conjunto de Julia
};

enum class EulerFate : uint8_t {
    AttrCycle = 0,    // Converge a un ciclo atractor en Z_p
    InfAttr = 1,      // Escapa a un punto fijo atractor en infinito
    InfIndiff = 2,    // Entra en infinito (punto fijo indiferente)
    IndiffZp = 3,     // Permanece en un ciclo indiferente en Z_p
    BoundedJulia = 4  // Permanece acotado (no escapa en N pasos)
};

struct EulerianStats {
    std::size_t total_pts = 0;
    std::size_t attr_pts = 0;
    std::size_t inf_attr_pts = 0;
    std::size_t inf_indiff_pts = 0;
    std::size_t indiff_zp_pts = 0;
    std::size_t escaped_pts = 0;
    std::size_t bounded_pts = 0;
    std::size_t accum_pts = 0;
    std::size_t drain_pts = 0;
    int distinct_attr_basins = 0;
    int max_escape_step = 0;
};

struct EulerianData {
    std::vector<float> r;
    std::vector<float> g;
    std::vector<float> b;
    std::vector<uint8_t> is_hot;
    std::vector<EulerFate> fate;
    std::vector<int16_t> step_metric; // Basins: paso de entrada / mu_p; Escape: tau (-1 si no escapa)
    std::vector<u64> basin_id;        // Identificador canónico de la cuenca
    std::vector<uint8_t> ret_depth;   // Profundidad ultramétrica máxima de retorno en 1..E
    std::vector<uint8_t> role;        // 0=estático/inf, 1=atractor multi-escala, 2=indif acum., 3=indif dren.
    EulerianStats stats;

    std::size_t size() const noexcept { return r.size(); }
};

inline int vp_proj_dist(u64 x1, u64 y1, u64 x2, u64 y2, u64 p, u64 mod, int prec) noexcept {
    const u64 diff = sub_mod(mul_mod(x1, y2, mod), mul_mod(x2, y1, mod), mod);
    return vp_u64(diff, p, prec);
}

inline Rgb inferno_escape_color(int tau, int scale_max) noexcept {
    static constexpr ColorStop kInferno[] = {
        {0.00f, 0.063f, 0.043f, 0.180f}, // #100b2e
        {0.20f, 0.302f, 0.078f, 0.471f}, // #4d1478
        {0.42f, 0.620f, 0.149f, 0.471f}, // #9e2678
        {0.64f, 0.863f, 0.294f, 0.259f}, // #dc4b42
        {0.84f, 0.973f, 0.549f, 0.118f}, // #f88c1e
        {1.00f, 0.988f, 0.965f, 0.694f}  // #fcf6b1
    };
    const float denom = std::log2(1.0f + static_cast<float>(std::max(12, scale_max)));
    const float t = std::clamp(std::log2(1.0f + static_cast<float>(tau)) / denom, 0.0f, 1.0f);
    return sample_stops(kInferno, 6, t);
}

inline Rgb color_attr_basin(
    u64 canon_id,
    int p,
    const std::array<int, 16>& sector_of_res,
    int conv_step,
    int max_iters
) noexcept {
    const int d0 = static_cast<int>(canon_id % static_cast<u64>(p));
    const u64 hi = canon_id / static_cast<u64>(p);
    float hue = 42.0f / 360.0f;
    if (d0 != 0 && d0 < 16) {
        hue = static_cast<float>(sector_of_res[d0]) / static_cast<float>(std::max(p - 1, 1));
    }
    if (hi != 0) {
        const float shift = std::fmod(static_cast<float>(hi) * 0.6180339f, 1.0f) * 0.14f;
        hue = std::fmod(hue + shift, 1.0f);
        if (hue < 0.0f) hue += 1.0f;
    }
    const float denom = std::log2(1.0f + static_cast<float>(std::min(32, std::max(1, max_iters))));
    const float speed = 1.0f - std::clamp(std::log2(1.0f + static_cast<float>(conv_step)) / denom, 0.0f, 1.0f);
    const float sat = 0.88f - 0.18f * speed;
    const float val = 0.44f + 0.56f * speed;
    return hsv_to_rgb(hue, sat, val);
}

template <typename EvalHomogFn>
inline EulerianData compute_eulerian_parallel(
    const BallInitData& balls,
    const PadicGeometry& geom,
    EvalHomogFn&& eval_homog,
    ViewMode mode,
    int max_iters,
    ThreadPool& pool
) {
    EulerianData out;
    const std::size_t n = balls.size();
    out.r.resize(n, 0.0f);
    out.g.resize(n, 0.0f);
    out.b.resize(n, 0.0f);
    out.is_hot.resize(n, 0);
    out.fate.resize(n, EulerFate::BoundedJulia);
    out.step_metric.resize(n, -1);
    out.basin_id.resize(n, 0);
    out.ret_depth.resize(n, 0);
    out.role.resize(n, 0);
    out.stats.total_pts = n;
    if (n == 0) return out;

    const int N = std::clamp(max_iters, 8, kMaxEulerIters);
    const int p = geom.p;
    const u64 p_u64 = geom.p_u64;
    const u64 mod = geom.mod;
    const int prec = geom.prec;

    // Tablas precomputadas para evitar mod_inv dentro de los bucles internos
    std::array<int, 16> inv_mod_p{};
    std::array<int, 16> sector_of_res{};
    inv_mod_p.fill(0);
    sector_of_res.fill(0);
    for (int a = 1; a < p && a < 16; ++a) {
        for (int b = 1; b < p; ++b) {
            if ((a * b) % p == 1) {
                inv_mod_p[a] = b;
                break;
            }
        }
    }
    for (int k = 0; k < static_cast<int>(geom.residue_order.size()); ++k) {
        const int d = geom.residue_order[k];
        const int r = (d < 0) ? (d + p) : d;
        if (r >= 0 && r < 16) sector_of_res[r] = k;
    }

    const std::size_t n_threads = std::max<std::size_t>(1, pool.size());

    // -----------------------------------------------------------------------
    // Rama 1: Tiempos de escape / conjunto de Julia
    // -----------------------------------------------------------------------
    if (mode == ViewMode::EulerEscape) {
        std::vector<std::size_t> t_esc(n_threads, 0);
        std::vector<std::size_t> t_bnd(n_threads, 0);
        std::vector<int> t_max_tau(n_threads, 0);

        pool.parallel_for_range(n, [&](std::size_t b, std::size_t e) {
            const std::size_t tid = std::min<std::size_t>(n_threads - 1, (b * n_threads) / n);
            std::size_t loc_esc = 0;
            std::size_t loc_bnd = 0;
            int loc_max = 0;

            for (std::size_t i = b; i < e; ++i) {
                u64 cx = balls.x[i];
                u64 cy = balls.y[i];
                normalize_homogeneous(cx, cy, p_u64, mod, prec);
                const int reg0 = geom.classify_region(cx, cy);
                const int v0 = (reg0 == 2) ? vp_u64(cy, p_u64, prec) : 0;
                int16_t tau = -1;

                for (int s = 1; s <= N; ++s) {
                    u64 nx = 0, ny = 0;
                    eval_homog(cx, cy, mod, nx, ny);
                    normalize_homogeneous(nx, ny, p_u64, mod, prec);
                    cx = nx;
                    cy = ny;

                    const int reg = geom.classify_region(cx, cy);
                    if (reg0 != 2) {
                        if (reg == 2) {
                            tau = static_cast<int16_t>(s);
                            break;
                        }
                    } else {
                        if (cy == 0 || (reg == 2 && vp_u64(cy, p_u64, prec) >= v0 + 1)) {
                            tau = static_cast<int16_t>(s);
                            break;
                        }
                    }
                }

                out.step_metric[i] = tau;
                if (tau > 0) {
                    out.fate[i] = EulerFate::InfAttr;
                    ++loc_esc;
                    if (tau > loc_max) loc_max = tau;
                } else {
                    out.fate[i] = EulerFate::BoundedJulia;
                    ++loc_bnd;
                }
            }

            t_esc[tid] += loc_esc;
            t_bnd[tid] += loc_bnd;
            if (loc_max > t_max_tau[tid]) t_max_tau[tid] = loc_max;
        });

        std::size_t total_esc = 0, total_bnd = 0;
        int max_tau = 0;
        for (std::size_t t = 0; t < n_threads; ++t) {
            total_esc += t_esc[t];
            total_bnd += t_bnd[t];
            if (t_max_tau[t] > max_tau) max_tau = t_max_tau[t];
        }
        out.stats.escaped_pts = total_esc;
        out.stats.bounded_pts = total_bnd;
        out.stats.max_escape_step = max_tau;

        const int scale_max = std::max(10, max_tau);
        const uint8_t julia_hot = (total_esc > 0) ? 1 : 0;

        pool.parallel_for_range(n, [&](std::size_t b, std::size_t e) {
            for (std::size_t i = b; i < e; ++i) {
                const int16_t tau = out.step_metric[i];
                if (tau > 0) {
                    const Rgb c = inferno_escape_color(tau, scale_max);
                    out.r[i] = c.r;
                    out.g[i] = c.g;
                    out.b[i] = c.b;
                    out.is_hot[i] = 0;
                } else if (balls.region0[i] != 2) {
                    // Conjunto de Julia / puntos acotados en Z_p
                    out.r[i] = 1.00f;
                    out.g[i] = 0.88f;
                    out.b[i] = 0.44f;
                    out.is_hot[i] = julia_hot;
                } else {
                    // Disco en infinito que no escapa más adentro (ej. punto fijo indiferente en inf)
                    out.r[i] = 0.38f;
                    out.g[i] = 0.62f;
                    out.b[i] = 0.78f;
                    out.is_hot[i] = 0;
                }
            }
        });
        return out;
    }

    // -----------------------------------------------------------------------
    // Rama 2: Cuencas de atracción / componentes de Fatou
    // -----------------------------------------------------------------------
    // Determinar en O(1) si infinito es atractor evaluando f(1/p^2)
    bool inf_is_attracting = false;
    if (prec >= 3) {
        u64 px = 1, py = geom.pow_p[2];
        u64 rx = 0, ry = 0;
        eval_homog(px, py, mod, rx, ry);
        normalize_homogeneous(rx, ry, p_u64, mod, prec);
        inf_is_attracting = (ry == 0) || (geom.classify_region(rx, ry) == 2 && vp_u64(ry, p_u64, prec) >= 3);
    }

    const int tol = std::min(7, prec - 2);
    const int id_pow = std::min(3, prec);
    const u64 mod_id = geom.pow_p[id_pow];
    const u64 eps_probe = geom.pow_p[std::min(3, prec - 1)];

    std::vector<std::size_t> t_attr(n_threads, 0);
    std::vector<std::size_t> t_inf_attr(n_threads, 0);
    std::vector<std::size_t> t_inf_indiff(n_threads, 0);
    std::vector<std::size_t> t_indiff_zp(n_threads, 0);
    std::vector<std::size_t> t_accum(n_threads, 0);
    std::vector<std::size_t> t_drain(n_threads, 0);
    std::vector<std::vector<u64>> t_basins(n_threads);

    static constexpr float kAccumHues[] = {
        44.0f, 328.0f, 138.0f, 18.0f, 84.0f, 352.0f, 164.0f
    };

    pool.parallel_for_range(n, [&](std::size_t b, std::size_t e) {
        const std::size_t tid = std::min<std::size_t>(n_threads - 1, (b * n_threads) / n);
        std::size_t loc_attr = 0;
        std::size_t loc_inf_attr = 0;
        std::size_t loc_inf_indiff = 0;
        std::size_t loc_indiff_zp = 0;
        std::size_t loc_accum = 0;
        std::size_t loc_drain = 0;
        auto& loc_basins = t_basins[tid];

        u64 hx[kMaxEulerIters + 1];
        u64 hy[kMaxEulerIters + 1];
        uint8_t reg[kMaxEulerIters + 1];
        int r_p_hist[kMaxEulerIters + 1];

        for (std::size_t i = b; i < e; ++i) {
            u64 cx = balls.x[i];
            u64 cy = balls.y[i];
            normalize_homogeneous(cx, cy, p_u64, mod, prec);
            hx[0] = cx;
            hy[0] = cy;
            reg[0] = static_cast<uint8_t>(geom.classify_region(cx, cy));
            r_p_hist[0] = (reg[0] == 2)
                ? -1
                : static_cast<int>((cx % p_u64) * static_cast<u64>(inv_mod_p[cy % p_u64]) % p_u64);
            const int v0_inf = (reg[0] == 2)
                ? ((cy == 0) ? (prec + 1) : vp_u64(cy, p_u64, prec))
                : 0;

            int E = 0;
            int max_ret = 0;
            for (int s = 1; s <= N; ++s) {
                if (hy[s - 1] == 0) break;
                u64 nx = 0, ny = 0;
                eval_homog(hx[s - 1], hy[s - 1], mod, nx, ny);
                normalize_homogeneous(nx, ny, p_u64, mod, prec);
                hx[s] = nx;
                hy[s] = ny;
                reg[s] = static_cast<uint8_t>(geom.classify_region(nx, ny));
                r_p_hist[s] = (reg[s] == 2)
                    ? -1
                    : static_cast<int>((nx % p_u64) * static_cast<u64>(inv_mod_p[ny % p_u64]) % p_u64);
                if (reg[0] != 2) {
                    if (reg[s] != 2) {
                        const int d = vp_proj_dist(nx, ny, hx[0], hy[0], p_u64, mod, prec);
                        if (d > max_ret) max_ret = d;
                    }
                } else if (reg[s] == 2) {
                    const int d = vp_proj_dist(nx, ny, hx[0], hy[0], p_u64, mod, prec) - v0_inf;
                    if (d > max_ret) max_ret = d;
                }
                E = s;
                if (ny == 0) break;
                if (s >= 4 && nx == hx[s - 1] && ny == hy[s - 1]) break;
            }
            out.ret_depth[i] = static_cast<uint8_t>(std::min(255, max_ret));
            if (max_ret >= 1) ++loc_accum;
            else ++loc_drain;

            // Caso 1: termina en bosque infinito
            if (reg[E] == 2) {
                out.role[i] = 0;
                int entry_inf = 0;
                for (int s = 0; s <= E; ++s) {
                    if (reg[s] == 2) {
                        entry_inf = s;
                        break;
                    }
                }
                const int v_end = (hy[E] == 0) ? (prec + 1) : vp_u64(hy[E], p_u64, prec);
                const int v_mid = (reg[E / 2] == 2) ? vp_u64(hy[E / 2], p_u64, prec) : 0;
                const bool is_attr_inf = inf_is_attracting || (hy[E] != 0 && v_end >= 4 && v_end > v_mid);

                out.step_metric[i] = static_cast<int16_t>(entry_inf);
                if (is_attr_inf) {
                    out.fate[i] = EulerFate::InfAttr;
                    out.basin_id[i] = std::numeric_limits<u64>::max();
                    ++loc_inf_attr;
                    // Azul oceánico profundo sombreado por rapidez de escape
                    float shade = 0.0f;
                    if (reg[0] == 2) {
                        const int v0 = (hy[0] == 0) ? (prec + 1) : vp_u64(hy[0], p_u64, prec);
                        shade = std::clamp(static_cast<float>(v0) / 5.0f, 0.0f, 1.0f);
                    } else {
                        const float t = std::clamp(static_cast<float>(entry_inf) / 8.0f, 0.0f, 1.0f);
                        shade = 0.72f - 0.42f * t;
                    }
                    const Rgb c = hsv_to_rgb(206.0f / 360.0f, 0.80f - 0.22f * shade, 0.34f + 0.50f * shade);
                    out.r[i] = c.r;
                    out.g[i] = c.g;
                    out.b[i] = c.b;
                    out.is_hot[i] = 0;
                } else {
                    out.fate[i] = EulerFate::InfIndiff;
                    out.basin_id[i] = std::numeric_limits<u64>::max() - 1;
                    ++loc_inf_indiff;
                    if (reg[0] != 2) {
                        // Drenan desde Z_p hacia inf (ej. 0, +-2 en Newton): índigo-violáceo
                        const float t = std::clamp(static_cast<float>(entry_inf) / 6.0f, 0.0f, 1.0f);
                        const Rgb c = hsv_to_rgb(248.0f / 360.0f, 0.66f, 0.68f - 0.22f * t);
                        out.r[i] = c.r;
                        out.g[i] = c.g;
                        out.b[i] = c.b;
                    } else {
                        // Permanecen rotando en infinito: azul-cian profundo
                        const int v0 = (hy[0] == 0) ? (prec + 1) : vp_u64(hy[0], p_u64, prec);
                        const float glow = std::clamp(static_cast<float>(v0 - 1) / 4.0f, 0.0f, 1.0f);
                        const Rgb c = hsv_to_rgb(204.0f / 360.0f, 0.62f, 0.34f + 0.22f * glow);
                        out.r[i] = c.r;
                        out.g[i] = c.g;
                        out.b[i] = c.b;
                    }
                    out.is_hot[i] = 0;
                }
                continue;
            }

            // Caso 2: permanece en Z_p
            int found_k = 0;
            int found_v_end = 0;
            const int k_max = std::min(32, E);
            for (int k = 1; k <= k_max; ++k) {
                if (reg[E - k] == 2) continue;
                const int vd = vp_proj_dist(hx[E], hy[E], hx[E - k], hy[E - k], p_u64, mod, prec);
                if (vd >= tol) {
                    found_k = k;
                    found_v_end = vd;
                    break;
                }
            }

            bool is_attr = false;
            if (found_k > 0) {
                const int early_idx = std::max(found_k, E / 2);
                const int v_early = (reg[early_idx] != 2 && reg[early_idx - found_k] != 2)
                    ? vp_proj_dist(hx[early_idx], hy[early_idx], hx[early_idx - found_k], hy[early_idx - found_k], p_u64, mod, prec)
                    : 0;
                if (found_v_end > v_early + 1) {
                    is_attr = true;
                } else if (found_v_end >= prec - 1) {
                    // Verificar contracción real con una pequeña perturbación en Z_p
                    u64 px = add_mod(hx[E], mul_mod(eps_probe, hy[E], mod), mod);
                    u64 py = hy[E];
                    normalize_homogeneous(px, py, p_u64, mod, prec);
                    bool ok_p = true;
                    for (int j = 0; j < found_k; ++j) {
                        u64 nx = 0, ny = 0;
                        eval_homog(px, py, mod, nx, ny);
                        normalize_homogeneous(nx, ny, p_u64, mod, prec);
                        px = nx;
                        py = ny;
                        if (geom.classify_region(px, py) == 2) {
                            ok_p = false;
                            break;
                        }
                    }
                    if (ok_p && vp_proj_dist(px, py, hx[E], hy[E], p_u64, mod, prec) >= 4) {
                        is_attr = true;
                    }
                }
            }

            if (is_attr) {
                // Subcaso 2a: ciclo atractor en Z_p
                u64 canon_id = std::numeric_limits<u64>::max();
                bool all_zp = true;
                for (int j = 0; j < found_k; ++j) {
                    if (reg[E - j] == 2) {
                        all_zp = false;
                        break;
                    }
                    const u64 r_j = geom.affine_value(hx[E - j], hy[E - j]) % mod_id;
                    if (r_j < canon_id) canon_id = r_j;
                }
                if (!all_zp || canon_id == std::numeric_limits<u64>::max()) {
                    canon_id = geom.affine_value(hx[E], hy[E]) % mod_id;
                }

                int conv_step = 0;
                if (E > found_k) {
                    conv_step = E - found_k;
                    for (int s = 0; s <= E - found_k; ++s) {
                        if (reg[s] == 2 || reg[s + found_k] == 2) continue;
                        if (vp_proj_dist(hx[s], hy[s], hx[s + found_k], hy[s + found_k], p_u64, mod, prec) >= 3) {
                            conv_step = s;
                            break;
                        }
                    }
                }

                const Rgb c = color_attr_basin(canon_id, p, sector_of_res, conv_step, N);
                out.r[i] = c.r;
                out.g[i] = c.g;
                out.b[i] = c.b;
                out.is_hot[i] = (max_ret >= 2 && conv_step == 0) ? 1 : 0;
                out.role[i] = 1;
                out.fate[i] = EulerFate::AttrCycle;
                out.step_metric[i] = static_cast<int16_t>(conv_step);
                out.basin_id[i] = canon_id;
                ++loc_attr;

                if (std::find(loc_basins.begin(), loc_basins.end(), canon_id) == loc_basins.end()) {
                    if (loc_basins.size() < 256) loc_basins.push_back(canon_id);
                }
            } else {
                // Subcaso 2b: ciclo indiferente / no contractivo en Z_p
                // Pre-período exacto mu_p, período k_p y residuo mínimo min_r_p sobre r_p_hist[0..E]
                int seen[16];
                for (int j = 0; j < 16; ++j) seen[j] = -1;
                int mu_p = 0;
                int k_p = 1;
                int min_r_p = (r_p_hist[E] >= 0) ? r_p_hist[E] : 0;
                bool found_mod_p = false;
                for (int s = 0; s <= E; ++s) {
                    const int r = r_p_hist[s];
                    if (r < 0 || r >= 16) continue;
                    if (seen[r] >= 0) {
                        mu_p = seen[r];
                        k_p = s - seen[r];
                        min_r_p = r;
                        for (int m = seen[r]; m < s; ++m) {
                            if (r_p_hist[m] >= 0 && r_p_hist[m] < min_r_p) min_r_p = r_p_hist[m];
                        }
                        found_mod_p = true;
                        break;
                    }
                    seen[r] = s;
                }
                if (!found_mod_p && E > 0) {
                    mu_p = E;
                }
                const u64 bid = (static_cast<u64>(k_p) << 8) | static_cast<u64>(min_r_p);

                if (max_ret >= 1) {
                    // Disco ACUMULADOR / recurrente: tonos cálidos y vivos bien separados del rango azul-índigo
                    const float hue_deg = kAccumHues[static_cast<std::size_t>(min_r_p + 3 * k_p) % 7];
                    const float depth_glow = std::clamp(static_cast<float>(max_ret - 1) / 4.0f, 0.0f, 1.0f);
                    const Rgb c = hsv_to_rgb(hue_deg / 360.0f, 0.86f, 0.78f + 0.18f * depth_glow);
                    out.r[i] = c.r;
                    out.g[i] = c.g;
                    out.b[i] = c.b;
                    out.is_hot[i] = (max_ret >= 3) ? 1 : 0;
                    out.role[i] = 2;
                } else {
                    // Disco DRENANTE / transitorio: tonos fríos (índigo / azul-acero / violáceo)
                    const float hue_deg = 214.0f + std::fmod(static_cast<float>(min_r_p * 13 + k_p * 7), 48.0f);
                    const float speed = 1.0f - std::clamp(static_cast<float>(std::max(0, mu_p - 1)) / 4.0f, 0.0f, 1.0f);
                    const Rgb c = hsv_to_rgb(hue_deg / 360.0f, 0.56f, 0.36f + 0.24f * speed);
                    out.r[i] = c.r;
                    out.g[i] = c.g;
                    out.b[i] = c.b;
                    out.is_hot[i] = 0;
                    out.role[i] = 3;
                }

                out.fate[i] = EulerFate::IndiffZp;
                out.step_metric[i] = static_cast<int16_t>(mu_p);
                out.basin_id[i] = bid;
                ++loc_indiff_zp;
            }
        }

        t_attr[tid] += loc_attr;
        t_inf_attr[tid] += loc_inf_attr;
        t_inf_indiff[tid] += loc_inf_indiff;
        t_indiff_zp[tid] += loc_indiff_zp;
        t_accum[tid] += loc_accum;
        t_drain[tid] += loc_drain;
    });

    std::vector<u64> all_basins;
    for (std::size_t t = 0; t < n_threads; ++t) {
        out.stats.attr_pts += t_attr[t];
        out.stats.inf_attr_pts += t_inf_attr[t];
        out.stats.inf_indiff_pts += t_inf_indiff[t];
        out.stats.indiff_zp_pts += t_indiff_zp[t];
        out.stats.accum_pts += t_accum[t];
        out.stats.drain_pts += t_drain[t];
        all_basins.insert(all_basins.end(), t_basins[t].begin(), t_basins[t].end());
    }
    std::sort(all_basins.begin(), all_basins.end());
    all_basins.erase(std::unique(all_basins.begin(), all_basins.end()), all_basins.end());
    out.stats.distinct_attr_basins = static_cast<int>(all_basins.size());
    out.stats.escaped_pts = out.stats.inf_attr_pts + out.stats.inf_indiff_pts;
    out.stats.bounded_pts = out.stats.attr_pts + out.stats.indiff_zp_pts;
    return out;
}

} // namespace qp
