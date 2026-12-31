#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <GL/gl.h>
#include <GL/glext.h>

#include "eulerian.hpp"
#include "mandelbrot.hpp"
#include "padic.hpp"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace qp {

// ---------------------------------------------------------------------------
// Carga dinámica de funciones OpenGL 2.0/3.0+ vía wglGetProcAddress
// ---------------------------------------------------------------------------

struct GLFuncs {
    PFNGLCREATESHADERPROC glCreateShader = nullptr;
    PFNGLSHADERSOURCEPROC glShaderSource = nullptr;
    PFNGLCOMPILESHADERPROC glCompileShader = nullptr;
    PFNGLGETSHADERIVPROC glGetShaderiv = nullptr;
    PFNGLGETSHADERINFOLOGPROC glGetShaderInfoLog = nullptr;
    PFNGLDELETESHADERPROC glDeleteShader = nullptr;
    PFNGLCREATEPROGRAMPROC glCreateProgram = nullptr;
    PFNGLATTACHSHADERPROC glAttachShader = nullptr;
    PFNGLBINDATTRIBLOCATIONPROC glBindAttribLocation = nullptr;
    PFNGLLINKPROGRAMPROC glLinkProgram = nullptr;
    PFNGLGETPROGRAMIVPROC glGetProgramiv = nullptr;
    PFNGLGETPROGRAMINFOLOGPROC glGetProgramInfoLog = nullptr;
    PFNGLUSEPROGRAMPROC glUseProgram = nullptr;
    PFNGLDELETEPROGRAMPROC glDeleteProgram = nullptr;
    PFNGLGETUNIFORMLOCATIONPROC glGetUniformLocation = nullptr;
    PFNGLUNIFORM1FPROC glUniform1f = nullptr;
    PFNGLUNIFORM2FPROC glUniform2f = nullptr;
    PFNGLUNIFORM1IPROC glUniform1i = nullptr;
    PFNGLGENBUFFERSPROC glGenBuffers = nullptr;
    PFNGLBINDBUFFERPROC glBindBuffer = nullptr;
    PFNGLBUFFERDATAPROC glBufferData = nullptr;
    PFNGLDELETEBUFFERSPROC glDeleteBuffers = nullptr;
    PFNGLGENVERTEXARRAYSPROC glGenVertexArrays = nullptr;
    PFNGLBINDVERTEXARRAYPROC glBindVertexArray = nullptr;
    PFNGLDELETEVERTEXARRAYSPROC glDeleteVertexArrays = nullptr;
    PFNGLENABLEVERTEXATTRIBARRAYPROC glEnableVertexAttribArray = nullptr;
    PFNGLVERTEXATTRIBPOINTERPROC glVertexAttribPointer = nullptr;
    using PFNWGLSWAPINTERVALEXTPROC = BOOL(WINAPI*)(int);
    PFNWGLSWAPINTERVALEXTPROC wglSwapIntervalEXT = nullptr;

    template <typename T>
    static T load_fn(const char* name) {
        PROC p = wglGetProcAddress(name);
        if (!p) return nullptr;
        T out;
        std::memcpy(&out, &p, sizeof(T));
        return out;
    }

    bool load_all() {
        glCreateShader = load_fn<PFNGLCREATESHADERPROC>("glCreateShader");
        glShaderSource = load_fn<PFNGLSHADERSOURCEPROC>("glShaderSource");
        glCompileShader = load_fn<PFNGLCOMPILESHADERPROC>("glCompileShader");
        glGetShaderiv = load_fn<PFNGLGETSHADERIVPROC>("glGetShaderiv");
        glGetShaderInfoLog = load_fn<PFNGLGETSHADERINFOLOGPROC>("glGetShaderInfoLog");
        glDeleteShader = load_fn<PFNGLDELETESHADERPROC>("glDeleteShader");
        glCreateProgram = load_fn<PFNGLCREATEPROGRAMPROC>("glCreateProgram");
        glAttachShader = load_fn<PFNGLATTACHSHADERPROC>("glAttachShader");
        glBindAttribLocation = load_fn<PFNGLBINDATTRIBLOCATIONPROC>("glBindAttribLocation");
        glLinkProgram = load_fn<PFNGLLINKPROGRAMPROC>("glLinkProgram");
        glGetProgramiv = load_fn<PFNGLGETPROGRAMIVPROC>("glGetProgramiv");
        glGetProgramInfoLog = load_fn<PFNGLGETPROGRAMINFOLOGPROC>("glGetProgramInfoLog");
        glUseProgram = load_fn<PFNGLUSEPROGRAMPROC>("glUseProgram");
        glDeleteProgram = load_fn<PFNGLDELETEPROGRAMPROC>("glDeleteProgram");
        glGetUniformLocation = load_fn<PFNGLGETUNIFORMLOCATIONPROC>("glGetUniformLocation");
        glUniform1f = load_fn<PFNGLUNIFORM1FPROC>("glUniform1f");
        glUniform2f = load_fn<PFNGLUNIFORM2FPROC>("glUniform2f");
        glUniform1i = load_fn<PFNGLUNIFORM1IPROC>("glUniform1i");
        glGenBuffers = load_fn<PFNGLGENBUFFERSPROC>("glGenBuffers");
        glBindBuffer = load_fn<PFNGLBINDBUFFERPROC>("glBindBuffer");
        glBufferData = load_fn<PFNGLBUFFERDATAPROC>("glBufferData");
        glDeleteBuffers = load_fn<PFNGLDELETEBUFFERSPROC>("glDeleteBuffers");
        glGenVertexArrays = load_fn<PFNGLGENVERTEXARRAYSPROC>("glGenVertexArrays");
        glBindVertexArray = load_fn<PFNGLBINDVERTEXARRAYPROC>("glBindVertexArray");
        glDeleteVertexArrays = load_fn<PFNGLDELETEVERTEXARRAYSPROC>("glDeleteVertexArrays");
        glEnableVertexAttribArray = load_fn<PFNGLENABLEVERTEXATTRIBARRAYPROC>("glEnableVertexAttribArray");
        glVertexAttribPointer = load_fn<PFNGLVERTEXATTRIBPOINTERPROC>("glVertexAttribPointer");
        wglSwapIntervalEXT = load_fn<PFNWGLSWAPINTERVALEXTPROC>("wglSwapIntervalEXT");

        return glCreateShader && glShaderSource && glCompileShader && glCreateProgram &&
               glAttachShader && glLinkProgram && glUseProgram && glGenBuffers &&
               glBindBuffer && glBufferData && glGenVertexArrays && glBindVertexArray &&
               glEnableVertexAttribArray && glVertexAttribPointer;
    }
};

