#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <commctrl.h>

#include "eulerian.hpp"
#include "gl_renderer.hpp"
#include "mandelbrot.hpp"
#include "padic.hpp"
#include "parser.hpp"
#include "presets.hpp"
#include "thread_pool.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <random>
#include <sstream>
#include <string>
#include <vector>

namespace {

constexpr int kSidebarWidth = 340;
constexpr int kDefaultW = 1440;
constexpr int kDefaultH = 860;

// IDs de controles Win32
enum ControlId : int {
    ID_BTN_MODE_DYN = 101,
    ID_BTN_MODE_MANDEL,
    ID_EDIT_EXPR,
    ID_BTN_APPLY_EXPR,
    ID_STATIC_EXPR_STATUS,
    ID_SLIDER_A,
    ID_SLIDER_B,
    ID_SLIDER_C,
    ID_STATIC_A,
    ID_STATIC_B,
    ID_STATIC_C,
    ID_COMBO_PRIME,
    ID_COMBO_DENSITY,
    ID_SLIDER_ITERS,
    ID_STATIC_ITERS,
    ID_COMBO_PRESET,
    ID_COMBO_VIEW_MODE,
    ID_COMBO_SCHEME,
    ID_COMBO_MANDEL_COLOR,
    ID_EDIT_MANDEL_C,
    ID_BTN_MANDEL_SET,
    ID_BTN_C_MINUS,
    ID_BTN_C_PLUS,
    ID_BTN_C_PLUSP,
    ID_BTN_C_RAND,
    ID_BTN_NOT_0,
    ID_BTN_NOT_M1,
    ID_BTN_NOT_C3,
    ID_BTN_NOT_M2,
    ID_BTN_NOT_ESC,
    ID_BTN_NOT_ESC2,
    ID_STATIC_MANDEL_INFO,
    ID_BTN_PLAY,
    ID_BTN_PREV,
    ID_BTN_NEXT,
    ID_BTN_RESET,
    ID_SLIDER_TIME,
    ID_SLIDER_SPEED,
    ID_STATIC_SPEED,
    ID_CHK_TRAILS,
    ID_CHK_BACKDROP,
    ID_CHK_ADDITIVE,
    ID_BTN_CAM_ALL,
    ID_BTN_CAM_ZP,
    ID_STATIC_STATS,
};

struct AppState {
    qp::ThreadPool pool;
    qp::PadicGeometry geom{5};
    qp::DensityTier density = qp::DensityTier::High;
    qp::ViewMode view_mode = qp::ViewMode::Lagrangian;
    qp::ColorScheme scheme = qp::ColorScheme::Sectors;
    qp::MandelColorMode mandel_mode = qp::MandelColorMode::PeriodModP;

    bool mandel_view = false;
    int param_a = 1, param_b = 2, param_c = 0;
    int n_iters = 6;
    int euler_iters = 64;
    std::string expr = "(z^2 + a) / (b*z + c)";
    std::string status_msg;

    qp::u64 mandel_cx = 0, mandel_cy = 1;
    qp::MandelClass mandel_cls;
    qp::EmbedResult mandel_emb;
    std::vector<qp::EmbedResult> crit_orbit_emb;
    qp::MandelbrotData mandel_data;
    bool mandel_dirty = true;

    qp::BallInitData balls;
    qp::OrbitData orbits;
    qp::EulerianData euler_data;
    std::vector<qp::BackdropCircle> backdrop_circles;
    bool orbits_dirty = true;
    bool viewport_dirty = false;
    std::chrono::steady_clock::time_point viewport_dirty_since{};
    double anchor_x = 0.0, anchor_y = 0.0;
    qp::GLRenderer gl;

    bool playing = true;
    double t = 0.0;
    double speed = 0.75;
    double last_compute_ms = 0.0;
    double mandel_compute_ms = 0.0;
    double fps = 60.0;
    std::chrono::steady_clock::time_point last_frame{};

    // Handles Win32
    HWND hwnd_main = nullptr;
    HWND hwnd_gl = nullptr;
    HWND hwnd_panel = nullptr;
    HFONT font_ui = nullptr;
    HFONT font_bold = nullptr;
    HFONT font_mono = nullptr;

    // Controles
    HWND btn_mode_dyn = nullptr, btn_mode_mandel = nullptr;
    HWND edit_expr = nullptr, btn_apply_expr = nullptr, static_expr_status = nullptr;
    HWND slider_a = nullptr, slider_b = nullptr, slider_c = nullptr;
    HWND static_a = nullptr, static_b = nullptr, static_c = nullptr;
    HWND combo_prime = nullptr, combo_density = nullptr;
    HWND slider_iters = nullptr, static_iters = nullptr;
    HWND combo_preset = nullptr, combo_view_mode = nullptr, combo_scheme = nullptr;
    HWND combo_mandel_color = nullptr, edit_mandel_c = nullptr, btn_mandel_set = nullptr;
    HWND static_mandel_info = nullptr;
    HWND btn_play = nullptr, slider_time = nullptr, slider_speed = nullptr, static_speed = nullptr;
    HWND chk_trails = nullptr, chk_backdrop = nullptr, chk_additive = nullptr;
    HWND static_stats = nullptr;

    // Arrastre de ratón en el canvas OpenGL
    bool dragging = false;
    bool moved = false;
    bool drag_in_mandel = false;
    POINT last_pt{0, 0};

