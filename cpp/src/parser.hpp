#pragma once

#include "padic.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <memory>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace qp {

// ---------------------------------------------------------------------------
// Compilador seguro (sin eval) de funciones racionales f(z) en z, p, a, b, c
// usando polinomios exactos __int128 y evaluación homogénea en uint64_t mod p^M
// ---------------------------------------------------------------------------

struct CompiledRational {
    bool ok = false;
    std::string error;
    int degree = 0;
    std::string pretty_formula;
    bool uses_a = false;
    bool uses_b = false;
    bool uses_c = false;

    struct Term {
        u64 coeff_mod;
        int px;
        int py;
    };
    std::vector<Term> num_terms;
    std::vector<Term> den_terms;

    // Evalúa F(X, Y) = (nx, ny) módulo mod (cero asignaciones en heap)
    void eval_homog(u64 x, u64 y, u64 mod, u64& nx, u64& ny) const noexcept {
        if (degree == 0) {
            nx = num_terms.empty() ? 0ULL : num_terms[0].coeff_mod;
            ny = den_terms.empty() ? 0ULL : den_terms[0].coeff_mod;
            return;
        }
        // Grado máximo permitido por parser es 16
        u64 xp[21];
        u64 yp[21];
        xp[0] = 1;
        yp[0] = 1;
        for (int k = 1; k <= degree; ++k) {
            xp[k] = mul_mod(xp[k - 1], x, mod);
            yp[k] = mul_mod(yp[k - 1], y, mod);
        }
        u64 rx = 0;
        for (const auto& t : num_terms) {
            const u64 m = mul_mod(mul_mod(t.coeff_mod, xp[t.px], mod), yp[t.py], mod);
            rx = add_mod(rx, m, mod);
        }
        u64 ry = 0;
        for (const auto& t : den_terms) {
            const u64 m = mul_mod(mul_mod(t.coeff_mod, xp[t.px], mod), yp[t.py], mod);
            ry = add_mod(ry, m, mod);
        }
        nx = rx;
        ny = ry;
    }
};