struct Camera2D {
    double cx = 0.0;
    double cy = 0.0;
    double zoom = 1.0;

    double ppu(int vw, int vh, double limit) const noexcept {
        const double min_dim = static_cast<double>(std::min(vw, vh));
        return (min_dim * 0.475 * zoom) / limit;
    }

    void reset(const std::string& mode, double r0, double limit) noexcept {
        cx = 0.0;
        cy = 0.0;
        if (mode == "zp") {
            zoom = limit / (1.0 + r0 + 0.48);
        } else {
            zoom = 0.68;
        }
    }

    void zoom_at(int sx, int sy, int vw, int vh, double limit, double factor) noexcept {
        const double p0 = ppu(vw, vh, limit);
        const double wx = cx + (static_cast<double>(sx) - vw * 0.5) / p0;
        const double wy = cy - (static_cast<double>(sy) - vh * 0.5) / p0;
        zoom = std::clamp(zoom * factor, 0.002, 10000000.0);
        const double p1 = ppu(vw, vh, limit);
        cx = wx - (static_cast<double>(sx) - vw * 0.5) / p1;
        cy = wy + (static_cast<double>(sy) - vh * 0.5) / p1;
    }

    void pan(int dx, int dy, int vw, int vh, double limit) noexcept {
        const double p0 = ppu(vw, vh, limit);
        cx -= static_cast<double>(dx) / p0;
        cy += static_cast<double>(dy) / p0;
    }
};

struct GpuParticle {
    float x0, y0;
    float x1, y1;
    float r, g, b;
    float flags; // bit 0: inf0, bit 1: inf1, bit 2: hot
};
static_assert(sizeof(GpuParticle) == 32, "GpuParticle must be 32 bytes");

struct GpuLineVertex {
    float x, y;
    float r, g, b, a;
};

class GLRenderer {
public:
    bool initialized = false;
    std::string last_error;

    Camera2D dyn_cam;
    Camera2D mandel_cam;
    bool split_mode = false;
    bool euler_mode = false;
    bool show_trails = true;
    bool show_backdrop = true;
    bool additive_glow = false;

    bool init(HWND hwnd) {
        hwnd_ = hwnd;
        hdc_ = GetDC(hwnd);
        if (!hdc_) {
            last_error = "GetDC falló.";
            return false;
        }
        PIXELFORMATDESCRIPTOR pfd{};
        pfd.nSize = sizeof(pfd);
        pfd.nVersion = 1;
        pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
        pfd.iPixelType = PFD_TYPE_RGBA;
        pfd.cColorBits = 32;
        pfd.cDepthBits = 0;
        pfd.cAlphaBits = 8;
        pfd.iLayerType = PFD_MAIN_PLANE;

        const int pf = ChoosePixelFormat(hdc_, &pfd);
        if (!pf || !SetPixelFormat(hdc_, pf, &pfd)) {
            last_error = "No se pudo elegir/fijar PixelFormat OpenGL.";
            return false;
        }
        hglrc_ = wglCreateContext(hdc_);
        if (!hglrc_ || !wglMakeCurrent(hdc_, hglrc_)) {
            last_error = "No se pudo crear el contexto OpenGL.";
            return false;
        }
        if (!gl_.load_all()) {
            last_error = "El driver OpenGL no expone funciones GL 2.0/3.0 requeridas.";
            return false;
        }
        if (gl_.wglSwapIntervalEXT) gl_.wglSwapIntervalEXT(1);

        if (!create_shaders()) return false;

        gl_.glGenVertexArrays(1, &dyn_vao_);
        gl_.glGenBuffers(1, &dyn_vbo_);
        setup_particle_vao(dyn_vao_, dyn_vbo_);

        gl_.glGenVertexArrays(1, &mandel_vao_);
        gl_.glGenBuffers(1, &mandel_vbo_);
        setup_particle_vao(mandel_vao_, mandel_vbo_);

        gl_.glGenVertexArrays(1, &bg_vao_);
        gl_.glGenBuffers(1, &bg_vbo_);
        setup_line_vao(bg_vao_, bg_vbo_);

        gl_.glGenVertexArrays(1, &overlay_vao_);
        gl_.glGenBuffers(1, &overlay_vbo_);
        setup_line_vao(overlay_vao_, overlay_vbo_);

        glEnable(GL_BLEND);
        glEnable(0x8642); // GL_PROGRAM_POINT_SIZE
        glEnable(0x8861); // GL_POINT_SPRITE

        initialized = true;
        return true;
    }

