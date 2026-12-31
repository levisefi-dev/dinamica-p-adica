#include "eulerian.hpp"
#include "mandelbrot.hpp"
#include "padic.hpp"
#include "parser.hpp"
#include "presets.hpp"
#include "thread_pool.hpp"

#include <cassert>
#include <chrono>
#include <cmath>
#include <iostream>
#include <map>
#include <vector>

static int brute_period(int c, int M) {
    std::map<int, int> seen;
    int z = 0, step = 0;
    while (!seen.count(z)) {
        seen[z] = step;
        z = static_cast<int>((static_cast<long long>(z) * z + c) % M);
        ++step;
    }
    return step - seen[z];
}

int main() {
    using clock = std::chrono::steady_clock;
    qp::ThreadPool pool;
    std::cout << "C++20 p-adic engine test | threads = " << pool.size() << "\n\n";

    // 1. Aritmética modular, simetría impar y parser en p = 3, 5, 7, 11, 13
    for (int p : {3, 5, 7, 11, 13}) {
        qp::PadicGeometry geom(p);
        const qp::u64 inv2 = qp::mod_inv(2, geom.mod);
        assert(qp::mul_mod(2, inv2, geom.mod) == 1);

        const std::vector<std::pair<qp::i64, qp::i64>> pts = {
            {0, 1}, {p, 1}, {1, 1}, {2, 1}, {1 + p, 1}, {1, p}, {1, 2 * p + p * p}
        };
        for (const auto& [xs, ys] : pts) {
            qp::u64 x1 = qp::norm_mod_i128(xs, geom.mod);
            qp::u64 y1 = qp::norm_mod_i128(ys, geom.mod);
            qp::u64 x2 = qp::norm_mod_i128(-xs, geom.mod);
            qp::u64 y2 = y1;
            qp::normalize_homogeneous(x1, y1, geom.p_u64, geom.mod, geom.prec);
            qp::normalize_homogeneous(x2, y2, geom.p_u64, geom.mod, geom.prec);
            const auto e1 = geom.embed_point(x1, y1);
            const auto e2 = geom.embed_point(x2, y2);
            assert(e1.at_inf == e2.at_inf);
            if (!e1.at_inf) {
                const float err = std::hypot(e1.re + e2.re, e1.im + e2.im);
                assert(err < 1e-5f);
            }
        }
        // Verificar que las capas 1/p, 1/p^2, 1/p^3 y 1/p^4 en el bosque inf no se recortan en un circulo
        {
            double prev_r = 0.0;
            for (int k = 1; k <= 4; ++k) {
                const auto ek = geom.embed_point(1ULL, geom.pow_p[k]);
                assert(ek.at_inf == 0);
                const double rk = std::hypot(static_cast<double>(ek.re), static_cast<double>(ek.im));
                assert(rk > prev_r);
                prev_r = rk;
            }
        }
        std::cout << "[padic] p=" << p << " prec=" << geom.prec << " (capas inf 1/p..1/p^4 libres) OK\n";
    }

    // 2. Parser: multiplicación implícita, exponentes con p, errores controlados
    {
        qp::PadicGeometry g5(5);
        auto c1 = qp::compile_rational("(z^2 + 1) / (2z)", g5, 0, 0, 0);
        assert(c1.ok && c1.degree == 2);
        qp::u64 rx = 0, ry = 0;
        c1.eval_homog(0, 1, g5.mod, rx, ry);
        qp::normalize_homogeneous(rx, ry, g5.p_u64, g5.mod, g5.prec);
        assert(rx == 1 && ry == 0);

        auto c2 = qp::compile_rational("(z - 1)(z + 1) / (z^(p - 1) - 1)", g5, 0, 0, 0);
        assert(c2.ok && c2.degree == 4);

        auto c3 = qp::compile_rational("(a*z + b) / (c*z + 1)", g5, 0, 1, -1);
        assert(c3.ok && c3.uses_a && c3.uses_b && c3.uses_c);

        for (const char* bad : {"1/0", "sin(z)", "(z+1", "", "z^(1/2)"}) {
            auto r = qp::compile_rational(bad, g5, 1, 1, 0);
            assert(!r.ok);
        }
        std::cout << "[parser] OK\n";
    }

    // 3. Todos los 15 presets para p = 5
    {
        qp::PadicGeometry g5(5);
        auto balls = qp::sample_initial_balls_parallel(g5, qp::DensityTier::Fast, qp::ColorScheme::Sectors, pool);
        assert(qp::get_presets().size() == 15);
        for (const auto& pr : qp::get_presets()) {
            auto comp = qp::compile_rational(pr.resolve_expr(5), g5, pr.a, pr.b, pr.c);
            assert(comp.ok);
            auto orb = qp::compute_orbits_parallel(
                balls, g5,
                [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { comp.eval_homog(x, y, m, nx, ny); },
                6, pool
            );
            for (std::size_t i = 0; i < orb.pos_re.size(); ++i) {
                assert(std::isfinite(orb.pos_re[i]) && std::isfinite(orb.pos_im[i]));
            }
        }
        // Verificar extensión incremental (+1 más allá del límite) vs cálculo completo
        {
            auto newton = qp::compile_rational("(z^2 + 1) / (2*z)", g5, 1, 2, 0);
            auto eval_fn = [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
                newton.eval_homog(x, y, m, nx, ny);
            };
            auto orb_full = qp::compute_orbits_parallel(balls, g5, eval_fn, 7, pool);
            auto orb_ext = qp::compute_orbits_parallel(balls, g5, eval_fn, 4, pool);
            for (int step = 0; step < 3; ++step) {
                qp::extend_orbits_one_step_parallel(orb_ext, g5, eval_fn, pool);
            }
            assert(orb_ext.n_iters == 7 && orb_ext.steps == 8);
            assert(orb_ext.pos_re.size() == orb_full.pos_re.size());
            assert(orb_ext.at_inf == orb_full.at_inf);
            for (std::size_t i = 0; i < orb_full.pos_re.size(); ++i) {
                assert(orb_ext.pos_re[i] == orb_full.pos_re[i]);
                assert(orb_ext.pos_im[i] == orb_full.pos_im[i]);
            }
        }
        assert(balls.size() > 28000);
        // Verificar capas iniciales 1/p, 1/p^2, 1/p^3 y conteo exacto lod_level <= k == p^k en el disco 0
        bool has_inf_layer[4]{};
        std::size_t lod_cnt[4]{};
        for (std::size_t i = 0; i < balls.size(); ++i) {
            if (balls.region0[i] == 2) {
                const qp::u64 w = g5.inverse_value(balls.x[i], balls.y[i]);
                const int vw = qp::vp_u64(w, g5.p_u64, g5.prec);
                if (vw >= 1 && vw <= 3) has_inf_layer[vw] = true;
            } else if (balls.region0[i] == 0) {
                for (int k = 0; k <= 3; ++k) {
                    if (balls.lod_level[i] <= k) ++lod_cnt[k];
                }
            }
        }
        assert(has_inf_layer[1] && has_inf_layer[2] && has_inf_layer[3]);
        assert(lod_cnt[0] == 1 && lod_cnt[1] == 5 && lod_cnt[2] == 25 && lod_cnt[3] == 125);
        std::cout << "[presets] 15/15 OK + extension incremental +1 + capas inf(1..3) + LOD exacto OK (p=5, "
                  << balls.size() << " pts x 7 pasos)\n";
    }

    // 4. Mandelbrot p-ádico: períodos exactos exhaustivos y centro de período 3
    for (int p : {3, 5, 7, 11, 13}) {
        qp::PadicGeometry geom(p);
        if (p <= 7) {
            const int p2 = p * p, p3 = p2 * p;
            for (int c = 0; c < p3; ++c) {
                auto cls = qp::classify_quad_param(static_cast<qp::u64>(c), 1, geom, false);
                if (cls.preperiod > 0) {
                    assert(cls.period_p2 == brute_period(c % p2, p2));
                    assert(cls.period_p3 == brute_period(c, p3));
                }
            }
        }
        auto c0 = qp::classify_quad_param(0, 1, geom, false);
        assert(c0.category == qp::MandelCategory::Attr1 && c0.is_superattracting);
        auto cm1 = qp::classify_quad_param(geom.mod - 1, 1, geom, false);
        assert(cm1.category == qp::MandelCategory::Attr2 && cm1.is_superattracting);

        qp::u64 c3 = 0;
        if (qp::find_period3_center(geom, c3)) {
            auto cls3 = qp::classify_quad_param(c3, 1, geom, false);
            assert(cls3.category == qp::MandelCategory::Attr3 && cls3.is_superattracting);
            std::cout << "[mandel] p=" << p << " períodos exactos + centro k=3 OK\n";
        } else {
            std::cout << "[mandel] p=" << p << " períodos exactos OK (sin raíz k=3 en Z_p)\n";
        }
    }

    // 4b. Pruebas del motor Euleriano (cuencas de atracción y tiempos de escape)
    {
        // (i) Newton (z^2 + 1) / (2*z) en p = 5: 2 cuencas atractoras (+1, -1); 0, +-2 y inf van a InfIndiff
        qp::PadicGeometry g5(5);
        auto balls5 = qp::sample_initial_balls_parallel(g5, qp::DensityTier::Fast, qp::ColorScheme::Sectors, pool);
        auto newton5 = qp::compile_rational("(z^2 + 1) / (2*z)", g5, 1, 2, 0);
        assert(newton5.ok);
        auto e_n5 = qp::compute_eulerian_parallel(
            balls5, g5,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { newton5.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerBasins, 48, pool
        );
        assert(e_n5.stats.distinct_attr_basins == 2);
        qp::u64 id_p1 = 0, id_m1 = 0;
        bool has_p1 = false, has_m1 = false;
        for (std::size_t i = 0; i < balls5.size(); ++i) {
            assert(std::isfinite(e_n5.r[i]) && std::isfinite(e_n5.g[i]) && std::isfinite(e_n5.b[i]));
            if (balls5.region0[i] == 2) {
                assert(e_n5.fate[i] == qp::EulerFate::InfIndiff);
            } else {
                const int rmod = static_cast<int>(g5.affine_value(balls5.x[i], balls5.y[i]) % 5);
                if (rmod == 1) {
                    assert(e_n5.fate[i] == qp::EulerFate::AttrCycle);
                    if (!has_p1) { id_p1 = e_n5.basin_id[i]; has_p1 = true; }
                    else assert(e_n5.basin_id[i] == id_p1);
                } else if (rmod == 4) {
                    assert(e_n5.fate[i] == qp::EulerFate::AttrCycle);
                    if (!has_m1) { id_m1 = e_n5.basin_id[i]; has_m1 = true; }
                    else assert(e_n5.basin_id[i] == id_m1);
                } else {
                    assert(e_n5.fate[i] == qp::EulerFate::InfIndiff);
                }
            }
        }
        assert(has_p1 && has_m1 && id_p1 != id_m1);

        // (ii) Newton cúbico (2*z^3 + 1) / (3*z^2) en p = 7: 3 raíces cúbicas de 1 en Z_7
        qp::PadicGeometry g7(7);
        auto balls7 = qp::sample_initial_balls_parallel(g7, qp::DensityTier::Fast, qp::ColorScheme::Sectors, pool);
        auto newton7 = qp::compile_rational("(2*z^3 + 1) / (3*z^2)", g7, 1, 0, 0);
        assert(newton7.ok);
        auto e_n7 = qp::compute_eulerian_parallel(
            balls7, g7,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { newton7.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerBasins, 48, pool
        );
        assert(e_n7.stats.distinct_attr_basins == 3);

        // (iii) Basílica z^2 - 1 en p = 5: 1 cuenca atractora {0, -1} (discos 0, +1, -1), +-2 IndiffZp, |z|>1 InfAttr
        auto bas = qp::compile_rational("z^2 - 1", g5, 0, -1, 0);
        assert(bas.ok);
        auto e_bas = qp::compute_eulerian_parallel(
            balls5, g5,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { bas.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerBasins, 48, pool
        );
        assert(e_bas.stats.distinct_attr_basins == 1);
        for (std::size_t i = 0; i < balls5.size(); ++i) {
            if (balls5.region0[i] == 2) {
                assert(e_bas.fate[i] == qp::EulerFate::InfAttr);
            } else {
                const int rmod = static_cast<int>(g5.affine_value(balls5.x[i], balls5.y[i]) % 5);
                if (rmod == 0 || rmod == 1 || rmod == 4) {
                    assert(e_bas.fate[i] == qp::EulerFate::AttrCycle);
                } else {
                    assert(e_bas.fate[i] == qp::EulerFate::IndiffZp);
                }
            }
        }

        // (iv) Mala reducción (z^2 - z) / 5 en p = 5 (EulerEscape)
        auto bad = qp::compile_rational("(z^2 - z) / p", g5, 1, 0, 0);
        assert(bad.ok);
        auto e_bad = qp::compute_eulerian_parallel(
            balls5, g5,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { bad.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerEscape, 64, pool
        );
        bool seen_tau[5]{};
        bool checked_0 = false, checked_1 = false;
        for (std::size_t i = 0; i < balls5.size(); ++i) {
            assert(e_bad.r[i] >= 0.0f && e_bad.r[i] <= 1.0f);
            assert(e_bad.g[i] >= 0.0f && e_bad.g[i] <= 1.0f);
            assert(e_bad.b[i] >= 0.0f && e_bad.b[i] <= 1.0f);
            if (balls5.region0[i] != 2) {
                const qp::u64 zv = g5.affine_value(balls5.x[i], balls5.y[i]);
                const int rmod = static_cast<int>(zv % 5);
                if (rmod == 2 || rmod == 3 || rmod == 4) {
                    assert(e_bad.step_metric[i] == 1);
                }
                if (zv == 0) { assert(e_bad.step_metric[i] == -1); checked_0 = true; }
                if (zv == 1) { assert(e_bad.step_metric[i] == -1); checked_1 = true; }
                const int tau = e_bad.step_metric[i];
                if (tau >= 1 && tau <= 4) seen_tau[tau] = true;
            }
        }
        assert(checked_0 && checked_1 && seen_tau[1] && seen_tau[2] && seen_tau[3] && seen_tau[4]);

        // (v) Cantor cuadrático z^2 - 1/5^2 en p = 5 (EulerEscape)
        const qp::u64 cm1 = g5.mod - 1;
        const qp::u64 cp2 = g5.pow_p[2];
        auto e_cantor = qp::compute_eulerian_parallel(
            balls5, g5,
            [cm1, cp2](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
                const qp::u64 y2 = qp::mul_mod(y, y, m);
                nx = qp::add_mod(qp::mul_mod(qp::mul_mod(x, x, m), cp2, m), qp::mul_mod(cm1, y2, m), m);
                ny = qp::mul_mod(y2, cp2, m);
            },
            qp::ViewMode::EulerEscape, 64, pool
        );
        bool cantor_tau2 = false;
        int cantor_max_tau = 0;
        for (std::size_t i = 0; i < balls5.size(); ++i) {
            if (balls5.region0[i] != 2) {
                assert(e_cantor.step_metric[i] == 1);
            } else {
                const qp::u64 w = g5.inverse_value(balls5.x[i], balls5.y[i]);
                const int w1 = static_cast<int>((w / 5) % 5);
                if (w1 == 1 || w1 == 4) {
                    if (e_cantor.step_metric[i] >= 2) cantor_tau2 = true;
                    if (e_cantor.step_metric[i] > cantor_max_tau) cantor_max_tau = e_cantor.step_metric[i];
                }
            }
        }
        // Verificar que un punto fijo repulsor exacto (|f'(z)|_5 = 5) de z^2 - 1/5^2 sobrevive ~prec-1 pasos
        // antes de agotar la precision finita mod 5^26 (pierde 1 digito 5-adico por iteracion)
        qp::u64 t_fix = 1;
        for (int it = 0; it < 6; ++it) {
            const qp::u64 h = qp::sub_mod(qp::add_mod(qp::mul_mod(t_fix, t_fix, g5.mod), qp::mul_mod(5, t_fix, g5.mod), g5.mod), 1, g5.mod);
            const qp::u64 dh = qp::add_mod(qp::mul_mod(2, t_fix, g5.mod), 5, g5.mod);
            t_fix = qp::sub_mod(t_fix, qp::mul_mod(h, qp::mod_inv(dh, g5.mod), g5.mod), g5.mod);
        }
        qp::BallInitData single_fix;
        single_fix.x = {1ULL};
        single_fix.y = {qp::mul_mod(5, t_fix, g5.mod)};
        single_fix.re0 = {0.0f}; single_fix.im0 = {0.0f}; single_fix.at_inf0 = {0};
        single_fix.r = {0.0f}; single_fix.g = {0.0f}; single_fix.b = {0.0f};
        single_fix.region0 = {2}; single_fix.sector_idx = {0}; single_fix.color_v = {0.0f};
        auto e_fix = qp::compute_eulerian_parallel(
            single_fix, g5,
            [cm1, cp2](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
                const qp::u64 y2 = qp::mul_mod(y, y, m);
                nx = qp::add_mod(qp::mul_mod(qp::mul_mod(x, x, m), cp2, m), qp::mul_mod(cm1, y2, m), m);
                ny = qp::mul_mod(y2, cp2, m);
            },
            qp::ViewMode::EulerEscape, 64, pool
        );
        assert(cantor_tau2 && cantor_max_tau >= 3 && e_fix.step_metric[0] >= g5.prec - 2);

        // (vi) Discos acumuladores vs drenantes en z^2 + 4905475 (p = 7, c === 1 mod 7)
        const qp::u64 c_u = 4905475ULL % g7.mod;
        auto e_m7 = qp::compute_eulerian_parallel(
            balls7, g7,
            [c_u](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
                const qp::u64 y2 = qp::mul_mod(y, y, m);
                nx = qp::add_mod(qp::mul_mod(x, x, m), qp::mul_mod(c_u, y2, m), m);
                ny = y2;
            },
            qp::ViewMode::EulerBasins, 48, pool
        );
        qp::Rgb col_d3{}, col_d5{}, col_drain{};
        bool got3 = false, got5 = false, got_dr = false;
        for (std::size_t i = 0; i < balls7.size(); ++i) {
            if (balls7.region0[i] == 2) continue;
            const int rmod = static_cast<int>(g7.affine_value(balls7.x[i], balls7.y[i]) % 7);
            if (rmod == 5) {
                assert(e_m7.ret_depth[i] >= 1 && e_m7.role[i] == 2);
                if (!got5) { col_d5 = {e_m7.r[i], e_m7.g[i], e_m7.b[i]}; got5 = true; }
            } else if (rmod == 3) {
                assert(e_m7.ret_depth[i] >= 1 && e_m7.role[i] == 2);
                if (!got3) { col_d3 = {e_m7.r[i], e_m7.g[i], e_m7.b[i]}; got3 = true; }
            } else {
                assert(e_m7.ret_depth[i] == 0 && e_m7.role[i] == 3);
                if (!got_dr) { col_drain = {e_m7.r[i], e_m7.g[i], e_m7.b[i]}; got_dr = true; }
            }
        }
        assert(got3 && got5 && got_dr);
        const float dist35 = std::hypot(col_d3.r - col_d5.r, std::hypot(col_d3.g - col_d5.g, col_d3.b - col_d5.b));
        const float dist3d = std::hypot(col_d3.r - col_drain.r, std::hypot(col_d3.g - col_drain.g, col_d3.b - col_drain.b));
        const float dist5d = std::hypot(col_d5.r - col_drain.r, std::hypot(col_d5.g - col_drain.g, col_d5.b - col_drain.b));
        assert(dist35 > 0.35f && dist3d > 0.35f && dist5d > 0.35f);

        // (vii) Anidamiento multi-escala en Newton (p = 5) dentro del disco 1 + 5Z_5
        bool has_r1 = false, has_r2 = false, has_r3 = false;
        for (std::size_t i = 0; i < balls5.size(); ++i) {
            if (balls5.region0[i] != 2 && (g5.affine_value(balls5.x[i], balls5.y[i]) % 5) == 1) {
                assert(e_n5.role[i] == 1);
                if (e_n5.ret_depth[i] == 1) has_r1 = true;
                if (e_n5.ret_depth[i] == 2) has_r2 = true;
                if (e_n5.ret_depth[i] >= 3) has_r3 = true;
            }
        }
        assert(has_r1 && has_r2 && has_r3);

        // (viii) Acumulación vs drenaje en Basílica z^2 - 1 (p = 5)
        for (std::size_t i = 0; i < balls5.size(); ++i) {
            if (balls5.region0[i] == 2) continue;
            const int rmod = static_cast<int>(g5.affine_value(balls5.x[i], balls5.y[i]) % 5);
            if (rmod == 0 || rmod == 4) {
                assert(e_bas.ret_depth[i] >= 1 && e_bas.role[i] == 1);
            } else if (rmod == 1) {
                assert(e_bas.ret_depth[i] == 0 && e_bas.role[i] == 1);
            } else if (rmod == 3) {
                assert(e_bas.ret_depth[i] >= 1 && e_bas.role[i] == 2);
            } else if (rmod == 2) {
                assert(e_bas.ret_depth[i] == 0 && e_bas.role[i] == 3);
            }
        }

        // (ix) Iteraciones altas (320 it.) en z^2 + 4905475 (p = 7): periodo mod 7^4 es 294,
        // por lo que dentro del disco 5 + 7Z_7 aparecen puntos con ret_depth >= 4.
        auto e_m7_deep = qp::compute_eulerian_parallel(
            balls7, g7,
            [c_u](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
                const qp::u64 y2 = qp::mul_mod(y, y, m);
                nx = qp::add_mod(qp::mul_mod(x, x, m), qp::mul_mod(c_u, y2, m), m);
                ny = y2;
            },
            qp::ViewMode::EulerBasins, 320, pool
        );
        bool has_ret4_d5 = false;
        for (std::size_t i = 0; i < balls7.size(); ++i) {
            if (balls7.region0[i] != 2 && (g7.affine_value(balls7.x[i], balls7.y[i]) % 7) == 5) {
                if (e_m7_deep.ret_depth[i] >= 4) { has_ret4_d5 = true; break; }
            }
        }
        assert(has_ret4_d5);

        // (x) Muestreo BFS adaptativo al viewport (zoom infinito + capas exteriores inf)
        {
            const std::size_t budget = 12000;
            std::vector<qp::BackdropCircle> bg_vp;
            // Zoom 500x sobre z = 1 (ppu alto)
            qp::Viewport2D v_deep{1.0, 0.0, 22000.0, 1000, 800};
            auto b_deep = qp::sample_viewport_balls_parallel(g5, v_deep, budget, qp::ColorScheme::Sectors, false, pool, &bg_vp);
            assert(b_deep.size() > 500 && b_deep.size() <= budget);
            assert(b_deep.max_depth_reached >= 7);
            for (std::size_t i = 0; i < b_deep.size(); ++i) {
                assert(std::hypot(b_deep.re0_d[i] - 1.0, b_deep.im0_d[i]) < 0.25);
            }

            // Zoom exterior amplio (ppu = 3.0, cubre [-200, 200])
            qp::Viewport2D v_wide{0.0, 0.0, 3.0, 1200, 900};
            auto b_wide = qp::sample_viewport_balls_parallel(g5, v_wide, budget, qp::ColorScheme::Sectors, false, pool, &bg_vp);
            assert(b_wide.size() > 500 && b_wide.size() <= budget);
            bool seen_inf_lv[5]{};
            for (std::size_t i = 0; i < b_wide.size(); ++i) {
                if (b_wide.region0[i] == 2) {
                    const qp::u64 w = g5.inverse_value(b_wide.x[i], b_wide.y[i]);
                    const int vw = qp::vp_u64(w, g5.p_u64, g5.prec);
                    if (vw >= 1 && vw <= 4) seen_inf_lv[vw] = true;
                }
            }
            assert(seen_inf_lv[1] && seen_inf_lv[2] && seen_inf_lv[3] && seen_inf_lv[4]);
            assert(!bg_vp.empty());
            std::cout << "[viewport] Zoom 500x (niv=" << b_deep.max_depth_reached << ", pts=" << b_deep.size()
                      << ") + Zoom exterior (capas 1/p..1/p^4, bg=" << bg_vp.size() << ") OK\n";
        }

        std::cout << "[eulerian] Newton p=5 (2 basins + multiescala), Newton cubico p=7 (3 basins), Basilica p=5, "
                  << "Mandel z^2+4905475 (acum vs dren + 320 it. ret>=4), Mala reduccion y Cantor (max_tau="
                  << cantor_max_tau << ", repulsor tau=" << e_fix.step_metric[0] << "/" << g5.prec << ") OK\n";
    }

    // 5. Benchmarks de rendimiento con 24 hilos (Newton p=5 y Mandelbrot p=5/p=7)
    std::cout << "\n--- Benchmarks (Newton p=5, 6 iteraciones, " << pool.size() << " hilos) ---\n";
    {
        qp::PadicGeometry g5(5);
        auto newton = qp::compile_rational("(z^2 + 1) / (2*z)", g5, 1, 2, 0);
        for (auto tier : {qp::DensityTier::Fast, qp::DensityTier::High, qp::DensityTier::Massive}) {
            const char* name = (tier == qp::DensityTier::Fast) ? "Fast   " : (tier == qp::DensityTier::High) ? "High   " : "Massive";
            auto t0 = clock::now();
            auto balls = qp::sample_initial_balls_parallel(g5, tier, qp::ColorScheme::Sectors, pool);
            auto t1 = clock::now();
            auto orb = qp::compute_orbits_parallel(
                balls, g5,
                [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { newton.eval_homog(x, y, m, nx, ny); },
                6, pool
            );
            auto t2 = clock::now();
            const double sample_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
            const double orb_ms = std::chrono::duration<double, std::milli>(t2 - t1).count();
            std::cout << "  [" << name << "] " << balls.size() << " pts | sample=" << sample_ms
                      << " ms | 7 steps=" << orb_ms << " ms | total=" << (sample_ms + orb_ms) << " ms\n";
            (void)orb;
        }
    }

    std::cout << "\n--- Benchmarks (Mandelbrot z^2+c, " << pool.size() << " hilos) ---\n";
    for (int p : {5, 7}) {
        qp::PadicGeometry g(p);
        auto t0 = clock::now();
        auto space = qp::sample_mandelbrot_parallel(g, qp::DensityTier::Massive, pool);
        auto t1 = clock::now();
        const double ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
        std::cout << "  [p=" << p << " Massive] " << space.size() << " params clasificados en " << ms << " ms\n";
    }

    std::cout << "\n--- Benchmarks (Euleriano, p=5, " << pool.size() << " hilos) ---\n";
    {
        qp::PadicGeometry g5(5);
        auto newton = qp::compile_rational("(z^2 + 1) / (2*z)", g5, 1, 2, 0);
        auto bad = qp::compile_rational("(z^2 - z) / p", g5, 1, 0, 0);
        for (auto tier : {qp::DensityTier::High, qp::DensityTier::Massive}) {
            const char* name = (tier == qp::DensityTier::High) ? "High   " : "Massive";
            auto balls = qp::sample_initial_balls_parallel(g5, tier, qp::ColorScheme::Sectors, pool);
            auto t0 = clock::now();
            auto eb = qp::compute_eulerian_parallel(
                balls, g5,
                [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { newton.eval_homog(x, y, m, nx, ny); },
                qp::ViewMode::EulerBasins, 48, pool
            );
            auto t1 = clock::now();
            auto ee = qp::compute_eulerian_parallel(
                balls, g5,
                [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { bad.eval_homog(x, y, m, nx, ny); },
                qp::ViewMode::EulerEscape, 64, pool
            );
            auto t2 = clock::now();
            std::cout << "  [" << name << "] " << balls.size() << " pts | Basins(48)="
                      << std::chrono::duration<double, std::milli>(t1 - t0).count() << " ms (cuencas="
                      << eb.stats.distinct_attr_basins << ") | Escape(64)="
                      << std::chrono::duration<double, std::milli>(t2 - t1).count() << " ms (max_tau="
                      << ee.stats.max_escape_step << ")\n";
        }
        auto balls_h = qp::sample_initial_balls_parallel(g5, qp::DensityTier::High, qp::ColorScheme::Sectors, pool);
        auto t0 = clock::now();
        auto eb256 = qp::compute_eulerian_parallel(
            balls_h, g5,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { newton.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerBasins, 256, pool
        );
        auto t1 = clock::now();
        auto ee256 = qp::compute_eulerian_parallel(
            balls_h, g5,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { bad.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerEscape, 256, pool
        );
        auto t2 = clock::now();
        std::cout << "  [High256] " << balls_h.size() << " pts | Basins(256)="
                  << std::chrono::duration<double, std::milli>(t1 - t0).count() << " ms (cuencas="
                  << eb256.stats.distinct_attr_basins << ") | Escape(256)="
                  << std::chrono::duration<double, std::milli>(t2 - t1).count() << " ms (max_tau="
                  << ee256.stats.max_escape_step << ")\n";
    }

    std::cout << "\nTODAS LAS PRUEBAS C++20 PASARON.\n";
    return 0;
}