    std::mt19937_64 rng{std::random_device{}()};
};

static AppState* g_app = nullptr;

static std::string get_win_text(HWND h) {
    const int len = GetWindowTextLengthA(h);
    std::string s(static_cast<std::size_t>(std::max(0, len)) + 1, '\0');
    GetWindowTextA(h, s.data(), len + 1);
    s.resize(static_cast<std::size_t>(std::max(0, len)));
    return s;
}

static void sync_iters_slider(AppState& app) {
    if (app.view_mode == qp::ViewMode::Lagrangian) {
        SendMessageA(app.slider_iters, TBM_SETRANGE, TRUE, MAKELONG(3, std::max(32, app.n_iters)));
        SendMessageA(app.slider_iters, TBM_SETPAGESIZE, 0, 2);
        SendMessageA(app.slider_iters, TBM_SETPOS, TRUE, app.n_iters);
        SetWindowTextA(app.static_iters, std::to_string(app.n_iters).c_str());
    } else {
        SendMessageA(app.slider_iters, TBM_SETRANGE, TRUE, MAKELONG(16, qp::kMaxEulerIters));
        SendMessageA(app.slider_iters, TBM_SETPAGESIZE, 0, 16);
        SendMessageA(app.slider_iters, TBM_SETPOS, TRUE, app.euler_iters);
        SetWindowTextA(app.static_iters, std::to_string(app.euler_iters).c_str());
    }
}

static void update_stats_text(AppState& app) {
    std::ostringstream oss;
    char buf[192];
    if (app.mandel_view) {
        std::snprintf(buf, sizeof(buf), "Mandelbrot: %zu params (%.0f ms)\r\n",
                      app.mandel_data.size(), app.mandel_compute_ms);
        oss << buf;
    }
    std::snprintf(buf, sizeof(buf), "Dinamica: %zu pts | niv %d | %d ms (%u h)\r\n",
                  app.balls.size(), app.balls.max_depth_reached,
                  static_cast<int>(app.last_compute_ms + 0.5), app.pool.size());
    oss << buf;

    if (app.view_mode == qp::ViewMode::EulerBasins) {
        const auto& st = app.euler_data.stats;
        const double denom = static_cast<double>(std::max<std::size_t>(1, st.total_pts));
        const double p_acc = 100.0 * static_cast<double>(st.accum_pts) / denom;
        const double p_drn = 100.0 * static_cast<double>(st.drain_pts) / denom;
        std::snprintf(buf, sizeof(buf), "Acum %.0f%% | Dren %.0f%% | Cuencas atr.: %d\r\n",
                      p_acc, p_drn, st.distinct_attr_basins);
        oss << buf;
        std::snprintf(buf, sizeof(buf), "Euleriano (%d it.) | %d FPS | mod p^%d",
                      app.euler_iters, static_cast<int>(app.fps + 0.5), app.geom.prec);
        oss << buf;
    } else if (app.view_mode == qp::ViewMode::EulerEscape) {
        const auto& st = app.euler_data.stats;
        const double denom = static_cast<double>(std::max<std::size_t>(1, st.total_pts));
        const double p_esc = 100.0 * static_cast<double>(st.escaped_pts) / denom;
        const double p_bnd = 100.0 * static_cast<double>(st.bounded_pts) / denom;
        std::snprintf(buf, sizeof(buf), "Escapan %.1f%% | Julia/acot. %.1f%% | max tau=%d\r\n",
                      p_esc, p_bnd, st.max_escape_step);
        oss << buf;
        std::snprintf(buf, sizeof(buf), "Euleriano (%d it.) | %d FPS | mod p^%d",
                      app.euler_iters, static_cast<int>(app.fps + 0.5), app.geom.prec);
        oss << buf;
    } else {
        std::snprintf(buf, sizeof(buf), "n = %.2f / %d  |  %d FPS  |  mod p^%d",
                      app.t, app.n_iters, static_cast<int>(app.fps + 0.5), app.geom.prec);
        oss << buf;
    }
    SetWindowTextA(app.static_stats, oss.str().c_str());
}

static void update_mandel_info(AppState& app) {
    const auto& c = app.mandel_cls;
    std::ostringstream oss;
    oss << qp::format_mandel_label(c) << "\r\n";
    if (c.period > 0) {
        oss << "mu=" << c.preperiod << "  k=" << c.period
            << "  P=(" << c.period << ", " << c.period_p2 << ", " << c.period_p3 << ")\r\n"
            << "lambda mod p=" << c.lambda_mod_p << "  vp=" << c.depth_val;
    } else {
        oss << "vp(1/c)=" << c.depth_val << " (fuera de Z_p)";
    }
    SetWindowTextA(app.static_mandel_info, oss.str().c_str());
}

static void recompute_dynamics(AppState& app, bool reset_time) {
    auto t0 = std::chrono::steady_clock::now();
    auto comp = qp::compile_rational(app.expr, app.geom, app.param_a, app.param_b, app.param_c);
    if (!comp.ok) {
        app.status_msg = "Error: " + comp.error;
        SetWindowTextA(app.static_expr_status, app.status_msg.c_str());
        return;
    }
    auto eval_fn = [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
        comp.eval_homog(x, y, m, nx, ny);
    };
    if (reset_time) {
        app.t = 0.0;
        SendMessageA(app.slider_time, TBM_SETPOS, TRUE, 0);
    }
    if (app.view_mode == qp::ViewMode::Lagrangian) {
        app.orbits = qp::compute_orbits_parallel(app.balls, app.geom, eval_fn, app.n_iters, app.pool);
        app.orbits_dirty = false;
        app.gl.euler_mode = false;
        app.gl.invalidate_step();
        SendMessageA(app.slider_time, TBM_SETRANGEMAX, TRUE, app.n_iters * 100);
        if (!reset_time && app.t > app.n_iters) {
            app.t = app.n_iters;
            SendMessageA(app.slider_time, TBM_SETPOS, TRUE, static_cast<LPARAM>(app.t * 100.0));
        }
    } else {
        app.euler_data = qp::compute_eulerian_parallel(app.balls, app.geom, eval_fn, app.view_mode, app.euler_iters, app.pool);
        app.orbits_dirty = true;
        app.gl.euler_mode = true;
        app.gl.upload_eulerian(app.balls, app.euler_data, app.anchor_x, app.anchor_y);
    }
    app.last_compute_ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    app.status_msg = comp.pretty_formula + "  (grado " + std::to_string(comp.degree) + ")";
    SetWindowTextA(app.static_expr_status, app.status_msg.c_str());
    update_stats_text(app);
}

static void recompute_mandel_dynamics(AppState& app, bool reset_time) {
    auto t0 = std::chrono::steady_clock::now();
    const qp::u64 cx = app.mandel_cx;
    const qp::u64 cy = app.mandel_cy;
    app.mandel_cls = qp::classify_quad_param(cx, cy, app.geom, true);
    app.mandel_emb = app.geom.embed_point(cx, cy);
    app.crit_orbit_emb.clear();
    for (const auto& pt : app.mandel_cls.crit_orbit) {
        app.crit_orbit_emb.push_back(app.geom.embed_point(pt.first, pt.second));
    }
    auto eval_fn = [cx, cy](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
        const qp::u64 y2 = qp::mul_mod(y, y, m);
        nx = qp::add_mod(qp::mul_mod(qp::mul_mod(x, x, m), cy, m), qp::mul_mod(cx, y2, m), m);
        ny = qp::mul_mod(y2, cy, m);
    };
    if (reset_time) {
        app.t = 0.0;
        SendMessageA(app.slider_time, TBM_SETPOS, TRUE, 0);
    }
    if (app.view_mode == qp::ViewMode::Lagrangian) {
        app.orbits = qp::compute_orbits_parallel(app.balls, app.geom, eval_fn, app.n_iters, app.pool);
        app.orbits_dirty = false;
        app.gl.euler_mode = false;
        app.gl.invalidate_step();
        SendMessageA(app.slider_time, TBM_SETRANGEMAX, TRUE, app.n_iters * 100);
        if (!reset_time && app.t > app.n_iters) {
            app.t = app.n_iters;
            SendMessageA(app.slider_time, TBM_SETPOS, TRUE, static_cast<LPARAM>(app.t * 100.0));
        }
    } else {
        app.euler_data = qp::compute_eulerian_parallel(app.balls, app.geom, eval_fn, app.view_mode, app.euler_iters, app.pool);
        app.orbits_dirty = true;
        app.gl.euler_mode = true;
        app.gl.upload_eulerian(app.balls, app.euler_data, app.anchor_x, app.anchor_y);
    }
    app.last_compute_ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();

    // Mostrar c en el Edit box
    if (app.geom.classify_region(cx, cy) == 2) {
        SetWindowTextA(app.edit_mandel_c, app.geom.format_padic(cx, cy, 4).c_str());
    } else {
        const qp::u64 disp_mod = app.geom.pow_p[std::min(8, app.geom.prec)];
        SetWindowTextA(app.edit_mandel_c, std::to_string(app.geom.affine_value(cx, cy) % disp_mod).c_str());
    }
    update_mandel_info(app);
    update_stats_text(app);
}

static void rebuild_mandelbrot(AppState& app) {
    auto t0 = std::chrono::steady_clock::now();
    app.mandel_data = qp::sample_mandelbrot_parallel(app.geom, app.density, app.pool);
    app.mandel_compute_ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    app.gl.upload_mandelbrot(app.mandel_data, app.mandel_mode);
    app.gl.mandel_cam.reset("zp", app.geom.r0, app.geom.limit);
    app.mandel_dirty = false;
}

static std::size_t viewport_budget_for(qp::DensityTier tier) noexcept {
    if (tier == qp::DensityTier::Fast) return 30000;
    if (tier == qp::DensityTier::Massive) return 400000;
    return 120000;
}

static void mark_viewport_dirty(AppState& app) {
    app.viewport_dirty = true;
    app.viewport_dirty_since = std::chrono::steady_clock::now();
}

static void resample_viewport(AppState& app, bool reset_time) {
    RECT grc{};
    GetClientRect(app.hwnd_gl, &grc);
    const int total_w = std::max(100, static_cast<int>(grc.right - grc.left));
    const int vh = std::max(100, static_cast<int>(grc.bottom - grc.top));
    const int rw = app.mandel_view ? std::max(100, total_w - total_w / 2) : total_w;

    qp::Viewport2D view{
        app.gl.dyn_cam.cx,
        app.gl.dyn_cam.cy,
        app.gl.dyn_cam.ppu(rw, vh, app.geom.limit),
        rw,
        vh
    };
    app.anchor_x = app.gl.dyn_cam.cx;
    app.anchor_y = app.gl.dyn_cam.cy;
    const bool include_global = (app.view_mode == qp::ViewMode::Lagrangian);
    app.balls = qp::sample_viewport_balls_parallel(
        app.geom, view, viewport_budget_for(app.density), app.scheme,
        include_global, app.pool, &app.backdrop_circles
    );
    app.gl.upload_backdrop(app.backdrop_circles, 36, app.anchor_x, app.anchor_y);
    app.viewport_dirty = false;
    if (app.mandel_view) recompute_mandel_dynamics(app, reset_time);
    else recompute_dynamics(app, reset_time);
}

static void rebuild_geometry(AppState& app, int p) {
    app.geom = qp::PadicGeometry(p);
    app.gl.dyn_cam.reset("all", app.geom.r0, app.geom.limit);
    app.gl.mandel_cam.reset("zp", app.geom.r0, app.geom.limit);
    app.mandel_dirty = true;
    app.mandel_cx = 0;
    app.mandel_cy = 1;
    if (app.mandel_view) {
        rebuild_mandelbrot(app);
    }
    resample_viewport(app, true);
}

static void apply_preset(AppState& app, int idx) {
    const auto& presets = qp::get_presets();
    if (idx < 0 || idx >= static_cast<int>(presets.size())) return;
    const auto& pr = presets[idx];
    app.expr = pr.resolve_expr(app.geom.p);
    app.param_a = pr.a;
    app.param_b = pr.b;
    app.param_c = pr.c;
    app.n_iters = pr.iters;
    SetWindowTextA(app.edit_expr, app.expr.c_str());
    SendMessageA(app.slider_a, TBM_SETPOS, TRUE, app.param_a + 12);
    SendMessageA(app.slider_b, TBM_SETPOS, TRUE, app.param_b + 12);
    SendMessageA(app.slider_c, TBM_SETPOS, TRUE, app.param_c + 12);
    SetWindowTextA(app.static_a, std::to_string(app.param_a).c_str());
    SetWindowTextA(app.static_b, std::to_string(app.param_b).c_str());
    SetWindowTextA(app.static_c, std::to_string(app.param_c).c_str());
    if (app.view_mode == qp::ViewMode::Lagrangian) {
        SendMessageA(app.slider_iters, TBM_SETPOS, TRUE, app.n_iters);
        SetWindowTextA(app.static_iters, std::to_string(app.n_iters).c_str());
    }
    if (!app.mandel_view) recompute_dynamics(app, true);
}

static void set_mode(AppState& app, bool mandel) {
    app.mandel_view = mandel;
    app.gl.split_mode = mandel;
    app.t = 0.0;
    SendMessageA(app.slider_time, TBM_SETPOS, TRUE, 0);
    if (mandel) {
        if (app.mandel_dirty) rebuild_mandelbrot(app);
        recompute_mandel_dynamics(app, true);
    } else {
        recompute_dynamics(app, true);
    }
    SetWindowTextA(app.btn_mode_dyn, mandel ? "Dinamica f(z)" : "> Dinamica f(z) <");
    SetWindowTextA(app.btn_mode_mandel, mandel ? "> Mandelbrot z2+c <" : "Mandelbrot z2+c");
}

static void layout_children(AppState& app) {
    RECT rc{};
    GetClientRect(app.hwnd_main, &rc);
    const int w = rc.right - rc.left;
    const int h = rc.bottom - rc.top;
    const int gl_w = std::max(100, w - kSidebarWidth);
    MoveWindow(app.hwnd_gl, 0, 0, gl_w, h, TRUE);
    MoveWindow(app.hwnd_panel, gl_w, 0, kSidebarWidth, h, TRUE);
}

static HWND make_ctrl(AppState& app, const char* cls, const char* text, DWORD style,
                      int x, int y, int w, int h, int id, HFONT font = nullptr) {
    HWND ctrl = CreateWindowExA(0, cls, text, WS_CHILD | WS_VISIBLE | style,
                                x, y, w, h, app.hwnd_panel,
                                reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)),
                                GetModuleHandleA(nullptr), nullptr);
    SendMessageA(ctrl, WM_SETFONT, reinterpret_cast<WPARAM>(font ? font : app.font_ui), TRUE);
    return ctrl;
}