    void destroy() {
        if (!initialized) return;
        wglMakeCurrent(hdc_, hglrc_);
        if (dyn_vbo_) gl_.glDeleteBuffers(1, &dyn_vbo_);
        if (dyn_vao_) gl_.glDeleteVertexArrays(1, &dyn_vao_);
        if (mandel_vbo_) gl_.glDeleteBuffers(1, &mandel_vbo_);
        if (mandel_vao_) gl_.glDeleteVertexArrays(1, &mandel_vao_);
        if (bg_vbo_) gl_.glDeleteBuffers(1, &bg_vbo_);
        if (bg_vao_) gl_.glDeleteVertexArrays(1, &bg_vao_);
        if (overlay_vbo_) gl_.glDeleteBuffers(1, &overlay_vbo_);
        if (overlay_vao_) gl_.glDeleteVertexArrays(1, &overlay_vao_);
        if (part_prog_) gl_.glDeleteProgram(part_prog_);
        if (line_prog_) gl_.glDeleteProgram(line_prog_);
        wglMakeCurrent(nullptr, nullptr);
        if (hglrc_) wglDeleteContext(hglrc_);
        if (hdc_ && hwnd_) ReleaseDC(hwnd_, hdc_);
        hglrc_ = nullptr;
        hdc_ = nullptr;
        initialized = false;
    }

    ~GLRenderer() { destroy(); }