namespace detail {

inline i128 gcd_i128(i128 a, i128 b) noexcept {
    if (a < 0) a = -a;
    if (b < 0) b = -b;
    while (b != 0) {
        i128 t = a % b;
        a = b;
        b = t;
    }
    return a;
}

using Poly = std::vector<i128>;
struct RatPoly {
    Poly num;
    Poly den;
};

inline Poly poly_trim(Poly p) {
    while (p.size() > 1 && p.back() == 0) p.pop_back();
    return p;
}

inline Poly poly_add(const Poly& a, const Poly& b) {
    const std::size_t n = std::max(a.size(), b.size());
    Poly out(n, 0);
    for (std::size_t i = 0; i < n; ++i) {
        out[i] = (i < a.size() ? a[i] : 0) + (i < b.size() ? b[i] : 0);
    }
    return poly_trim(std::move(out));
}

inline Poly poly_sub(const Poly& a, const Poly& b) {
    const std::size_t n = std::max(a.size(), b.size());
    Poly out(n, 0);
    for (std::size_t i = 0; i < n; ++i) {
        out[i] = (i < a.size() ? a[i] : 0) - (i < b.size() ? b[i] : 0);
    }
    return poly_trim(std::move(out));
}

inline Poly poly_mul(const Poly& a, const Poly& b) {
    Poly out(a.size() + b.size() - 1, 0);
    for (std::size_t i = 0; i < a.size(); ++i) {
        if (a[i] == 0) continue;
        for (std::size_t j = 0; j < b.size(); ++j) {
            if (b[j] != 0) out[i + j] += a[i] * b[j];
        }
    }
    return poly_trim(std::move(out));
}

inline Poly poly_pow(Poly base, int exp) {
    Poly res = {1};
    while (exp > 0) {
        if (exp & 1) res = poly_mul(res, base);
        exp >>= 1;
        if (exp > 0) base = poly_mul(base, base);
    }
    return poly_trim(std::move(res));
}

inline RatPoly rat_simplify(Poly num, Poly den) {
    num = poly_trim(std::move(num));
    den = poly_trim(std::move(den));
    if (den.size() == 1 && den[0] == 0) {
        throw std::runtime_error("El denominador es idénticamente cero.");
    }
    if (num.size() == 1 && num[0] == 0) {
        return {{0}, {1}};
    }
    std::size_t shift = 0;
    while (shift < num.size() && shift < den.size() && num[shift] == 0 && den[shift] == 0) {
        ++shift;
    }
    if (shift > 0) {
        num.erase(num.begin(), num.begin() + static_cast<std::ptrdiff_t>(shift));
        den.erase(den.begin(), den.begin() + static_cast<std::ptrdiff_t>(shift));
    }
    i128 g = 0;
    for (i128 c : num) g = gcd_i128(g, c);
    for (i128 c : den) g = gcd_i128(g, c);
    if (g > 1) {
        for (i128& c : num) c /= g;
        for (i128& c : den) c /= g;
    }
    if (den.back() < 0) {
        for (i128& c : num) c = -c;
        for (i128& c : den) c = -c;
    }
    return {poly_trim(std::move(num)), poly_trim(std::move(den))};
}

inline std::string i128_to_string(i128 v) {
    if (v == 0) return "0";
    bool neg = v < 0;
    if (neg) v = -v;
    std::string s;
    while (v > 0) {
        s.push_back(static_cast<char>('0' + static_cast<int>(v % 10)));
        v /= 10;
    }
    if (neg) s.push_back('-');
    std::reverse(s.begin(), s.end());
    return s;
}

inline std::string format_poly(const Poly& coeffs) {
    const int deg = static_cast<int>(coeffs.size()) - 1;
    std::ostringstream oss;
    bool first = true;
    for (int k = deg; k >= 0; --k) {
        const i128 c = coeffs[static_cast<std::size_t>(k)];
        if (c == 0) continue;
        const bool neg = c < 0;
        const i128 abs_c = neg ? -c : c;
        if (first) {
            if (neg) oss << "-";
        } else {
            oss << (neg ? " - " : " + ");
        }
        if (k == 0) {
            oss << i128_to_string(abs_c);
        } else {
            if (abs_c != 1) oss << i128_to_string(abs_c);
            oss << "z";
            if (k > 1) oss << "^" << k;
        }
        first = false;
    }
    return first ? "0" : oss.str();
}

enum class TokType { Num, Var, Op, LParen, RParen };
struct Token {
    TokType type;
    char op = 0;
    i128 num = 0;
    char var = 0;
};

inline bool is_allowed_var(char c) noexcept {
    return c == 'z' || c == 'p' || c == 'a' || c == 'b' || c == 'c';
}

inline std::vector<Token> tokenize_expr(const std::string& raw) {
    std::vector<Token> toks;
    std::size_t i = 0;
    while (i < raw.size()) {
        const unsigned char uch = static_cast<unsigned char>(raw[i]);
        if (std::isspace(uch)) {
            ++i;
            continue;
        }
        // Soportar signo menos UTF-8 (− = E2 88 92)
        if (uch == 0xE2 && i + 2 < raw.size() &&
            static_cast<unsigned char>(raw[i + 1]) == 0x88 &&
            static_cast<unsigned char>(raw[i + 2]) == 0x92) {
            toks.push_back({TokType::Op, '-', 0, 0});
            i += 3;
            continue;
        }
        if (std::isdigit(uch)) {
            i128 val = 0;
            while (i < raw.size() && std::isdigit(static_cast<unsigned char>(raw[i]))) {
                val = val * 10 + (raw[i] - '0');
                ++i;
            }
            toks.push_back({TokType::Num, 0, val, 0});
            continue;
        }
        if (std::isalpha(uch)) {
            std::size_t j = i;
            while (j < raw.size() && std::isalpha(static_cast<unsigned char>(raw[j]))) ++j;
            std::string word = raw.substr(i, j - i);
            for (char& ch : word) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
            if (word.size() > 1) {
                for (char ch : word) {
                    if (!is_allowed_var(ch)) {
                        throw std::runtime_error("Identificador no soportado: '" + word + "'. Usa z, p, a, b, c.");
                    }
                }
                for (char ch : word) toks.push_back({TokType::Var, 0, 0, ch});
            } else {
                if (!is_allowed_var(word[0])) {
                    throw std::runtime_error("Variable no soportada: '" + word + "'. Usa z, p, a, b, c.");
                }
                toks.push_back({TokType::Var, 0, 0, word[0]});
            }
            i = j;
            continue;
        }
        if (raw[i] == '*' && i + 1 < raw.size() && raw[i + 1] == '*') {
            toks.push_back({TokType::Op, '^', 0, 0});
            i += 2;
            continue;
        }
        if (raw[i] == '+' || raw[i] == '-' || raw[i] == '*' || raw[i] == '/' || raw[i] == '^') {
            toks.push_back({TokType::Op, raw[i], 0, 0});
            ++i;
            continue;
        }
        if (raw[i] == '(') {
            toks.push_back({TokType::LParen, '(', 0, 0});
            ++i;
            continue;
        }
        if (raw[i] == ')') {
            toks.push_back({TokType::RParen, ')', 0, 0});
            ++i;
            continue;
        }
        throw std::runtime_error(std::string("Símbolo no reconocido: '") + raw[i] + "'.");
    }

    // Multiplicación implícita: 2z, az, 2(z+1), (z+1)(z-1)
    std::vector<Token> out;
    out.reserve(toks.size() * 2);
    for (std::size_t k = 0; k < toks.size(); ++k) {
        if (k > 0) {
            const auto& prev = toks[k - 1];
            const auto& cur = toks[k];
            const bool prev_ends = (prev.type == TokType::Num || prev.type == TokType::Var || prev.type == TokType::RParen);
            const bool cur_starts = (cur.type == TokType::Num || cur.type == TokType::Var || cur.type == TokType::LParen);
            if (prev_ends && cur_starts) {
                out.push_back({TokType::Op, '*', 0, 0});
            }
        }
        out.push_back(toks[k]);
    }
    return out;
}

class Parser {
public:
    Parser(const std::vector<Token>& toks, int p, int a, int b, int c)
        : toks_(toks), p_(p), a_(a), b_(b), c_(c) {}