static void build_sidebar(AppState& app) {
    int y = 10;
    const int pw = kSidebarWidth - 24;

    app.btn_mode_dyn = make_ctrl(app, "BUTTON", "> Dinamica f(z) <", BS_PUSHBUTTON, 12, y, pw / 2 - 3, 28, ID_BTN_MODE_DYN, app.font_bold);
    app.btn_mode_mandel = make_ctrl(app, "BUTTON", "Mandelbrot z2+c", BS_PUSHBUTTON, 12 + pw / 2 + 3, y, pw / 2 - 3, 28, ID_BTN_MODE_MANDEL, app.font_bold);
    y += 38;

    // Formula
    make_ctrl(app, "STATIC", "Funcion racional f(z) =", 0, 12, y, pw, 18, 0, app.font_bold);
    y += 20;
    app.edit_expr = make_ctrl(app, "EDIT", app.expr.c_str(), WS_BORDER | ES_AUTOHSCROLL, 12, y, pw - 56, 24, ID_EDIT_EXPR, app.font_mono);
    app.btn_apply_expr = make_ctrl(app, "BUTTON", "OK", BS_PUSHBUTTON, 12 + pw - 50, y, 50, 24, ID_BTN_APPLY_EXPR);
    y += 27;
    app.static_expr_status = make_ctrl(app, "STATIC", "", 0, 12, y, pw, 18, ID_STATIC_EXPR_STATUS, app.font_mono);
    y += 22;

    // Parametros a, b, c
    auto add_param = [&](const char* name, int val, HWND& sl, HWND& st, int id_sl, int id_st) {
        make_ctrl(app, "STATIC", name, 0, 12, y + 3, 20, 18, 0, app.font_mono);
        sl = make_ctrl(app, TRACKBAR_CLASSA, "", TBS_HORZ | TBS_NOTICKS, 34, y, pw - 62, 24, id_sl);
        SendMessageA(sl, TBM_SETRANGE, TRUE, MAKELONG(0, 24));
        SendMessageA(sl, TBM_SETPOS, TRUE, val + 12);
        st = make_ctrl(app, "STATIC", std::to_string(val).c_str(), SS_RIGHT, 12 + pw - 34, y + 3, 34, 18, id_st, app.font_mono);
        y += 25;
    };
    add_param("a", app.param_a, app.slider_a, app.static_a, ID_SLIDER_A, ID_STATIC_A);
    add_param("b", app.param_b, app.slider_b, app.static_b, ID_SLIDER_B, ID_STATIC_B);
    add_param("c", app.param_c, app.slider_c, app.static_c, ID_SLIDER_C, ID_STATIC_C);
    y += 4;

    // Primo y Densidad
    make_ctrl(app, "STATIC", "Primo p:", 0, 12, y, 100, 16, 0, app.font_bold);
    make_ctrl(app, "STATIC", "Densidad (CPU+GPU):", 0, 12 + pw / 2 - 20, y, pw / 2 + 20, 16, 0, app.font_bold);
    y += 18;
    app.combo_prime = make_ctrl(app, "COMBOBOX", "", CBS_DROPDOWNLIST | WS_VSCROLL, 12, y, pw / 2 - 28, 160, ID_COMBO_PRIME);
    for (const char* ps : {"p = 3", "p = 5", "p = 7", "p = 11", "p = 13"}) SendMessageA(app.combo_prime, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(ps));
    SendMessageA(app.combo_prime, CB_SETCURSEL, 1, 0);

    app.combo_density = make_ctrl(app, "COMBOBOX", "", CBS_DROPDOWNLIST | WS_VSCROLL, 12 + pw / 2 - 20, y, pw / 2 + 20, 160, ID_COMBO_DENSITY);
    for (const char* ds : {"Rapido (~30K)", "Alto (~200K)", "Masivo (~1M)"}) SendMessageA(app.combo_density, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(ds));
    SendMessageA(app.combo_density, CB_SETCURSEL, 1, 0);
    y += 30;

    // Presets y Color
    make_ctrl(app, "STATIC", "Preset:", 0, 12, y, pw, 16, 0, app.font_bold);
    y += 18;
    app.combo_preset = make_ctrl(app, "COMBOBOX", "", CBS_DROPDOWNLIST | WS_VSCROLL, 12, y, pw, 260, ID_COMBO_PRESET);
    for (const auto& pr : qp::get_presets()) SendMessageA(app.combo_preset, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(pr.name.c_str()));
    SendMessageA(app.combo_preset, CB_SETCURSEL, 0, 0);
    y += 28;

    make_ctrl(app, "STATIC", "Modo visual:", 0, 12, y, pw, 16, 0, app.font_bold);
    y += 18;
    app.combo_view_mode = make_ctrl(app, "COMBOBOX", "", CBS_DROPDOWNLIST | WS_VSCROLL, 12, y, pw, 140, ID_COMBO_VIEW_MODE);
    for (const char* vm : {"Lagrangiano (movimiento)", "Euleriano: Cuencas de atraccion", "Euleriano: Tiempos de escape (Julia)"}) {
        SendMessageA(app.combo_view_mode, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(vm));
    }
    SendMessageA(app.combo_view_mode, CB_SETCURSEL, 0, 0);
    y += 28;

    make_ctrl(app, "STATIC", "Color dinamica:", 0, 12, y, pw, 16, 0, app.font_bold);
    y += 18;
    app.combo_scheme = make_ctrl(app, "COMBOBOX", "", CBS_DROPDOWNLIST | WS_VSCROLL, 12, y, pw, 160, ID_COMBO_SCHEME);
    for (const char* sc : {"Regiones + lobulos en inf", "3 Regiones (|z|<1, =1, >1)", "Arcoiris por clase en inf", "Clasico Q_p.py"}) {
        SendMessageA(app.combo_scheme, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(sc));
    }
    SendMessageA(app.combo_scheme, CB_SETCURSEL, 0, 0);
    y += 32;

    // Mandelbrot
    make_ctrl(app, "STATIC", "Mandelbrot z^2 + c (ciclos):", 0, 12, y, pw, 16, 0, app.font_bold);
    y += 18;
    app.combo_mandel_color = make_ctrl(app, "COMBOBOX", "", CBS_DROPDOWNLIST | WS_VSCROLL, 12, y, pw, 160, ID_COMBO_MANDEL_COLOR);
    for (const char* mc : {"Por periodo del ciclo (mod p)", "Por periodo del ciclo (mod p^2)", "Por periodo del ciclo (mod p^3)", "Por tipo de ciclo (atr./indif.)"}) {
        SendMessageA(app.combo_mandel_color, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(mc));
    }
    SendMessageA(app.combo_mandel_color, CB_SETCURSEL, 0, 0);
    y += 28;

    make_ctrl(app, "STATIC", "c =", 0, 12, y + 3, 24, 18, 0, app.font_mono);
    app.edit_mandel_c = make_ctrl(app, "EDIT", "0", WS_BORDER | ES_AUTOHSCROLL, 36, y, pw - 80, 23, ID_EDIT_MANDEL_C, app.font_mono);
    app.btn_mandel_set = make_ctrl(app, "BUTTON", "Ir", BS_PUSHBUTTON, 12 + pw - 50, y, 50, 23, ID_BTN_MANDEL_SET);
    y += 26;

    const int bw4 = (pw - 12) / 4;
    make_ctrl(app, "BUTTON", "-1", BS_PUSHBUTTON, 12, y, bw4, 22, ID_BTN_C_MINUS);
    make_ctrl(app, "BUTTON", "+1", BS_PUSHBUTTON, 12 + (bw4 + 4), y, bw4, 22, ID_BTN_C_PLUS);
    make_ctrl(app, "BUTTON", "+p", BS_PUSHBUTTON, 12 + 2 * (bw4 + 4), y, bw4, 22, ID_BTN_C_PLUSP);
    make_ctrl(app, "BUTTON", "Azar", BS_PUSHBUTTON, 12 + 3 * (bw4 + 4), y, bw4, 22, ID_BTN_C_RAND);
    y += 25;

    const int bw6 = (pw - 20) / 6;
    make_ctrl(app, "BUTTON", "0", BS_PUSHBUTTON, 12, y, bw6, 22, ID_BTN_NOT_0);
    make_ctrl(app, "BUTTON", "-1", BS_PUSHBUTTON, 12 + (bw6 + 4), y, bw6, 22, ID_BTN_NOT_M1);
    make_ctrl(app, "BUTTON", "c*(3)", BS_PUSHBUTTON, 12 + 2 * (bw6 + 4), y, bw6, 22, ID_BTN_NOT_C3);
    make_ctrl(app, "BUTTON", "-2", BS_PUSHBUTTON, 12 + 3 * (bw6 + 4), y, bw6, 22, ID_BTN_NOT_M2);
    make_ctrl(app, "BUTTON", "1/p", BS_PUSHBUTTON, 12 + 4 * (bw6 + 4), y, bw6, 22, ID_BTN_NOT_ESC);
    make_ctrl(app, "BUTTON", "-1/p2", BS_PUSHBUTTON, 12 + 5 * (bw6 + 4), y, bw6, 22, ID_BTN_NOT_ESC2);
    y += 26;
    app.static_mandel_info = make_ctrl(app, "STATIC", "Activa Mandelbrot para clasificar c", 0, 12, y, pw, 46, ID_STATIC_MANDEL_INFO, app.font_mono);
    y += 50;

    // Reproduccion
    make_ctrl(app, "STATIC", "Reproduccion e iteraciones:", 0, 12, y, pw, 16, 0, app.font_bold);
    y += 18;
    app.btn_play = make_ctrl(app, "BUTTON", "Pausa", BS_PUSHBUTTON, 12, y, bw4 + 14, 24, ID_BTN_PLAY);
    make_ctrl(app, "BUTTON", "-1", BS_PUSHBUTTON, 12 + bw4 + 18, y, bw4 - 4, 24, ID_BTN_PREV);
    make_ctrl(app, "BUTTON", "+1", BS_PUSHBUTTON, 12 + 2 * bw4 + 18, y, bw4 - 4, 24, ID_BTN_NEXT);
    make_ctrl(app, "BUTTON", "n=0", BS_PUSHBUTTON, 12 + 3 * bw4 + 18, y, bw4 - 6, 24, ID_BTN_RESET);
    y += 28;

    make_ctrl(app, "STATIC", "Iteraciones", 0, 12, y + 2, 76, 18, 0);
    app.slider_iters = make_ctrl(app, TRACKBAR_CLASSA, "", TBS_HORZ | TBS_NOTICKS, 88, y, pw - 116, 22, ID_SLIDER_ITERS);
    SendMessageA(app.slider_iters, TBM_SETRANGE, TRUE, MAKELONG(3, 32));
    SendMessageA(app.slider_iters, TBM_SETPAGESIZE, 0, 2);
    SendMessageA(app.slider_iters, TBM_SETPOS, TRUE, app.n_iters);
    app.static_iters = make_ctrl(app, "STATIC", "6", SS_RIGHT, 12 + pw - 38, y + 2, 38, 18, ID_STATIC_ITERS, app.font_mono);
    y += 24;

    make_ctrl(app, "STATIC", "Tiempo t", 0, 12, y + 2, 76, 18, 0);
    app.slider_time = make_ctrl(app, TRACKBAR_CLASSA, "", TBS_HORZ | TBS_NOTICKS, 88, y, pw - 76, 22, ID_SLIDER_TIME);
    SendMessageA(app.slider_time, TBM_SETRANGE, TRUE, MAKELONG(0, app.n_iters * 100));
    y += 24;

    make_ctrl(app, "STATIC", "Velocidad", 0, 12, y + 2, 76, 18, 0);
    app.slider_speed = make_ctrl(app, TRACKBAR_CLASSA, "", TBS_HORZ | TBS_NOTICKS, 88, y, pw - 118, 22, ID_SLIDER_SPEED);
    SendMessageA(app.slider_speed, TBM_SETRANGE, TRUE, MAKELONG(20, 250));
    SendMessageA(app.slider_speed, TBM_SETPOS, TRUE, 75);
    app.static_speed = make_ctrl(app, "STATIC", "0.75x", SS_RIGHT, 12 + pw - 42, y + 2, 42, 18, ID_STATIC_SPEED, app.font_mono);
    y += 28;

    // Capas
    app.chk_trails = make_ctrl(app, "BUTTON", "Estelas", BS_AUTOCHECKBOX, 12, y, 80, 20, ID_CHK_TRAILS);
    app.chk_backdrop = make_ctrl(app, "BUTTON", "Fondo Q_p", BS_AUTOCHECKBOX, 96, y, 96, 20, ID_CHK_BACKDROP);
    app.chk_additive = make_ctrl(app, "BUTTON", "Brillo aditivo", BS_AUTOCHECKBOX, 198, y, 118, 20, ID_CHK_ADDITIVE);
    SendMessageA(app.chk_trails, BM_SETCHECK, BST_CHECKED, 0);
    SendMessageA(app.chk_backdrop, BM_SETCHECK, BST_CHECKED, 0);
    y += 26;

    make_ctrl(app, "BUTTON", "Todo P^1", BS_PUSHBUTTON, 12, y, pw / 2 - 4, 24, ID_BTN_CAM_ALL);
    make_ctrl(app, "BUTTON", "Zoom Z_p", BS_PUSHBUTTON, 12 + pw / 2 + 4, y, pw / 2 - 4, 24, ID_BTN_CAM_ZP);
    y += 32;

    app.static_stats = make_ctrl(app, "STATIC", "", 0, 12, y, pw, 64, ID_STATIC_STATS, app.font_mono);
}