    void upload_backdrop(const std::vector<BackdropCircle>& circles, int segs = 36,
                         double anchor_x = 0.0, double anchor_y = 0.0) {
        if (!initialized) return;
        bg_anchor_x_ = anchor_x;
        bg_anchor_y_ = anchor_y;
        std::vector<GpuLineVertex> verts;
        verts.reserve(circles.size() * static_cast<std::size_t>(segs) * 2);
        constexpr double kTwoPi = 6.283185307179586;
        for (const auto& c : circles) {
            const float alpha = (c.layer == 2) ? 0.22f : 0.28f;
            float px = static_cast<float>((c.cx + c.r) - anchor_x);
            float py = static_cast<float>(c.cy - anchor_y);
            for (int i = 1; i <= segs; ++i) {
                const double ang = kTwoPi * static_cast<double>(i) / static_cast<double>(segs);
                const float nx = static_cast<float>((c.cx + c.r * std::cos(ang)) - anchor_x);
                const float ny = static_cast<float>((c.cy + c.r * std::sin(ang)) - anchor_y);
                verts.push_back({px, py, c.rgb.r, c.rgb.g, c.rgb.b, alpha});
                verts.push_back({nx, ny, c.rgb.r, c.rgb.g, c.rgb.b, alpha});
                px = nx;
                py = ny;
            }
        }
        bg_count_ = static_cast<GLsizei>(verts.size());
        gl_.glBindBuffer(GL_ARRAY_BUFFER, bg_vbo_);
        gl_.glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(verts.size() * sizeof(GpuLineVertex)),
                         verts.empty() ? nullptr : verts.data(), GL_STATIC_DRAW);
    }

    void upload_dyn_step(const BallInitData& balls, const OrbitData& orbits, int step_k,
                         double anchor_x = 0.0, double anchor_y = 0.0) {
        if (!initialized || orbits.n_pts == 0) {
            dyn_count_ = 0;
            return;
        }
        anchor_x_ = anchor_x;
        anchor_y_ = anchor_y;
        const int k = std::clamp(step_k, 0, std::max(0, orbits.n_iters - 1));
        const std::size_t n = orbits.n_pts;
        const std::size_t off0 = static_cast<std::size_t>(k) * n;
        const std::size_t off1 = static_cast<std::size_t>(k + 1) * n;

        staging_.resize(n);
        for (std::size_t i = 0; i < n; ++i) {
            float flags = 0.0f;
            if (orbits.at_inf[off0 + i]) flags += 1.0f;
            if (orbits.at_inf[off1 + i]) flags += 2.0f;
            if (i < balls.lod_level.size()) {
                flags += 8.0f * static_cast<float>(std::min<uint8_t>(15, balls.lod_level[i]));
            }
            staging_[i] = {
                static_cast<float>(orbits.pos_re[off0 + i] - anchor_x),
                static_cast<float>(orbits.pos_im[off0 + i] - anchor_y),
                static_cast<float>(orbits.pos_re[off1 + i] - anchor_x),
                static_cast<float>(orbits.pos_im[off1 + i] - anchor_y),
                balls.r[i], balls.g[i], balls.b[i],
                flags
            };
        }
        dyn_count_ = static_cast<GLsizei>(n);
        gl_.glBindBuffer(GL_ARRAY_BUFFER, dyn_vbo_);
        gl_.glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(n * sizeof(GpuParticle)),
                         staging_.data(), GL_DYNAMIC_DRAW);
        uploaded_step_ = k;
    }

    int uploaded_step() const noexcept { return uploaded_step_; }
    void invalidate_step() noexcept { uploaded_step_ = -1; }

    void upload_eulerian(const BallInitData& balls, const EulerianData& euler,
                         double anchor_x = 0.0, double anchor_y = 0.0) {
        if (!initialized || balls.size() == 0 || euler.size() != balls.size()) {
            dyn_count_ = 0;
            return;
        }
        anchor_x_ = anchor_x;
        anchor_y_ = anchor_y;
        const std::size_t n = balls.size();
        staging_.resize(n);
        for (std::size_t i = 0; i < n; ++i) {
            float flags = 0.0f;
            if (balls.at_inf0[i]) flags += 3.0f;
            if (euler.is_hot[i]) flags += 4.0f;
            if (i < balls.lod_level.size()) {
                flags += 8.0f * static_cast<float>(std::min<uint8_t>(15, balls.lod_level[i]));
            }
            staging_[i] = {
                static_cast<float>(balls.re0_d[i] - anchor_x),
                static_cast<float>(balls.im0_d[i] - anchor_y),
                static_cast<float>(euler.ret_depth[i]), static_cast<float>(euler.role[i]),
                euler.r[i], euler.g[i], euler.b[i],
                flags
            };
        }
        dyn_count_ = static_cast<GLsizei>(n);
        gl_.glBindBuffer(GL_ARRAY_BUFFER, dyn_vbo_);
        gl_.glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(n * sizeof(GpuParticle)),
                         staging_.data(), GL_DYNAMIC_DRAW);
        uploaded_step_ = -1;
    }

    void upload_mandelbrot(const MandelbrotData& data, MandelColorMode mode) {
        if (!initialized) return;
        const std::size_t n = data.size();
        staging_.resize(n);
        for (std::size_t i = 0; i < n; ++i) {
            const Rgb c = color_for_mandel(data.cls[i], mode);
            const float hot = data.is_hot[i] ? 4.0f : 0.0f;
            staging_[i] = {data.re[i], data.im[i], data.re[i], data.im[i], c.r, c.g, c.b, hot};
        }
        mandel_count_ = static_cast<GLsizei>(n);
        gl_.glBindBuffer(GL_ARRAY_BUFFER, mandel_vbo_);
        gl_.glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(n * sizeof(GpuParticle)),
                         n == 0 ? nullptr : staging_.data(), GL_DYNAMIC_DRAW);
    }

    void render(
        int total_w,
        int total_h,
        double limit,
        float u_eased,
        bool is_moving,
        const EmbedResult* selected_c,
        const std::vector<EmbedResult>* crit_orbit,
        double r0 = 0.38,
        double scale = 0.327
    ) {
        if (!initialized || total_w < 4 || total_h < 4) return;
        wglMakeCurrent(hdc_, hglrc_);

        glViewport(0, 0, total_w, total_h);
        glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
        glClear(GL_COLOR_BUFFER_BIT);

        if (split_mode) {
            const int left_w = total_w / 2;
            const int right_w = total_w - left_w;

            // --- Panel izquierdo: Mandelbrot p-ádico ---
            glEnable(GL_SCISSOR_TEST);
            glScissor(0, 0, left_w, total_h);
            glViewport(0, 0, left_w, total_h);
            glClearColor(0.016f, 0.024f, 0.039f, 1.0f);
            glClear(GL_COLOR_BUFFER_BIT);

            const double m_ppu = mandel_cam.ppu(left_w, total_h, limit);
            if (show_backdrop && bg_count_ > 0) {
                draw_lines(bg_vao_, bg_count_, mandel_cam, m_ppu, left_w, total_h, 0.60f, bg_anchor_x_, bg_anchor_y_);
            }
            if (mandel_count_ > 0) {
                glBlendFunc(GL_SRC_ALPHA, additive_glow ? GL_ONE : GL_ONE_MINUS_SRC_ALPHA);
                const float m_zoom_boost = std::clamp(static_cast<float>(std::log2(std::max(1.0, mandel_cam.zoom)) / 7.0), 0.0f, 1.0f);
                const float base_pt = (mandel_count_ > 80000) ? 2.4f : (mandel_count_ > 25000 ? 3.2f : 4.2f);
                const float pt_sz = base_pt + m_zoom_boost * 2.0f;
                const float m_alpha = additive_glow ? (0.60f + 0.30f * m_zoom_boost) : (0.88f + 0.12f * m_zoom_boost);
                const float m_bright = 1.0f + 0.25f * m_zoom_boost;
                draw_particles(mandel_vao_, mandel_count_, mandel_cam, m_ppu, left_w, total_h,
                               0.0f, pt_sz, m_alpha, 0, 1.0f, m_bright, 0.0f, static_cast<float>(scale), 0.0, 0.0);
            }
            if (selected_c && !selected_c->at_inf) {
                draw_crosshair(selected_c->re, selected_c->im, mandel_cam, m_ppu, left_w, total_h);
            }

            // Línea divisoria entre paneles
            glScissor(left_w - 1, 0, 1, total_h);
            glClearColor(0.18f, 0.24f, 0.34f, 1.0f);
            glClear(GL_COLOR_BUFFER_BIT);

            // --- Panel derecho: Dinámica z² + c ---
            glScissor(left_w, 0, right_w, total_h);
            glViewport(left_w, 0, right_w, total_h);
            glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
            glClear(GL_COLOR_BUFFER_BIT);

            render_dynamics_pane(right_w, total_h, limit, u_eased, is_moving, crit_orbit, r0, scale);
            glDisable(GL_SCISSOR_TEST);
        } else {
            glViewport(0, 0, total_w, total_h);
            render_dynamics_pane(total_w, total_h, limit, u_eased, is_moving, nullptr, r0, scale);
        }

        SwapBuffers(hdc_);
    }