    bool uses_a = false, uses_b = false, uses_c = false;

    RatPoly parse() {
        if (toks_.empty()) throw std::runtime_error("Escribe una función racional en z.");
        RatPoly res = parse_expr();
        if (pos_ < toks_.size()) throw std::runtime_error("Sobran símbolos al final de la expresión.");
        return res;
    }

private:
    const std::vector<Token>& toks_;
    std::size_t pos_ = 0;
    int p_, a_, b_, c_;

    const Token* peek() const noexcept { return pos_ < toks_.size() ? &toks_[pos_] : nullptr; }
    const Token& consume() { return toks_[pos_++]; }

    RatPoly parse_expr() {
        RatPoly left = parse_term();
        while (const Token* tok = peek()) {
            if (tok->type == TokType::Op && (tok->op == '+' || tok->op == '-')) {
                const char op = consume().op;
                RatPoly right = parse_term();
                if (op == '+') {
                    left = rat_simplify(poly_add(poly_mul(left.num, right.den), poly_mul(right.num, left.den)),
                                        poly_mul(left.den, right.den));
                } else {
                    left = rat_simplify(poly_sub(poly_mul(left.num, right.den), poly_mul(right.num, left.den)),
                                        poly_mul(left.den, right.den));
                }
            } else {
                break;
            }
        }
        return left;
    }

    RatPoly parse_term() {
        RatPoly left = parse_unary();
        while (const Token* tok = peek()) {
            if (tok->type == TokType::Op && (tok->op == '*' || tok->op == '/')) {
                const char op = consume().op;
                RatPoly right = parse_unary();
                if (op == '*') {
                    left = rat_simplify(poly_mul(left.num, right.num), poly_mul(left.den, right.den));
                } else {
                    left = rat_simplify(poly_mul(left.num, right.den), poly_mul(left.den, right.num));
                }
            } else {
                break;
            }
        }
        return left;
    }