static void step_mandel_c(AppState& app, qp::i64 delta) {
    qp::u64 next = 0;
    if (app.geom.classify_region(app.mandel_cx, app.mandel_cy) == 2) {
        next = qp::norm_mod_i128(delta, app.geom.mod);
    } else {
        const qp::u64 c_cur = app.geom.affine_value(app.mandel_cx, app.mandel_cy);
        next = delta >= 0 ? qp::add_mod(c_cur, static_cast<qp::u64>(delta), app.geom.mod)
                          : qp::sub_mod(c_cur, static_cast<qp::u64>(-delta), app.geom.mod);
    }
    app.mandel_cx = next;
    app.mandel_cy = 1;
    recompute_mandel_dynamics(app, false);
}

static void step_forward_lagrangian(AppState& app) {
    app.playing = false;
    SetWindowTextA(app.btn_play, "Play");
    if (app.view_mode != qp::ViewMode::Lagrangian) return;

    const int next_step = static_cast<int>(std::floor(app.t)) + 1;
    if (next_step > app.n_iters) {
        const int max_lag = (app.balls.size() > 500000) ? 128 : 256;
        if (next_step <= max_lag && !app.orbits_dirty && app.orbits.n_pts == app.balls.size()) {
            auto t0 = std::chrono::steady_clock::now();
            if (app.mandel_view) {
                const qp::u64 cx = app.mandel_cx;
                const qp::u64 cy = app.mandel_cy;
                qp::extend_orbits_one_step_parallel(
                    app.orbits, app.geom,
                    [cx, cy](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
                        const qp::u64 y2 = qp::mul_mod(y, y, m);
                        nx = qp::add_mod(qp::mul_mod(qp::mul_mod(x, x, m), cy, m), qp::mul_mod(cx, y2, m), m);
                        ny = qp::mul_mod(y2, cy, m);
                    },
                    app.pool
                );
            } else {
                auto comp = qp::compile_rational(app.expr, app.geom, app.param_a, app.param_b, app.param_c);
                if (comp.ok) {
                    qp::extend_orbits_one_step_parallel(
                        app.orbits, app.geom,
                        [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) {
                            comp.eval_homog(x, y, m, nx, ny);
                        },
                        app.pool
                    );
                }
            }
            app.last_compute_ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
            app.n_iters = app.orbits.n_iters;
            sync_iters_slider(app);
            SendMessageA(app.slider_time, TBM_SETRANGEMAX, TRUE, app.n_iters * 100);
            app.gl.invalidate_step();
        }
    }
    app.t = std::min(static_cast<double>(app.n_iters), static_cast<double>(next_step));
    SendMessageA(app.slider_time, TBM_SETPOS, TRUE, static_cast<LPARAM>(app.t * 100.0));
    update_stats_text(app);
}