private:
    HWND hwnd_ = nullptr;
    HDC hdc_ = nullptr;
    HGLRC hglrc_ = nullptr;
    GLFuncs gl_;

    GLuint part_prog_ = 0;
    GLint u_part_u_ = -1, u_part_cam_ = -1, u_part_ppu_ = -1, u_part_vp_ = -1, u_part_size_ = -1, u_part_alpha_ = -1;
    GLint u_part_euler_ = -1, u_part_zoom_depth_ = -1, u_part_bright_ = -1;
    GLint u_part_r0_ = -1, u_part_scale_ = -1, u_part_anchor_ = -1;

    double anchor_x_ = 0.0, anchor_y_ = 0.0;
    double bg_anchor_x_ = 0.0, bg_anchor_y_ = 0.0;

    GLuint line_prog_ = 0;
    GLint u_line_cam_ = -1, u_line_ppu_ = -1, u_line_vp_ = -1, u_line_alpha_ = -1;

    GLuint dyn_vao_ = 0, dyn_vbo_ = 0;
    GLsizei dyn_count_ = 0;
    int uploaded_step_ = -1;

    GLuint mandel_vao_ = 0, mandel_vbo_ = 0;
    GLsizei mandel_count_ = 0;

    GLuint bg_vao_ = 0, bg_vbo_ = 0;
    GLsizei bg_count_ = 0;

    GLuint overlay_vao_ = 0, overlay_vbo_ = 0;

    std::vector<GpuParticle> staging_;

    void render_dynamics_pane(
        int vw,
        int vh,
        double limit,
        float u_eased,
        bool is_moving,
        const std::vector<EmbedResult>* crit_orbit,
        double r0,
        double scale
    ) {
        const double d_ppu = dyn_cam.ppu(vw, vh, limit);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        if (show_backdrop && bg_count_ > 0) {
            draw_lines(bg_vao_, bg_count_, dyn_cam, d_ppu, vw, vh, 1.0f, bg_anchor_x_, bg_anchor_y_);
        }
        if (dyn_count_ > 0) {
            glBlendFunc(GL_SRC_ALPHA, additive_glow ? GL_ONE : GL_ONE_MINUS_SRC_ALPHA);
            const float zoom_boost = std::clamp(static_cast<float>(std::log2(std::max(1.0, dyn_cam.zoom)) / 7.0), 0.0f, 1.0f);
            const float base_sz = ((dyn_count_ > 400000) ? 2.4f : (dyn_count_ > 100000 ? 3.1f : 4.2f)) + zoom_boost * 2.6f;
            const float bright_boost = 1.0f + 0.38f * zoom_boost;

            const double r0_px = r0 * d_ppu;
            const double inv_scale = 1.0 / std::max(scale, 1e-4);
            const float zoom_depth = std::max(0.5f, 1.0f + static_cast<float>(std::log(std::max(r0_px, 1.0) / 95.0) / std::log(inv_scale)));

            if (euler_mode) {
                const float lo_a = additive_glow ? ((dyn_count_ > 400000) ? 0.20f : 0.34f)
                                                 : ((dyn_count_ > 400000) ? 0.74f : 0.88f);
                const float hi_a = additive_glow ? 0.78f : 1.00f;
                const float base_alpha = lo_a + (hi_a - lo_a) * zoom_boost;
                draw_particles(dyn_vao_, dyn_count_, dyn_cam, d_ppu, vw, vh, 0.0f, base_sz, base_alpha, 1, zoom_depth, bright_boost,
                               static_cast<float>(r0), static_cast<float>(scale), anchor_x_, anchor_y_);
            } else {
                const float lo_a = additive_glow ? ((dyn_count_ > 400000) ? 0.20f : 0.34f)
                                                 : ((dyn_count_ > 400000) ? 0.65f : 0.85f);
                const float hi_a = additive_glow ? 0.78f : 1.00f;
                const float base_alpha = lo_a + (hi_a - lo_a) * zoom_boost;
                // Estelas GPU (draw calls fantasmas sin memoria extra)
                if (show_trails && is_moving && u_eased > 0.02f) {
                    const int ghosts = (dyn_count_ > 400000) ? 3 : 5;
                    for (int g = ghosts; g >= 1; --g) {
                        const float ug = std::max(0.0f, u_eased - static_cast<float>(g) * 0.036f);
                        const float fade = (1.0f - static_cast<float>(g) / static_cast<float>(ghosts + 1)) * 0.38f;
                        draw_particles(dyn_vao_, dyn_count_, dyn_cam, d_ppu, vw, vh, ug, base_sz * 0.85f, base_alpha * fade, 0, zoom_depth, bright_boost,
                                       static_cast<float>(r0), static_cast<float>(scale), anchor_x_, anchor_y_);
                    }
                }
                draw_particles(dyn_vao_, dyn_count_, dyn_cam, d_ppu, vw, vh, u_eased, base_sz, base_alpha, 0, zoom_depth, bright_boost,
                               static_cast<float>(r0), static_cast<float>(scale), anchor_x_, anchor_y_);
            }
        }

        if (crit_orbit && crit_orbit->size() >= 2) {
            glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
            draw_critical_orbit(*crit_orbit, dyn_cam, d_ppu, vw, vh);
        }
    }

    void draw_particles(GLuint vao, GLsizei count, const Camera2D& cam, double ppu, int vw, int vh,
                        float u, float point_sz, float alpha_scale, int euler_flag, float zoom_depth, float bright_boost,
                        float r0_lod, float scale_lod, double anchor_x, double anchor_y) {
        gl_.glUseProgram(part_prog_);
        gl_.glUniform1f(u_part_u_, u);
        gl_.glUniform2f(u_part_cam_, static_cast<float>(cam.cx - anchor_x), static_cast<float>(cam.cy - anchor_y));
        gl_.glUniform1f(u_part_ppu_, static_cast<float>(ppu));
        gl_.glUniform2f(u_part_vp_, static_cast<float>(vw), static_cast<float>(vh));
        gl_.glUniform1f(u_part_size_, point_sz);
        gl_.glUniform1f(u_part_alpha_, alpha_scale);
        gl_.glUniform1i(u_part_euler_, euler_flag);
        gl_.glUniform1f(u_part_zoom_depth_, zoom_depth);
        gl_.glUniform1f(u_part_bright_, bright_boost);
        gl_.glUniform1f(u_part_r0_, r0_lod);
        gl_.glUniform1f(u_part_scale_, scale_lod);
        gl_.glUniform2f(u_part_anchor_, static_cast<float>(anchor_x), static_cast<float>(anchor_y));
        gl_.glBindVertexArray(vao);
        glDrawArrays(GL_POINTS, 0, count);
    }

    void draw_lines(GLuint vao, GLsizei count, const Camera2D& cam, double ppu, int vw, int vh, float alpha_scale,
                    double anchor_x = 0.0, double anchor_y = 0.0) {
        gl_.glUseProgram(line_prog_);
        gl_.glUniform2f(u_line_cam_, static_cast<float>(cam.cx - anchor_x), static_cast<float>(cam.cy - anchor_y));
        gl_.glUniform1f(u_line_ppu_, static_cast<float>(ppu));
        gl_.glUniform2f(u_line_vp_, static_cast<float>(vw), static_cast<float>(vh));
        gl_.glUniform1f(u_line_alpha_, alpha_scale);
        gl_.glBindVertexArray(vao);
        glLineWidth(1.0f);
        glDrawArrays(GL_LINES, 0, count);
    }

    void draw_crosshair(float wx, float wy, const Camera2D& cam, double ppu, int vw, int vh) {
        const float r = static_cast<float>(12.0 / std::max(ppu, 1e-6));
        const float r_in = static_cast<float>(5.0 / std::max(ppu, 1e-6));
        const float r_out = static_cast<float>(18.0 / std::max(ppu, 1e-6));
        std::vector<GpuLineVertex> v;
        const int segs = 24;
        constexpr float kTwoPi = 6.28318530718f;
        for (int i = 0; i < segs; ++i) {
            const float a0 = kTwoPi * i / segs;
            const float a1 = kTwoPi * (i + 1) / segs;
            v.push_back({wx + r * std::cos(a0), wy + r * std::sin(a0), 1.0f, 0.82f, 0.40f, 0.95f});
            v.push_back({wx + r * std::cos(a1), wy + r * std::sin(a1), 1.0f, 0.82f, 0.40f, 0.95f});
        }
        v.push_back({wx - r_out, wy, 1.0f, 0.82f, 0.40f, 0.95f});
        v.push_back({wx - r_in, wy, 1.0f, 0.82f, 0.40f, 0.95f});
        v.push_back({wx + r_in, wy, 1.0f, 0.82f, 0.40f, 0.95f});
        v.push_back({wx + r_out, wy, 1.0f, 0.82f, 0.40f, 0.95f});
        v.push_back({wx, wy - r_out, 1.0f, 0.82f, 0.40f, 0.95f});
        v.push_back({wx, wy - r_in, 1.0f, 0.82f, 0.40f, 0.95f});
        v.push_back({wx, wy + r_in, 1.0f, 0.82f, 0.40f, 0.95f});
        v.push_back({wx, wy + r_out, 1.0f, 0.82f, 0.40f, 0.95f});

        gl_.glBindBuffer(GL_ARRAY_BUFFER, overlay_vbo_);
        gl_.glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(v.size() * sizeof(GpuLineVertex)),
                         v.data(), GL_DYNAMIC_DRAW);
        glLineWidth(1.6f);
        draw_lines(overlay_vao_, static_cast<GLsizei>(v.size()), cam, ppu, vw, vh, 1.0f);
    }

    static void interp_cpu(float x0, float y0, float x1, float y1, float u, float& ox, float& oy) {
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

    void draw_critical_orbit(const std::vector<EmbedResult>& orb, const Camera2D& cam, double ppu, int vw, int vh) {
        std::vector<GpuLineVertex> v;
        for (std::size_t s = 0; s + 1 < orb.size(); ++s) {
            if (orb[s].at_inf && orb[s + 1].at_inf) continue;
            const float a = std::max(0.28f, 0.88f - static_cast<float>(s) * 0.06f);
            float px = orb[s].re, py = orb[s].im;
            for (int j = 1; j <= 14; ++j) {
                float nx = 0, ny = 0;
                interp_cpu(orb[s].re, orb[s].im, orb[s + 1].re, orb[s + 1].im, static_cast<float>(j) / 14.0f, nx, ny);
                v.push_back({px, py, 1.0f, 0.82f, 0.40f, a});
                v.push_back({nx, ny, 1.0f, 0.82f, 0.40f, a});
                px = nx;
                py = ny;
            }
        }
        if (v.empty()) return;
        gl_.glBindBuffer(GL_ARRAY_BUFFER, overlay_vbo_);
        gl_.glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(v.size() * sizeof(GpuLineVertex)),
                         v.data(), GL_DYNAMIC_DRAW);
        glLineWidth(1.8f);
        draw_lines(overlay_vao_, static_cast<GLsizei>(v.size()), cam, ppu, vw, vh, 1.0f);
    }

    void setup_particle_vao(GLuint vao, GLuint vbo) {
        gl_.glBindVertexArray(vao);
        gl_.glBindBuffer(GL_ARRAY_BUFFER, vbo);
        gl_.glEnableVertexAttribArray(0);
        gl_.glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, sizeof(GpuParticle), reinterpret_cast<void*>(offsetof(GpuParticle, x0)));
        gl_.glEnableVertexAttribArray(1);
        gl_.glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, sizeof(GpuParticle), reinterpret_cast<void*>(offsetof(GpuParticle, x1)));
        gl_.glEnableVertexAttribArray(2);
        gl_.glVertexAttribPointer(2, 3, GL_FLOAT, GL_FALSE, sizeof(GpuParticle), reinterpret_cast<void*>(offsetof(GpuParticle, r)));
        gl_.glEnableVertexAttribArray(3);
        gl_.glVertexAttribPointer(3, 1, GL_FLOAT, GL_FALSE, sizeof(GpuParticle), reinterpret_cast<void*>(offsetof(GpuParticle, flags)));
    }

    void setup_line_vao(GLuint vao, GLuint vbo) {
        gl_.glBindVertexArray(vao);
        gl_.glBindBuffer(GL_ARRAY_BUFFER, vbo);
        gl_.glEnableVertexAttribArray(0);
        gl_.glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, sizeof(GpuLineVertex), reinterpret_cast<void*>(offsetof(GpuLineVertex, x)));
        gl_.glEnableVertexAttribArray(1);
        gl_.glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, sizeof(GpuLineVertex), reinterpret_cast<void*>(offsetof(GpuLineVertex, r)));
    }

    GLuint compile_shader(GLenum type, const char* src) {
        const GLuint sh = gl_.glCreateShader(type);
        gl_.glShaderSource(sh, 1, &src, nullptr);
        gl_.glCompileShader(sh);
        GLint ok = 0;
        gl_.glGetShaderiv(sh, GL_COMPILE_STATUS, &ok);
        if (!ok) {
            char log[1024]{};
            gl_.glGetShaderInfoLog(sh, sizeof(log) - 1, nullptr, log);
            last_error = std::string("Error compilando shader: ") + log;
            gl_.glDeleteShader(sh);
            return 0;
        }
        return sh;
    }

    bool create_shaders() {
        const char* part_vs = R"GLSL(
#version 130
in vec2 aPos0;
in vec2 aPos1;
in vec3 aCol;
in float aFlags;

uniform float uU;
uniform vec2 uCam;
uniform float uPpu;
uniform vec2 uVp;
uniform float uPointSize;
uniform float uAlphaScale;
uniform int uEulerMode;
uniform float uZoomDepth;
uniform float uBrightBoost;
uniform float uR0;
uniform float uScale;
uniform vec2 uAnchor;

out vec3 vCol;
out float vAlpha;

void main() {
    float f = floor(aFlags + 0.5);
    float inf0 = mod(f, 2.0);
    float inf1 = mod(floor(f * 0.5), 2.0);
    float hot  = mod(floor(f * 0.25), 2.0);
    float lod  = mod(floor(f * 0.125), 16.0);

    float alpha = 1.0;
    if (inf0 > 0.5 && inf1 > 0.5) alpha = 0.0;
    else if (inf0 > 0.5) alpha = uU;
    else if (inf1 > 0.5) alpha = 1.0 - uU;

    vec2 p;
    vec3 col = aCol;
    float szExtra = hot * 2.2;
    float alphaMul = 1.0 + hot * 0.25;

    if (uEulerMode == 1) {
        p = aPos0;
        float retD = aPos1.x;
        float role = floor(aPos1.y + 0.5);
        if (role > 0.5 && role < 1.5) {
            float accum = smoothstep(-0.35, 0.25, retD - uZoomDepth);
            vec3 drainCol = mix(vec3(0.20, 0.26, 0.54), aCol * 0.58, 0.30);
            vec3 accumCol = min(vec3(1.0), aCol * (1.04 + 0.24 * (uBrightBoost - 1.0) + 0.10));
            col = mix(drainCol, accumCol, accum);
            szExtra += accum * 0.9;
            alphaMul *= mix(0.82, 1.15, accum);
        } else if (role > 1.5 && role < 2.5) {
            float core = smoothstep(-0.35, 0.35, retD - uZoomDepth);
            vec3 baseC = aCol * (0.94 + 0.26 * (uBrightBoost - 1.0));
            vec3 coreC = mix(baseC, vec3(1.0, 0.96, 0.84), 0.24) * 1.12;
            col = min(vec3(1.0), mix(baseC, coreC, core));
            szExtra += core * 0.7;
        } else {
            col = min(vec3(1.0), aCol * (0.95 + 0.30 * (uBrightBoost - 1.0)));
        }
    } else {
        vec2 w0 = aPos0 + uAnchor;
        vec2 w1 = aPos1 + uAnchor;
        float a0 = length(w0);
        float a1 = length(w1);
        if (uU <= 0.0001) {
            p = aPos0;
        } else if (uU >= 0.9999) {
            p = aPos1;
        } else if (a0 > 2.2 && a1 > 2.2) {
            float th0 = atan(w0.y, w0.x);
            float th1 = atan(w1.y, w1.x);
            float pi = 3.14159265359;
            float dth = mod(th1 - th0 + pi, 2.0 * pi);
            if (dth < 0.0) dth += 2.0 * pi;
            dth -= pi;
            if (abs(abs(dth) - pi) < 0.001) dth = -pi;
            float rr = exp(mix(log(a0), log(a1), uU));
            float th = th0 + uU * dth;
            p = vec2(rr * cos(th), rr * sin(th)) - uAnchor;
        } else {
            vec2 d = aPos1 - aPos0;
            if (length(d) >= 0.8) {
                vec2 mid = 0.5 * (aPos0 + aPos1) + vec2(-0.14 * d.y, 0.14 * d.x);
                float om = 1.0 - uU;
                p = om * om * aPos0 + 2.0 * om * uU * mid + uU * uU * aPos1;
            } else {
                p = mix(aPos0, aPos1, uU);
            }
        }
        col = min(vec3(1.0), aCol * uBrightBoost);
    }

    vec2 pWorld = p + uAnchor;
    if (uR0 > 0.0001 && lod > 0.5) {
        float radScale = (length(pWorld) > 2.2) ? (length(pWorld) * 0.45) : uR0;
        float pxSpacing = radScale * pow(uScale, lod) * uPpu;
        float cullMin = (hot > 0.5) ? 0.25 : 0.55;
        if (pxSpacing < cullMin) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vCol = vec3(0.0);
            vAlpha = 0.0;
            return;
        }
        alphaMul *= smoothstep(cullMin, cullMin + 0.80, pxSpacing);
    }

    vec2 screen = (p - uCam) * uPpu;
    vec2 ndc = screen / (0.5 * uVp);
    gl_Position = vec4(ndc, 0.0, 1.0);
    gl_PointSize = uPointSize + szExtra;
    vCol = col;
    vAlpha = alpha * uAlphaScale * alphaMul;
}
)GLSL";

        const char* part_fs = R"GLSL(