    RatPoly parse_unary() {
        if (const Token* tok = peek()) {
            if (tok->type == TokType::Op && (tok->op == '+' || tok->op == '-')) {
                const char op = consume().op;
                RatPoly inner = parse_unary();
                if (op == '-') {
                    for (i128& v : inner.num) v = -v;
                }
                return inner;
            }
        }
        return parse_power();
    }

    RatPoly parse_power() {
        RatPoly base = parse_primary();
        if (const Token* tok = peek()) {
            if (tok->type == TokType::Op && tok->op == '^') {
                consume();
                RatPoly exp_rp = parse_unary();
                if (exp_rp.num.size() != 1 || exp_rp.den.size() != 1 ||
                    exp_rp.den[0] == 0 || (exp_rp.num[0] % exp_rp.den[0]) != 0) {
                    throw std::runtime_error("El exponente debe ser una constante entera.");
                }
                const i128 e_val = exp_rp.num[0] / exp_rp.den[0];
                if (e_val < -16 || e_val > 16) {
                    throw std::runtime_error("Exponente fuera de rango (-16..16).");
                }
                const int e = static_cast<int>(e_val);
                if (e >= 0) {
                    return rat_simplify(poly_pow(base.num, e), poly_pow(base.den, e));
                }
                return rat_simplify(poly_pow(base.den, -e), poly_pow(base.num, -e));
            }
        }
        return base;
    }

    RatPoly parse_primary() {
        const Token* tok = peek();
        if (!tok) throw std::runtime_error("Expresión incompleta.");
        if (tok->type == TokType::Num) {
            return {{consume().num}, {1}};
        }
        if (tok->type == TokType::Var) {
            const char v = consume().var;
            if (v == 'z') return {{0, 1}, {1}};
            if (v == 'p') return {{p_}, {1}};
            if (v == 'a') { uses_a = true; return {{a_}, {1}}; }
            if (v == 'b') { uses_b = true; return {{b_}, {1}}; }
            uses_c = true;
            return {{c_}, {1}};
        }
        if (tok->type == TokType::LParen) {
            consume();
            RatPoly inner = parse_expr();
            const Token* close = peek();
            if (!close || close->type != TokType::RParen) {
                throw std::runtime_error("Falta paréntesis de cierre ')'.");
            }
            consume();
            return inner;
        }
        throw std::runtime_error("Token inesperado.");
    }
};

} // namespace detail

inline CompiledRational compile_rational(const std::string& expr, const PadicGeometry& geom, int a, int b, int c) {
    CompiledRational out;
    try {
        const auto toks = detail::tokenize_expr(expr);
        detail::Parser parser(toks, geom.p, a, b, c);
        const detail::RatPoly rp = parser.parse();
        out.uses_a = parser.uses_a;
        out.uses_b = parser.uses_b;
        out.uses_c = parser.uses_c;
        out.degree = static_cast<int>(std::max(rp.num.size(), rp.den.size())) - 1;
        if (out.degree > 20) {
            throw std::runtime_error("Grado máximo soportado: 20.");
        }
        for (std::size_t k = 0; k < rp.num.size(); ++k) {
            if (rp.num[k] != 0) {
                out.num_terms.push_back({norm_mod_i128(rp.num[k], geom.mod), static_cast<int>(k), out.degree - static_cast<int>(k)});
            }
        }
        for (std::size_t k = 0; k < rp.den.size(); ++k) {
            if (rp.den[k] != 0) {
                out.den_terms.push_back({norm_mod_i128(rp.den[k], geom.mod), static_cast<int>(k), out.degree - static_cast<int>(k)});
            }
        }
        const std::string ns = detail::format_poly(rp.num);
        const std::string ds = detail::format_poly(rp.den);
        out.pretty_formula = (rp.den.size() == 1 && rp.den[0] == 1)
            ? ("f(z) = " + ns)
            : ("f(z) = (" + ns + ") / (" + ds + ")");
        out.ok = true;
    } catch (const std::exception& ex) {
        out.ok = false;
        out.error = ex.what();
    }
    return out;
}

} // namespace qp