static void handle_command(AppState& app, WPARAM wp) {
    const int id = LOWORD(wp);
    const int code = HIWORD(wp);

    switch (id) {
        case ID_BTN_MODE_DYN: set_mode(app, false); break;
        case ID_BTN_MODE_MANDEL: set_mode(app, true); break;
        case ID_BTN_APPLY_EXPR:
            app.expr = get_win_text(app.edit_expr);
            if (!app.mandel_view) recompute_dynamics(app, false);
            break;
        case ID_COMBO_PRIME:
            if (code == CBN_SELCHANGE) {
                static constexpr int kPrimes[] = {3, 5, 7, 11, 13};
                const int sel = static_cast<int>(SendMessageA(app.combo_prime, CB_GETCURSEL, 0, 0));
                if (sel >= 0 && sel < 5) rebuild_geometry(app, kPrimes[sel]);
            }
            break;
        case ID_COMBO_DENSITY:
            if (code == CBN_SELCHANGE) {
                const int sel = static_cast<int>(SendMessageA(app.combo_density, CB_GETCURSEL, 0, 0));
                app.density = static_cast<qp::DensityTier>(std::clamp(sel, 0, 2));
                app.mandel_dirty = true;
                if (app.mandel_view) rebuild_mandelbrot(app);
                resample_viewport(app, false);
            }
            break;
        case ID_COMBO_PRESET:
            if (code == CBN_SELCHANGE) {
                apply_preset(app, static_cast<int>(SendMessageA(app.combo_preset, CB_GETCURSEL, 0, 0)));
            }
            break;
        case ID_COMBO_VIEW_MODE:
            if (code == CBN_SELCHANGE) {
                const int sel = static_cast<int>(SendMessageA(app.combo_view_mode, CB_GETCURSEL, 0, 0));
                app.view_mode = static_cast<qp::ViewMode>(std::clamp(sel, 0, 2));
                app.t = 0.0;
                SendMessageA(app.slider_time, TBM_SETPOS, TRUE, 0);
                sync_iters_slider(app);
                if (app.mandel_view) recompute_mandel_dynamics(app, true);
                else recompute_dynamics(app, true);
            }
            break;
        case ID_COMBO_SCHEME:
            if (code == CBN_SELCHANGE) {
                const int sel = static_cast<int>(SendMessageA(app.combo_scheme, CB_GETCURSEL, 0, 0));
                app.scheme = static_cast<qp::ColorScheme>(std::clamp(sel, 0, 3));
                qp::recolor_balls_parallel(app.balls, app.geom, app.scheme, app.pool);
                resample_viewport(app, false);
            }
            break;
        case ID_COMBO_MANDEL_COLOR:
            if (code == CBN_SELCHANGE) {
                const int sel = static_cast<int>(SendMessageA(app.combo_mandel_color, CB_GETCURSEL, 0, 0));
                app.mandel_mode = static_cast<qp::MandelColorMode>(std::clamp(sel, 0, 3));
                if (!app.mandel_dirty) app.gl.upload_mandelbrot(app.mandel_data, app.mandel_mode);
            }
            break;
        case ID_BTN_MANDEL_SET: {
            const std::string s = get_win_text(app.edit_mandel_c);
            auto comp = qp::compile_rational(s, app.geom, 0, 0, 0);
            if (comp.ok && comp.degree == 0) {
                qp::u64 x = 0, y = 1;
                comp.eval_homog(0, 1, app.geom.mod, x, y);
                qp::normalize_homogeneous(x, y, app.geom.p_u64, app.geom.mod, app.geom.prec);
                app.mandel_cx = x;
                app.mandel_cy = y;
                if (!app.mandel_view) set_mode(app, true);
                else recompute_mandel_dynamics(app, true);
            }
            break;
        }
        case ID_BTN_C_MINUS: step_mandel_c(app, -1); break;
        case ID_BTN_C_PLUS: step_mandel_c(app, 1); break;
        case ID_BTN_C_PLUSP: step_mandel_c(app, app.geom.p); break;
        case ID_BTN_C_RAND:
            app.mandel_cx = app.rng() % app.geom.mod;
            app.mandel_cy = 1;
            if (!app.mandel_view) set_mode(app, true);
            else recompute_mandel_dynamics(app, true);
            break;
        case ID_BTN_NOT_0: app.mandel_cx = 0; app.mandel_cy = 1; if (app.mandel_view) recompute_mandel_dynamics(app, true); break;
        case ID_BTN_NOT_M1: app.mandel_cx = app.geom.mod - 1; app.mandel_cy = 1; if (app.mandel_view) recompute_mandel_dynamics(app, true); break;
        case ID_BTN_NOT_C3: {
            qp::u64 c3 = 0;
            if (qp::find_period3_center(app.geom, c3)) {
                app.mandel_cx = c3; app.mandel_cy = 1;
                if (app.mandel_view) recompute_mandel_dynamics(app, true);
            }
            break;
        }
        case ID_BTN_NOT_M2: app.mandel_cx = app.geom.mod - 2; app.mandel_cy = 1; if (app.mandel_view) recompute_mandel_dynamics(app, true); break;
        case ID_BTN_NOT_ESC: app.mandel_cx = 1; app.mandel_cy = app.geom.p_u64; if (app.mandel_view) recompute_mandel_dynamics(app, true); break;
        case ID_BTN_NOT_ESC2: app.mandel_cx = app.geom.mod - 1; app.mandel_cy = app.geom.pow_p[2]; if (app.mandel_view) recompute_mandel_dynamics(app, true); break;
        case ID_BTN_PLAY:
            app.playing = !app.playing;
            if (app.playing && app.t >= app.n_iters - 0.01) app.t = 0.0;
            SetWindowTextA(app.btn_play, app.playing ? "Pausa" : "Play");
            break;
        case ID_BTN_PREV:
            app.playing = false;
            app.t = std::max(0.0, std::floor(app.t - 0.01));
            SendMessageA(app.slider_time, TBM_SETPOS, TRUE, static_cast<LPARAM>(app.t * 100.0));
            SetWindowTextA(app.btn_play, "Play");
            update_stats_text(app);
            break;
        case ID_BTN_NEXT:
            step_forward_lagrangian(app);
            break;
        case ID_BTN_RESET:
            app.t = 0.0;
            SendMessageA(app.slider_time, TBM_SETPOS, TRUE, 0);
            update_stats_text(app);
            break;
        case ID_CHK_TRAILS: app.gl.show_trails = (SendMessageA(app.chk_trails, BM_GETCHECK, 0, 0) == BST_CHECKED); break;
        case ID_CHK_BACKDROP: app.gl.show_backdrop = (SendMessageA(app.chk_backdrop, BM_GETCHECK, 0, 0) == BST_CHECKED); break;
        case ID_CHK_ADDITIVE: app.gl.additive_glow = (SendMessageA(app.chk_additive, BM_GETCHECK, 0, 0) == BST_CHECKED); break;
        case ID_BTN_CAM_ALL:
            app.gl.dyn_cam.reset("all", app.geom.r0, app.geom.limit);
            if (app.mandel_view) app.gl.mandel_cam.reset("all", app.geom.r0, app.geom.limit);
            mark_viewport_dirty(app);
            break;
        case ID_BTN_CAM_ZP:
            app.gl.dyn_cam.reset("zp", app.geom.r0, app.geom.limit);
            if (app.mandel_view) app.gl.mandel_cam.reset("zp", app.geom.r0, app.geom.limit);
            mark_viewport_dirty(app);
            break;
        default: break;
    }
}