#version 130
in vec3 vCol;
in float vAlpha;
out vec4 fragColor;

void main() {
    if (vAlpha < 0.01) discard;
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d) * 4.0;
    if (r2 > 1.0) discard;
    float halo = exp(-r2 * 3.0);
    float core = smoothstep(0.45, 0.05, r2);
    vec3 col = mix(vCol, vec3(1.0), core * 0.35);
    fragColor = vec4(col, vAlpha * (0.28 * halo + 0.72 * core));
}
)GLSL";

        const char* line_vs = R"GLSL(
#version 130
in vec2 aPos;
in vec4 aCol;
uniform vec2 uCam;
uniform float uPpu;
uniform vec2 uVp;
uniform float uAlphaScale;
out vec4 vCol;
void main() {
    vec2 ndc = ((aPos - uCam) * uPpu) / (0.5 * uVp);
    gl_Position = vec4(ndc, 0.0, 1.0);
    vCol = vec4(aCol.rgb, aCol.a * uAlphaScale);
}
)GLSL";

        const char* line_fs = R"GLSL(
#version 130
in vec4 vCol;
out vec4 fragColor;
void main() {
    fragColor = vCol;
}
)GLSL";

        const GLuint pvs = compile_shader(GL_VERTEX_SHADER, part_vs);
        const GLuint pfs = compile_shader(GL_FRAGMENT_SHADER, part_fs);
        if (!pvs || !pfs) return false;
        part_prog_ = gl_.glCreateProgram();
        gl_.glAttachShader(part_prog_, pvs);
        gl_.glAttachShader(part_prog_, pfs);
        gl_.glBindAttribLocation(part_prog_, 0, "aPos0");
        gl_.glBindAttribLocation(part_prog_, 1, "aPos1");
        gl_.glBindAttribLocation(part_prog_, 2, "aCol");
        gl_.glBindAttribLocation(part_prog_, 3, "aFlags");
        gl_.glLinkProgram(part_prog_);
        gl_.glDeleteShader(pvs);
        gl_.glDeleteShader(pfs);
        GLint ok = 0;
        gl_.glGetProgramiv(part_prog_, GL_LINK_STATUS, &ok);
        if (!ok) {
            char log[1024]{};
            gl_.glGetProgramInfoLog(part_prog_, sizeof(log) - 1, nullptr, log);
            last_error = std::string("Error enlazando shader de partículas: ") + log;
            return false;
        }
        u_part_u_ = gl_.glGetUniformLocation(part_prog_, "uU");
        u_part_cam_ = gl_.glGetUniformLocation(part_prog_, "uCam");
        u_part_ppu_ = gl_.glGetUniformLocation(part_prog_, "uPpu");
        u_part_vp_ = gl_.glGetUniformLocation(part_prog_, "uVp");
        u_part_size_ = gl_.glGetUniformLocation(part_prog_, "uPointSize");
        u_part_alpha_ = gl_.glGetUniformLocation(part_prog_, "uAlphaScale");
        u_part_euler_ = gl_.glGetUniformLocation(part_prog_, "uEulerMode");
        u_part_zoom_depth_ = gl_.glGetUniformLocation(part_prog_, "uZoomDepth");
        u_part_bright_ = gl_.glGetUniformLocation(part_prog_, "uBrightBoost");
        u_part_r0_ = gl_.glGetUniformLocation(part_prog_, "uR0");
        u_part_scale_ = gl_.glGetUniformLocation(part_prog_, "uScale");
        u_part_anchor_ = gl_.glGetUniformLocation(part_prog_, "uAnchor");

        const GLuint lvs = compile_shader(GL_VERTEX_SHADER, line_vs);
        const GLuint lfs = compile_shader(GL_FRAGMENT_SHADER, line_fs);
        if (!lvs || !lfs) return false;
        line_prog_ = gl_.glCreateProgram();
        gl_.glAttachShader(line_prog_, lvs);
        gl_.glAttachShader(line_prog_, lfs);
        gl_.glBindAttribLocation(line_prog_, 0, "aPos");
        gl_.glBindAttribLocation(line_prog_, 1, "aCol");
        gl_.glLinkProgram(line_prog_);
        gl_.glDeleteShader(lvs);
        gl_.glDeleteShader(lfs);
        gl_.glGetProgramiv(line_prog_, GL_LINK_STATUS, &ok);
        if (!ok) {
            char log[1024]{};
            gl_.glGetProgramInfoLog(line_prog_, sizeof(log) - 1, nullptr, log);
            last_error = std::string("Error enlazando shader de líneas: ") + log;
            return false;
        }
        u_line_cam_ = gl_.glGetUniformLocation(line_prog_, "uCam");
        u_line_ppu_ = gl_.glGetUniformLocation(line_prog_, "uPpu");
        u_line_vp_ = gl_.glGetUniformLocation(line_prog_, "uVp");
        u_line_alpha_ = gl_.glGetUniformLocation(line_prog_, "uAlphaScale");
        return true;
    }
};

} // namespace qp