static LRESULT CALLBACK panel_wndproc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (!g_app) return DefWindowProcA(hwnd, msg, wp, lp);
    AppState& app = *g_app;
    switch (msg) {
        case WM_COMMAND:
            handle_command(app, wp);
            return 0;
        case WM_HSCROLL: {
            HWND src = reinterpret_cast<HWND>(lp);
            const int pos = static_cast<int>(SendMessageA(src, TBM_GETPOS, 0, 0));
            if (src == app.slider_a) {
                app.param_a = pos - 12;
                SetWindowTextA(app.static_a, std::to_string(app.param_a).c_str());
                if (!app.mandel_view) recompute_dynamics(app, false);
            } else if (src == app.slider_b) {
                app.param_b = pos - 12;
                SetWindowTextA(app.static_b, std::to_string(app.param_b).c_str());
                if (!app.mandel_view) recompute_dynamics(app, false);
            } else if (src == app.slider_c) {
                app.param_c = pos - 12;
                SetWindowTextA(app.static_c, std::to_string(app.param_c).c_str());
                if (!app.mandel_view) recompute_dynamics(app, false);
            } else if (src == app.slider_iters) {
                SetWindowTextA(app.static_iters, std::to_string(pos).c_str());
                if (LOWORD(wp) != TB_THUMBTRACK) {
                    if (app.view_mode == qp::ViewMode::Lagrangian) app.n_iters = pos;
                    else app.euler_iters = pos;
                    if (app.mandel_view) recompute_mandel_dynamics(app, false);
                    else recompute_dynamics(app, false);
                }
            } else if (src == app.slider_time) {
                app.playing = false;
                app.t = static_cast<double>(pos) / 100.0;
                SetWindowTextA(app.btn_play, "Play");
            } else if (src == app.slider_speed) {
                app.speed = static_cast<double>(pos) / 100.0;
                char buf[32];
                std::snprintf(buf, sizeof(buf), "%.2fx", app.speed);
                SetWindowTextA(app.static_speed, buf);
            }
            return 0;
        }
        default: break;
    }
    return DefWindowProcA(hwnd, msg, wp, lp);
}

static LRESULT CALLBACK gl_wndproc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (!g_app) return DefWindowProcA(hwnd, msg, wp, lp);
    AppState& app = *g_app;
    RECT rc{};
    GetClientRect(hwnd, &rc);
    const int vw = rc.right - rc.left;
    const int vh = rc.bottom - rc.top;

    switch (msg) {
        case WM_LBUTTONDOWN:
            SetFocus(app.hwnd_main);
            SetCapture(hwnd);
            app.dragging = true;
            app.moved = false;
            app.last_pt = {LOWORD(lp), HIWORD(lp)};
            app.drag_in_mandel = app.mandel_view && (app.last_pt.x < vw / 2);
            return 0;
        case WM_MOUSEMOVE:
            if (app.dragging) {
                const int x = static_cast<short>(LOWORD(lp));
                const int y = static_cast<short>(HIWORD(lp));
                const int dx = x - app.last_pt.x;
                const int dy = y - app.last_pt.y;
                if (std::hypot(dx, dy) > 2.0) app.moved = true;
                if (app.drag_in_mandel) {
                    app.gl.mandel_cam.pan(dx, dy, vw / 2, vh, app.geom.limit);
                } else {
                    const int rw = app.mandel_view ? (vw - vw / 2) : vw;
                    app.gl.dyn_cam.pan(dx, dy, rw, vh, app.geom.limit);
                    mark_viewport_dirty(app);
                }
                app.last_pt = {x, y};
            }
            return 0;
        case WM_LBUTTONUP:
            if (app.dragging) {
                ReleaseCapture();
                app.dragging = false;
                if (!app.moved && app.drag_in_mandel && !app.mandel_dirty) {
                    const int lw = vw / 2;
                    const double ppu = app.gl.mandel_cam.ppu(lw, vh, app.geom.limit);
                    const float wx = static_cast<float>(app.gl.mandel_cam.cx + (app.last_pt.x - lw * 0.5) / ppu);
                    const float wy = static_cast<float>(app.gl.mandel_cam.cy - (app.last_pt.y - vh * 0.5) / ppu);
                    const int hit = app.mandel_data.pick_nearest(wx, wy, static_cast<float>(18.0 / ppu));
                    if (hit >= 0) {
                        app.mandel_cx = app.mandel_data.x[hit];
                        app.mandel_cy = app.mandel_data.y[hit];
                        recompute_mandel_dynamics(app, true);
                    }
                }
            }
            return 0;
        case WM_LBUTTONDBLCLK: {
            const int x = static_cast<short>(LOWORD(lp));
            const int y = static_cast<short>(HIWORD(lp));
            if (app.mandel_view && x < vw / 2) {
                app.gl.mandel_cam.zoom_at(x, y, vw / 2, vh, app.geom.limit, 3.5);
            } else {
                const int ox = app.mandel_view ? (x - vw / 2) : x;
                const int rw = app.mandel_view ? (vw - vw / 2) : vw;
                app.gl.dyn_cam.zoom_at(ox, y, rw, vh, app.geom.limit, 3.0);
                mark_viewport_dirty(app);
            }
            return 0;
        }
        case WM_MOUSEWHEEL: {
            POINT pt{static_cast<short>(LOWORD(lp)), static_cast<short>(HIWORD(lp))};
            ScreenToClient(hwnd, &pt);
            const double factor = (GET_WHEEL_DELTA_WPARAM(wp) > 0) ? 1.18 : (1.0 / 1.18);
            if (app.mandel_view && pt.x < vw / 2) {
                app.gl.mandel_cam.zoom_at(pt.x, pt.y, vw / 2, vh, app.geom.limit, factor);
            } else {
                const int ox = app.mandel_view ? (pt.x - vw / 2) : pt.x;
                const int rw = app.mandel_view ? (vw - vw / 2) : vw;
                app.gl.dyn_cam.zoom_at(ox, pt.y, rw, vh, app.geom.limit, factor);
                mark_viewport_dirty(app);
            }
            return 0;
        }
        default: break;
    }
    return DefWindowProcA(hwnd, msg, wp, lp);
}

static LRESULT CALLBACK main_wndproc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (!g_app) return DefWindowProcA(hwnd, msg, wp, lp);
    AppState& app = *g_app;
    switch (msg) {
        case WM_SIZE:
            layout_children(app);
            mark_viewport_dirty(app);
            return 0;
        case WM_KEYDOWN: {
            HWND focus = GetFocus();
            if (focus == app.edit_expr || focus == app.edit_mandel_c) break;
            if (wp == VK_SPACE) handle_command(app, ID_BTN_PLAY);
            else if (wp == VK_LEFT) handle_command(app, ID_BTN_PREV);
            else if (wp == VK_RIGHT) handle_command(app, ID_BTN_NEXT);
            else if (wp == 'R') handle_command(app, ID_BTN_RESET);
            else if (wp == '0') handle_command(app, ID_BTN_CAM_ALL);
            else if (wp == '1' || wp == '2' || wp == '3') {
                const int mode_idx = static_cast<int>(wp - '1');
                SendMessageA(app.combo_view_mode, CB_SETCURSEL, mode_idx, 0);
                app.view_mode = static_cast<qp::ViewMode>(mode_idx);
                app.t = 0.0;
                SendMessageA(app.slider_time, TBM_SETPOS, TRUE, 0);
                sync_iters_slider(app);
                if (app.mandel_view) recompute_mandel_dynamics(app, true);
                else recompute_dynamics(app, true);
            }
            return 0;
        }
        case WM_DESTROY:
            PostQuitMessage(0);
            return 0;
        default: break;
    }
    return DefWindowProcA(hwnd, msg, wp, lp);
}

} // namespace

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR cmd_line, int show_cmd) {
    // Modo headless de smoke-test para verificación automática
    if (cmd_line && std::strstr(cmd_line, "--smoke-test") != nullptr) {
        qp::ThreadPool pool;
        qp::PadicGeometry geom(5);
        auto balls = qp::sample_initial_balls_parallel(geom, qp::DensityTier::High, qp::ColorScheme::Sectors, pool);
        auto newton = qp::compile_rational("(z^2 + 1) / (2*z)", geom, 1, 2, 0);
        auto orb = qp::compute_orbits_parallel(
            balls, geom,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { newton.eval_homog(x, y, m, nx, ny); },
            6, pool
        );
        auto mandel = qp::sample_mandelbrot_parallel(geom, qp::DensityTier::High, pool);
        auto e_basins = qp::compute_eulerian_parallel(
            balls, geom,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { newton.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerBasins, 48, pool
        );
        auto bad = qp::compile_rational("(z^2 - z) / p", geom, 1, 0, 0);
        auto e_esc = qp::compute_eulerian_parallel(
            balls, geom,
            [&](qp::u64 x, qp::u64 y, qp::u64 m, qp::u64& nx, qp::u64& ny) { bad.eval_homog(x, y, m, nx, ny); },
            qp::ViewMode::EulerEscape, 64, pool
        );
        return (balls.size() > 140000 && orb.n_pts == balls.size() && mandel.size() > 15000 &&
                e_basins.stats.distinct_attr_basins == 2 && e_esc.stats.escaped_pts > 0) ? 0 : 1;
    }

    SetProcessDPIAware();
    INITCOMMONCONTROLSEX icc{sizeof(icc), ICC_BAR_CLASSES};
    InitCommonControlsEx(&icc);

    AppState app;
    g_app = &app;
    app.font_ui = CreateFontA(-13, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Segoe UI");
    app.font_bold = CreateFontA(-13, 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Segoe UI");
    app.font_mono = CreateFontA(-12, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Consolas");

    WNDCLASSA wc_main{};
    wc_main.lpfnWndProc = main_wndproc;
    wc_main.hInstance = hInst;
    wc_main.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc_main.lpszClassName = "QpLabMainWnd";
    RegisterClassA(&wc_main);

    WNDCLASSA wc_gl{};
    wc_gl.style = CS_OWNDC | CS_DBLCLKS;
    wc_gl.lpfnWndProc = gl_wndproc;
    wc_gl.hInstance = hInst;
    wc_gl.hCursor = LoadCursor(nullptr, IDC_CROSS);
    wc_gl.lpszClassName = "QpLabGlWnd";
    RegisterClassA(&wc_gl);

    WNDCLASSA wc_panel{};
    wc_panel.lpfnWndProc = panel_wndproc;
    wc_panel.hInstance = hInst;
    wc_panel.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc_panel.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_BTNFACE + 1);
    wc_panel.lpszClassName = "QpLabPanelWnd";
    RegisterClassA(&wc_panel);

    app.hwnd_main = CreateWindowExA(0, "QpLabMainWnd", "Dinamica p-adica Lab (C++20 + OpenGL)",
                                    WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT, kDefaultW, kDefaultH,
                                    nullptr, nullptr, hInst, nullptr);
    app.hwnd_gl = CreateWindowExA(0, "QpLabGlWnd", "", WS_CHILD | WS_VISIBLE, 0, 0, kDefaultW - kSidebarWidth, kDefaultH,
                                  app.hwnd_main, nullptr, hInst, nullptr);
    app.hwnd_panel = CreateWindowExA(0, "QpLabPanelWnd", "", WS_CHILD | WS_VISIBLE | WS_BORDER,
                                     kDefaultW - kSidebarWidth, 0, kSidebarWidth, kDefaultH,
                                     app.hwnd_main, nullptr, hInst, nullptr);

    build_sidebar(app);
    layout_children(app);

    if (!app.gl.init(app.hwnd_gl)) {
        MessageBoxA(app.hwnd_main, app.gl.last_error.c_str(), "Error OpenGL", MB_ICONERROR | MB_OK);
        return 1;
    }

    rebuild_geometry(app, 5);
    ShowWindow(app.hwnd_main, show_cmd);
    UpdateWindow(app.hwnd_main);

    app.last_frame = std::chrono::steady_clock::now();
    auto last_stats = app.last_frame;
    MSG msg{};
    bool running = true;

    while (running) {
        while (PeekMessageA(&msg, nullptr, 0, 0, PM_REMOVE)) {
            if (msg.message == WM_QUIT) {
                running = false;
                break;
            }
            if (msg.message == WM_KEYDOWN && msg.wParam == VK_RETURN &&
                (GetFocus() == app.edit_expr || GetFocus() == app.edit_mandel_c)) {
                handle_command(app, (GetFocus() == app.edit_expr) ? ID_BTN_APPLY_EXPR : ID_BTN_MANDEL_SET);
                continue;
            }
            TranslateMessage(&msg);
            DispatchMessageA(&msg);
        }
        if (!running) break;

        const auto now = std::chrono::steady_clock::now();
        const double dt = std::min(0.1, std::chrono::duration<double>(now - app.last_frame).count());
        app.last_frame = now;
        if (dt > 1e-4) app.fps = app.fps * 0.90 + (1.0 / dt) * 0.10;

        float u = 0.0f;
        bool moving = false;
        if (app.view_mode == qp::ViewMode::Lagrangian) {
            if (app.playing && app.orbits.n_pts > 0 && !app.orbits_dirty) {
                app.t += dt * app.speed;
                if (app.t >= app.n_iters) app.t = 0.0;
                SendMessageA(app.slider_time, TBM_SETPOS, TRUE, static_cast<LPARAM>(app.t * 100.0));
            }

            // Paso discreto k y progreso suavizado u
            const double tc = std::clamp(app.t, 0.0, static_cast<double>(app.n_iters));
            int k = 0;
            if (tc >= app.n_iters) {
                k = std::max(0, app.n_iters - 1);
                u = 1.0f;
            } else {
                k = static_cast<int>(std::floor(tc));
                const double frac = tc - k;
                constexpr double kDwell = 0.14;
                if (frac > kDwell) {
                    const float raw = static_cast<float>((frac - kDwell) / (1.0 - kDwell));
                    u = raw * raw * (3.0f - 2.0f * raw);
                    moving = true;
                }
            }

            if (app.orbits.n_pts > 0 && !app.orbits_dirty && app.gl.uploaded_step() != k) {
                app.gl.upload_dyn_step(app.balls, app.orbits, k, app.anchor_x, app.anchor_y);
            }
        }

        if (app.viewport_dirty && !app.dragging &&
            std::chrono::duration<double, std::milli>(now - app.viewport_dirty_since).count() >= 110.0) {
            resample_viewport(app, false);
        }

        RECT grc{};
        GetClientRect(app.hwnd_gl, &grc);
        app.gl.render(grc.right - grc.left, grc.bottom - grc.top, app.geom.limit, u, moving,
                      app.mandel_view ? &app.mandel_emb : nullptr,
                      app.mandel_view ? &app.crit_orbit_emb : nullptr,
                      app.geom.r0, app.geom.scale);

        if (std::chrono::duration<double>(now - last_stats).count() >= 0.15) {
            update_stats_text(app);
            last_stats = now;
        }
    }

    app.gl.destroy();
    DeleteObject(app.font_ui);
    DeleteObject(app.font_bold);
    DeleteObject(app.font_mono);
    return 0;
}
